import { fixture } from "./telegram-fixture.mjs";
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const file = await readFile("public/icon-192.png");
const rows = new Map(),
  data = new Map();
for (const id of ["retry", "manual", "thumb", "broken"]) {
  rows.set(id, {
    id,
    name: id + ".png",
    mime: "image/png",
    sha: createHash("sha256").update(file).digest("hex"),
    size: file.length,
  });
  data.set(id, file);
}
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1350, height: 1050 },
  });
  page.setDefaultTimeout(15000);
  await fixture(page, rows, data);
  await page.addInitScript(() => {
    const tg = window.testChannel;
    const history = tg.iterHistory,
      download = tg.downloadAsBuffer;
    window.calls = {};
    tg.iterHistory = async function* (id) {
      for await (const m of history(id)) {
        const key = m.media?.fileId;
        if (["thumb", "broken"].includes(key))
          m.media.thumbnails = [
            { fileId: key + "-small", width: 192, height: 192 },
          ];
        yield m;
      }
    };
    tg.downloadAsBuffer = async (m) => {
      const id = m.fileId;
      const n = (window.calls[id] = (window.calls[id] || 0) + 1);
      if (id === "retry" && n === 1) throw Error("Network timeout");
      if (id === "manual" && n === 1) throw Error("missing");
      if (id === "broken-small") return new Uint8Array([0]);
      if (id === "thumb-small") return download({ fileId: "thumb" });
      return download(m);
    };
  });
  await page.goto("http://localhost:3000/#Library");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Retry preview manual.png").click();
  const loaded = () =>
    page.waitForFunction(() => {
      const imgs = [...document.querySelectorAll(".picture img")];
      return (
        imgs.length === 4 && imgs.every((i) => i.complete && i.naturalWidth > 0)
      );
    });
  await loaded();
  const calls = () => page.evaluate(() => window.calls);
  assert.deepEqual(await calls(), {
    retry: 2,
    manual: 2,
    "thumb-small": 1,
    "broken-small": 1,
    broken: 1,
  });
  await page.locator("nav a[href='#Photos']").click();
  await page.locator(".galleryHead h1").getByText("Photos").waitFor();
  await loaded();
  assert.deepEqual(await calls(), {
    retry: 2,
    manual: 2,
    "thumb-small": 1,
    "broken-small": 1,
    broken: 1,
  });
  await button("View thumb.png").click();
  await page.waitForFunction(() => window.calls.thumb === 1);
  const dialog = page.locator("dialog.viewer[open]");
  const names = await page
    .locator(".picture img")
    .evaluateAll((imgs) => imgs.map((img) => img.alt));
  const start = names.indexOf("thumb.png");
  const direction = start === 0 ? 1 : -1;
  const check = async (i) => {
    await dialog.getByText(names[i], { exact: true }).waitFor();
    await page.waitForFunction(
      () => document.querySelector("dialog.viewer[open] img")?.naturalWidth > 0,
    );
  };
  await dialog
    .getByRole("button", {
      name: direction === 1 ? "Next" : "Previous",
      exact: true,
    })
    .click();
  await check(start + direction);
  await page.keyboard.press(direction === 1 ? "ArrowLeft" : "ArrowRight");
  await check(start);
  await dialog.evaluate((el, dir) => {
    const touch = (type, x) => {
      const pt = new Touch({
        identifier: 1,
        target: el,
        clientX: x,
        clientY: 110,
      });
      el.dispatchEvent(
        new TouchEvent(type, {
          touches: type === "touchstart" ? [pt] : [],
          changedTouches: [pt],
          bubbles: true,
        }),
      );
    };
    touch("touchstart", 150);
    touch("touchend", 150 - 100 * dir);
  }, direction);
  await check(start + direction);
  await button("Close").click();
  console.log(
    "Preview retry, damaged thumbnail fallback, cache reuse and on-demand original passed",
  );
} finally {
  await browser.close();
}
