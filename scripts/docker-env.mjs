import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
try {
  writeFileSync(
    ".env.docker",
    "VW_DB_PASSWORD=" + randomBytes(32).toString("hex") + "\n",
    { flag: "wx", mode: 0o600 },
  );
  console.log("Created .env.docker for local Compose.");
} catch (e) {
  if (e.code !== "EEXIST") throw e;
  console.log("Keeping existing .env.docker.");
}
