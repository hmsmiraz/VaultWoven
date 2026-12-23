import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
for (const channel of ["chrome", "msedge"]) {
  const browser = await chromium.launch({ channel, headless: true });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", (e) => console.error(e.message));
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("http://localhost:3000/");
      await page.getByText("＋ Choose file", { exact: true }).waitFor();
      assert.equal(await page.locator("header button").count(), 1);
      assert(!/[\u0980-\u09ff]/.test(await page.locator("body").innerText()));
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await page
        .locator("input[type=file]:not([multiple])")
        .setInputFiles("public/icon.svg");
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await page.getByRole("link", { name: "Settings" }).click();
      await page.getByRole("button", { name: "Connect Telegram" }).waitFor();
      await page.getByRole("link", { name: "Connections" }).click();
      assert.equal(await page.getByPlaceholder("App API ID").count(), 0);
      assert.equal(await page.locator(".provider").count(), 3);
      assert(
        await page
          .getByRole("button", { name: "Connect Google Photos" })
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
      await page.getByRole("link", { name: "Library" }).click();
    }
    if (channel === "chrome") {
      await page
        .locator("input[type=file]:not([multiple])")
        .setInputFiles("public/icon.svg");
      await page.getByText("Save on this computer only").click();
      await page.getByText(/Saved locally only/).waitFor();
    }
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
