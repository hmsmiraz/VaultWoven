// Browser-level test of the Android UI and upload adapter. All fixtures stay in memory.
import { build } from "esbuild";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const platform = process.argv[2] === "ios" ? "ios" : "android";
const bundle = await build({
  entryPoints: ["main.tsx"],
  outdir: "virtual",
  write: false,
  platform: "browser",
  bundle: true,
  define: {
    "process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID": '""',
    "process.env.NEXT_PUBLIC_GOOGLE_PICKER_APPROVED": '"false"',
  },
  jsx: "automatic",
  plugins: [
    {
      name: "fixtures",
      setup(b) {
        b.onResolve(
          { filter: /^(\.\.?\/(app\/)?telegram|@capacitor\/core)$/ },
          ({ path }) => ({ path, namespace: "fake" }),
        );
        b.onLoad({ filter: /.*/, namespace: "fake" }, ({ path }) => ({
          contents: path.startsWith("@")
            ? `export const Capacitor={getPlatform:()=>"${platform}"};export const registerPlugin=()=>window.testPhone`
            : 'export function connect(){return {getMe:async()=>({displayName:"Device test"})}};export async function library(){return window.channel}',
        }));
      },
    },
  ],
});
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  page.on("pageerror", (e) => console.error(e.message));
  page.setDefaultTimeout(8000);
  await page.route("**/*", (r) =>
    r.fulfill({ contentType: "text/html", body: '<div id="root"></div>' }),
  );
  await page.goto("https://localhost/");
  await page.evaluate(() => {
    localStorage.telegramPreferred = "yes";
    const state = {
      online: true,
      onWifi: false,
      access: "None",
      notifications: false,
    };
    const items = new Map();
    window.channel = {
      key: "tg:-7",
      deletePhotos: async (rows) => {
        for (const row of rows) items.delete(row.id);
      },
      accountName: "Device test",
      list: async () => Array.from(items.values(), (x) => x.row),
      save: async (file, row) => {
        row.remote = items.size + 1;
        items.set(row.id, { row: { ...row }, file });
      },
      read: async (row) => items.get(row.id).file,
    };
    window.testPhone = {
      next: async () => {
        window.checks = (window.checks || 0) + 1;
        return {};
      },
      appearance: async () => {},
      status: async () => ({ ...state }),
      access: async () => {
        state.access = "All";
        return state;
      },
      albums: async () => ({
        rows: [{ id: "camera", title: "Camera", count: 3 }],
      }),
      configure: async (opts) =>
        Object.assign(state, opts, { status: "Scheduled" }),
      pause: async () =>
        Object.assign(state, { enabled: false, status: "Paused" }),
      read: async ({ length }) => ({ data: btoa("a".repeat(length)) }),
    };
  });
  for (const file of bundle.outputFiles)
    if (file.path.endsWith(".css"))
      await page.addStyleTag({ content: file.text });
  for (const file of bundle.outputFiles)
    if (file.path.endsWith(".js"))
      await page.addScriptTag({ content: file.text });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Backup").click();
  assert(await button("Enable automatic backup").isDisabled());
  await button("Choose photos and videos").click();
  await page.getByRole("checkbox", { name: /Camera/ }).check();
  await button("Enable automatic backup").click();
  await button("Pause").waitFor();
  if (platform === "ios") await page.waitForFunction(() => window.checks > 0);
  assert.deepEqual(
    await page.evaluate(async () => (await window.testPhone.status()).albums),
    ["camera"],
  );
  const sample = {
    token: "test",
    key: "tg:-7",
    name: "test.png",
    album: "Camera",
    fingerprint: "one",
    size: 500000,
    modified: 3,
    mime: "image/png",
  };
  if (platform === "ios") {
    await page.evaluate((source) => {
      window.testPhone.finish = async (result) => {
        window.receipt = result;
      };
      window.testPhone.next = async () => {
        window.testPhone.next = async () => ({});
        return { source };
      };
    }, sample);
    await page.waitForFunction(() => window.receipt);
    assert.deepEqual(await page.evaluate(() => window.receipt), {
      token: "test",
      ok: true,
    });
  } else await page.evaluate((source) => window.vwStart(source), sample);
  assert.equal(await page.evaluate(() => window.vwResult), "test:ok");
  assert.equal(
    await page.evaluate(async () => (await window.channel.list()).length),
    1,
  );
  assert.equal(
    await page.evaluate(async () => (await window.channel.list())[0].origin),
    platform === "ios" ? "iOS" : "Android",
  );
  await page.evaluate(() => window.vwStart({ token: "other", key: "tg:-8" }));
  assert.equal(await page.evaluate(() => window.vwResult), "other:failed");
  await button("Settings").click();
  const wifi = page.getByRole("switch", { name: "Wi-Fi only" });
  await wifi.uncheck();
  await page.waitForFunction(
    async () => (await window.testPhone.status()).wifi === false,
  );
  await wifi.check();
  await page.waitForFunction(
    async () => (await window.testPhone.status()).wifi === true,
  );
  await button("Backup").click();
  await button("Pause").click();
  await button("Enable automatic backup").waitFor();
  await button("Settings").click();
  await page.getByText(/Save account shortcuts/).click();
  for (const email of ["personal@example.com", "work@example.com"]) {
    await page.getByLabel("Google account email").fill(email);
    await button("Save shortcut").click();
  }
  const accounts = page.getByLabel("Google account", { exact: true });
  await accounts.selectOption("personal@example.com");
  assert.match(
    await page.getByText("Open Takeout for this account").getAttribute("href"),
    /personal%40example.com/,
  );
  await page.getByText(/Save account shortcuts/).click();
  for (const [id, name] of [
    ["google-media", "one.jpg"],
    ["Apple-Photos-files", "two.jpg"],
  ]) {
    await page.locator("#" + id).setInputFiles(
      (id === "google-media" ? [name, "three.jpg"] : [name]).map((name) => ({
        name,
        mimeType: "image/jpeg",
        buffer: Buffer.from(name),
      })),
    );
    if (id === "google-media") {
      await page.getByText(/Waiting for Wi-Fi/).waitFor();
      assert.equal(
        await page.evaluate(async () => (await window.channel.list()).length),
        1,
      );
      await button("Settings").click();
      await page.evaluate(() => {
        const list = window.channel.list;
        window.channel.list = async () => {
          if (!window.recovered) throw Error("unsafe");
          return list();
        };
      });
      await page.getByRole("switch", { name: "Wi-Fi only" }).uncheck();
      await button("Backup").click();
      await button("Retry import").waitFor();
      for (const width of [320, 360, 412, 540]) {
        await page.setViewportSize({ width, height: 800 });
        const retry = await button("Retry import").boundingBox();
        const skip = await button("Skip this item").boundingBox();
        assert(skip.y >= retry.y + retry.height + 8);
      }
      await page.evaluate(() => (window.recovered = true));
      await button("Retry import").click();
    } else {
      await button("Review in Backup").click();
      await button("Upload queue to Telegram").click();
    }
    await page
      .getByText(id === "google-media" ? /2 uploaded/ : /1 uploaded/)
      .waitFor();
    await button("Settings").click();
  }
  assert.equal(
    await page.evaluate(async () => (await window.channel.list()).length),
    4,
  );
  for (const width of [320, 360, 412, 800]) {
    await page.setViewportSize({ width, height: 760 });
    for (const tab of ["Photos", "Files", "Settings", "Backup"]) {
      await button(tab).click();
      await page.getByRole("heading", { name: tab, exact: true }).waitFor();
      if (tab === "Settings")
        assert(
          await page.evaluate(() => {
            const cards = [
              ...document.querySelectorAll(
                "main .box, .phoneImports .provider",
              ),
            ];
            return (
              cards.length >= 4 &&
              cards.every((card, i) => {
                const rect = card.getBoundingClientRect();
                return (
                  rect.width === cards[0].getBoundingClientRect().width &&
                  getComputedStyle(card).borderTopWidth === "1px" &&
                  (!i ||
                    rect.top - cards[i - 1].getBoundingClientRect().bottom >=
                      11)
                );
              })
            );
          }),
          "Settings card spacing at " + width,
        );
      assert(
        await page.evaluate(() => {
          const nav = document.querySelector("nav");
          const buttons = [...nav.querySelectorAll("button")];
          const main = document.querySelector("main");
          return (
            buttons.length === 4 &&
            new Set(buttons.map((b) => b.offsetTop)).size === 1 &&
            buttons.every(
              (b) => b.offsetHeight >= 44 && b.scrollWidth <= b.clientWidth,
            ) &&
            nav.offsetHeight <= 80 &&
            main.getBoundingClientRect().bottom <=
              nav.getBoundingClientRect().top + 1 &&
            main.scrollWidth <= main.clientWidth &&
            document.documentElement.scrollWidth <= innerWidth
          );
        }),
        tab + " overflow at " + width,
      );
    }
  }
  await button("Photos").click();
  await button("Select").click();
  await button("Select all").click();
  await button("Delete (4)").waitFor();
  await button("Clear all").click();
  await button("Select one.jpg").click();
  page.once("dialog", (d) => d.dismiss());
  await button("Delete (1)").click();
  assert.equal(
    await page.evaluate(async () => (await window.channel.list()).length),
    4,
  );
  await button("Files").click();
  await page.getByLabel("Search files").fill("two.jpg");
  await button("Select").click();
  await button("Select all").click();
  page.once("dialog", (d) => d.accept());
  await button("Delete (1)").click();
  await page.getByText("Deleted 1 from Telegram.").waitFor();
  assert.equal(
    await page.evaluate(async () => (await window.channel.list()).length),
    3,
  );
  console.log(
    platform +
      " UI consent, album scope, transfer, wrong account rejection, pause and navigation passed",
  );
} finally {
  await browser.close();
}
