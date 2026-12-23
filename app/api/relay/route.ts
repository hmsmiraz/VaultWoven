import { Pool } from "pg";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const digest = (v: string) => createHash("sha256").update(v).digest("hex");
const limit = 4194304;
const clean =
  "UPDATE vw_shares SET payload=NULL WHERE payload IS NOT NULL AND (expires<=clock_timestamp() OR revoked)";
const globals = globalThis as typeof globalThis & {
  vwPool?: Pool;
  vwCleanup?: NodeJS.Timeout;
};
async function database() {
  if (globals.vwPool) return globals.vwPool;
  const url = process.env.VW_RELAY_DATABASE_URL;
  const compose = process.env.VW_CONTAINER === "1";
  if (!url && !compose && process.env.NODE_ENV !== "development") throw Error();
  const pool = new Pool({
    ...(url
      ? { connectionString: url }
      : compose
        ? {}
        : {
            host: "127.0.0.1",
            port: 55432,
            database: "postgres",
            user: "postgres",
            password:
              process.env.NODE_ENV === "development"
                ? await readFile(".local/key", "utf8")
                : undefined,
          }),
    connectionTimeoutMillis: 3000,
    max: 4,
  });
  pool.on("error", () => {});
  await pool.query(`CREATE TABLE IF NOT EXISTS vw_shares(
 id uuid primary key, proof text not null, owner_hash text not null,
 expires timestamptz not null, max_reads int not null, reads int default 0,
 revoked boolean default false, payload bytea, size int not null);
 CREATE TABLE IF NOT EXISTS vw_rate(bucket text primary key, hits int, until_at timestamptz)`);
  if (
    !globals.vwCleanup &&
    (compose || process.env.NODE_ENV === "development")
  ) {
    globals.vwCleanup = setInterval(
      () => void pool.query(clean).catch(() => {}),
      60000,
    );
    globals.vwCleanup.unref();
  }
  return (globals.vwPool = pool);
}
const headers = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};
const reply = (state: string, status = 200, data = {}) =>
  Response.json({ state, ...data }, { status, headers });
const info = `SELECT reads,expires,max_reads AS cap,size,CASE WHEN revoked THEN 'revoked' WHEN expires<=clock_timestamp() THEN 'expired' WHEN max_reads>0 AND reads>=max_reads THEN 'limited' ELSE 'valid' END AS state FROM vw_shares WHERE id=$1`;
export async function POST(req: Request) {
  const h = req.headers;
  const origin =
    process.env.VW_CONTAINER === "1"
      ? "http://" + h.get("host")
      : new URL(req.url).origin;
  if (h.get("origin") !== origin || !h.has("x-vw-action"))
    return reply("denied", 403);
  const action = h.get("x-vw-action")!,
    id = h.get("x-vw-id") || "",
    secret = h.get("x-vw-secret") || "";
  if (!["available", "create", "status", "download", "revoke"].includes(action))
    return reply("invalid", 400);
  if (
    action !== "available" &&
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)
  )
    return reply("invalid", 400);
  try {
    const db = await database();
    // A global budget also applies behind proxies where IP headers are not trusted.
    const rate = await db.query(
      `INSERT INTO vw_rate VALUES ($1,1,now()+interval '1 minute')
 ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN vw_rate.until_at<=now() THEN 1 ELSE vw_rate.hits+1 END,
 until_at=CASE WHEN vw_rate.until_at<=now() THEN now()+interval '1 minute' ELSE vw_rate.until_at END RETURNING hits`,
      [action],
    );
    if (
      rate.rows[0].hits >
      (action === "create" ? 12 : action === "download" ? 60 : 240)
    )
      return reply("rate limited", 429);
    await db.query(clean);
    const quota =
      "SELECT count(*)<100 AND coalesce(sum(size),0)+$1<=67108864 AS ok FROM vw_shares WHERE payload IS NOT NULL";
    if (action === "available")
      return reply(
        (await db.query(quota, [Math.max(1, Number(h.get("x-vw-size")) || 1)]))
          .rows[0].ok
          ? "ready"
          : "full",
      );
    if (action === "create") {
      const days = Number(h.get("x-vw-days")),
        cap = Number(h.get("x-vw-cap")),
        owner = h.get("x-vw-owner") || "";
      if (
        ![1, 7, 30].includes(days) ||
        !Number.isInteger(cap) ||
        cap < 0 ||
        cap > 1000 ||
        ![secret, owner].every((v) => /^[a-f0-9]{64}$/.test(v))
      )
        return reply("invalid", 400);
      const n = Number(h.get("content-length"));
      if (n < 28 || n > limit || !Number.isInteger(n))
        return reply("too large", 413);
      const payload = Buffer.from(await req.arrayBuffer());
      if (payload.length !== n) return reply("invalid", 400);
      const c = await db.connect();
      try {
        await c.query("BEGIN");
        await c.query("SELECT pg_advisory_xact_lock(3957041)");
        await c.query(
          "DELETE FROM vw_shares WHERE expires<now()-interval '30 days'",
        );
        if (!(await c.query(quota, [n])).rows[0].ok) {
          await c.query("ROLLBACK");
          return reply("full", 507);
        }
        await c.query(
          "INSERT INTO vw_shares(id,proof,owner_hash,expires,max_reads,payload,size) VALUES($1,$2,$3,now()+$4::int*interval '1 day',$5,$6,$7)",
          [id, secret, owner, days, cap, payload, n],
        );
        await c.query("COMMIT");
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      } finally {
        c.release();
      }
    }
    if (action === "download") {
      const r = await db.query(
        "UPDATE vw_shares SET reads=reads+1 WHERE id=$1 AND proof=$2 AND NOT revoked AND expires>clock_timestamp() AND payload IS NOT NULL AND (max_reads=0 OR reads<max_reads) RETURNING payload",
        [id, digest(secret)],
      );
      if (r.rowCount)
        return new Response(new Uint8Array(r.rows[0].payload), {
          headers: { ...headers, "Content-Type": "application/octet-stream" },
        });
    }
    if (action === "revoke") {
      const r = await db.query(
        "UPDATE vw_shares SET revoked=true,payload=NULL WHERE id=$1 AND owner_hash=$2",
        [id, digest(secret)],
      );
      if (!r.rowCount) return reply("denied", 403);
    }
    const row = (await db.query(info, [id])).rows[0];
    if (!row) return reply("missing", 404);
    if (action === "download")
      return reply(row.state === "valid" ? "denied" : row.state, 403);
    return reply(row.state, 200, row);
  } catch {
    return reply("unavailable", 503);
  }
}
export async function GET(req: Request) {
  if (
    !process.env.CRON_SECRET ||
    req.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return reply("denied", 403);
  await (await database()).query(clean);
  return reply("purged");
}
