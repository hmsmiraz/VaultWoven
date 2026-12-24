import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 360, height: 800 } });
  const errors = [];
  p.on("pageerror", (err) => errors.push(err.name));
  let connections = 0;
  await p.context().routeWebSocket(/.*/, (ws) => {
    connections++;
    ws.close();
  });
  await p.route("**/*", async (r) => {
    const url = new URL(r.request().url());
    if (url.origin !== "https://localhost") return r.abort();
    const f = url.pathname.slice(1) || "index.html";
    if (!/^[a-z0-9_-]+\.(js|css|wasm|html|svg)$/i.test(f)) return r.abort();
    await r.fulfill({ path: "www/" + f });
  });
  await p.goto("https://localhost/");
  await p
    .getByLabel("Phone number", { exact: true })
    .waitFor({ timeout: 20000 });
  await p.getByRole("link", { name: "Privacy" }).click();
  await p.getByRole("dialog").waitFor();
  for (const name of ["mtcute.wasm", "mtcute-simd.wasm"]) {
    assert((await readFile("www/" + name)).length > 0);
    assert(
      await p.evaluate(async (file) => {
        await WebAssembly.compile(
          await (await fetch("/" + file)).arrayBuffer(),
        );
        return true;
      }, name),
    );
  }
  await p.goto("https://localhost/worker.html");
  await p.waitForFunction(() => typeof window.vwStart === "function");
  assert.deepEqual(errors, []);
  console.log(
    "Packaged sign-in, privacy, WebAssembly and background entry passed. Intercepted socket attempts:",
    connections,
  );
} finally {
  await browser.close();
}
