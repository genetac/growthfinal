import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { compileGrowthProgramFromSources } from "../lib/growth-program-ingestion.ts";
import { compileOpportunityAwareProgramPlan } from "../lib/growth-program-opportunity-bridge.ts";
import { assertProgramGrowthActionBridgeSafety, compileProgramGrowthActionBridge } from "../lib/program-growth-action-bridge.ts";
import { almaChaabBusinessFixture } from "../examples/alma-chaab-growth-program-import.v1.ts";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
function ids() { let value = 0; return () => `id_${++value}`; }

async function fixture({ blocked = false } = {}) {
  const bundle = await compileGrowthProgramFromSources({
    business: almaChaabBusinessFixture(),
    spec: {
      title: "Phase 6 fixture",
      version: 1,
      status: "active",
      sources: [{ key: "source", sourceType: "client-plan", authority: "client-approved", title: "Approved client scope", sourceRef: "fixture:phase6", version: "1", payload: { approved: true } }],
      commitments: [{ key: "website", sourceKey: "source", kind: "approved-plan", workstream: "website", title: "Improve booking conversion path", description: "Improve the owned website booking path", deliverableType: "website-improvement", required: true, priority: "P0", targetStartAt: "2026-08-20T03:00:00.000Z", successMetricKeys: ["bookings", "form_submits"] }],
      constraints: blocked ? [{ key: "access", sourceKey: "source", kind: "access", severity: "blocking", title: "Website write access unavailable", description: "No safe write access", blocksCommitmentKeys: ["website"] }] : [],
    },
    createId: ids(),
    createdAt: "2026-08-20T03:00:00.000Z",
  });
  const source = {
    schemaVersion: 1,
    runId: "strategy_run_phase6",
    businessId: bundle.program.businessId,
    generatedAt: "2026-08-20T03:05:00.000Z",
    nextBestOpportunityId: "opp_conversion",
    boundary: "canonical deterministic evidence",
    opportunities: [{
      opportunityId: "opp_conversion",
      ruleId: "conversion_rule",
      category: "conversion",
      title: "Observed booking-path friction",
      objective: "Improve measured booking conversion",
      priorityScore: 94,
      opportunityScore: 90,
      evidenceClaimIds: ["claim_conversion_1"],
      expectedValue: { low: null, high: null, currency: "EUR", period: "unknown", formula: "", scenarioKind: "unquantified", basis: "Not quantified." },
      actionType: "website.conversion.optimize",
      actionTarget: "https://example.test/reserve",
      actionStatus: "ready",
      isNextBest: true,
    }],
  };
  const opportunityAware = compileOpportunityAwareProgramPlan({ bundle, opportunitySource: source, now: "2026-08-20T03:10:00.000Z" });
  const action = {
    id: "act_conversion",
    opportunityId: "opp_conversion",
    compilerRunId: "strategy_run_phase6",
    actionType: "website.conversion.optimize",
    target: "https://example.test/reserve",
    objective: "Improve measured booking conversion",
    reason: "Observed canonical conversion evidence",
    evidenceClaimIds: ["claim_conversion_1"],
    expectedValue: {},
    confidence: 96,
    risk: 0.08,
    effort: 0.3,
    dependencies: [],
    reversible: true,
    rollback: { method: "restore-previous" },
    approvalPolicy: "human-approval-required-v9.34",
    executionConnector: "growth-os-managed-site",
    implementation: { schemaVersion: 1, kind: "website-conversion-change", target: "reserve" },
    cost: { amount: 0, currency: "EUR", providerCost: 0, basis: "internal" },
    verificationPlan: { method: "independent-observation" },
    measurementPlan: { schemaVersion: 1, method: "window-comparison" },
    idempotencyKey: "b1:conversion:opp_conversion",
    status: "ready",
  };
  return { bundle, source, opportunityAware, action };
}

test("Phase 6 binds approved current Program work to one exact existing canonical GrowthAction", async () => {
  const { bundle, opportunityAware, action } = await fixture();
  const bridge = await compileProgramGrowthActionBridge({ bundle, opportunityBridge: opportunityAware.bridge, executionPlan: opportunityAware.executionPlan, canonicalActions: [action], now: "2026-08-20T03:10:00.000Z" });
  assert.equal(bridge.freshness, "fresh");
  assert.equal(bridge.current?.actionId, "act_conversion");
  assert.equal(bridge.current?.state, "eligible");
  assert.equal(bridge.current?.executionWindow, "now");
  assert.equal(bridge.current?.readiness, "ready");
  assert.ok(bridge.current?.actionContractHash.length === 64);
  assert.ok(bridge.current?.bindingHash.length === 64);
  assert.equal(bridge.current?.actionSnapshot?.id, action.id);
  assert.equal(bridge.rules.explicitCompilationReceiptRequiredBeforePolicy, true);
  assert.equal(bridge.rules.aiCannotCompileGrowthAction, true);
  assertProgramGrowthActionBridgeSafety(bridge);
});

test("Phase 6 does not let a high-priority opportunity bypass an active Program constraint", async () => {
  const { bundle, opportunityAware, action } = await fixture({ blocked: true });
  const bridge = await compileProgramGrowthActionBridge({ bundle, opportunityBridge: opportunityAware.bridge, executionPlan: opportunityAware.executionPlan, canonicalActions: [action], now: "2026-08-20T03:10:00.000Z" });
  assert.equal(bridge.current, null);
  assert.equal(bridge.bindings[0].state, "blocked");
  assert.match(bridge.bindings[0].reasons.join(" "), /constraint-blocked|blocker/i);
});

test("Phase 6 refuses stale opportunity evidence and exact-action/evidence substitution", async () => {
  const { bundle, source, action } = await fixture();
  const staleAware = compileOpportunityAwareProgramPlan({ bundle, opportunitySource: { ...source, generatedAt: "2026-06-01T00:00:00.000Z" }, now: "2026-08-20T03:10:00.000Z" });
  const stale = await compileProgramGrowthActionBridge({ bundle, opportunityBridge: staleAware.bridge, executionPlan: staleAware.executionPlan, canonicalActions: [action], now: "2026-08-20T03:10:00.000Z" });
  assert.equal(stale.current, null);
  assert.equal(stale.bindings[0].state, "stale");

  const { opportunityAware } = await fixture();
  const substituted = await compileProgramGrowthActionBridge({ bundle, opportunityBridge: opportunityAware.bridge, executionPlan: opportunityAware.executionPlan, canonicalActions: [{ ...action, actionType: "website.release.activate", evidenceClaimIds: ["claim_other"] }], now: "2026-08-20T03:10:00.000Z" });
  assert.equal(substituted.current, null);
  assert.equal(substituted.bindings[0].state, "invalid");
  assert.match(substituted.bindings[0].reasons.join(" "), /does not match|missing .* evidence/i);
});

test("Phase 6 bridge is compilation-only and cannot directly approve or execute", () => {
  const source = read("lib/program-growth-action-bridge.ts");
  assert.match(source, /exact already-canonical GrowthAction/i);
  assert.match(source, /explicitCompilationReceiptRequiredBeforePolicy/);
  assert.match(source, /aiCannotCompileGrowthAction/);
  assert.match(source, /directExecutionForbidden/);
  assert.doesNotMatch(source, /runAITaskText\(|sendEmail\(|publishWebsite\(|executeConnector\(|enqueueCurrentActionWorkflow\(/);
});

test("Phase 6 persists an immutable Program → GrowthAction compilation receipt without creating a second action table", () => {
  const schema = read("db/schema.ts");
  const bootstrap = [read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')].join('\n');
  const migration = read("drizzle/0048_program_growth_action_compilation.sql");
  for (const text of [schema, bootstrap, migration]) {
    assert.match(text, /program_growth_action_compilations/);
    assert.match(text, /action_contract_hash/);
    assert.match(text, /binding_hash/);
    assert.match(text, /action_snapshot_json/);
  }
  assert.doesNotMatch(migration, /CREATE TABLE IF NOT EXISTS growth_actions_v2|CREATE TABLE IF NOT EXISTS program_growth_actions\b/i);
});

test("Phase 6 makes active Program scope an authoritative pre-Policy gate while preserving legacy businesses without a Program", () => {
  const product = read("lib/product-data.ts");
  assert.match(product, /loadProgramGrowthActionState/);
  assert.match(product, /programGated/);
  assert.match(product, /selectedProgramActionId/);
  assert.match(product, /latestReceipt\.actionContractHash !== actionContractHash/);
  assert.match(product, /unscoped or merely prioritized Strategy Compiler action cannot bypass/i);
  assert.match(product, /latestStrategyRun\?\.nextBestActionId/);
});

test("Phase 6 exposes explicit phone compilation but reuses the existing Policy\/Approval surface", () => {
  const route = read("app/api/program-actions/route.ts");
  const mobile = read("app/mobile-operator-workspace.tsx");
  assert.match(route, /persistCurrentProgramGrowthActionCompilation/);
  assert.match(route, /actorFromRequest/);
  assert.match(mobile, /Program → GrowthAction/);
  assert.match(mobile, /Compile exact GrowthAction/);
  assert.match(mobile, /Open Policy \/ Approval in Full OS/);
  assert.doesNotMatch(mobile, /approveProgramGrowthAction|executeProgramGrowthAction/);
});

test("Phase 6 projects the Program compilation receipt as the control-plane execution target", () => {
  const state = read("lib/program-growth-action-state.ts");
  const evidence = read("lib/canonical-evidence.ts");
  assert.match(state, /program\.growth-action\.compilation/);
  assert.match(state, /control-plane receipt only/i);
  assert.match(evidence, /compiledProgramActionId/);
  assert.match(evidence, /executionTargetActionId = compiledProgramActionId \|\| nextBestActionId/);
  assert.match(evidence, /currentExecutionActionId: executionTargetActionId/);
  assert.match(evidence, /connectorRunActionId !== executionTargetActionId/);
  assert.match(evidence, /verificationActionId !== executionTargetActionId/);
});

test("Phase 6 keeps pre-Policy preparation and public approval aligned to Program scope", () => {
  const connector = read("lib/connector-framework.ts");
  const wordpress = read("lib/wordpress-action-preparation.ts");
  const publicApi = read("lib/public-api-resources.ts");
  const product = read("lib/product-data.ts");
  assert.match(connector, /programActionState\.state === "compiled"/);
  assert.match(connector, /Active Growth Program scope is authoritative/i);
  assert.match(wordpress, /currentWordPressPreparationActionId/);
  assert.match(wordpress, /ready-to-compile/);
  assert.match(wordpress, /Program compilation receipt.*stale/i);
  assert.match(publicApi, /exact current Program-scoped GrowthAction with a matching compilation receipt/i);
  assert.match(product, /exact canonical GrowthAction currently bound to approved Growth Program scope/i);
});
