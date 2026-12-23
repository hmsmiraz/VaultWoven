import Postgres from "embedded-postgres";
import fs from "node:fs";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
fs.mkdirSync(".local", { recursive: true });
if (!fs.existsSync(".local/key"))
  fs.writeFileSync(".local/key", randomBytes(32).toString("hex"));
const password = fs.readFileSync(".local/key", "utf8");
const pg = new Postgres({
  databaseDir: ".local/db",
  password,
  user: "postgres",
  port: 55432,
  persistent: true,
  authMethod: "scram-sha-256",
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
  postgresFlags: ["-h", "127.0.0.1"],
});
if (!fs.existsSync(".local/db/PG_VERSION")) await pg.initialise();
await pg.start();
const api = spawn("uv", ["run", "backend/api.py"], {
  stdio: "inherit",
  env: { ...process.env, VW_PASSWORD: password },
});
api.on("exit", async () => await pg.stop());
