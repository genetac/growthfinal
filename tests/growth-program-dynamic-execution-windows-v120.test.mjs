import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  assertDynamicExecutionPlanningSafety,
  compileDynamicExecutionWindows,
} from "../lib/growth-program-execution-windows.ts";
import { compileGrowthProgramFromSources } from "../lib/growth-program-ingestion.ts";
import {
  ALMA_CHAAB_GROWTH_PROGRAM_IMPORT_V1,
  almaChaabBusinessFixture,
} from "../examples/alma-chaab-growth-program-import.v1.ts";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

function ids() {
  let value = 0;
  return () => `id_${++value}`;
}

async function compileAlma() {
  return compileGrowthProgramFromSources({
    business: almaChaabBusinessFixture(),
    spec: ALMA_CHAAB_GROWTH_PROGRAM_IMPORT_V1,
    createId: ids(),
    createdAt: "2026-08-19T19:05:00.000Z",
  });
}

function findItem(plan, title) {
  for (const window of plan.windows) {
    const item = window.items.find((candidate) => candidate.title === title);
    if (item) return item;
  }
  return undefined;
}

test("Phase 2 compiles Alma Chaab into dynamic execution windows without changing approved scope", async () => {
  const bundle = await compileAlma();
  const before = JSON.stringify(bundle);
  const plan = compileDynamicExecutionWindows({
    bundle,
    now: "2026-08-19T19:17:00.000Z",
  });

  assert.equal(JSON.stringify(bundle), before, "execution-window compiler mutated the canonical Growth Program bundle");
  assert.equal(plan.optimizationObjective, "business-outcomes");
  assert.equal(plan.sourceCommitmentCount, 31);
  assert.equal(plan.sourceConstraintCount, 4);
  assert.equal(plan.rules.approvedCommitmentsRemainImmutable, true);
  assert.equal(plan.rules.sourceAuthorityRemainsImmutable, true);
  assert.equal(plan.rules.rankingsCannotBecomePrimaryObjective, true);
  assert.equal(plan.rules.noSyntheticPerformanceEstimates, true);
  assert.equal(plan.rules.expectedConstraintResolutionIsForecastOnly, true);
  assert.equal(plan.rules.directExecutionForbidden, true);
  assertDynamicExecutionPlanningSafety(plan);

  const competitor = findItem(plan, "Build direct and indirect competitor landscape");
  assert.ok(competitor);
  assert.equal(competitor.window, "now");
  assert.equal(competitor.readiness, "ready");

  const gap = findItem(plan, "Identify evidence-backed differentiation opportunities");
  assert.ok(gap);
  assert.equal(gap.window, "next-7-days");
  assert.equal(gap.readiness, "waiting-dependency");

  const keywordMap = findItem(plan, "Build keyword, intent and destination-page map");
  assert.ok(keywordMap);
  assert.equal(keywordMap.window, "next-7-days");

  const siteArchitecture = findItem(plan, "Prepare final website information architecture");
  assert.ok(siteArchitecture);
  assert.equal(siteArchitecture.window, "next-14-days");

  const deployment = findItem(plan, "Deploy final production website");
  assert.ok(deployment);
  assert.equal(deployment.window, "blocked");
  assert.equal(deployment.readiness, "constraint-blocked");
  assert.equal(deployment.projectedUnblockAt, "2026-08-31T00:00:00.000Z");

  const dns = findItem(plan, "Connect domain, DNS and HTTPS without interrupting business email");
  assert.ok(dns);
  assert.equal(dns.window, "blocked");
  assert.ok(dns.blockingConstraintIds.length >= 2);
  // Not every active blocker has an expected resolution date, therefore Growth OS must not fabricate one.
  assert.equal(dns.projectedUnblockAt, null);

  assert.equal(plan.summary.now + plan.summary.next7Days + plan.summary.next14Days + plan.summary.next30Days + plan.summary.later + plan.summary.blocked + plan.summary.completed, 31);
});

test("Phase 2 prioritizes company outcomes over ranking diagnostics when timing and program priority are equal", async () => {
  const bundle = await compileGrowthProgramFromSources({
    business: almaChaabBusinessFixture(),
    spec: {
      title: "Outcome ordering test",
      version: 1,
      sources: [{
        key: "source",
        sourceType: "operator-note",
        authority: "operator-approved",
        title: "Approved planning source",
        sourceRef: "note:outcome-ordering",
        version: "1",
        payload: { approved: true },
      }],
      commitments: [
        {
          key: "booking-work",
          sourceKey: "source",
          kind: "approved-plan",
          workstream: "website",
          title: "Improve confirmed reservation conversion path",
          description: "Business-outcome work",
          deliverableType: "conversion-improvement",
          required: true,
          priority: "P1",
          successMetricKeys: ["bookings"],
        },
        {
          key: "ranking-work",
          sourceKey: "source",
          kind: "approved-plan",
          workstream: "content",
          title: "Inspect average ranking position",
          description: "Diagnostic-only work",
          deliverableType: "diagnostic-review",
          required: true,
          priority: "P1",
          successMetricKeys: ["average_position"],
        },
      ],
    },
    createId: ids(),
    createdAt: "2026-08-19T19:05:00.000Z",
  });

  const plan = compileDynamicExecutionWindows({ bundle, now: "2026-08-19T19:17:00.000Z" });
  const booking = findItem(plan, "Improve confirmed reservation conversion path");
  const ranking = findItem(plan, "Inspect average ranking position");
  assert.ok(booking && ranking);
  assert.ok(booking.planningPriorityScore > ranking.planningPriorityScore);
  assert.ok(booking.priorityTrace.businessOutcomeWeight > 0);
  assert.equal(ranking.priorityTrace.diagnosticWeight, 2);
  assert.equal(ranking.priorityTrace.businessOutcomeWeight, 0);
  assert.match(ranking.reasons.join(" "), /diagnostic only/i);
});

test("Phase 2 accepts observed opportunity only with evidence references and never treats it as a synthetic result forecast", async () => {
  const bundle = await compileAlma();
  const target = bundle.commitments.find((item) => item.title === "Research legitimate local authority and backlink opportunities");
  assert.ok(target);

  const baseline = compileDynamicExecutionWindows({ bundle, now: "2026-08-19T19:17:00.000Z" });
  const baselineItem = findItem(baseline, target.title);

  const signaled = compileDynamicExecutionWindows({
    bundle,
    now: "2026-08-19T19:17:00.000Z",
    observedOpportunitySignals: [{
      commitmentId: target.id,
      score: 90,
      evidenceClaimIds: ["claim_serp_1", "claim_partner_2"],
      observedAt: "2026-08-19T18:30:00.000Z",
      source: "observed-opportunity-engine",
      rationale: "Observed local publisher and partner gap",
    }],
  });
  const signaledItem = findItem(signaled, target.title);
  assert.ok(baselineItem && signaledItem);
  assert.ok(signaledItem.planningPriorityScore > baselineItem.planningPriorityScore);
  assert.ok(signaledItem.priorityTrace.observedOpportunityWeight > 0);
  assert.match(signaledItem.priorityTrace.note, /not an estimated SEO, revenue or ranking outcome/i);

  assert.throws(() => compileDynamicExecutionWindows({
    bundle,
    now: "2026-08-19T19:17:00.000Z",
    observedOpportunitySignals: [{
      commitmentId: target.id,
      score: 90,
      evidenceClaimIds: [],
      observedAt: "2026-08-19T18:30:00.000Z",
      source: "bad",
      rationale: "unsupported",
    }],
  }), /requires evidence claim references/);
});

test("Phase 2 never auto-resolves an active constraint just because its expected resolution date has passed", async () => {
  const bundle = await compileAlma();
  const plan = compileDynamicExecutionWindows({
    bundle,
    now: "2026-09-02T12:00:00.000Z",
  });
  const deployment = findItem(plan, "Deploy final production website");
  assert.ok(deployment);
  assert.equal(deployment.window, "blocked");
  assert.equal(deployment.readiness, "constraint-blocked");
  assert.match(deployment.reasons.join(" "), /forecast-only and does not auto-resolve/i);
});

test("Phase 2 remains a derived planning layer and does not introduce direct execution authority", () => {
  const source = read("lib/growth-program-execution-windows.ts");
  assert.doesNotMatch(source, /executeConnector\(|runWorkflow\(|evaluatePolicyAuthorization\(|sendEmail\(|publishWebsite\(/);
  assert.match(source, /planning priority only/i);
  assert.match(source, /never rewrites source dates or approved commitments/i);
  assert.match(source, /planning-only until canonical GrowthAction compilation/i);
});
