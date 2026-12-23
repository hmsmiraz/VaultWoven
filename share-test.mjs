import { chromium } from "playwright-core";
import { Client } from "pg";
import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const origin = "http://localhost:3000",
  file = Buffer.from("sample transfer " + randomUUID()),
  id = randomUUID(),
  name = "private-sample.txt";
const db = new Client({
  host: "127.0.0.1",
  port: 55432,
  user: "postgres",
  database: "postgres",
  password: await readFile(".local/key", "utf8"),
});
await db.connect();
const b = await chromium.launch({ channel: "chrome" });
const ids = [];
try {
  const p = await b.newPage({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  p.setDefaultTimeout(10000);
  const row = {
    id,
    sha: createHash("sha256").update(file).digest("hex"),
    size: file.length,
    mime: "text/plain",
    name,
  };
  await p.route("http://127.0.0.1:8100/**", (r) =>
    r.fulfill({
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "X-Vault,Content-Type",
      },
      body:
        r.request().method() === "OPTIONS"
          ? ""
          : r.request().url().endsWith(id)
            ? file
            : JSON.stringify([row]),
    }),
  );
  await p.goto(origin + "/#Shares");
  const button = (page, name) =>
    page.getByRole("button", { name, exact: true });
  const pass = "Twelve strong sample words!";
  async function create(cap, password) {
    await p.getByRole("checkbox", { name: /private-sample/ }).check();
    await button(p, "Prepare files").click();
    await p.getByLabel("Optional password").fill(password);
    await p.getByRole("spinbutton").fill(String(cap));
    p.once("dialog", (d) => d.accept());
    await button(p, "Create link").click();
    await p.getByText(/Link created/).waitFor();
    await button(p, "Copy link").click();
    await p.getByText("Link copied.").waitFor();
    const url = await p.evaluate(() => navigator.clipboard.readText());
    const key = new URL(url).searchParams.get("id");
    ids.push(key);
    const data = (await db.query("SELECT * FROM vw_shares WHERE id=$1", [key]))
      .rows[0];
    assert(!data.payload.includes(file) && !data.payload.includes(name));
    assert(!JSON.stringify(data).includes(pass));
    return url;
  }
  const url = await create(1, pass);
  const a = await b.newPage(),
    other = await b.newPage();
  for (const page of [a, other]) {
    const response = await page.goto(url);
    assert.equal(response.headers()["referrer-policy"], "no-referrer");
    await page.getByLabel("Share password").fill("incorrect");
    await button(page, "Open files").click();
    await page.getByText(/Incorrect password/).waitFor();
    await page.getByLabel("Share password").fill(pass);
  }
  await Promise.all(
    [a, other].map((page) => button(page, "Open files").click()),
  );
  await Promise.all(
    [a, other].map((page) =>
      page.getByText(/Ready to save|Download limit reached/).waitFor(),
    ),
  );
  const winner = (await button(a, "Download").count()) ? a : other;
  const event = winner.waitForEvent("download");
  await button(winner, "Download").click();
  assert.deepEqual(await readFile(await (await event).path()), file);
  assert.equal(
    (await db.query("SELECT reads FROM vw_shares WHERE id=$1", [ids[0]]))
      .rows[0].reads,
    1,
  );
  p.once("dialog", (d) => d.accept());
  await button(p, "Revoke").click();
  await p.getByText("Revoked.", { exact: true }).waitFor();
  await a.goto(url);
  await a.reload();
  await a.getByText("Link revoked").waitFor();
  const second = await create(0, "");
  await db.query(
    "UPDATE vw_shares SET expires=now()-interval '1 day' WHERE id=$1",
    [ids[1]],
  );
  await other.goto(second);
  await other.reload();
  await other.getByText("Link expired").waitFor();
  assert.equal(
    (
      await db.query(
        "SELECT id FROM vw_shares WHERE id=ANY($1) AND payload IS NOT NULL",
        [ids],
      )
    ).rowCount,
    0,
  );
  console.log(
    "Encrypted share, wrong password, concurrent limit, exact download, revocation, expiry and purge passed",
  );
  await p.route("**/api/relay", (route) =>
    route.request().headers()["x-vw-action"] === "available"
      ? route.fulfill({ json: { state: "full" } })
      : route.continue(),
  );
  await p.getByRole("checkbox", { name: /private-sample/ }).check();
  await button(p, "Prepare files").click();
  await p.getByText(/Relay full/).waitFor();
  assert(await button(p, "Create link").isDisabled());
  const fallback = p.waitForEvent("download");
  await button(p, "Download " + name).click();
  assert.deepEqual(await readFile(await (await fallback).path()), file);
  await p.getByRole("link", { name: "Settings", exact: true }).click();
  await button(p, "Check all backups").click();
  await p.getByText(/0 file issues/).waitFor();
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await p.evaluate(() => {
    const form = document.createElement("form");
    form.method = "POST";
    form.action = "/receive-files";
    form.enctype = "multipart/form-data";
    const input = document.createElement("input");
    input.name = "files";
    input.type = "file";
    const transfer = new DataTransfer();
    transfer.items.add(
      new File(["sample"], "received.txt", { type: "text/plain" }),
    );
    input.files = transfer.files;
    form.append(input);
    document.body.append(form);
    form.submit();
  });
  await p.getByText(/received.txt/).waitFor();
  await button(p, "Dismiss").click();
  console.log(
    "Relay quota fallback, settings scan and incoming browser share passed",
  );
} finally {
  await b.close();
  if (ids.length)
    await db.query("DELETE FROM vw_shares WHERE id=ANY($1)", [ids]);
  await db.end();
}
