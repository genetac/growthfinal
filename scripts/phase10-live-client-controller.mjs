import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { computeReleaseFingerprint } from "./release-fingerprint.mjs";
import { productRelease, releaseGuard } from "./product-release.mjs";

const release = productRelease;
const mutationGuard = releaseGuard("GO-LIVE");
const args = process.argv.slice(2);
const value = (name, fallback = "") => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? String(args[index + 1] || "").trim() : fallback;
};
const mode = value("mode", "plan");
const businessId = value("business-id", process.env.GROWTH_OS_LIVE_BUSINESS_ID || "");
const origin = value("origin", process.env.GROWTH_OS_PUBLIC_ORIGIN || process.env.GROWTH_OS_CERTIFICATION_ORIGIN || "").replace(/\/+$/g, "");
const allowedModes = new Set(["plan", "preflight", "deploy", "certify", "status"]);
if (!allowedModes.has(mode)) throw new Error("--mode must be plan|preflight|deploy|certify|status");

const fingerprint = computeReleaseFingerprint();
const hashText = (text) => createHash("sha256").update(String(text || ""), "utf8").digest("hex");
const evidenceDir = resolve(".growth-os-certification");
const evidencePath = resolve(evidenceDir, `phase10-first-live-client-run-${release}.json`);
const sourceEvidencePath = resolve(evidenceDir, `v1-source-certification-${release}.json`);
const launchEvidencePath = resolve(evidenceDir, `v1-launch-controller-${release}.json`);
const liveEvidencePath = resolve(evidenceDir, `v1-live-certification-${release}.json`);

const record = {
  schemaVersion: 1,
  release,
  phase: "10",
  kind: "first-live-client-run-controller",
  mode,
  startedAt: new Date().toISOString(),
  releaseFingerprint: fingerprint.sha256,
  businessIdSha256: businessId ? hashText(businessId) : "",
  origin: /^https:\/\//i.test(origin) ? origin : "",
  boundary: "Phase 10 orchestrates deployment/certification only through the already-certified production launch controller, then hands control to the existing Phase 9 phone activation and canonical Policy/Approval/Workflow/Verification/Outcome chain. It never approves or executes a client GrowthAction itself and never stores secret values.",
  steps: [],
  status: "running",
  next: "",
};

function run(label, command, commandArgs = [], extraEnv = {}) {
  const started = Date.now();
  const result = spawnSync(command, commandArgs, {
    cwd: process.cwd(),
    encoding: "utf8",
    stdio: "inherit",
    env: { ...process.env, ...extraEnv },
  });
  const ok = result.status === 0 && !result.error;
  record.steps.push({ label, ok, durationMs: Date.now() - started });
  if (!ok) throw new Error(`${label} failed.`);
}

function loadJson(path) {
  if (!existsSync(path)) return null;
  try { return JSON.parse(readFileSync(path, "utf8")); }
  catch { return null; }
}

function requireMutationGuard() {
  if (String(process.env.GROWTH_OS_PHASE10_ALLOW_LIVE_MUTATION || "").trim() !== mutationGuard) {
    throw new Error(`Refusing Phase 10 live mutation. Set GROWTH_OS_PHASE10_ALLOW_LIVE_MUTATION=${mutationGuard} for the exact deploy/certify invocation.`);
  }
}

function writeSummary() {
  const summaryPath = String(process.env.GITHUB_STEP_SUMMARY || "").trim();
  if (!summaryPath) return;
  const mobileUrl = record.origin && businessId
    ? `${record.origin}/mobile?businessId=${encodeURIComponent(businessId)}&tab=today`
    : "";
  const lines = [
    "## Growth OS Phase 10 — first live client",
    "",
    `- Mode: \`${mode}\``,
    `- Status: **${record.status}**`,
    `- Release: \`${release}\``,
    `- Next: ${record.next || "Review the evidence artifact."}`,
  ];
  if (mobileUrl) lines.push(`- Mobile operator: ${mobileUrl}`);
  lines.push("", "Phase 10 does not approve or execute a client action. Client arming and all external mutations remain behind the existing Phase 9 + Policy/Approval/Workflow boundary.");
  writeFileSync(summaryPath, `${lines.join("\n")}\n`, { flag: "a" });
}

try {
  if (mode === "plan") {
    record.plan = [
      "Run Phase 10 preflight on the exact source candidate.",
      "Deploy/certify through the existing production:launch controller only.",
      "Open the deployed Mobile Operator for the exact managed business.",
      "Resolve Phase 9 activation gates and arm the exact live client fingerprint from the phone.",
      "Continue through canonical Policy/Approval/Workflow/Verification/Outcome; Phase 10 never bypasses those layers.",
      "Close the loop only after a real primary business outcome and a later evidence-informed next decision exist.",
    ];
    record.status = "planned";
    record.next = "Run npm run live-client:preflight.";
  } else if (mode === "preflight") {
    run("launch configuration check", "npm", ["run", "launch:check"]);
    run("clean source certification", "npm", ["run", "certify:source"]);
    run("production launch plan", "npm", ["run", "production:launch", "--", "--mode", "plan"]);
    const source = loadJson(sourceEvidencePath);
    if (!source || source.status !== "passed" || source.release !== release) throw new Error("Passing source certification evidence was not produced by preflight.");
    if (source.releaseFingerprint !== fingerprint.sha256) throw new Error("Source changed during Phase 10 preflight; rerun source certification.");
    if (!existsSync(resolve("drizzle/0051_real_client_production_activation.sql"))) throw new Error("Phase 9 migration 0051 is missing; refusing first-live-client preflight.");
    record.sourceEvidence = { path: sourceEvidencePath, evidenceSha256: source.evidenceSha256 || "", releaseFingerprint: source.releaseFingerprint };
    record.status = "preflight-passed";
    record.next = "Run npm run live-client:deploy with the explicit Phase 10 live-mutation guard, or trigger the Phase 10 GitHub workflow from the phone.";
  } else if (mode === "deploy") {
    requireMutationGuard();
    run("controlled production deployment + live infrastructure certification", "npm", ["run", "production:launch", "--", "--mode", "auto"], {
      GROWTH_OS_ALLOW_PRODUCTION_LAUNCH: releaseGuard("LAUNCH"),
    });
    const launch = loadJson(launchEvidencePath);
    const live = loadJson(liveEvidencePath);
    if (!launch || launch.status !== "passed") throw new Error("Production launch controller did not produce passing launch evidence.");
    if (!live || live.status !== "passed") throw new Error("Production deployment did not produce passing live certification evidence.");
    record.launchEvidence = { path: launchEvidencePath, evidenceSha256: launch.evidenceSha256 || "", resolvedMode: launch.resolvedMode || launch.mode || "" };
    record.liveEvidence = { path: liveEvidencePath, evidenceSha256: live.evidenceSha256 || "", workerVersionId: live.health?.workerVersion?.id || "" };
    record.status = "production-certified";
    record.next = businessId && record.origin
      ? `Open ${record.origin}/mobile?businessId=${encodeURIComponent(businessId)}&tab=today and resolve the Phase 9 activation card.`
      : "Open the deployed Mobile Operator, select the real managed business, and resolve the Phase 9 activation card.";
  } else if (mode === "certify") {
    requireMutationGuard();
    run("active live infrastructure recertification", "npm", ["run", "production:launch", "--", "--mode", "certify"], {
      GROWTH_OS_ALLOW_PRODUCTION_LAUNCH: releaseGuard("LAUNCH"),
    });
    const live = loadJson(liveEvidencePath);
    if (!live || live.status !== "passed") throw new Error("Active production recertification did not produce passing live evidence.");
    record.liveEvidence = { path: liveEvidencePath, evidenceSha256: live.evidenceSha256 || "", workerVersionId: live.health?.workerVersion?.id || "" };
    record.status = "production-certified";
    record.next = "Continue in Mobile Operator → Phase 9 production activation. Do not execute a client action from this controller.";
  } else if (mode === "status") {
    const source = loadJson(sourceEvidencePath);
    const launch = loadJson(launchEvidencePath);
    const live = loadJson(liveEvidencePath);
    record.observedEvidence = {
      source: source ? { status: source.status || "unknown", release: source.release || "", evidenceSha256: source.evidenceSha256 || "" } : null,
      launch: launch ? { status: launch.status || "unknown", release: launch.release || "", evidenceSha256: launch.evidenceSha256 || "" } : null,
      live: live ? { status: live.status || "unknown", release: live.release || "", evidenceSha256: live.evidenceSha256 || "", workerVersionId: live.health?.workerVersion?.id || "" } : null,
    };
    if (live?.status === "passed" && live?.release === release) {
      record.status = "production-certified";
      record.next = businessId && record.origin
        ? `Open ${record.origin}/mobile?businessId=${encodeURIComponent(businessId)}&tab=today and continue with Phase 9.`
        : "Continue with Phase 9 in the deployed Mobile Operator.";
    } else if (source?.status === "passed" && source?.release === release) {
      record.status = "source-certified";
      record.next = "Deploy the exact certified source through npm run live-client:deploy.";
    } else {
      record.status = "not-certified";
      record.next = "Run npm run live-client:preflight.";
    }
  }
} catch (error) {
  record.status = "failed";
  record.error = error instanceof Error ? error.message : String(error);
  console.error(record.error);
  process.exitCode = 1;
} finally {
  record.completedAt = new Date().toISOString();
  const canonical = JSON.stringify(record, null, 2) + "\n";
  record.evidenceSha256 = createHash("sha256").update(canonical).digest("hex");
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(evidencePath, JSON.stringify(record, null, 2) + "\n");
  writeSummary();
  console.log(`Phase 10 evidence: ${evidencePath}`);
  console.log(`Status: ${record.status}`);
  if (record.next) console.log(`Next: ${record.next}`);
}
