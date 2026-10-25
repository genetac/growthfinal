import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  assertGrowthProgramPlanningSafety,
  compileGrowthProgramFromSources,
  sha256ProgramSource,
} from "../lib/growth-program-ingestion.ts";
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

test("Phase 1B fingerprints source payloads deterministically without persisting raw source payloads", async () => {
  const a = await sha256ProgramSource({ b: 2, a: { y: 2, x: 1 } });
  const b = await sha256ProgramSource({ a: { x: 1, y: 2 }, b: 2 });
  const c = await sha256ProgramSource({ a: { x: 1, y: 3 }, b: 2 });
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.equal(a.length, 64);

  const bundle = await compileGrowthProgramFromSources({
    business: almaChaabBusinessFixture(),
    spec: {
      title: "Source safety test",
      version: 1,
      sources: [{
        key: "source",
        sourceType: "operator-note",
        authority: "operator-approved",
        title: "Private source",
        sourceRef: "note:test",
        version: "1",
        payload: { privateText: "do not duplicate this payload into metadata" },
      }],
      commitments: [{
        key: "research",
        sourceKey: "source",
        kind: "approved-plan",
        workstream: "foundation",
        title: "Research",
        description: "Research only",
        deliverableType: "analysis",
        required: true,
        priority: "P1",
      }],
    },
    createId: ids(),
    createdAt: "2026-08-19T19:05:00.000Z",
  });
  assert.match(bundle.sources[0].sourceHash, /^[a-f0-9]{64}$/);
  assert.doesNotMatch(bundle.sources[0].metadataJson, /do not duplicate this payload/);
  assert.match(bundle.sources[0].metadataJson, /"payloadPersisted":false/);
});

test("Phase 1B compiles the Alma Chaab documents into one adaptive, source-bound Growth Program", async () => {
  const bundle = await compileGrowthProgramFromSources({
    business: almaChaabBusinessFixture(),
    spec: ALMA_CHAAB_GROWTH_PROGRAM_IMPORT_V1,
    createId: ids(),
    createdAt: "2026-08-19T19:05:00.000Z",
  });

  assert.equal(bundle.program.title, "Alma Chaab — Adaptive Growth Program");
  assert.equal(bundle.program.planningMode, "adaptive");
  assert.equal(bundle.program.targetEndAt, null);
  assert.equal(bundle.sources.length, 2);
  assert.ok(bundle.sources.every((source) => source.sourceHash.length === 64));
  assert.ok(bundle.sources.some((source) => source.sourceType === "client-plan" && source.authority === "client-approved"));
  assert.ok(bundle.sources.some((source) => source.sourceType === "project-update" && source.authority === "operator-approved"));

  const byTitle = new Map(bundle.commitments.map((item) => [item.title, item]));
  const content = byTitle.get("Publish at least seven evidence-backed SEO content units");
  assert.ok(content);
  assert.equal(content.minimumQuantity, 7);
  assert.equal(content.required, true);

  const backlink = byTitle.get("Acquire at least one legitimate thematic backlink");
  assert.ok(backlink);
  assert.equal(backlink.minimumQuantity, 1);
  assert.match(backlink.executionPolicy, /no-outreach-without-approval/);

  assert.ok(byTitle.has("Connect Google Analytics 4"));
  assert.ok(byTitle.has("Connect Google Search Console Domain property"));
  assert.ok(byTitle.has("Standardize and strengthen Google Business Profile foundation"));
  assert.ok(byTitle.has("Implement Restaurant / LocalBusiness structured data"));
  assert.ok(byTitle.has("Produce outcome report and compile the next evidence-led growth program"));

  const targetPages = bundle.commitments.filter((item) => item.deliverableType === "target-page");
  assert.equal(targetPages.length, 6);
  assert.ok(targetPages.every((item) => JSON.parse(item.successMetricKeysJson).includes("bookings")));

  assert.equal(bundle.constraints.length, 4);
  assert.ok(bundle.constraints.some((item) => item.kind === "operator-capacity" && item.expectedResolutionAt === "2026-08-31T00:00:00.000Z"));
  assert.ok(bundle.constraints.some((item) => item.title.includes("Google delegated access")));
  assert.ok(bundle.constraints.some((item) => item.title.includes("Cloudflare")));
  assert.ok(bundle.constraints.some((item) => item.title.includes("mail DNS records")));

  assert.equal(bundle.milestones.length, 5);
  assertGrowthProgramPlanningSafety(bundle);
});

test("Phase 1B keeps SEO/GEO metrics subordinate to company outcomes rather than the old calendar", async () => {
  const bundle = await compileGrowthProgramFromSources({
    business: almaChaabBusinessFixture(),
    spec: ALMA_CHAAB_GROWTH_PROGRAM_IMPORT_V1,
    createId: ids(),
    createdAt: "2026-08-19T19:05:00.000Z",
  });

  assert.equal(bundle.metricStrategy.optimizationObjective, "business-outcomes");
  assert.equal(bundle.metricStrategy.rankingsAreDiagnosticNotGoal, true);
  assert.equal(bundle.metricStrategy.prohibitSyntheticPerformanceEstimates, true);
  assert.ok(bundle.metricStrategy.primaryMetricKeys.includes("bookings"));
  assert.ok(bundle.metricStrategy.primaryMetricKeys.includes("qualified_leads"));
  assert.ok(!bundle.metricStrategy.primaryMetricKeys.includes("average_position"));
  assert.ok(bundle.metricStrategy.diagnosticMetricKeys.includes("average_position"));
  assert.ok(bundle.metricStrategy.diagnosticMetricKeys.includes("ai_answer_mention_rate"));
  assert.equal(bundle.program.targetEndAt, null);

  const nextProgram = bundle.commitments.find((item) => item.deliverableType === "outcome-review-and-next-program");
  assert.ok(nextProgram);
  assert.match(nextProgram.description, /measured search, local, website, reputation, authority and business outcomes/i);
});

test("Phase 1B source authority cannot silently escalate planning text into contractual authority", async () => {
  await assert.rejects(
    compileGrowthProgramFromSources({
      business: almaChaabBusinessFixture(),
      spec: {
        title: "Bad import",
        version: 1,
        sources: [{
          key: "planning",
          sourceType: "operator-note",
          authority: "planning",
          title: "Idea",
          sourceRef: "note:idea",
          version: "1",
          payload: { text: "idea" },
        }],
        commitments: [{
          key: "promise",
          sourceKey: "planning",
          kind: "contractual",
          workstream: "website",
          title: "Promise",
          description: "Should fail",
          deliverableType: "page",
          required: true,
          priority: "P0",
        }],
      },
      createId: ids(),
    }),
    /cannot authorize contractual commitment/,
  );
});

test("Phase 1B remains planning-only and does not introduce a second execution authority", () => {
  const source = read("lib/growth-program-ingestion.ts");
  assert.doesNotMatch(source, /executeConnector\(|runWorkflow\(|evaluatePolicyAuthorization\(/);
  assert.match(source, /cannot execute connectors, publish/);
  assert.match(source, /planning-only-until-canonical-growth-action/);
  assert.match(source, /no-outreach-without-approval/);
});
