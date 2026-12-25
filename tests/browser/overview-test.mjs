import { fixture } from "./telegram-fixture.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  const rows = new Map();
  await fixture(page, rows, new Map());
  await page.goto("http://localhost:3000/#Overview");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.locator(".ovHero").waitFor();
  for (const width of [320, 385, 950, 1350]) {
    await page.setViewportSize({ width, height: 850 });
    await page.waitForTimeout(650);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Overflow " + width,
    );
  }
  await page.locator(".metrics button").nth(2).click();
  await page.getByRole("dialog", { name: "Logical size" }).waitFor();
  await page.keyboard.press("Escape");
  const pick = page.waitForEvent("filechooser");
  await click("Upload files");
  await (await pick).setFiles([]);
  await click("New folder");
  await page.getByLabel("Folder name").fill("Field notes");
  const folder = page.waitForEvent("filechooser");
  await click("Choose files");
  page.once("dialog", (d) => d.accept());
  await (await folder).setFiles("public/icon.svg");
  await page.waitForURL("**/#Transfers");
  await page
    .getByText(/Complete/)
    .first()
    .waitFor();
  assert.equal([...rows.values()][0].path, "Field notes/icon.svg");
  await page.keyboard.press("Control+k");
  await page.getByLabel("Search backups").fill("Field notes");
  await page.locator("dialog .ovFile").waitFor();
  await click("Close");
  await click("Recent backup activity");
  await page.locator("dialog .ovFile").waitFor();
  await page.keyboard.press("Escape");
  await click("VaultWoven home");
  await page.locator(".metrics button").first().click();
  await page.waitForURL("**/#Library");
  await page.getByRole("link", { name: "Favorites" }).click();
  await page.getByRole("heading", { name: "Favorites" }).waitFor();
  for (const src of ["Telegram", "Google Photos", "Apple Photos"]) {
    await click("VaultWoven home");
    await page.locator(".ovImports button").filter({ hasText: src }).click();
    await page.waitForURL("**/#Settings");
  }
  console.log(
    "Overview layout, folder upload, search, activity, favorites and provider navigation passed",
  );
} finally {
  await browser.close();
}
