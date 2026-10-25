import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { compileGrowthProgramFromSources } from "../lib/growth-program-ingestion.ts";
import {
  assertProgramOpportunityBridgeSafety,
  compileOpportunityAwareProgramPlan,
  compileProgramOpportunityBridge,
} from "../lib/growth-program-opportunity-bridge.ts";
import { almaChaabBusinessFixture } from "../examples/alma-chaab-growth-program-import.v1.ts";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
function ids() { let value = 0; return () => `id_${++value}`; }

async function bundleWith({ authority = false, blocked = false } = {}) {
  return compileGrowthProgramFromSources({
    business: almaChaabBusinessFixture(),
    spec: {
      title: "Opportunity bridge fixture",
      version: 1,
      sources: [{ key: "source", sourceType: "operator-note", authority: "operator-approved", title: "Approved fixture", sourceRef: "fixture:phase5", version: "1", payload: { approved: true } }],
      commitments: [
        { key: "website", sourceKey: "source", kind: "approved-plan", workstream: "website", title: "Improve booking website", description: "Improve the owned website conversion surface", deliverableType: "website-improvement", required: true, priority: "P1", successMetricKeys: ["bookings", "form_submits"] },
        { key: "ranking", sourceKey: "source", kind: "approved-plan", workstream: "content", title: "Review average position", description: "Diagnostic search review", deliverableType: "diagnostic-review", required: true, priority: "P1", successMetricKeys: ["average_position"] },
        ...(authority ? [{ key: "authority", sourceKey: "source", kind: "approved-plan", workstream: "authority", title: "Qualify legitimate local authority source", description: "Evidence-backed authority work", deliverableType: "authority-opportunity", required: false, priority: "P2", successMetricKeys: ["verified_thematic_backlinks"] }] : []),
      ],
      constraints: blocked ? [{ key: "website-blocker", sourceKey: "source", kind: "access", severity: "blocking", title: "Website access unavailable", description: "No safe write access", blocksCommitmentKeys: ["website"] }] : [],
    },
    createId: ids(),
    createdAt: "2026-08-19T20:00:00.000Z",
  });
}

function source(opportunities, generatedAt = "2026-08-20T00:00:00.000Z") {
  return {
    schemaVersion: 1,
    runId: "strategy_run_1",
    businessId: "business_alma_chaab",
    generatedAt,
    nextBestOpportunityId: opportunities[0]?.opportunityId || null,
    boundary: "Canonical deterministic evidence only. AI is not a trigger.",
    opportunities: opportunities.map((item, index) => ({
      opportunityId: item.opportunityId,
      ruleId: item.ruleId || `rule_${index}`,
      category: item.category,
      title: item.title,
      objective: item.objective || "Improve measured business outcome",
      priorityScore: item.priorityScore,
      opportunityScore: item.opportunityScore ?? item.priorityScore,
      evidenceClaimIds: item.evidenceClaimIds || [`claim_${index}`],
      expectedValue: { low: null, high: null, currency: "EUR", period: "unknown", formula: "", scenarioKind: "unquantified", basis: "Not quantified." },
      actionType: item.actionType,
      actionTarget: item.actionTarget || "https://example.test",
      actionStatus: item.actionStatus || "ready",
      isNextBest: index === 0,
    })),
  };
}

function item(plan, title) {
  return plan.windows.flatMap((window) => window.items).find((candidate) => candidate.title === title);
}

test("Phase 5 binds fresh canonical opportunities to approved Program scope using deterministic workstream/metric rules", async () => {
  const bundle = await bundleWith();
  const bridge = compileProgramOpportunityBridge({
    bundle,
    opportunitySource: source([{ opportunityId: "opp_site", category: "conversion", title: "Establish an owned business website", priorityScore: 92, actionType: "website.site.create", evidenceClaimIds: ["claim_domain_missing"] }]),
    now: "2026-08-20T00:19:00.000Z",
  });
  assert.equal(bridge.freshness, "fresh");
  assert.equal(bridge.bindings.length, 1);
  assert.equal(bridge.bindings[0].commitmentTitle, "Improve booking website");
  assert.equal(bridge.bindings[0].commitmentWorkstream, "website");
  assert.ok(bridge.bindings[0].alignmentScore >= 60);
  assert.equal(bridge.observedSignals.length, 1);
  assert.deepEqual(bridge.observedSignals[0].evidenceClaimIds, ["claim_domain_missing"]);
  assert.equal(bridge.nextBest.scopeState, "in-program");
  assertProgramOpportunityBridgeSafety(bridge);
});

test("Phase 5 leaves evidence-backed opportunities outside approved scope unscoped rather than inventing commitments", async () => {
  const bundle = await bundleWith();
  const before = JSON.stringify(bundle);
  const bridge = compileProgramOpportunityBridge({
    bundle,
    opportunitySource: source([{ opportunityId: "opp_auth", category: "authority", title: "Qualify local publisher", priorityScore: 88, actionType: "authority.publisher.qualify", evidenceClaimIds: ["claim_publisher"] }]),
    now: "2026-08-20T00:19:00.000Z",
  });
  assert.equal(JSON.stringify(bundle), before, "bridge mutated canonical Program scope");
  assert.equal(bridge.bindings.length, 0);
  assert.equal(bridge.unscopedOpportunities.length, 1);
  assert.equal(bridge.observedSignals.length, 0);
  assert.equal(bridge.nextBest.scopeState, "outside-program");
  assert.match(bridge.unscopedOpportunities[0].reason, /cannot create or rewrite program scope automatically/i);
});

test("Phase 5 allows fresh opportunity evidence to reprioritize planning but never bypasses a Program blocker", async () => {
  const bundle = await bundleWith({ blocked: true });
  const baseline = compileOpportunityAwareProgramPlan({ bundle, opportunitySource: null, now: "2026-08-20T00:19:00.000Z" });
  const aware = compileOpportunityAwareProgramPlan({
    bundle,
    opportunitySource: source([{ opportunityId: "opp_site", category: "conversion", title: "Establish an owned business website", priorityScore: 100, actionType: "website.site.create", evidenceClaimIds: ["claim_domain_missing"] }]),
    now: "2026-08-20T00:19:00.000Z",
  });
  const baseItem = item(baseline.executionPlan, "Improve booking website");
  const awareItem = item(aware.executionPlan, "Improve booking website");
  assert.ok(baseItem && awareItem);
  assert.equal(awareItem.window, "blocked");
  assert.equal(awareItem.readiness, "constraint-blocked");
  assert.ok(awareItem.planningPriorityScore > baseItem.planningPriorityScore);
  assert.ok(awareItem.priorityTrace.observedOpportunityWeight > 0);
  assert.match(awareItem.priorityTrace.note, /planning priority only/i);
});

test("Phase 5 keeps stale Strategy Compiler runs visible but inert", async () => {
  const bundle = await bundleWith();
  const bridge = compileProgramOpportunityBridge({
    bundle,
    opportunitySource: source([{ opportunityId: "opp_old", category: "conversion", title: "Old conversion opportunity", priorityScore: 99, actionType: "website.conversion.improve", evidenceClaimIds: ["claim_old"] }], "2026-06-01T00:00:00.000Z"),
    now: "2026-08-20T00:19:00.000Z",
    staleAfterDays: 35,
  });
  assert.equal(bridge.freshness, "stale");
  assert.equal(bridge.bindings.length, 1);
  assert.equal(bridge.observedSignals.length, 0);
  assert.match(bridge.boundary, /contributes no execution-window reprioritization/i);
});

test("Phase 5 rejects cross-business, future-dated and evidence-free opportunity state", async () => {
  const bundle = await bundleWith();
  const mismatch = source([{ opportunityId: "opp", category: "conversion", title: "x", priorityScore: 50, actionType: "website.conversion.improve" }]);
  mismatch.businessId = "other_business";
  assert.throws(() => compileProgramOpportunityBridge({ bundle, opportunitySource: mismatch, now: "2026-08-20T00:19:00.000Z" }), /different business/i);
  assert.throws(() => compileProgramOpportunityBridge({ bundle, opportunitySource: source([{ opportunityId: "opp", category: "conversion", title: "x", priorityScore: 50, actionType: "website.conversion.improve" }], "2026-08-21T00:00:00.000Z"), now: "2026-08-20T00:19:00.000Z" }), /future-dated/i);
  const noEvidence = source([{ opportunityId: "opp", category: "conversion", title: "x", priorityScore: 50, actionType: "website.conversion.improve", evidenceClaimIds: [] }]);
  assert.throws(() => compileProgramOpportunityBridge({ bundle, opportunitySource: noEvidence, now: "2026-08-20T00:19:00.000Z" }), /no evidence claim references/i);
});

test("Phase 5 state loader uses compiler creation time so action lifecycle updates cannot make stale evidence look fresh", () => {
  const state = read("lib/program-opportunity-state.ts");
  assert.match(state, /generatedAt: run\.createdAt/);
  assert.match(state, /updatedAt can change because an action was/);
  assert.match(state, /workspaceId/);
  assert.match(state, /compilerRunId/);
});

test("Phase 5 remains a non-AI, non-execution bridge and Mobile Operator surfaces the opportunity lens", () => {
  const bridge = read("lib/growth-program-opportunity-bridge.ts");
  assert.match(bridge, /deterministic-program-opportunity-bridge-v1/);
  assert.match(bridge, /AI is not a trigger|aiCannotTriggerOpportunity/);
  assert.match(bridge, /unscopedOpportunityDoesNotCreateCommitment/);
  assert.doesNotMatch(bridge, /runAITaskText\(|openai|gemini|anthropic/i);
  assert.doesNotMatch(bridge, /executeConnector\(|runWorkflow\(|evaluatePolicyAuthorization\(|sendEmail\(|publishWebsite\(/);

  const operator = read("lib/mobile-operator.ts");
  const mobile = read("app/mobile-operator-workspace.tsx");
  assert.match(operator, /loadLatestProgramOpportunitySource/);
  assert.match(operator, /compileOpportunityAwareProgramPlan/);
  assert.match(operator, /opportunityBridge/);
  assert.match(mobile, /Opportunity lens/);
  assert.match(mobile, /outside the current approved Program scope/i);
});
