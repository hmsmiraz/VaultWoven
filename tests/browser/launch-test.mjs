import { openMenu } from "./menu.mjs";
import { fixture } from "./telegram-fixture.mjs";
import { chromium } from "playwright-core";
import { createHash, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const base = process.env.TEST_URL || "http://localhost:3000";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(12000);
  const failures = [],
    errors = [];
  page.on("pageerror", (e) => errors.push(e.name));
  page.on("console", (m) => {
    if (
      m.text().includes("same key") ||
      /hydration failed|tree hydrated/i.test(m.text())
    )
      errors.push("render");
  });
  const id = randomUUID(),
    file = Buffer.from("hello"),
    name = "স্মৃতি ২০২৬.txt";

  const row = {
    id,
    name,
    size: file.length,
    mime: "text/plain",
    sha: createHash("sha256").update(file).digest("hex"),
  };
  const rows = new Map([[id, row]]);
  await fixture(page, rows, new Map([[id, file]]));
  await page.addInitScript(() => {
    Object.defineProperty(window, "showDirectoryPicker", {
      value: undefined,
      configurable: true,
    });
    delete window.showDirectoryPicker;
  });
  async function scan(label) {
    if (!(await page.evaluate(() => !!window.axe)))
      await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
    const result = await page.evaluate(async () =>
      (
        await window.axe.run(document, {
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
          },
        })
      ).violations.map((v) => [
        v.id,
        v.nodes
          .slice(0, 3)
          .map((n) => [n.target, n.failureSummary.slice(0, 220)]),
      ]),
    );
    if (result.length) {
      console.log(label, JSON.stringify(result));
      failures.push(label);
    }
  }
  await page.goto(base + "/#Library");
  await page.getByText(name, { exact: true }).first().waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await scan("Library");
  // A previous tab closed after writing remote data but before recording completion.
  await page.evaluate(async (row) => {
    const db = await new Promise((resolve) => {
      const request = indexedDB.open("vw-ordinary-2");
      request.onsuccess = () => resolve(request.result);
    });
    const tx = db.transaction(["files", "queue"], "readwrite");
    const key = "tg:-123/" + row.id;
    const original = new File(["hello"], row.name, {
      type: row.mime,
      lastModified: 1000000000000,
    });
    tx.objectStore("files").put(original, key);
    tx.objectStore("queue").put(
      {
        id: row.id,
        path: row.name,
        size: row.size,
        sha: row.sha,
        modified: original.lastModified,
        created: Date.now(),
        state: "Verifying",
        done: row.size,
        origin: "Test",
      },
      key,
    );
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = reject;
    });
    db.close();
  }, row);
  await page.reload();
  await openMenu(page);
  await page.getByRole("link", { name: "Transfers", exact: true }).click();
  await page
    .getByText(/Complete/)
    .first()
    .waitFor();
  assert.equal(rows.size, 1);
  await openMenu(page);
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await page.getByRole("button", { name: "Details", exact: true }).click();
  await page.getByRole("dialog").waitFor();
  await scan("Details");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await openMenu(page);
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Transfers", exact: true })
    .click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add folder" }).click();
  assert((await chooser).isMultiple());
  await page.evaluate(() => {
    const e = new Event("beforeinstallprompt", { cancelable: true });
    e.prompt = () => (window.installClicked = true);
    window.dispatchEvent(e);
  });
  await page.getByText("Install", { exact: true }).click();
  if (["localhost", "127.0.0.1", "[::1]"].includes(new URL(base).hostname)) {
    assert.equal(
      await page
        .getByRole("link", { name: "Open the live app" })
        .getAttribute("href"),
      "https://vaultwoven.vercel.app/",
    );
    assert(!(await page.evaluate(() => window.installClicked)));
    await page.getByRole("button", { name: "Install local copy" }).click();
  }
  assert(await page.evaluate(() => window.installClicked));

  for (const [width, height] of [
    [360, 800],
    [1280, 900],
  ]) {
    await page.setViewportSize({ width, height });

    const sidebar = page.locator(".docked");
    await page.getByRole("button", { name: "Hide menu" }).click();
    await sidebar.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Open menu" }).click();
    await sidebar.waitFor();
    for (const label of [
      "Library",
      "Photos",
      "Transfers",
      "Settings",

      "Trash",
      "Overview",
    ]) {
      await openMenu(page);
      await page
        .getByRole("navigation")
        .getByRole("link", { name: label, exact: true })
        .click();
      await page.waitForTimeout(150);
      assert(await page.locator(".docked").isVisible());
      assert.equal(
        await page.locator(".support a").count(),
        label === "Settings" ? 3 : 0,
      );
      assert.equal(
        await page.locator(".connections:visible").count(),
        label === "Settings" ? 1 : 0,
      );
      if (label === "Settings") {
        await page.getByRole("button", { name: "Upload preferences" }).click();
        assert(
          await page
            .locator("#backup-options")
            .evaluate((el) => document.activeElement === el),
        );
        assert.equal(
          await page.locator(".maintenance select.vwSelect").count(),
          2,
        );
      }
      if (label === "Transfers" || label === "Settings") {
        const jobs = page.getByRole("combobox", { name: "Parallel jobs" });
        assert.equal(
          await jobs.evaluate((el) => getComputedStyle(el).borderRadius),
          "11px",
        );
        for (const value of ["3", "2", "1"]) {
          await jobs.selectOption(value);
          assert.equal(await jobs.inputValue(), value);
          assert.equal(
            await page.evaluate(() => localStorage.getItem("vw-workers")),
            value,
          );
        }
      }
      if (label === "Overview") {
        assert.equal(await page.locator(".metrics > div").count(), 4);
        await page
          .getByText("No photos uploaded in the last 3 days.")
          .waitFor();
      }
      assert.equal(
        await page.locator("#many").count(),
        ["Settings", "Transfers"].includes(label) ? 1 : 0,
      );
      if (label === "Library")
        await page.getByRole("button", { name: "Filters" }).click();
      if (label === "Library")
        await page
          .getByLabel("Group by", { exact: true })
          .selectOption("Folder");
      if (label === "Photos")
        assert.equal(await page.locator(".gallery h3").count(), 0);
      if (label !== "Settings")
        assert.equal(await page.locator(".maintenance .due").count(), 0);
      const fits = await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      );
      if (!fits) {
        console.log("overflow", width, label);
        failures.push(label);
      }
      if (width === 1280) await scan(label);
    }
  }
  await openMenu(page);
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Library" })
    .click();
  await openMenu(page);
  await page.locator('nav a[href="#Settings"]').click();
  await page.locator(".maintenance .due").waitFor();
  await page.locator(".drop").evaluate((el) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(["test"], "staged.txt"));
    el.dispatchEvent(
      new DragEvent("drop", { dataTransfer, bubbles: true, cancelable: true }),
    );
  });
  await page.getByRole("button", { name: "Continue to Transfers" }).click();
  await page.getByRole("button", { name: "Upload", exact: true }).waitFor();
  assert.match(await page.locator(".file-drop li").innerText(), /staged.txt/);
  assert.equal(rows.size, 1);
  await page.getByRole("button", { name: "Clear selection" }).click();
  await openMenu(page);
  await page.locator('nav a[href="#Library"]').click();
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await scan("dark Library");
  for (const path of ["/help", "/privacy", "/status"]) {
    await page.goto(base + path);
    await page.waitForTimeout(350);
    await scan(path);
  }
  const urls = await page.evaluate(async () => {
    const urls = [];
    for (const k of await caches.keys())
      for (const r of await (await caches.open(k)).keys())
        urls.push(new URL(r.url).pathname);
    return urls;
  });
  assert(urls.includes("/offline.html"));
  assert(
    urls.every((path) =>
      /^\/(offline\.html|icon\.svg|icon-192\.png|icon-512\.png|apple-touch-icon\.png|apple-photos\.png|google-photos\.png|telegram\.svg)$/.test(
        path,
      ),
    ),
  );
  await page.context().setOffline(true);
  await page.goto(base + "/#Overview");
  await page.getByText("VaultWoven is offline").waitFor();
  assert.deepEqual(errors, []);
  assert.deepEqual(failures, []);
  console.log(
    "Responsive navigation, Bengali filename, keyboard drawer, folder fallback, install event, offline cache and accessibility passed",
  );
} finally {
  await browser.close();
}
