import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { relative, resolve } from "node:path";

const EXCLUDED_DIRS = new Set([
  ".git", ".next", ".sites-runtime", ".vinext", ".growth-os-cache",
  ".growth-os-backups", ".growth-os-drills", ".growth-os-certification",
  ".wrangler", "dist", "node_modules", "public/downloads",
]);
const EXCLUDED_FILES = new Set([
  ".env.local", "wrangler.jsonc", "GROWTH_OS_LAUNCH.log", "GROWTH_OS_URL.txt", "tsconfig.tsbuildinfo",
]);

function excluded(rel) {
  const normalized = rel.replaceAll("\\", "/");
  if (EXCLUDED_FILES.has(normalized.split("/").at(-1))) return true;
  for (const dir of EXCLUDED_DIRS) {
    if (normalized === dir || normalized.startsWith(`${dir}/`) || normalized.includes(`/${dir}/`)) return true;
  }
  if (normalized.endsWith(".zip")) return true;
  return false;
}

function filesRecursively(root, current = root, out = []) {
  for (const entry of readdirSync(current, { withFileTypes: true })) {
    const abs = resolve(current, entry.name);
    const rel = relative(root, abs).replaceAll("\\", "/");
    if (excluded(rel)) continue;
    if (entry.isDirectory()) filesRecursively(root, abs, out);
    else if (entry.isFile()) out.push(rel);
  }
  return out;
}

export function computeReleaseFingerprint(root = process.cwd()) {
  const files = filesRecursively(root).sort();
  const aggregate = createHash("sha256");
  const entries = [];
  for (const rel of files) {
    const bytes = readFileSync(resolve(root, rel));
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    entries.push({ path: rel, bytes: bytes.length, sha256 });
    aggregate.update(rel, "utf8");
    aggregate.update("\0");
    aggregate.update(sha256, "utf8");
    aggregate.update("\n");
  }
  return { algorithm: "sha256-path+content-v1", sha256: aggregate.digest("hex"), files: entries.length, entries };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const fingerprint = computeReleaseFingerprint(process.cwd());
  console.log(JSON.stringify({ algorithm: fingerprint.algorithm, sha256: fingerprint.sha256, files: fingerprint.files }, null, 2));
}
