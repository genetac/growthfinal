import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { productRelease } from "./product-release.mjs";

const args = process.argv.slice(2);
const value = (name, fallback = "") => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? String(args[index + 1] || "").trim() : fallback;
};

const databaseId = value("database-id", process.env.CLOUDFLARE_D1_DATABASE_ID || "");
const publicOrigin = value("origin", process.env.GROWTH_OS_PUBLIC_ORIGIN || "");
const teamDomain = value("access-team-domain", process.env.GROWTH_OS_CLOUDFLARE_ACCESS_TEAM_DOMAIN || "");
const accessAud = value("access-aud", process.env.GROWTH_OS_CLOUDFLARE_ACCESS_AUD || "");
const workerName = value("worker-name", "growth-os-unified");
const certificationOwnerEmail = value("certification-owner-email", process.env.GROWTH_OS_CERTIFICATION_OWNER_EMAIL || "").toLowerCase();
const googleOAuthClientId = value("google-oauth-client-id", process.env.GOOGLE_OAUTH_CLIENT_ID || "");
const databaseName = value("database-name", "growth-os-d1");
const bucketName = value("bucket-name", "growth-os-r2");
const dailyLimitRaw = Number(value("daily-send-limit", process.env.GROWTH_OS_OUTREACH_DAILY_SEND_LIMIT || "15"));
const dailyLimit = Number.isFinite(dailyLimitRaw) ? Math.max(1, Math.min(100, Math.round(dailyLimitRaw))) : 15;
const traceSamplingRaw = Number(value("trace-sampling-rate", process.env.GROWTH_OS_TRACE_SAMPLING_RATE || "0.25"));
const traceSamplingRate = Number.isFinite(traceSamplingRaw) ? Math.max(0.01, Math.min(1, traceSamplingRaw)) : 0.25;

if (!/^[0-9a-f-]{32,40}$/i.test(databaseId)) {
  console.error("Missing/invalid --database-id. Run `npx wrangler d1 create growth-os-d1 --jurisdiction eu` and copy the returned database_id.");
  process.exit(2);
}
if (publicOrigin && !/^https:\/\/[^\s/]+(?:\/[^\s]*)?$/i.test(publicOrigin)) {
  console.error("--origin must be an https:// public Growth OS origin.");
  process.exit(2);
}
if (teamDomain && !/^https:\/\/[^\s/]+\.cloudflareaccess\.com\/?$/i.test(teamDomain)) {
  console.error("--access-team-domain must be your https://<team>.cloudflareaccess.com domain.");
  process.exit(2);
}
if ((teamDomain && !accessAud) || (!teamDomain && accessAud)) {
  console.error("Cloudflare Access team domain and AUD must be supplied together.");
  process.exit(2);
}
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(certificationOwnerEmail)) {
  console.error("Missing/invalid --certification-owner-email. Use the hosted workspace owner email that the certification-only service identity may impersonate for /api/launch/* only.");
  process.exit(2);
}

if (publicOrigin) {
  const configuredOrigin = new URL(publicOrigin).origin;
  const sync = spawnSync(process.execPath, [path.resolve("scripts/configure-hosted-origin.mjs"), "--origin", configuredOrigin], { stdio: "inherit" });
  if (sync.status !== 0) process.exit(sync.status || 2);
}

const config = {
  $schema: "node_modules/wrangler/config-schema.json",
  name: workerName,
  main: "./worker/index.ts",
  compatibility_date: "2026-08-18",
  workers_dev: true,
  upload_source_maps: true,
  version_metadata: { binding: "CF_VERSION_METADATA" },
  secrets: {
    required: [
      "GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY",
      "GROWTH_OS_CERTIFICATION_SERVICE_KEY",
      ...(googleOAuthClientId ? ["GOOGLE_OAUTH_CLIENT_SECRET"] : []),
    ],
  },
  observability: {
    enabled: true,
    logs: { enabled: true, invocation_logs: true },
    traces: { enabled: true, head_sampling_rate: traceSamplingRate },
  },
  assets: { binding: "ASSETS", not_found_handling: "none" },
  images: { binding: "IMAGES" },
  d1_databases: [{ binding: "DB", database_name: databaseName, database_id: databaseId }],
  r2_buckets: [{ binding: "BUCKET", bucket_name: bucketName }],
  durable_objects: {
    bindings: [{ name: "BUSINESS_COORDINATOR", class_name: "BusinessCoordinator" }],
  },
  migrations: [{ tag: "v9.36-business-coordinator", new_sqlite_classes: ["BusinessCoordinator"] }],
  workflows: [{ binding: "GROWTH_ACTION_WORKFLOW", name: "growth-os-action-v936", class_name: "GrowthActionWorkflow" }],
  queues: {
    producers: [{ binding: "EXECUTION_QUEUE", queue: "growth-os-execution-v936" }],
    consumers: [{
      queue: "growth-os-execution-v936",
      max_batch_size: 10,
      max_batch_timeout: 5,
      max_retries: 5,
      dead_letter_queue: "growth-os-execution-v936-dlq",
      retry_delay: 15,
    }],
  },
  triggers: { crons: ["* * * * *"] },
  vars: {
    GROWTH_OS_REQUIRE_AUTH: "true",
    GROWTH_OS_PUBLIC_ORIGIN: publicOrigin,
    GROWTH_OS_CLOUDFLARE_ACCESS_TEAM_DOMAIN: teamDomain.replace(/\/$/, ""),
    GROWTH_OS_CLOUDFLARE_ACCESS_AUD: accessAud,
    GROWTH_OS_OUTREACH_DAILY_SEND_LIMIT: String(dailyLimit),
    GROWTH_OS_CERTIFICATION_OWNER_EMAIL: certificationOwnerEmail,
    GROWTH_OS_RELEASE_VERSION: productRelease,
    GOOGLE_OAUTH_CLIENT_ID: googleOAuthClientId,
  },
};

const output = path.resolve("wrangler.jsonc");
fs.writeFileSync(output, `${JSON.stringify(config, null, 2)}\n`);
console.log(`Wrote ${output}`);
console.log(publicOrigin ? `Public origin: ${publicOrigin}` : "Public origin intentionally blank for first locked deployment.");
console.log(teamDomain ? "Cloudflare Access verification configured." : "Cloudflare Access not configured yet: GROWTH_OS_REQUIRE_AUTH remains true, so the application stays locked until Access is configured.");

console.log(`Certification-only machine boundary owner: ${certificationOwnerEmail}`);
console.log(googleOAuthClientId ? "Google OAuth client ID configured; deploy/version upload will also require GOOGLE_OAUTH_CLIENT_SECRET." : "Google OAuth client ID is blank; Gmail/GBP/GSC final certification will remain blocked until configured.");
