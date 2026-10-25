import { env } from "cloudflare:workers";
import { runtimeValue } from "./runtime";
import productConfig from "../product.config.json" with { type: "json" };

export type RuntimeLaunchCheck = { id: string; label: string; state: "ready" | "blocked" | "warning"; detail: string };

function hasBinding(name: string) {
  return Boolean((env as unknown as Record<string, unknown>)[name]);
}
function isHttps(value: string) {
  try { return new URL(value).protocol === "https:"; } catch { return false; }
}

function validEncryptionKey(value: string) {
  if (!value) return false;
  try {
    const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    return atob(padded).length === 32;
  } catch { return false; }
}
function validAccessDomain(value: string) {
  try { const url = new URL(value); return url.protocol === "https:" && url.hostname.endsWith(".cloudflareaccess.com"); } catch { return false; }
}
async function d1SchemaCheck() {
  const db = (env as unknown as { DB?: D1Database }).DB;
  if (!db) return { ok: false, detail: "D1 DB binding is unavailable." };
  try {
    const required = ["businesses", "business_digital_twins", "provider_connections", "hosted_mobile_prospects", "agency_proposals", "execution_workflows", "business_outcome_receipts", "business_outcome_receipt_events", "resource_allocation_scenarios", "ai_router_routes", "ai_task_runs", "monitoring_profiles", "monitoring_runs", "monitoring_change_events", "continuous_autopilot_runs", "agency_attention_states", "production_certification_runs", "growth_programs", "program_sources", "program_commitments", "program_growth_action_compilations", "program_verification_receipts", "real_client_closed_loop_certifications", "real_client_activation_sessions", "analysis_artifacts"];
    const rows = await db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name IN (${required.map(() => "?").join(",")})`).bind(...required).all<{ name: string }>();
    const names = new Set((rows.results || []).map((row) => row.name));
    const missing = required.filter((name) => !names.has(name));
    return missing.length ? { ok: false, detail: `D1 is reachable but missing required table(s): ${missing.join(", ")}. Apply v0.59 core migrations through 0044 and Growth Program / Phase 9 plus versioned-analysis migrations through 0052 before real-client production activation.` } : { ok: true, detail: "D1 is reachable and core v1.0 RC plus Growth Program, Program proof, Phase 8 certification and Phase 9 activation and versioned analysis-artifact tables are present." };
  } catch (error) {
    return { ok: false, detail: `D1 runtime check failed: ${error instanceof Error ? error.message : "unknown error"}` };
  }
}

export async function productionLaunchReadiness() {
  const d1 = await d1SchemaCheck();
  const checks: RuntimeLaunchCheck[] = [
    { id: "auth", label: "Hosted authentication", state: runtimeValue("GROWTH_OS_REQUIRE_AUTH").toLowerCase() === "true" ? "ready" : "blocked", detail: runtimeValue("GROWTH_OS_REQUIRE_AUTH").toLowerCase() === "true" ? "Growth OS refuses unauthenticated hosted access." : "Set GROWTH_OS_REQUIRE_AUTH=true before production use." },
    { id: "origin", label: "Public HTTPS origin", state: isHttps(runtimeValue("GROWTH_OS_PUBLIC_ORIGIN")) ? "ready" : "blocked", detail: isHttps(runtimeValue("GROWTH_OS_PUBLIC_ORIGIN")) ? runtimeValue("GROWTH_OS_PUBLIC_ORIGIN") : "Configure the final HTTPS Growth OS origin before OAuth callbacks are used." },
    { id: "release", label: "Runtime release identity", state: runtimeValue("GROWTH_OS_RELEASE_VERSION") === productConfig.unifiedVersion ? "ready" : "blocked", detail: runtimeValue("GROWTH_OS_RELEASE_VERSION") === productConfig.unifiedVersion ? `Running Worker identifies itself as Growth OS ${productConfig.unifiedVersion}.` : `Set GROWTH_OS_RELEASE_VERSION=${productConfig.unifiedVersion}; observed ${runtimeValue("GROWTH_OS_RELEASE_VERSION") || "blank"}.` },
    { id: "access", label: "Cloudflare Access JWT", state: validAccessDomain(runtimeValue("GROWTH_OS_CLOUDFLARE_ACCESS_TEAM_DOMAIN")) && Boolean(runtimeValue("GROWTH_OS_CLOUDFLARE_ACCESS_AUD")) ? "ready" : "blocked", detail: validAccessDomain(runtimeValue("GROWTH_OS_CLOUDFLARE_ACCESS_TEAM_DOMAIN")) && runtimeValue("GROWTH_OS_CLOUDFLARE_ACCESS_AUD") ? "Access team domain and application AUD are configured for Worker-side JWT verification." : "Configure a valid https://<team>.cloudflareaccess.com team domain + application AUD before exposing the Worker." },
    { id: "encryption", label: "Credential encryption", state: validEncryptionKey(runtimeValue("GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY")) ? "ready" : "blocked", detail: validEncryptionKey(runtimeValue("GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY")) ? "Credential vault key decodes to exactly 32 bytes." : "Configure a stable base64/base64url 32-byte credential-encryption key before storing OAuth refresh tokens." },
    { id: "certification-service", label: "Certification-only machine boundary", state: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(runtimeValue("GROWTH_OS_CERTIFICATION_OWNER_EMAIL")) && Boolean(runtimeValue("GROWTH_OS_CERTIFICATION_SERVICE_KEY")) ? "ready" : "blocked", detail: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(runtimeValue("GROWTH_OS_CERTIFICATION_OWNER_EMAIL")) && runtimeValue("GROWTH_OS_CERTIFICATION_SERVICE_KEY") ? "A separate machine-only secret can authenticate final certification through /api/launch/* without becoming a general workspace session." : "Configure GROWTH_OS_CERTIFICATION_OWNER_EMAIL and the GROWTH_OS_CERTIFICATION_SERVICE_KEY Worker secret before final live certification." },
    { id: "google-oauth", label: "Google OAuth runtime", state: runtimeValue("GOOGLE_OAUTH_CLIENT_ID") && runtimeValue("GOOGLE_OAUTH_CLIENT_SECRET") ? "ready" : "warning", detail: runtimeValue("GOOGLE_OAUTH_CLIENT_ID") && runtimeValue("GOOGLE_OAUTH_CLIENT_SECRET") ? "Google OAuth can be used for Gmail, GBP, per-business Search Console and GA4 connections." : "Google OAuth is not configured; client first-party connections and Gmail delivery will remain unavailable." },
    { id: "d1", label: "D1 + migrations", state: d1.ok ? "ready" : "blocked", detail: d1.detail },
    { id: "r2", label: "R2 artifact storage", state: hasBinding("BUCKET") ? "ready" : "blocked", detail: hasBinding("BUCKET") ? "R2 BUCKET binding is available." : "R2 BUCKET binding is unavailable." },
    { id: "durable-object", label: "Business coordinator", state: hasBinding("BUSINESS_COORDINATOR") ? "ready" : "blocked", detail: hasBinding("BUSINESS_COORDINATOR") ? "Durable Object coordinator binding is available." : "BUSINESS_COORDINATOR Durable Object binding is unavailable." },
    { id: "workflow", label: "Durable workflow", state: hasBinding("GROWTH_ACTION_WORKFLOW") ? "ready" : "blocked", detail: hasBinding("GROWTH_ACTION_WORKFLOW") ? "Growth Action Workflow binding is available." : "GROWTH_ACTION_WORKFLOW binding is unavailable." },
    { id: "queue", label: "Execution queue", state: hasBinding("EXECUTION_QUEUE") ? "ready" : "blocked", detail: hasBinding("EXECUTION_QUEUE") ? "Execution Queue binding is available." : "EXECUTION_QUEUE binding is unavailable." },
  ];
  const blocked = checks.filter((check) => check.state === "blocked").length;
  const warning = checks.filter((check) => check.state === "warning").length;
  return { engineVersion: productConfig.unifiedVersion, status: blocked ? "blocked" : warning ? "ready-with-warnings" : "ready", ready: checks.filter((check) => check.state === "ready").length, blocked, warning, checks, boundary: "This passive check inspects the running deployment and its bindings. Use the v1.0 RC active certification probe to prove D1/R2/Durable Object/Queue/Workflow round-trips. It still does not prove Google/Cloudflare account billing limits, DNS propagation, provider approvals, or client connector credentials." };
}
