import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { currentDeploymentState } from "./cloudflare-deployment-state.mjs";
import { wranglerBinary } from "./cloudflare-command.mjs";
import { productRelease, releaseGuard } from "./product-release.mjs";

const release = productRelease;
const args = process.argv.slice(2);
const argValue = (name, fallback = "") => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? String(args[index + 1] || "").trim() : fallback;
};
const secretsFile = resolve(argValue("secrets-file", process.env.GROWTH_OS_FIRST_DEPLOY_SECRETS_FILE || ".growth-os-first-deploy-secrets.env"));
const deleteAfter = args.includes("--delete-secrets-file") || process.env.GROWTH_OS_DELETE_FIRST_DEPLOY_SECRETS_FILE === "true";
const checkOnly = args.includes("--check-only");

if (currentDeploymentState().exists) throw new Error("First-deploy helper refuses to run because a Worker deployment already exists. Use the upgrade/candidate path.");
if (!existsSync("wrangler.jsonc")) throw new Error("wrangler.jsonc is missing. Generate the exact production binding config first.");
if (!existsSync(secretsFile)) throw new Error(`First-deploy secret file is missing: ${secretsFile}`);

const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
const required = Array.isArray(config?.secrets?.required) ? config.secrets.required.map((name) => String(name || "").trim()).filter(Boolean) : [];
if (!required.length) throw new Error("wrangler.jsonc must declare secrets.required before the first production deployment.");

function parseSecrets(text) {
  const trimmed = text.trim();
  if (!trimmed) return {};
  if (trimmed.startsWith("{")) {
    const parsed = JSON.parse(trimmed);
    return Object.fromEntries(Object.entries(parsed).map(([key, value]) => [String(key), value == null ? "" : String(value)]));
  }
  const result = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const index = line.indexOf("=");
    if (index <= 0) continue;
    const key = line.slice(0, index).trim();
    let value = line.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    result[key] = value;
  }
  return result;
}

const secretText = readFileSync(secretsFile, "utf8");
const supplied = parseSecrets(secretText);
const missing = required.filter((name) => !String(supplied[name] || "").trim());
if (missing.length) throw new Error(`First-deploy secret file does not contain all required secret names: ${missing.join(", ")}`);

const fileMode = statSync(secretsFile).mode & 0o777;
if (fileMode & 0o077) console.warn(`WARN: first-deploy secret file permissions are ${fileMode.toString(8)}. Prefer chmod 600.`);
if (checkOnly) {
  console.log(`PASS: ephemeral first-deploy secret bundle contains all required names (${required.join(", ")}).`);
  process.exit(0);
}

const build = spawnSync("npm", ["run", "build"], { cwd: process.cwd(), stdio: "inherit", encoding: "utf8" });
if (build.error || build.status !== 0) throw new Error("Production build failed before first Worker deployment.");

const deploy = spawnSync(wranglerBinary(), ["deploy", "--secrets-file", secretsFile], { cwd: process.cwd(), stdio: "inherit", encoding: "utf8" });
if (deploy.error || deploy.status !== 0) throw new Error("First Worker deploy with required secrets failed.");

const evidence = {
  release,
  kind: "first-worker-deploy",
  completedAt: new Date().toISOString(),
  requiredSecretNames: required.sort(),
  suppliedRequiredSecretNames: required.filter((name) => Boolean(String(supplied[name] || "").trim())).sort(),
  secretFileSha256: createHash("sha256").update(secretText).digest("hex"),
  boundary: "Secret values are never copied into certification evidence. The SHA-256 binds the exact ephemeral secret file used for the first deployment without revealing its contents.",
};
mkdirSync(".growth-os-certification", { recursive: true });
const out = resolve(`.growth-os-certification/v1-first-deploy-${release}.json`);
writeFileSync(out, JSON.stringify(evidence, null, 2) + "\n");
console.log(`First-deploy evidence: ${out}`);
if (deleteAfter) {
  rmSync(secretsFile, { force: true });
  console.log("Deleted ephemeral first-deploy secrets file after successful upload.");
}
