import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { computeReleaseFingerprint } from "./release-fingerprint.mjs";
import { productRelease, releaseGuard } from "./product-release.mjs";

const release = productRelease;
const root = process.cwd();
const outDir = resolve(".growth-os-certification");
mkdirSync(outDir, { recursive: true });
const lock = readFileSync("package-lock.json");
const lockSha256 = createHash("sha256").update(lock).digest("hex");
const installMarker = resolve("node_modules/.sites-install.json");
const releaseFingerprint = computeReleaseFingerprint(root);
const record = { release, kind: "source", startedAt: new Date().toISOString(), node: process.version, lockSha256, releaseFingerprint: releaseFingerprint.sha256, releaseFingerprintFiles: releaseFingerprint.files, checks: [], status: "running" };
const run = (label, command, args=[]) => {
  const started = Date.now();
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8", stdio: "pipe", maxBuffer: 64*1024*1024, env: process.env });
  const ok = result.status === 0 && !result.error;
  record.checks.push({ label, ok, durationMs: Date.now()-started, stdout: String(result.stdout||"").slice(-12000), stderr: String(result.stderr||"").slice(-12000) });
  if (!ok) throw new Error(`${label} failed.`);
};
try {
  if (!existsSync(installMarker)) throw new Error("Clean dependency-install marker is missing. Run npm run install:ci first on a networked machine.");
  const marker = JSON.parse(readFileSync(installMarker,"utf8"));
  if (marker.lockfile_sha256 !== lockSha256) throw new Error("Installed dependencies do not match the current package-lock.json hash.");
  record.checks.push({ label:"clean dependency marker", ok:true, detail:`lockfile ${lockSha256}` });
  run("typecheck", "npm", ["run","typecheck"]);
  run("lint", "npm", ["run","lint"]);
  run("production build", "npm", ["run","build"]);
  run("repository tests (archived stages and the current stage)", process.execPath, ["tests/run-all-tests.cjs", "--all"]);
  run("runtime checksums", "npm", ["run","validate:checksums"]);
  run("Wrangler launch config", "npm", ["run","launch:check"]);
  run("Wrangler dry-run bundle", process.execPath, ["scripts/inspect-worker-bundle.mjs"]);
  record.status = "passed";
} catch (error) {
  record.status = "failed";
  record.error = error instanceof Error ? error.message : String(error);
  process.exitCode = 1;
} finally {
  record.completedAt = new Date().toISOString();
  const canonical = JSON.stringify(record, null, 2)+"\n";
  record.evidenceSha256 = createHash("sha256").update(canonical).digest("hex");
  const file = resolve(outDir, `v1-source-certification-${release}.json`);
  writeFileSync(file, JSON.stringify(record,null,2)+"\n");
  console.log(`Source certification evidence: ${file}`);
  console.log(`Status: ${record.status}`);
}
