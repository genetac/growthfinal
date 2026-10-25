import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  INTERNAL_AI_JOB_BOUNDARY,
  INTERNAL_AI_JOB_REGISTRY,
  assertInternalAIJobRegistrySafety,
  compileInternalAIJobDraft,
  eligibleInternalAIJobsForCommitment,
  getInternalAIJobRecipe,
  listInternalAIJobRecipes,
} from "../lib/internal-ai-job-registry.ts";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const baseContext = () => ({
  businessSummary: "Alma Chaab restaurant in Kėdainiai",
  programObjective: "Increase measured reservations and qualified event enquiries.",
  commitmentTitle: "Build keyword, intent and destination-page map",
  language: "lt-LT",
  targetMetricKeys: ["bookings", "qualified_leads"],
  approvedFacts: [{ factRef: "fact_business_1", label: "Cuisine", value: "Lebanese / Middle Eastern restaurant" }],
  evidenceClaims: [{ claimId: "claim_serp_1", sourceRef: "serp:kedainiai:2026-08-19", summary: "Observed local search result set for supplied restaurant intents.", observedAt: "2026-08-19T18:30:00.000Z" }],
  sourceRefs: ["program-source:alma-plan-v1"],
});

test("Phase 3 registers ten versioned internal AI job recipes with one non-execution safety boundary", () => {
  assert.equal(INTERNAL_AI_JOB_REGISTRY.length, 10);
  assert.equal(new Set(INTERNAL_AI_JOB_REGISTRY.map((item) => item.id)).size, 10);
  assert.deepEqual(INTERNAL_AI_JOB_REGISTRY.map((item) => item.id), [
    "competitor_analysis",
    "keyword_intent_cluster",
    "content_gap",
    "page_blueprint",
    "article_brief",
    "content_creation",
    "backlink_qualification",
    "gbp_content",
    "technical_qa",
    "outcome_review",
  ]);
  assert.equal(assertInternalAIJobRegistrySafety(), true);
  for (const recipe of INTERNAL_AI_JOB_REGISTRY) {
    assert.equal(recipe.version, 2);
    assert.equal(recipe.outputMode, "structured-json");
    assert.equal(recipe.decisionAuthority, "none");
    assert.equal(recipe.externalMutation, "forbidden");
    assert.equal(recipe.canonicalEvidenceMutation, "forbidden");
    assert.equal(recipe.directGrowthActionCompilation, "forbidden");
    assert.equal(recipe.humanApprovalRequiredBeforeExternalUse, true);
  }
  assert.match(INTERNAL_AI_JOB_BOUNDARY, /cannot authorize, execute, mutate canonical evidence/i);
});

test("Phase 3 keeps customer AI Answer Radar prompts separate from internal Growth OS job recipes", () => {
  const types = read("lib/types.ts");
  const ui = read("app/growth-os-app.tsx");
  const registry = read("lib/internal-ai-job-registry.ts");
  assert.match(types, /export type AIAnswerRadarPrompt/);
  assert.match(types, /aiPromptPortfolio: AIAnswerRadarPrompt\[\]/);
  assert.match(types, /Not internal Growth OS AI work instructions/);
  assert.match(ui, /AI Answer Radar/);
  assert.doesNotMatch(registry, /aiPromptPortfolio/);
  assert.doesNotMatch(registry, /NinetyDayCampaign/);
});

test("Phase 3 compiles evidence-bound keyword clustering into a draft-only structured request", () => {
  const job = compileInternalAIJobDraft({
    recipeId: "keyword_intent_cluster",
    workspaceId: "ws_1",
    businessId: "business_1",
    programId: "program_1",
    commitmentId: "commitment_1",
    createdAt: "2026-08-19T19:28:00.000Z",
    context: baseContext(),
    payload: {
      seedQueries: ["libanietiškas maistas Kėdainiuose", "degustacijos Kėdainiuose"],
      market: "Kėdainiai, Lithuania",
      availableProviderMetrics: { searchVolume: "unavailable" },
    },
  });
  assert.equal(job.recipeId, "keyword_intent_cluster");
  assert.equal(job.taskClass, "reasoning");
  assert.equal(job.safety.draftOnly, true);
  assert.equal(job.safety.externalMutation, "forbidden");
  assert.equal(job.outputContract.syntheticMetricsForbidden, true);
  assert.ok(job.outputContract.requiredFields.includes("unmeasuredMetrics"));
  assert.match(job.system, /Never invent search volume, ranking position, traffic, revenue, profit, backlinks/i);
  assert.match(job.prompt, /Return one JSON object only/i);
});

test("Phase 3 rejects evidence-required jobs without observed evidence and factual production jobs without approved facts", () => {
  assert.throws(() => compileInternalAIJobDraft({
    recipeId: "technical_qa",
    workspaceId: "ws_1",
    businessId: "business_1",
    programId: "program_1",
    context: { ...baseContext(), evidenceClaims: [], approvedFacts: [] },
    payload: { observations: ["robots response observed"] },
  }), /requires one or more observed evidence claims/);

  assert.throws(() => compileInternalAIJobDraft({
    recipeId: "content_creation",
    workspaceId: "ws_1",
    businessId: "business_1",
    programId: "program_1",
    context: { ...baseContext(), approvedFacts: [] },
    payload: { approvedBrief: "brief_1", contentType: "article", targetLanguage: "Lithuanian" },
  }), /requires one or more approved business facts/);
});

test("Phase 3 can automatically list draft AI jobs from a Program commitment without executing them", () => {
  const jobs = eligibleInternalAIJobsForCommitment({
    id: "commitment_keyword_map",
    title: "Build keyword, intent and destination-page map",
    description: "Map approved local search directions to pages and avoid cannibalization.",
    deliverableType: "keyword-intent-map",
    workstream: "foundation",
  });
  assert.ok(jobs.some((item) => item.recipeId === "keyword_intent_cluster"));
  assert.ok(jobs.every((item) => item.draftOnly === true));
  assert.ok(jobs.every((item) => item.commitmentId === "commitment_keyword_map"));
});

test("Phase 3 outcome review puts measured company outcomes above SEO diagnostics and forbids causal invention", () => {
  const recipe = getInternalAIJobRecipe("outcome_review");
  assert.equal(recipe.category, "measurement");
  assert.equal(recipe.riskClass, "high");
  assert.ok(recipe.requiredOutputFields.includes("businessOutcomeChanges"));
  assert.ok(recipe.requiredOutputFields.includes("leadingSignalChanges"));
  assert.ok(recipe.requiredOutputFields.includes("noCausalityClaims"));
  assert.match(recipe.systemInstruction, /leads, bookings, sales, revenue or gross profit above ranking diagnostics/i);
  assert.match(recipe.systemInstruction, /never convert correlation into a causal claim/i);
});

test("Phase 3 registry is immutable-by-copy and introduces no AI Router or execution call path", () => {
  const first = listInternalAIJobRecipes();
  first[0].requiredOutputFields.push("tampered");
  const second = listInternalAIJobRecipes();
  assert.equal(second[0].requiredOutputFields.includes("tampered"), false);

  const source = read("lib/internal-ai-job-registry.ts");
  assert.doesNotMatch(source, /runAITaskText\(/);
  assert.doesNotMatch(source, /executeConnector\(/);
  assert.doesNotMatch(source, /runWorkflow\(/);
  assert.doesNotMatch(source, /evaluatePolicyAuthorization\(/);
  assert.doesNotMatch(source, /sendEmail\(/);
  assert.doesNotMatch(source, /publishWebsite\(/);
  assert.doesNotMatch(source, /from ["']\.\/ai-task-router["']/);
});
