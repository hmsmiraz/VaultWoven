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
  const range = page.getByLabel("Recent photo period");
  await range.selectOption("7");
  assert.equal(await range.inputValue(), "7");
  assert.equal(
    await range.evaluate((el) => getComputedStyle(el).borderRadius),
    "11px",
  );
  await range.selectOption("30");
  await page.locator(".metrics button").first().click();
  await page.waitForURL("**/#Library");
  await page.evaluate(() => {
    const channel = window.testChannel;
    const history = channel.iterHistory;
    channel.iterHistory = async function* (...args) {
      await window.scanGate;
      if (window.simulateFailure) throw Error("offline");
      yield* history.apply(channel, args);
    };
    window.simulateFailure = true;
  });
  const holdScan = () =>
    page.evaluate(() => {
      window.scanGate = new Promise((resolve) => {
        window.releaseScan = resolve;
      });
    });
  await holdScan();
  await click("Rescan storage");
  const loader = page.locator(".vwLoading");
  await loader.waitFor();
  assert(
    await loader.evaluate((el) => {
      const box = el.querySelector("img").getBoundingClientRect();
      return (
        Math.abs(box.left + box.width / 2 - innerWidth / 2) < 2 &&
        Math.abs(box.top + box.height / 2 - innerHeight / 2) < 2
      );
    }),
  );
  assert(
    await loader.evaluate((el) =>
      getComputedStyle(el).backdropFilter.includes("blur"),
    ),
  );
  await page.evaluate(() => window.releaseScan());
  await loader.waitFor({ state: "hidden" });
  const alert = page
    .locator(".vwToast")
    .filter({ hasText: "Library unavailable" });
  await alert.waitFor();
  const pos = await alert.boundingBox();
  assert(pos.x > 850 && pos.y > 650);
  assert.equal(await page.getByText("Library updated.").count(), 0);
  await page.evaluate(() => (window.simulateFailure = false));
  await holdScan();
  await click("Rescan storage");
  await loader.waitFor();
  assert.equal(await alert.count(), 0);
  await page.evaluate(() => window.releaseScan());
  await page.getByText("Library updated.").waitFor();
  await page
    .locator(".vwToast")
    .filter({ hasText: "Library updated." })
    .getByRole("button")
    .click();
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
