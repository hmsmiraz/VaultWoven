import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
const cookie = "vw-invite";
export async function proxy(req: NextRequest) {
  const host = req.headers.get("host");
  const port = process.env.VW_WEB_PORT || "3100";
  const docker = process.env.VW_CONTAINER === "1";
  if (
    docker &&
    req.nextUrl.pathname !== "/api/health" &&
    host !== "localhost:" + port &&
    host !== "127.0.0.1:" + port
  )
    return new Response(null, { status: 403 });
  const origin = docker ? "http://" + host : req.nextUrl.origin;
  const raw = process.env.VW_BETA_INVITE_HASHES;
  if (!raw) return NextResponse.next();
  const path = req.nextUrl.pathname;
  if (
    path === "/share" ||
    path === "/privacy" ||
    path === "/help" ||
    path === "/status" ||
    path === "/api/health"
  )
    return NextResponse.next();
  if (
    path === "/api/relay" &&
    (req.method === "GET" ||
      ["status", "download"].includes(req.headers.get("x-vw-action") || ""))
  )
    return NextResponse.next();
  const allow = new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^[a-f0-9]{64}$/.test(s)),
  );
  const valid = (s: string) =>
    s.length >= 32 &&
    s.length <= 256 &&
    allow.has(createHash("sha256").update(s).digest("hex"));
  const secure = req.nextUrl.protocol === "https:";
  if (path === "/invite" && req.method === "POST") {
    if (
      req.headers.get("origin") !== origin ||
      Number(req.headers.get("content-length")) > 1024 ||
      !req.headers
        .get("content-type")
        ?.startsWith("application/x-www-form-urlencoded")
    )
      return new Response(null, { status: 403 });
    const code = String((await req.formData()).get("invite") || "");
    if (valid(code)) {
      const res = NextResponse.redirect(new URL("/", origin), 303);
      res.cookies.set(cookie, code, {
        httpOnly: true,
        secure,
        sameSite: "strict",
        path: "/",
        maxAge: 28800,
      });
      res.headers.set("Cache-Control", "private, no-store");
      return res;
    }
  } else if (valid(req.cookies.get(cookie)?.value || "")) {
    const res = NextResponse.next();
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  }
  if (path.startsWith("/api/"))
    return NextResponse.json({ state: "invite required" }, { status: 403 });
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VaultWoven private beta</title><style>body{background:#ecfdf3;color:#082e1d;font:16px system-ui}main{margin:12vh auto;padding:24px;max-width:28rem}input,button{box-sizing:border-box;width:100%;padding:14px;margin:10px 0;border-radius:10px;font:inherit}button{background:#15803d;color:white}</style><main><h1>VaultWoven private beta</h1>${path === "/invite" ? "<p role=alert>Invite not recognized.</p>" : ""}<form method="post" action="/invite"><label>Invite code<input type="password" autocomplete="off" name="invite" maxlength="256" required></label><button>Continue</button></form><a href="/privacy">Privacy</a></main></html>`,
    {
      status: 403,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
      },
    },
  );
}
export const config = {
  matcher: [
    "/((?!_next/static/|_next/image/|favicon.ico|manifest.json|sw.js|offline.html|icon.svg|icon-192.png|icon-512.png|apple-touch-icon.png|apple-photos.png|google-photos.png|telegram.svg).*)",
  ],
};
