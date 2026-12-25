import { openMenu } from "./menu.mjs";
import { fixture } from "./telegram-fixture.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const rows = new Map(),
  payloads = new Map();
for (const channel of ["chrome", "msedge"]) {
  const browser = await chromium.launch({ channel, headless: true });
  try {
    const page = await browser.newPage();
    await fixture(page, rows, payloads);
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
      await openMenu(page);
      await page.getByRole("link", { name: "Settings" }).click();
      await page.getByRole("button", { name: "Change account" }).waitFor();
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
      await openMenu(page);
      await page.getByRole("link", { name: "Transfers" }).click();
    }
    if (channel === "chrome") {
      await page
        .locator("main input[type=file]:not([multiple])")
        .setInputFiles("public/icon.svg");
      await page.getByText("Send to Telegram").click();
      await page.getByText(/Telegram confirmed/).waitFor();
    }
    await openMenu(page);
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
