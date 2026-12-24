import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const cli = createRequire(import.meta.url).resolve(
  "@capacitor/cli/bin/capacitor",
);
// Windows can prepare web assets but cannot run Xcode. Native sync creates
// SwiftPM links on the Mac that builds and signs the application.
const action = process.platform === "win32" ? "copy" : "sync";
execFileSync(process.execPath, [cli, action, "ios"], { stdio: "inherit" });
if (action === "copy")
  console.log("Run npm run build:ios on macOS before compiling in Xcode.");
