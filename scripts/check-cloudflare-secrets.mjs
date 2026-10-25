import { readFileSync } from "node:fs";
import { runWrangler } from "./cloudflare-command.mjs";

const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
const declaredRequired = Array.isArray(config?.secrets?.required) ? config.secrets.required.map((value) => String(value || "").trim()).filter(Boolean) : [];
const required = declaredRequired.length ? declaredRequired : [
  "GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY",
  "GROWTH_OS_CERTIFICATION_SERVICE_KEY",
];
const optional = required.includes("GOOGLE_OAUTH_CLIENT_SECRET") ? [] : ["GOOGLE_OAUTH_CLIENT_SECRET"];
const output = runWrangler(["secret", "list", "--format=json"]);
let listed;
try { listed = JSON.parse(output); } catch { throw new Error("wrangler secret list did not return JSON."); }
const names = new Set((Array.isArray(listed) ? listed : []).map((entry) => String(entry?.name || "").trim()).filter(Boolean));
let failed = false;
for (const name of required) {
  if (!names.has(name)) { console.error(`FAIL: required Worker secret is missing: ${name}`); failed = true; }
  else console.log(`PASS: ${name} is configured as a Worker secret.`);
}
for (const name of optional) {
  if (!names.has(name)) console.log(`WARN: optional integration secret is not configured: ${name}`);
  else console.log(`PASS: optional integration secret is configured: ${name}`);
}
const vars = config.vars || {};
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(vars.GROWTH_OS_CERTIFICATION_OWNER_EMAIL || ""))) {
  console.error("FAIL: GROWTH_OS_CERTIFICATION_OWNER_EMAIL must be a valid workspace owner email in wrangler.jsonc.");
  failed = true;
} else console.log("PASS: certification owner email is configured as a non-secret runtime variable.");
if (!declaredRequired.length) {
  console.log("WARN: wrangler.jsonc does not declare secrets.required; deploy-time secret validation is weaker than RC3 expects.");
}
if (failed) process.exit(1);
