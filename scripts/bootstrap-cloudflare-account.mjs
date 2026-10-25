import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { runWrangler } from "./cloudflare-command.mjs";
import { currentDeploymentState } from "./cloudflare-deployment-state.mjs";
import { productRelease, releaseGuard } from "./product-release.mjs";

const release = productRelease;
const guard = releaseGuard("PROVISION");
const args = process.argv.slice(2);
const value = (name, fallback = "") => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? String(args[index + 1] || "").trim() : fallback;
};
const mode = value("mode", "check");
if (!["check", "plan", "provision"].includes(mode)) throw new Error("--mode must be check|plan|provision");

const workerName = value("worker-name", process.env.GROWTH_OS_WORKER_NAME || "growth-os-unified");
const databaseName = value("database-name", process.env.GROWTH_OS_D1_DATABASE_NAME || "growth-os-d1");
const bucketName = value("bucket-name", process.env.GROWTH_OS_R2_BUCKET_NAME || "growth-os-r2");
const queueName = value("queue-name", "growth-os-execution-v936");
const dlqName = value("dlq-name", "growth-os-execution-v936-dlq");
const workflowName = value("workflow-name", "growth-os-action-v936");
const publicOrigin = value("origin", process.env.GROWTH_OS_PUBLIC_ORIGIN || "");
const teamDomain = value("access-team-domain", process.env.GROWTH_OS_CLOUDFLARE_ACCESS_TEAM_DOMAIN || "");
const accessAud = value("access-aud", process.env.GROWTH_OS_CLOUDFLARE_ACCESS_AUD || "");
const ownerEmail = value("certification-owner-email", process.env.GROWTH_OS_CERTIFICATION_OWNER_EMAIL || "");
const googleClientId = value("google-oauth-client-id", process.env.GOOGLE_OAUTH_CLIENT_ID || "");

const record = {
  release,
  kind: "cloudflare-account-bootstrap",
  mode,
  startedAt: new Date().toISOString(),
  requested: { workerName, databaseName, bucketName, queueName, dlqName, workflowName },
  checks: [],
  commands: [],
  status: "running",
};
const check = (id, state, detail, extra = {}) => {
  record.checks.push({ id, state, detail, ...extra });
};
const command = (label, text) => record.commands.push({ label, command: text });
const safeJson = (text, label) => {
  try { return JSON.parse(text); } catch { throw new Error(`${label} did not return valid JSON.`); }
};
const exactLine = (text, wanted) => String(text || "").split(/\r?\n/).some((line) => line.trim().split(/\s+/).includes(wanted));

function listD1() {
  const payload = safeJson(runWrangler(["d1", "list", "--json"]), "wrangler d1 list --json");
  return Array.isArray(payload) ? payload : Array.isArray(payload?.result) ? payload.result : [];
}
function findD1(rows) {
  return rows.find((row) => String(row?.name || row?.database_name || "").trim() === databaseName) || null;
}
function r2Exists() {
  try { runWrangler(["r2", "bucket", "info", bucketName, "--json"]); return true; }
  catch (error) {
    if (/not found|does not exist|404/i.test(error instanceof Error ? error.message : String(error))) return false;
    throw error;
  }
}
function queueList() { return runWrangler(["queues", "list"]); }
function workflowList() {
  try { return runWrangler(["workflows", "list"]); }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/no workflows|not found|does not exist/i.test(message)) return "";
    throw error;
  }
}
function writeEvidence() {
  record.completedAt = new Date().toISOString();
  const unsigned = JSON.stringify(record, null, 2) + "\n";
  record.evidenceSha256 = createHash("sha256").update(unsigned).digest("hex");
  mkdirSync(".growth-os-certification", { recursive: true });
  const out = resolve(`.growth-os-certification/v1-account-bootstrap-${release}.json`);
  writeFileSync(out, JSON.stringify(record, null, 2) + "\n");
  console.log(`Bootstrap evidence: ${out}`);
  return out;
}

try {
  runWrangler(["whoami"]);
  check("cloudflare-auth", "ready", "Wrangler authenticated successfully to a Cloudflare account.");
  check("certification-owner", /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail) ? "ready" : "blocked", /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail) ? `Certification owner is ${ownerEmail}.` : "Set --certification-owner-email to the hosted workspace owner before generating production config.");
  check("google-oauth-client", googleClientId ? "ready" : "waiting", googleClientId ? "Google OAuth client ID is available for Gmail/GBP/GSC setup." : "Google OAuth client ID is not configured yet; final Gmail/GBP/GSC certification will remain pending.");

  let d1Rows = listD1();
  let d1 = findD1(d1Rows);
  let hasR2 = r2Exists();
  let queues = queueList();
  let hasQueue = exactLine(queues, queueName) || queues.includes(queueName);
  let hasDlq = exactLine(queues, dlqName) || queues.includes(dlqName);
  const deployment = currentDeploymentState();
  let workflows = deployment.exists ? workflowList() : "";
  let hasWorkflow = deployment.exists && workflows.includes(workflowName);

  if (mode === "provision") {
    if (process.env.GROWTH_OS_ALLOW_ACCOUNT_PROVISION !== guard) {
      throw new Error(`Refusing Cloudflare resource creation. Set GROWTH_OS_ALLOW_ACCOUNT_PROVISION=${guard} for this exact invocation.`);
    }
    if (!d1) {
      console.log(`Creating D1 database ${databaseName} in EU jurisdiction…`);
      runWrangler(["d1", "create", databaseName, "--jurisdiction", "eu"], { inherit: true });
      d1Rows = listD1(); d1 = findD1(d1Rows);
      if (!d1) throw new Error(`D1 ${databaseName} was created but could not be found afterward.`);
    }
    if (!hasR2) {
      console.log(`Creating R2 bucket ${bucketName}…`);
      runWrangler(["r2", "bucket", "create", bucketName, "--jurisdiction", "eu"], { inherit: true });
      hasR2 = r2Exists();
      if (!hasR2) throw new Error(`R2 bucket ${bucketName} was not observable after creation.`);
    }
    if (!hasQueue) {
      console.log(`Creating execution Queue ${queueName}…`);
      runWrangler(["queues", "create", queueName], { inherit: true });
    }
    if (!hasDlq) {
      console.log(`Creating Dead Letter Queue ${dlqName}…`);
      runWrangler(["queues", "create", dlqName], { inherit: true });
    }
    queues = queueList();
    hasQueue = queues.includes(queueName);
    hasDlq = queues.includes(dlqName);
  }

  const databaseId = String(d1?.uuid || d1?.id || d1?.database_id || "").trim();
  check("d1", d1 && databaseId ? "ready" : "blocked", d1 && databaseId ? `${databaseName} exists (${databaseId}).` : `${databaseName} does not exist yet.`);
  check("r2", hasR2 ? "ready" : "blocked", hasR2 ? `${bucketName} exists.` : `${bucketName} does not exist yet.`);
  check("queue", hasQueue ? "ready" : "blocked", hasQueue ? `${queueName} exists.` : `${queueName} does not exist yet.`);
  check("dlq", hasDlq ? "ready" : "blocked", hasDlq ? `${dlqName} exists.` : `${dlqName} does not exist yet.`);
  check("worker", deployment.exists ? "ready" : "waiting", deployment.exists ? "A Worker deployment already exists; use the upgrade launch path." : "No Worker exists yet; the first production deploy will create the Worker and Durable Object lifecycle.");
  check("workflow", deployment.exists ? (hasWorkflow ? "ready" : "blocked") : "waiting", deployment.exists ? (hasWorkflow ? `${workflowName} is associated with the deployed account.` : `${workflowName} was not observed. Re-check after a correct Worker deployment.`) : "Workflow provisioning is verified after the first Worker deployment.");

  if (databaseId) {
    const configureArgs = [
      "node", "scripts/prepare-cloudflare-launch.mjs",
      "--database-id", databaseId,
      "--database-name", databaseName,
      "--bucket-name", bucketName,
      "--worker-name", workerName,
      "--certification-owner-email", ownerEmail,
    ];
    if (publicOrigin) configureArgs.push("--origin", publicOrigin);
    if (teamDomain) configureArgs.push("--access-team-domain", teamDomain);
    if (accessAud) configureArgs.push("--access-aud", accessAud);
    if (googleClientId) configureArgs.push("--google-oauth-client-id", googleClientId);
    command("Generate deploy config", configureArgs.map((part) => /\s/.test(part) ? JSON.stringify(part) : part).join(" "));
    if (mode === "provision" && ownerEmail) {
      const result = runWrangler(["--version"]); // verify local CLI remains executable before config generation
      void result;
      const { spawnSync } = await import("node:child_process");
      const configured = spawnSync(process.execPath, configureArgs.slice(1), { cwd: process.cwd(), stdio: "inherit", encoding: "utf8" });
      if (configured.status !== 0 || configured.error) throw new Error("Cloudflare launch configuration generation failed after resource provisioning.");
    }
  }

  command("Set credential-vault secret", "npx wrangler versions secret put GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY");
  command("Set certification service secret", "npx wrangler versions secret put GROWTH_OS_CERTIFICATION_SERVICE_KEY");
  command("Set Google OAuth secret", "npx wrangler versions secret put GOOGLE_OAUTH_CLIENT_SECRET");
  command("Verify secrets", "npm run cloudflare:secrets:check");
  command("Check launch config", "npm run launch:check");
  command("Plan production launch", "npm run production:launch -- --mode plan");

  const blocked = record.checks.filter((item) => item.state === "blocked").length;
  const waiting = record.checks.filter((item) => item.state === "waiting").length;
  record.status = blocked ? "blocked" : waiting ? "ready-for-first-deploy" : "ready";
  if (mode === "plan") {
    console.log("\nProvisioning plan:");
    if (!d1) console.log(`  npx wrangler d1 create ${databaseName} --jurisdiction eu`);
    if (!hasR2) console.log(`  npx wrangler r2 bucket create ${bucketName} --jurisdiction eu`);
    if (!hasQueue) console.log(`  npx wrangler queues create ${queueName}`);
    if (!hasDlq) console.log(`  npx wrangler queues create ${dlqName}`);
    for (const item of record.commands) console.log(`  ${item.command}`);
  }
} catch (error) {
  record.status = "failed";
  record.error = error instanceof Error ? error.message : String(error);
  console.error(record.error);
  process.exitCode = 1;
} finally {
  writeEvidence();
  console.log(`Bootstrap status: ${record.status}`);
}
