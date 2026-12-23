import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { ZipReader, Uint8ArrayReader, TextWriter } from "@zip.js/zip.js";
import { readFile } from "node:fs/promises";
const sha = (b) => createHash("sha256").update(b).digest("hex");
const rows = new Map(),
  data = new Map();
for (let n = 0; n < 10000; n++) {
  const id = String(n);
  rows.set(id, {
    id,
    name: "sample-" + id + ".txt",
    sha: sha(id),
    size: id.length,
    mime: "text/plain",
  });
  data.set(id, Buffer.from(id));
}
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage();
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => console.error(e.message));
  const api = async (route) => {
    const req = route.request(),
      u = new URL(req.url()),
      id = u.pathname.split("/")[2];
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "X-Vault,Content-Type",
      "Access-Control-Allow-Methods": "GET,PUT",
    };
    if (req.method() === "OPTIONS")
      return route.fulfill({ headers, status: 204 });
    if (req.method() === "PUT") {
      const content = req.postDataBuffer(),
        name = u.searchParams.get("name");
      const row = {
        id,
        sha: sha(content),
        size: content.length,
        mime: req.headers()["content-type"],
        name,
      };
      data.set(id, content);
      rows.set(id, row);
      return route.fulfill({ headers, json: { sha: row.sha } });
    }
    if (!id)
      return route.fulfill({ headers, json: [...rows.values()].reverse() });
    return route.fulfill({ headers, body: data.get(id) });
  };
  await p.route("http://127.0.0.1:8100/files**", api);
  await p.addInitScript(() => {
    window.showSaveFilePicker = undefined;
  });
  await p.goto("http://localhost:3000/#Library");
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await p.getByText(/Saved originals · 10000/).waitFor();
  assert.equal(await p.locator(".gallery article").count(), 36);
  await click("Next");
  await p.getByPlaceholder(/Search files/).fill("sample-9999.txt");
  await p.getByText(/Saved originals · 1$/).waitFor();
  const download = p.waitForEvent("download");
  await click("Export filtered ZIP");
  const zip = new ZipReader(
    new Uint8ArrayReader(await readFile(await (await download).path())),
    { useWebWorkers: false },
  );
  const [entry] = await zip.getEntries();
  assert.equal(entry.filename, "sample-9999.txt");
  assert.equal(await entry.getData(new TextWriter()), "9999");
  await zip.close();
  console.log("10,000 rows, pagination, filtered ZIP checks passed");
  await p
    .getByRole("navigation")
    .getByRole("link", { name: "Transfers", exact: true })
    .click();
  await p.locator("#many").setInputFiles([
    {
      name: "new.bin",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("backup"),
    },
    {
      name: "second.bin",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("backup"),
    },
  ]);
  await click("Upload");
  await p
    .getByRole("navigation")
    .getByRole("link", { name: "Library", exact: true })
    .click();
  await p.getByPlaceholder(/Search files/).fill(".bin");
  await p.getByText(/Saved originals · 2$/).waitFor();
  await click("Select page");
  await click("Move to trash");
  await p.getByText(/Saved originals · 0$/).waitFor();
  await p.getByRole("link", { name: "Trash" }).click();
  await p.getByText(/Trash · 2$/).waitFor();
  await click("Select page");
  await click("Restore selected");
  await p.getByText(/Trash · 0$/).waitFor();
  await p.reload();
  await p.getByRole("link", { name: "Library" }).click();
  await p.getByText(/Saved originals · 10002/).waitFor();
  console.log("Browser batch upload, trash, restore and reload passed");
  const edge = await chromium.launch({ channel: "msedge" });
  try {
    const fresh = await edge.newPage();
    fresh.setDefaultTimeout(15000);
    await fresh.route("http://127.0.0.1:8100/files**", api);
    await fresh.addInitScript(() => {
      window.showDirectoryPicker = async () => navigator.storage.getDirectory();
    });
    await fresh.goto("http://localhost:3000/#Library");
    await fresh.getByText(/Saved originals · 10002/).waitFor();
    await fresh.getByPlaceholder(/Search files/).fill(".bin");
    await fresh.getByText(/Saved originals · 2$/).waitFor();
    await fresh.getByRole("button", { name: "Restore to folder" }).click();
    await fresh.getByText(/2 files verified/).waitFor();
    const contents = await fresh.evaluate(async () => {
      const dir = await navigator.storage.getDirectory();
      return Promise.all(
        ["new.bin", "second.bin"].map(async (name) =>
          (await (await dir.getFileHandle(name)).getFile()).text(),
        ),
      );
    });
    assert.deepEqual(contents, ["backup", "backup"]);
    console.log(
      "Fresh Edge reconstructed the Chrome library and restored both exact files to a browser-private directory.",
    );
  } finally {
    await edge.close();
  }
  await p.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle("demo", { create: true });
    const file = await folder.getFileHandle("fixture.txt", { create: true });
    const out = await file.createWritable();
    await out.write("first");
    await out.close();
    window.showDirectoryPicker = async () => folder;
  });
  p.once("dialog", (d) => d.accept());
  await p
    .getByRole("navigation")
    .getByRole("link", { name: "Transfers", exact: true })
    .click();
  await click("Add folder");
  await p
    .getByRole("navigation")
    .getByRole("link", { name: "Library", exact: true })
    .click();

  await p.getByText(/Saved originals · 10003/).waitFor();
  await p.evaluate(async () => {
    const folder = await (
      await navigator.storage.getDirectory()
    ).getDirectoryHandle("demo");
    const out = await (
      await folder.getFileHandle("fixture.txt")
    ).createWritable();
    await out.write("different");
    await out.close();
  });
  await p.reload();
  await p.getByPlaceholder(/Search files/).fill("demo/fixture");
  await click("Show versions");
  await p.getByText(/Saved originals · 2$/).waitFor();
  console.log("Read handle persisted and rescanned changes on reload.");
} finally {
  await b.close();
}
