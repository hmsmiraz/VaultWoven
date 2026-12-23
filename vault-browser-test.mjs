import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ZipReader, Uint8ArrayReader, TextWriter } from "@zip.js/zip.js";
import { createHash } from "node:crypto";
const rows = new Map();
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "X-Vault, Content-Type",
  "Access-Control-Allow-Methods": "GET, PUT",
};
const content = "Private records <script>alert(1)</script>";
const filename = "<img onerror=alert(1)>.html";
let key;
for (const channel of ["chrome", "msedge"]) {
  const browser = await chromium.launch({ channel });
  try {
    const page = await browser.newPage({
      viewport: { width: 375, height: 850 },
    });
    page.setDefaultTimeout(18000);
    await page.route("http://127.0.0.1:8100/**", async (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        id = url.pathname.split("/")[2];
      assert.equal(url.pathname.split("/")[1], "files");
      if (req.method() === "OPTIONS")
        return route.fulfill({ headers, status: 204 });
      if (req.method() === "PUT") {
        const body = req.postDataBuffer(),
          name = url.searchParams.get("name");
        assert(
          !name.includes("html") &&
            !body.includes(content) &&
            !body.includes(filename) &&
            !body.includes(key),
        );
        assert.equal(
          url.searchParams.get("prior"),
          rows.get(id)?.meta.sha ?? null,
        );
        const sha = createHash("sha256").update(body).digest("hex");
        rows.set(id, { meta: { id, sha, size: body.length, name }, body });
        return route.fulfill({ headers, json: { sha } });
      }
      return route.fulfill({
        headers,
        ...(id
          ? { body: rows.get(id).body }
          : { json: [...rows.values()].map((v) => v.meta) }),
      });
    });
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    const pass = "Winter honeysuckle map orange " + channel;
    await page.goto("http://localhost:3000/vault?storage=local");
    if (!key) {
      await click("Generate recovery key");
      key = await page.locator("code").innerText();
      await click("I saved it");
    } else {
      await click("Use recovery key");
    }
    await page.fill("#key", key);
    await page.fill("#pass", pass);
    await page.fill("#repeat", pass);
    await click(channel === "chrome" ? "Create vault" : "Reset and unlock");
    await page.getByText("Encrypted backups").waitFor();
    if (channel === "chrome") {
      page.once("dialog", (d) => d.accept());
      await page
        .locator("input[type=file]")
        .first()
        .setInputFiles({
          name: filename,
          mimeType: "text/html",
          buffer: Buffer.from(content),
        });
    }
    await page.getByText(filename, { exact: true }).waitFor();
    assert.equal(await page.locator("article img").count(), 0);
    assert.equal(
      await page.locator('script[src*="accounts.google"]').count(),
      0,
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    const stored = await page.evaluate(() =>
      JSON.stringify([localStorage, sessionStorage]),
    );
    for (const word of [pass, key, filename]) assert(!stored.includes(word));
    await click("Verify backup");
    await page.getByText("Size, checksum and all parts verified").waitFor();
    for (const name of ["Download decrypted copy", "Encrypted ZIP"]) {
      page.once("dialog", (d) => d.accept());
      const pending = page.waitForEvent("download");
      await click(name);
      const result = await pending;
      const data = await readFile(await result.path());
      if (name === "Encrypted ZIP") {
        assert(!data.includes(content));
        const password = await page.locator("code").innerText();
        assert.notEqual(password, key);
        const zip = new ZipReader(new Uint8ArrayReader(data), {
          useWebWorkers: false,
        });
        const [entry] = await zip.getEntries();
        assert(entry.encrypted);
        assert.equal(
          await entry.getData(new TextWriter(), { password }),
          content,
        );
        await zip.close();
      } else {
        assert(result.suggestedFilename().endsWith(".bin"));
        assert.equal(data.toString(), content);
      }
    }
    if (channel === "chrome") {
      await click("Lock now");
    } else {
      await page.clock.install();
      await page.keyboard.press("Tab");
      await page.clock.fastForward(301000);
    }
    await page.getByText("Vault locked").waitFor();
    await page.fill("#pass", "incorrect");
    await click("Unlock");
    await page.getByRole("alert").waitFor();
    assert(!(await page.locator("body").innerText()).includes(filename));
    console.log(channel, "vault browser checks passed");
  } finally {
    await browser.close();
  }
}
