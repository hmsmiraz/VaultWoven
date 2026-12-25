import { build } from "esbuild";
import fs from "node:fs";
import { parseEnv } from "node:util";
const env = {
  ...(fs.existsSync("../.env.local")
    ? parseEnv(fs.readFileSync("../.env.local", "utf8"))
    : {}),
  ...process.env,
};
const id = env.NEXT_PUBLIC_TG_ID || env.TELEGRAM_API_ID;
const hash = env.NEXT_PUBLIC_TG_HASH || env.TELEGRAM_API_HASH;
if (!Number(id) || !hash)
  throw Error("Provide Telegram app registration values before building");
fs.mkdirSync("www", { recursive: true });
for (const f of fs.readdirSync("www"))
  if (/^[a-zA-Z0-9_-]+\.(js|css)$/.test(f)) fs.unlinkSync("www/" + f);
for (const f of [
  "icon.svg",
  "overview-folder.png",
  "stat0.svg",
  "stat1.svg",
  "stat2.svg",
  "stat3.svg",
  "telegram.svg",
  "apple-photos.png",
  "google-photos.png",
])
  fs.copyFileSync("../public/" + f, "www/" + f);
// mtcute resolves these two binaries relative to its JS chunk at runtime.
for (const file of ["mtcute.wasm", "mtcute-simd.wasm"]) {
  fs.copyFileSync("../node_modules/@mtcute/wasm/" + file, "www/" + file);
}
await build({
  entryPoints: ["main.tsx", "worker.ts"],
  outdir: "www",
  bundle: true,
  platform: "browser",
  target: ["chrome100", "safari16.4"],
  format: "esm",
  splitting: true,
  minify: true,
  jsx: "automatic",
  define: {
    "process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID": '""',
    "process.env.NEXT_PUBLIC_GOOGLE_PICKER_APPROVED": '"false"',
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_TG_ID": JSON.stringify(id),
    "process.env.NEXT_PUBLIC_TG_HASH": JSON.stringify(hash),
  },
});
for (const page of ["main", "worker"])
  fs.writeFileSync(
    "www/" + (page === "main" ? "index" : "worker") + ".html",
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' wss://*.telegram.org wss://*.web.telegram.org; img-src 'self' data: blob:; media-src blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'"><title>VaultWoven</title>${page === "main" ? '<link rel="stylesheet" href="/main.css">' : ""}</head><body><div id="root"></div><script type="module" src="/${page}.js"></script></body></html>`,
  );
