import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  GROWTH_METRIC_CATALOG,
  adaptNinetyDayCampaignToGrowthProgram,
  buildOutcomeFirstMetricStrategy,
} from "../lib/growth-program.ts";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("Phase 1A measures company outcomes first and keeps SEO rankings diagnostic", () => {
  const restaurant = buildOutcomeFirstMetricStrategy({
    primaryGoal: "Increase reservations and profitable private-event bookings",
    category: "Restaurant",
  });
  assert.equal(restaurant.optimizationObjective, "business-outcomes");
  assert.equal(restaurant.seoMetricsAreOutcomeSignals, true);
  assert.equal(restaurant.rankingsAreDiagnosticNotGoal, true);
  assert.equal(restaurant.requireObservedEvidence, true);
  assert.equal(restaurant.prohibitSyntheticPerformanceEstimates, true);
  assert.equal(restaurant.adaptiveMeasurementWindows, true);
  assert.ok(restaurant.primaryMetricKeys.includes("bookings"));
  assert.ok(!restaurant.primaryMetricKeys.includes("average_position"));
  assert.ok(restaurant.diagnosticMetricKeys.includes("average_position"));
  assert.ok(restaurant.diagnosticMetricKeys.includes("ai_answer_mention_rate"));
  assert.ok(restaurant.diagnosticMetricKeys.includes("verified_thematic_backlinks"));

  const leadBusiness = buildOutcomeFirstMetricStrategy({
    primaryGoal: "Increase qualified local enquiries",
    category: "Roofing",
  });
  assert.deepEqual(leadBusiness.primaryMetricKeys, ["qualified_leads"]);

  const catalogKeys = new Set(GROWTH_METRIC_CATALOG.map((metric) => metric.key));
  for (const key of [
    ...restaurant.primaryMetricKeys,
    ...restaurant.secondaryMetricKeys,
    ...restaurant.diagnosticMetricKeys,
  ]) {
    assert.equal(catalogKeys.has(key), true, `missing metric catalog definition: ${key}`);
  }
});

test("Phase 1A adapts the legacy 90-day campaign into an adaptive Growth Program without making the horizon authoritative", () => {
  const timestamp = "2026-08-19T12:00:00.000Z";
  let sequence = 0;
  const business = {
    id: "biz_alma",
    workspaceId: "ws_1",
    name: "Alma Chaab",
    category: "Restaurant",
    city: "Kedainiai",
    country: "Lithuania",
    website: "https://almachaab.lt",
    phone: "",
    address: "",
    primaryGoal: "Increase reservations, calls and qualified event enquiries",
    status: "active",
    isDemo: false,
    visibilityScore: 0,
    websiteScore: 0,
    localScore: 0,
    authorityScore: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const plan = {
    title: "Alma Chaab 90-day local growth system",
    summary: "legacy plan",
    evidenceBoundary: "observed evidence only",
    primaryOutcome: business.primaryGoal,
    audience: "local diners",
    offer: "restaurant and events",
    conversionPath: "search to booking",
    keywordClusters: [],
    pageBlueprint: [
      {
        key: "events",
        plannedWeek: 2,
        pageType: "Money page",
        title: "Private events",
        targetQuery: "private events kedainiai",
        searchIntent: "Transaction",
        jobToBeDone: "Help visitors understand and enquire about events",
        proofNeeded: ["real event details"],
        schemaTypes: ["Service"],
        internalLinks: ["contact"],
        conversionAction: "Enquire",
        status: "planned",
      },
    ],
    aiPromptPortfolio: [],
    phases: [
      {
        days: "Days 1-30",
        objective: "Foundation",
        actions: ["Prepare evidence"],
        exitCriteria: ["Evidence reviewed"],
      },
    ],
    articles: [
      {
        key: "article-1",
        week: 3,
        title: "How a Lebanese tasting works",
        targetQuery: "lebanese tasting kedainiai",
        intent: "Commercial investigation",
        articleType: "Guide",
        outline: [],
        internalLinks: [],
        externalEvidenceNeeded: ["approved restaurant facts"],
        imagePrompt: "",
        imageAlt: "",
        backlinkAngle: "",
        status: "draft",
      },
    ],
    localPosts: [
      {
        week: 1,
        topic: "Tasting announcement",
        callToAction: "Reserve",
        evidenceNeeded: "approved tasting details",
      },
    ],
    authorityQueue: [],
    authorityDiscovery: [
      {
        opportunityType: "Local tourism listing",
        plannedWeek: 4,
        searchQuery: "kedainiai tourism restaurant",
        searchUrl: "https://www.google.com/search?q=test",
        targetAsset: "events",
        pitchAngle: "Useful local listing",
        qualificationChecklist: ["topical relevance", "real publisher"],
        status: "live-search",
      },
    ],
    publishingSystem: {
      weeklyCadence: "weekly",
      channels: [],
      qualityGate: [],
      distributionSteps: [],
      humanApprovalRequired: true,
    },
    automation: {
      publishingCadence: "weekly",
      newsTriggers: [],
      approvalGates: [],
      measurementCadence: "28 days",
      stopConditions: [],
    },
  };

  const bundle = adaptNinetyDayCampaignToGrowthProgram({
    campaignId: "campaign_legacy",
    business,
    plan,
    createId: () => `program_${++sequence}`,
    createdAt: timestamp,
  });

  assert.equal(bundle.program.planningMode, "adaptive");
  assert.equal(bundle.program.targetEndAt, null);
  assert.equal(bundle.program.legacyCampaignId, "campaign_legacy");
  assert.doesNotMatch(bundle.program.title, /90-day/i);
  assert.equal(bundle.sources[0].sourceType, "legacy-campaign");
  assert.equal(bundle.sources[0].authority, "planning");
  assert.equal(bundle.sources[0].immutable, false);
  assert.equal(bundle.constraints.length, 0);
  assert.equal(bundle.commitments.length, 4);
  assert.equal(bundle.milestones.length, 1);
  assert.ok(bundle.commitments.every((item) => item.kind === "recommended"));
  assert.ok(bundle.commitments.every((item) => item.required === false));
  assert.ok(bundle.commitments.every((item) => !item.executionPolicy.includes("automatic-publish")));
  assert.ok(bundle.metricStrategy.primaryMetricKeys.includes("bookings"));
  assert.ok(!bundle.metricStrategy.primaryMetricKeys.includes("average_position"));
});

test("Phase 1A persistence exists in Drizzle schema, runtime bootstrap and numbered D1 migration", () => {
  const schema = read("db/schema.ts");
  const bootstrap = [read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')].join('\n');
  const migration = read("drizzle/0045_growth_program_foundation.sql");

  for (const source of [schema, bootstrap, migration]) {
    for (const table of [
      "growth_programs",
      "program_sources",
      "program_commitments",
      "program_constraints",
      "program_milestones",
    ]) {
      assert.match(source, new RegExp(table));
    }
    assert.match(source, /optimization_profile_json/);
    assert.match(source, /success_metric_keys_json/);
  }
});

test("Phase 1A does not create a second execution authority", () => {
  const source = read("lib/growth-program.ts");
  assert.doesNotMatch(source, /executeConnector|runWorkflow|evaluatePolicyAuthorization/);
  assert.match(source, /planning-only-until-canonical-growth-action/);
  assert.match(source, /draft-only-until-approved-and-compiled-to-growth-action/);
  assert.match(source, /research-only-no-outreach-without-approval/);
});
