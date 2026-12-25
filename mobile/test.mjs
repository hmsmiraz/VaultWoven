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
      save: async (opts) => {
        window.saved = opts.name;
      },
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
  async function visit(name) {
    await button("Open menu").click();
    await page.getByRole("link", { name, exact: true }).click();
    await page.locator("#mainMenu").waitFor({ state: "hidden" });
  }
  await button("Switch to light mode").click();
  await button("Switch to dark mode").click();
  const systemBack = () =>
    page.evaluate(() =>
      window.dispatchEvent(new Event("vaultwoven:back", { cancelable: true })),
    );
  await page.locator(".overview").waitFor();
  assert.equal(await systemBack(), true);
  await button("Open menu").click();
  await page
    .locator("#mainMenu")
    .evaluate(async (el) =>
      Promise.all(el.getAnimations().map((a) => a.finished)),
    );
  assert(
    await button("Close menu").evaluate((el) => {
      const style = getComputedStyle(el);
      return (
        style.outlineStyle === "none" &&
        style.borderTopWidth === "0px" &&
        Math.abs(
          el.parentElement.getBoundingClientRect().right -
            el.getBoundingClientRect().right,
        ) < 2
      );
    }),
  );
  assert.equal(await systemBack(), false);
  await page.locator("#mainMenu").waitFor({ state: "hidden" });
  await visit("Settings");
  const main = page.locator("main");
  await button("Gallery permissions").scrollIntoViewIfNeeded();
  const scroll = await main.evaluate((el) => el.scrollTop);
  await button("Gallery permissions").click();
  await button("Choose photos and videos").waitFor();
  assert.equal(await systemBack(), false);
  await button("Gallery permissions").waitFor();
  assert.equal(await main.evaluate((el) => el.scrollTop), scroll);
  assert.equal(await button("Back").count(), 0);
  assert.equal(await systemBack(), false);
  await page.locator(".overview").waitFor();
  assert.equal(await systemBack(), true);
  await visit("Backup");
  assert(await button("Enable automatic backup").isDisabled());
  await button("Choose photos and videos").click();
  const allAlbums = page.getByRole("checkbox", {
    name: /All accessible albums/,
  });
  await allAlbums.check();
  await page.getByRole("switch", { name: "Wi-Fi only" }).waitFor();
  await allAlbums.focus();
  assert(
    await allAlbums.evaluate((input) => {
      const row = input.closest("label");
      const next = row.nextElementSibling;
      return (
        getComputedStyle(row).outlineStyle === "none" &&
        getComputedStyle(input).outlineStyle === "none" &&
        row.getBoundingClientRect().bottom < next.getBoundingClientRect().top &&
        row.scrollWidth <= row.clientWidth
      );
    }),
  );
  await page.getByRole("checkbox", { name: /Camera/ }).check();
  assert.equal(await allAlbums.isChecked(), false);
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
  await visit("Settings");
  const wifi = page.getByRole("switch", { name: "Wi-Fi only" });
  await wifi.uncheck();
  await page.waitForFunction(
    async () => (await window.testPhone.status()).wifi === false,
  );
  const toast = page
    .locator(".vwToast")
    .filter({ hasText: "Mobile data allowed" });
  await toast.waitFor();
  assert(
    await toast.evaluate(
      (el) =>
        el.getBoundingClientRect().bottom <
        document.querySelector(".support").getBoundingClientRect().top,
    ),
  );
  await toast.getByRole("button").click();
  await toast.waitFor({ state: "hidden" });
  await wifi.check();
  await page.waitForFunction(
    async () => (await window.testPhone.status()).wifi === true,
  );
  await visit("Backup");
  await button("Pause").click();
  await button("Enable automatic backup").waitFor();
  await visit("Settings");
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
      await visit("Settings");
      await page.evaluate(() => {
        const list = window.channel.list;
        window.channel.list = async () => {
          if (!window.recovered) throw Error("unsafe");
          return list();
        };
      });
      await page.getByRole("switch", { name: "Wi-Fi only" }).uncheck();
      await visit("Backup");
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
    await visit("Settings");
  }
  assert.equal(
    await page.evaluate(async () => (await window.channel.list()).length),
    4,
  );
  for (const width of [320, 360, 412, 800]) {
    await page.setViewportSize({ width, height: 760 });
    for (const tab of [
      "Photos",
      "Library",
      "Settings",
      "Backup",
      "Trash",
      "Overview",
    ]) {
      await visit(tab);
      await page.getByRole("heading", { name: tab, exact: true }).waitFor();
      assert(
        await page.evaluate((settings) => {
          const logo = document.querySelector(".homeLogo"),
            rect = logo.getBoundingClientRect();
          const footer = document.querySelector(".support");
          return (
            !logo.innerText.trim() &&
            Math.abs(rect.x + rect.width / 2 - innerWidth / 2) < 1 &&
            !document.querySelector("#mainMenu").open &&
            (settings
              ? footer &&
                footer.getBoundingClientRect().bottom === innerHeight &&
                document.querySelector("main").getBoundingClientRect().bottom <=
                  footer.getBoundingClientRect().top &&
                [...footer.querySelectorAll("a")].every(
                  (a) => getComputedStyle(a).textDecorationLine === "none",
                )
              : !footer)
          );
        }, tab === "Settings"),
        "Centered home, closed menu and Settings footer at " + width,
      );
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
          const main = document.querySelector("main");
          return (
            document.querySelectorAll("nav a").length === 7 &&
            main.scrollWidth <= main.clientWidth &&
            document.documentElement.scrollWidth <= innerWidth
          );
        }),
        tab + " overflow at " + width,
      );
    }
  }
  await button("VaultWoven home").click();
  assert.equal(await page.locator(".support a").count(), 0);
  await visit("Settings");
  assert.equal(await page.locator(".support a").count(), 3);
  await visit("Photos");
  assert.equal(await page.locator(".support").count(), 0);
  const chooser = page.waitForEvent("filechooser");
  await button("Add photos").click();
  await (await chooser).setFiles([]);
  await button("Filters").click();
  assert.equal(await systemBack(), false);
  await page
    .locator('.galleryTools [aria-label="Filters"][aria-expanded="false"]')
    .waitFor();
  await button("Select").click();
  assert.equal(await button("Back").count(), 0);
  assert.equal(await systemBack(), false);
  await button("Select").waitFor();
  await button("List view").click();
  await page.locator(".gallery.rows").waitFor();
  await button("Grid view").click();
  await button("Filters").click();
  await page.getByLabel("Type", { exact: true }).selectOption("Videos");
  await page.getByText("No matching files.").waitFor();
  await button("Clear filters").click();
  await button("Done").click();
  await button("More actions").click();
  await button("Export filtered ZIP").click();
  await page.waitForFunction(() => window.saved === "VaultWoven.zip");
  await page.getByText(/files verified and exported/).waitFor();
  await button("Show versions").click();
  await button("Show latest").click();
  await button("More actions").click();
  await button("Select").click();
  await button("Select page").click();
  await button("Delete selected photos (4)").waitFor();
  await button("Deselect all").click();
  await page.getByLabel("Select one.jpg").check();
  page.once("dialog", (d) => d.dismiss());
  await button("Delete selected photos (1)").click();
  assert.equal(
    await page.evaluate(async () => (await window.channel.list()).length),
    4,
  );
  await visit("Library");
  await page.getByLabel("Search files").fill("two.jpg");
  await button("Select").click();
  await button("Select page").click();
  page.once("dialog", (d) => d.accept());
  await button("Delete selected files (1)").click();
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
