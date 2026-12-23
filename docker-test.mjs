import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
const origin = "http://localhost:" + (process.env.VW_WEB_PORT || "3100");
const headers = { Origin: origin, "X-Vault": "local" };
const get = (path, options = {}) =>
  fetch(origin + path, { headers, ...options });
const status = await (await get("/api/health")).json();
assert.equal(status.app, "online");
assert.equal(status.relay, "configured");
const available = await get("/api/relay", {
  method: "POST",
  headers: { Origin: origin, "x-vw-action": "available" },
});
assert.equal((await available.json()).state, "ready");
assert.equal((await get("/local-files")).status, 200);
assert.equal((await get("/local-files", { headers: {} })).status, 403);
assert.equal(
  (
    await get("/local-files", {
      headers: { ...headers, Origin: "https://example.invalid" },
    })
  ).status,
  403,
);
assert.equal((await get("/")).status, 200);
assert.equal((await get("/.env.docker")).status, 404);
console.log("Compose web, relay, local API and access checks passed");
if (process.env.VW_TEST_DISPOSABLE === "1") {
  const payload = Buffer.from("Synthetic container restore test");
  const id = randomUUID();
  const path = "/local-files/" + id;
  const result = await get(path + "?name=container-test.txt", {
    method: "PUT",
    body: payload,
  });
  assert.equal(result.status, 200);
  assert.equal(
    (await result.json()).sha,
    createHash("sha256").update(payload).digest("hex"),
  );
  assert.deepEqual(Buffer.from(await (await get(path)).arrayBuffer()), payload);
  console.log("PostgreSQL container backup and restore passed");
}
