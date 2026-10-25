import { writeFileSync } from "node:fs";
import { productRelease } from "./product-release.mjs";

const manualChecks = [
  ["android_interruption_resume", "Device and browser", "Interrupt active research, reopen Scout, and confirm the same business, locked seed, cursor and captured evidence resume without restart."],
  ["live_google_extractor_canary", "Live public sources", "Run a live Google query with normal results and confirm the extractor canary passes; suspect layouts must pause without storing false empty evidence."],
  ["live_google_block_taxonomy", "Live public sources", "Verify consent/CAPTCHA/unusual-traffic is Blocked with operator recovery and preserved evidence."],
  ["worker_tab_close_recovery", "Device and browser", "Close the active Google worker tab and confirm tab-closed classification plus exact cursor/evidence resume."],
  ["live_maps_rekvizitai_confirmation", "Live public sources", "Find one business; verify Maps + Rekvizitai populate the confirmation card before Confirm/Decline; Confirm starts the full canonical lifecycle and Decline does not."],
  ["android_maps_scan", "Device and browser", "Scan one bounded live Google Maps result list from a supported phone/browser host."],
  ["agency_queue_isolation", "Agency scope", "Queue two or more clients and prove one global Google lease, cooldown/query limits, context restoration, and no cross-client raw-evidence leakage."],
  ["hosted_prospect_sync", "Hosted/client operations", "Confirm Scout outbox sync survives browser restart and hosted state reconciles safely."],
  ["proposal_roundtrip", "Hosted/client operations", "Create, send, accept/decline and observe proposal state round-trip."],
  ["managed_client_onboarding", "Hosted/client operations", "Convert an accepted test prospect and complete managed-client launch."],
  ["google_oauth_gmail", "Hosted/client operations", "Connect Gmail send-only OAuth and send one controlled reviewed test email."],
  ["google_oauth_gbp", "Hosted/client operations", "Connect one authorized GBP location and import first-party performance."],
  ["google_oauth_search_console", "Hosted/client operations", "Connect one authorized Search Console property and sync measurements."],
  ["google_oauth_ga4", "Hosted/client operations", "Connect one authorized GA4 property and sync measurements."],
  ["governed_wordpress_execution", "Hosted/client operations", "On a controlled WordPress sandbox, approve and execute one reversible compatible change."],
  ["verification_receipt", "Hosted/client operations", "Confirm independent public/REST verification receipt exists for the controlled change."],
  ["continuous_autopilot", "Hosted/client operations", "Run a due monitoring profile and confirm policy cannot self-create approval."],
  ["agency_attention_queue", "Hosted/client operations", "Confirm a real follow-up/failure/approval appears and opens the correct workspace."],
  ["backup_restore_drill", "Production operations", "Run production backup plus isolated restore drill successfully."],
  ["worker_rollback_drill", "Production operations", "Exercise a controlled Worker rollback and confirm liveness afterward."],
  ["alma_chaab_closed_loop", "Real client", "Complete the Alma Chaab research → managed action → approval → application → independent verification → observed outcome → next-decision loop without claiming unsupported causality."],
];

const matrix = {
  schemaVersion: 1,
  release: productRelease,
  generatedAt: new Date().toISOString(),
  boundary: "Automated source/build checks do not imply real-device, live-source, OAuth, external execution, production rollback, or real-client certification.",
  automatedGroups: [
    "clean dependency marker", "typecheck", "lint", "production build", "repository regression suite",
    "runtime checksums", "release identity derivation", "projection unit tests", "artifact validation",
    "rc29 certification compatibility", "rc30 agency convergence"
  ],
  manualChecks: manualChecks.map(([id, group, evidence]) => ({ id, group, requiredForFinal: true, evidence })),
};

const manual = {
  schemaVersion: 1,
  release: productRelease,
  status: "pending",
  operator: "",
  device: "",
  completedAt: "",
  releaseFingerprint: "",
  checks: matrix.manualChecks.map(({ id, group, evidence }) => ({ id, group, status: "pending", evidence, receipt: "" })),
};

writeFileSync("V1-CERTIFICATION-MATRIX.json", JSON.stringify(matrix, null, 2) + "\n");
writeFileSync("V1-MANUAL-CERTIFICATION.template.json", JSON.stringify(manual, null, 2) + "\n");
console.log(`Generated v1 certification matrix + manual template for ${productRelease}.`);
