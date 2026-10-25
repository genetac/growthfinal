import { spawnSync } from "node:child_process";
import { runWrangler } from "./cloudflare-command.mjs";

if (process.env.GROWTH_OS_ALLOW_PRODUCTION_MIGRATIONS !== "APPLY-REMOTE-MIGRATIONS") {
  throw new Error("Refusing remote D1 migration. Set GROWTH_OS_ALLOW_PRODUCTION_MIGRATIONS=APPLY-REMOTE-MIGRATIONS for this invocation.");
}
console.log("[v1] creating a pre-migration D1 backup manifest...");
const backup = spawnSync(process.execPath, ["scripts/backup-d1-production.mjs"], { stdio: "inherit", env: process.env });
if (backup.status !== 0) throw new Error("Pre-migration backup failed; remote migrations were not attempted.");
console.log("[v1] applying numbered D1 migrations against the REMOTE DB binding...");
runWrangler(["d1", "migrations", "apply", "DB", "--remote"], { inherit: true });
console.log("PASS: remote D1 migrations completed after a successful pre-migration backup.");
