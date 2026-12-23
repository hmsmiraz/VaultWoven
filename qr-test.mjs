import fs from "node:fs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
// Intercept the dev bundle only in a clean browser context. No real credentials.
for (const channel of ["chrome", "msedge"]) {
  const browser = await chromium.launch({ channel });
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(9000);
    await p.routeWebSocket(/^wss:/, (ws) => ws.close());
    await p.route("**/_next/static/**/*.js*", async (route) => {
      const response = await route.fetch();
      let body = await response.text();
      if (
        body.includes("function connect()") &&
        body.includes("vaultwoven-tg")
      ) {
        body = body.replace(
          "function connect() {",
          "function connect() {const obj=realConnect();obj._client.call=window.rpc;return Object.assign(obj,window.fake)} function realConnect() {",
        );
      }
      await route.fulfill({ response, body });
    });
    await p.route("http://127.0.0.1:8100/files**", (route) => {
      const headers = {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "X-Vault",
      };
      if (route.request().method() === "OPTIONS")
        return route.fulfill({ headers, status: 204 });
      assert.equal(route.request().method(), "GET");
      if (route.request().url().endsWith("/files/local"))
        return route.fulfill({ headers, body: "abc" });
      return route.fulfill({
        headers,
        json: [
          {
            id: "local",
            name: "local.png",
            size: 3,
            mime: "image/png",
            sha: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
          },
        ],
      });
    });
    await p.route("https://accounts.google.com/gsi/client", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: "window.gisLoaded=true",
      }),
    );
    let expired = false;
    const googleHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Authorization",
      "Access-Control-Allow-Methods": "GET, POST, DELETE",
    };
    await p.route(
      /^https:\/\/(photospicker\.googleapis\.com|lh3\.googleusercontent\.com)\//,
      (route) => {
        const r = route.request(),
          url = r.url();
        if (r.method() === "OPTIONS")
          return route.fulfill({ headers: googleHeaders, status: 204 });
        if (expired)
          return route.fulfill({ status: 401, headers: googleHeaders });
        if (url.endsWith("=dv") || url.endsWith("=d"))
          return route.fulfill({
            headers: googleHeaders,
            body: url.endsWith("=dv")
              ? "video"
              : fs.readFileSync("public/google-photos.png"),
          });
        const json = url.includes("mediaItems?")
          ? {
              mediaItems: ["image/jpeg", "video/mp4"].map((mimeType, i) => ({
                mediaFile: {
                  mimeType,
                  filename: i ? "clip.mp4" : "pick.jpg",
                  baseUrl: "https://lh3.googleusercontent.com/demo",
                },
              })),
            }
          : {
              id: "session",
              pickerUri: "https://photos.google.com/test",
              mediaItemsSet: r.method() === "GET",
              pollingConfig: { pollInterval: "1s" },
            };
        return route.fulfill({ headers: googleHeaders, json });
      },
    );
    await p.addInitScript(() => {
      window.open = () => null;
      window.google = {
        accounts: {
          oauth2: {
            initTokenClient: (opts) => ({
              requestAccessToken: () => {
                if (
                  !opts.client_id ||
                  opts.prompt !== "select_account" ||
                  !opts.scope.endsWith("/photospicker.mediaitems.readonly")
                )
                  throw Error();
                if (window.cancelGoogle)
                  opts.error_callback({ type: "popup_closed" });
                else
                  opts.callback({
                    scope: opts.scope,
                    access_token: "test",
                    expires_in: 3600,
                  });
              },
            }),
          },
        },
      };
      sessionStorage.vwId = "1";
      sessionStorage.vwHash = "0".repeat(32);
      const channel = {
        id: -1000000000123,
        title: "VaultWoven • Private photos",
        bio: "VaultWoven / v1 / owner 77",
        type: "chat",
        chatType: "channel",
        isCreator: true,
        membersCount: 1,
      };
      window.rpc = async () => ({
        _: "auth.loginToken",
        token: new Uint8Array(32).fill(255),
        expires: Date.now() / 1000 + 30,
      });
      window.fake = {
        getMe: async () => {
          if (!sessionStorage.signed) throw Error("AUTH_KEY_UNREGISTERED");
          return { id: 77 };
        },
        iterDialogs: async function* () {
          yield { peer: channel };
        },
        getFullChat: async () => ({
          ...channel,
          membersCount: window.shared ? 2 : 1,
        }),
        iterHistory: async function* () {
          if (window.oldFile) {
            yield window.sent[52];
            if (window.sent[54]) yield window.sent[54];
            return;
          }
          if (window.sent) {
            for (const row of Object.values(window.sent).reverse()) yield row;
          } else if (sessionStorage.sent) yield JSON.parse(sessionStorage.sent);
        },
        getMessages: async (id, ids) =>
          [ids].flat().map((n) => window.sent?.[n]),
        downloadAsBuffer: async (m) =>
          new Uint8Array(await window.payload[m.fileId].arrayBuffer()),
        deleteMessagesById: async (id, ids) => {
          if (id !== channel.id) throw Error();
          window.deleted = ids;
          for (const id of ids) delete window.sent[id];
        },
        sendMedia: async (id, m) => {
          if (
            id !== channel.id ||
            !["document", "photo"].includes(m.type) ||
            !m.file.size
          )
            throw Error("wrong target");
          if (window.delay)
            await new Promise((resolve) => setTimeout(resolve, 600));
          if (window.once) {
            window.once = false;
            throw Error("interrupted");
          }
          if (m.file.name === "pick.jpg") window.thumb = m.thumb?.type;
          if (m.type === "photo") window.extra = true;
          const message = {
            id:
              m.type === "photo"
                ? 54
                : m.file.name === "pick.jpg"
                  ? 52
                  : m.file.name === "clip.mp4"
                    ? 53
                    : 51,
            chat: channel,
            text: m.caption.text ?? m.caption,
            sender: { id },
            media: { fileId: "test", type: m.type },
          };
          if (
            message.id === 51 &&
            !["icon.svg", "local.png"].includes(m.file.name)
          )
            message.id = 60 + Object.keys(window.sent || {}).length;
          window.payload ??= {};
          message.media.fileId = message.id;
          window.payload[message.id] = m.file;
          window.sent ??= {};
          window.sent[message.id] = message;
          sessionStorage.sent = JSON.stringify(message);
          return message;
        },
      };
    });
    await p.goto("http://localhost:3000/#Sources");
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    await click("Connect Telegram");
    await click("Use QR code");
    await p.locator("img[alt='Telegram login QR']").waitFor();
    await click("Cancel");
    await p.evaluate(() => (sessionStorage.signed = "yes"));
    await p.reload();
    await p.getByRole("button", { name: "Connect Google Photos" }).waitFor();
    await p.evaluate(() => (window.cancelGoogle = true));
    await click("Connect Google Photos");
    await p.getByText(/Google authorization cancelled/).waitFor();
    await p.evaluate(() => (window.cancelGoogle = false));
    expired = true;
    await click("Connect Google Photos");
    await p.getByText(/Google access expired/).waitFor();
    expired = false;
    await click("Connect Google Photos");
    await p.getByText(/2 queued/).waitFor();
    await click("Connect Telegram");
    await click("Find or create private channel");

    await click("Upload queue to Telegram");
    await p.getByText(/2 uploaded/).waitFor();
    await p.getByRole("link", { name: "Photos", exact: true }).click();
    await p.locator(".picture img").first().waitFor();
    assert.equal(
      await p.getByRole("button", { name: "Delete", exact: true }).count(),
      1,
    );
    assert.equal(await p.evaluate(() => window.thumb), "image/jpeg");
    assert.equal(await p.evaluate(() => window.extra), undefined);
    await click("View pick.jpg");
    await click("Close");
    await p.evaluate(() => {
      window.oldFile = true;
      window.sent[54] = {
        ...window.sent[52],
        id: 54,
        text: "VaultWoven · Photo #52 · pick.jpg",
        media: { type: "photo" },
      };
    });
    await p.getByRole("link", { name: "Connections", exact: true }).click();
    await click("Reconnect");
    await p.getByRole("link", { name: "Photos", exact: true }).click();
    p.once("dialog", (d) => d.accept());
    await click("Remove extra preview");
    await p.getByText(/Extra preview removed/).waitFor();
    assert.deepEqual(await p.evaluate(() => window.deleted), [54]);
    await p.evaluate(() => {
      window.deleted = undefined;
      delete window.sent[54];
    });
    await p.getByRole("checkbox", { name: "Select pick.jpg" }).check();
    p.once("dialog", (d) => d.dismiss());
    await click("Delete selected photos (1)");
    assert.equal(await p.evaluate(() => window.deleted), undefined);
    p.once("dialog", (d) => d.accept());
    await click("Delete selected photos (1)");
    await p.getByText(/Deleted 1 photo/).waitFor();
    assert.deepEqual(await p.evaluate(() => window.deleted), [52]);
    assert.equal(await p.evaluate(() => window.sent[53].id), 53);
    console.log(
      channel,
      "Google popup, cancellation, expiration, batch transfer and deletion passed",
    );
    await p.evaluate(() => (window.oldFile = false));
    await p.getByRole("link", { name: "Connections" }).click();
    const { ZipWriter, Uint8ArrayWriter, TextReader } =
      await import("@zip.js/zip.js");
    const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false });
    for (const [name, data] of [
      ["iCloud/one.heic", "one"],
      ["iCloud/two.mov", "two"],
      ["iCloud/copy.heic", "one"],
      ["iCloud/info.csv", "metadata"],
    ])
      await zip.add(name, new TextReader(data));
    await p.locator("input[multiple]").setInputFiles({
      name: "export.zip",
      mimeType: "application/zip",
      buffer: Buffer.from(await zip.close()),
    });
    await p.getByText(/4 queued/).waitFor();
    await p.evaluate(() => (window.delay = true));
    await click("Upload queue to Telegram");
    await click("Pause");
    await p.getByText(/Paused. Keep/).waitFor();
    await p.evaluate(() => {
      window.delay = false;
      window.once = true;
    });
    await click("Resume");
    await click("Retry");
    await p.getByText(/3 uploaded · 1 duplicates/).waitFor();
    console.log(
      channel,
      "ZIP extraction, duplicate detection, pause, resume and retry passed",
    );
    await p.getByRole("link", { name: "Library", exact: true }).click();
    await p.reload();
    await p.getByText("TELEGRAM CLOUD", { exact: false }).waitFor();
    const choose = () =>
      p
        .locator("input[type=file]:not([multiple])")
        .setInputFiles("public/icon.svg");
    await choose();
    await click("Send to Telegram");
    await p.getByText(/Telegram confirmed message #51/).waitFor();
    await p.reload();
    await p.locator("article").filter({ hasText: "icon.svg" }).waitFor();
    await click("Switch to local storage");
    await click("Copy to Telegram");
    await p.getByText(/Telegram confirmed message #51/).waitFor();
    await p.locator("article").filter({ hasText: "local.png" }).waitFor();
    await p.evaluate(() => (window.shared = true));
    await choose();
    await click("Send to Telegram");
    await p.getByText(/Transfer interrupted/).waitFor();
    console.log(
      channel,
      "QR, private upload, reload, copy and shared-channel rejection passed",
    );
  } finally {
    await browser.close();
  }
}
