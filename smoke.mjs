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
      await page.getByText("Choose file").waitFor();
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
      await page.getByText("Cancel", { exact: true }).click();
      await page.getByRole("link", { name: "Settings" }).click();
      await page.locator("summary").first().waitFor();
      await page.getByRole("link", { name: "Sources", exact: true }).click();
      await page.locator("summary").first().click();
      await page.getByPlaceholder("App API ID").waitFor();
      assert(
        await page
          .getByRole("button", { name: "Connect Google Photos" })
          .isDisabled(),
      );
      assert(await page.locator("input[multiple]").isDisabled());
      assert.equal(
        await page
          .getByRole("link", { name: /Open iCloud Photos/ })
          .getAttribute("href"),
        "https://www.icloud.com/photos/",
      );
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
      await page.getByText("Confirm backup").click();
      await page.getByText(/Saved. Download/).waitFor();
    }
    await page.reload();
    const download = page.waitForEvent("download");
    await page
      .locator("article")
      .filter({ hasText: /^icon.svg/ })
      .first()
      .getByRole("button")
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
