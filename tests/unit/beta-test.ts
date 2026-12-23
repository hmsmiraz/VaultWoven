import { NextRequest } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { proxy } from "../../proxy";
async function check() {
  const code = randomBytes(32).toString("hex");
  process.env.VW_BETA_INVITE_HASHES = createHash("sha256")
    .update(code)
    .digest("hex");
  const origin = "https://example.test";
  const request = (
    path: string,
    init?: ConstructorParameters<typeof NextRequest>[1],
  ) => proxy(new NextRequest(origin + path, init));
  assert.equal((await request("/")).status, 403);
  assert.equal((await request("/vault")).status, 403);
  assert.equal(
    (
      await request("/api/relay", {
        method: "POST",
        headers: { "x-vw-action": "create" },
      })
    ).status,
    403,
  );
  assert.equal((await request("/share")).status, 200);
  const invite = (invite: string) =>
    request("/invite", {
      method: "POST",
      headers: { origin, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ invite }),
    });
  assert.equal((await invite("no")).status, 403);
  const response = await invite(code);
  assert.equal(response.status, 303);
  const cookie = response.headers.get("set-cookie")!;
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /Secure/i);
  assert.equal(
    (await request("/", { headers: { cookie: cookie.split(";")[0] } })).status,
    200,
  );
  process.env.VW_BETA_INVITE_HASHES = "invalid";
  assert.equal(
    (await request("/", { headers: { cookie: cookie.split(";")[0] } })).status,
    403,
  );
  console.log("Beta gate, invite revocation and public share isolation passed");
}
check();
