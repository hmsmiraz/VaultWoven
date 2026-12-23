import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
// Browser fixtures stay isolated locally. CI supplies a disposable PostgreSQL database.
const rows = new Map(),
  payloads = new Map();
async function fixture(r) {
  const request = r.request(),
    url = new URL(request.url()),
    id = url.pathname.split("/")[2];
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "X-Vault, Content-Type",
    "Access-Control-Allow-Methods": "GET, PUT",
  };
  if (request.method() === "OPTIONS")
    return r.fulfill({ headers, status: 204 });
  if (request.method() === "PUT") {
    const name = url.searchParams.get("name"),
      meta = JSON.parse(name.slice(4));
    payloads.set(id, request.postDataBuffer());
    rows.set(id, { ...meta, name });
    return r.fulfill({ headers, json: { sha: meta.sha } });
  }
  return r.fulfill({
    headers,
    body: id ? payloads.get(id) : JSON.stringify([...rows.values()]),
  });
}
for (const channel of ["chrome", "msedge"]) {
  const browser = await chromium.launch({ channel, headless: true });
  try {
    const page = await browser.newPage();
    if (!process.env.GITHUB_ACTIONS)
      await page.route("http://127.0.0.1:8100/**", fixture);
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => console.error(e.message));
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("http://localhost:3000/#Transfers");
      await page.getByText("＋ Choose file", { exact: true }).waitFor();
      assert(await page.locator("header button").count());
      assert(!/[\u0980-\u09ff]/.test(await page.locator("body").innerText()));
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await page
        .locator("main input[type=file]:not([multiple])")
        .setInputFiles("public/icon.svg");
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await page.getByRole("link", { name: "Settings" }).click();
      await page.getByRole("button", { name: "Connect Telegram" }).waitFor();
      assert.equal(await page.getByPlaceholder("App API ID").count(), 0);
      assert.equal(await page.locator(".provider").count(), 3);
      assert(
        await page
          .getByRole("button", { name: "Import Takeout ZIP" })
          .isEnabled(),
      );
      const chooser = page.waitForEvent("filechooser");
      await page
        .getByRole("button", { name: "Import from Apple Photos" })
        .click();
      const picker = await chooser;
      assert(picker.isMultiple());
      await picker.setFiles([]);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await page.getByRole("link", { name: "Transfers" }).click();
    }
    if (channel === "chrome") {
      await page
        .locator("main input[type=file]:not([multiple])")
        .setInputFiles("public/icon.svg");
      await page.getByText("Save on this computer only").click();
      await page.getByText(/Saved locally only/).waitFor();
    }
    await page
      .getByRole("navigation")
      .getByRole("link", { name: "Library", exact: true })
      .click();
    await page.reload();
    const download = page.waitForEvent("download");
    await page
      .locator("article")
      .filter({ hasText: /icon.svg/ })
      .first()
      .getByRole("button", { name: "Download" })
      .click();
    assert.deepEqual(
      await fs.readFile(await (await download).path()),
      await fs.readFile("public/icon.svg"),
    );
    console.log(channel, "passed");
  } finally {
    await browser.close();
  }
}
