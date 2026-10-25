import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  parseInternalAIJobStructuredOutput,
  validateInternalAIJobStructuredOutput,
} from "../lib/internal-ai-job-validation.ts";
import {
  compileInternalAIJobDraft,
  getInternalAIJobRecipe,
} from "../lib/internal-ai-job-registry.ts";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const context = () => ({
  businessSummary: "Alma Chaab restaurant in Kėdainiai",
  programObjective: "Increase measured reservations and qualified event enquiries.",
  commitmentTitle: "Build keyword, intent and destination-page map",
  language: "lt-LT",
  targetMetricKeys: ["bookings", "qualified_leads"],
  approvedFacts: [{ factRef: "fact_business_1", label: "Cuisine", value: "Lebanese / Middle Eastern restaurant" }],
  evidenceClaims: [{ claimId: "claim_serp_1", sourceRef: "serp:kedainiai:2026-08-19", summary: "Observed local result set. Search volume unavailable.", observedAt: "2026-08-19T18:30:00.000Z" }],
  sourceRefs: ["program-source:alma-plan-v1"],
});

const keywordRequest = () => compileInternalAIJobDraft({
  recipeId: "keyword_intent_cluster",
  workspaceId: "ws_1",
  businessId: "business_1",
  programId: "program_1",
  commitmentId: "commitment_1",
  createdAt: "2026-08-19T19:28:00.000Z",
  context: context(),
  payload: {
    seedQueries: ["libanietiškas maistas Kėdainiuose"],
    market: "Kėdainiai, Lithuania",
    availableProviderMetrics: { searchVolume: "unavailable" },
  },
});

test("Phase 4 parses one structured JSON object and rejects non-JSON output", () => {
  const parsed = parseInternalAIJobStructuredOutput("```json\n{\"clusters\":[]}\n```");
  assert.deepEqual(parsed, { clusters: [] });
  assert.throws(() => parseInternalAIJobStructuredOutput("Here is the answer"), /no readable JSON object/i);
});

test("Phase 4 validates every recipe-required top-level output field", () => {
  const request = keywordRequest();
  const recipe = getInternalAIJobRecipe("keyword_intent_cluster");
  const good = {
    clusters: [], intentMap: {}, destinationMap: {}, cannibalizationRisks: [],
    unmeasuredMetrics: ["searchVolume"], missingEvidence: [],
  };
  assert.equal(validateInternalAIJobStructuredOutput({ recipe, request, output: good }).state, "passed");
  assert.throws(() => validateInternalAIJobStructuredOutput({ recipe, request, output: { ...good, missingEvidence: undefined, clusters: undefined, intentMap: undefined, destinationMap: undefined, cannibalizationRisks: undefined, unmeasuredMetrics: undefined } }), /missing required field/i);
});

test("Phase 4 rejects invented synthetic-prone SEO metrics when not present in supplied evidence", () => {
  const request = keywordRequest();
  const recipe = getInternalAIJobRecipe("keyword_intent_cluster");
  const output = {
    clusters: [{ query: "x", searchVolume: 900 }],
    intentMap: {}, destinationMap: {}, cannibalizationRisks: [], unmeasuredMetrics: [], missingEvidence: [],
  };
  assert.throws(() => validateInternalAIJobStructuredOutput({ recipe, request, output }), /unsupported measured metric value/i);
});

test("Phase 4 enforces traceable fact/evidence references when a recipe output exposes them", () => {
  const contentRequest = compileInternalAIJobDraft({
    recipeId: "content_creation", workspaceId: "ws_1", businessId: "business_1", programId: "program_1",
    createdAt: "2026-08-19T19:28:00.000Z", context: context(),
    payload: { approvedBrief: "brief_1", contentType: "article", targetLanguage: "Lithuanian" },
  });
  const contentRecipe = getInternalAIJobRecipe("content_creation");
  const base = { title: "T", body: "B", metaTitle: "M", metaDescription: "D", internalLinkSuggestions: [], factRefsUsed: ["fact_business_1"], missingEvidence: [] };
  assert.equal(validateInternalAIJobStructuredOutput({ recipe: contentRecipe, request: contentRequest, output: base }).factReferenceState, "passed");
  assert.throws(() => validateInternalAIJobStructuredOutput({ recipe: contentRecipe, request: contentRequest, output: { ...base, factRefsUsed: ["invented_fact"] } }), /not supplied to the job/i);
});

test("Phase 4 adds one canonical registry-to-router runner while preserving non-execution boundaries", () => {
  const source = read("lib/internal-ai-job-runner.ts");
  assert.match(source, /runAITaskText/);
  assert.match(source, /compileInternalAIJobDraft/);
  assert.match(source, /independentVerificationRecommended/);
  assert.match(source, /actualCost: null/);
  assert.match(source, /executionReceipt: false/);
  assert.match(source, /canonicalEvidence: false/);
  assert.doesNotMatch(source, /executeConnector\(/);
  assert.doesNotMatch(source, /runWorkflow\(/);
  assert.doesNotMatch(source, /evaluatePolicyAuthorization\(/);
  assert.doesNotMatch(source, /sendEmail\(/);
  assert.doesNotMatch(source, /publishWebsite\(/);
});

test("Phase 4 persists draft receipts separately from generic AI route-health observations", () => {
  for (const source of [read("db/schema.ts"), [read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')].join('\n'), read("drizzle/0046_internal_ai_job_draft_receipts.sql")]) {
    assert.match(source, /internal_ai_job_runs/);
    assert.match(source, /request_hash/);
    assert.match(source, /response_hash/);
    assert.match(source, /approved_fact_refs_json/);
    assert.match(source, /evidence_claim_ids_json/);
    assert.match(source, /independent_verification_state/);
  }
  const router = read("lib/ai-task-router.ts");
  assert.match(router, /latencyMs,/);
});

test("Phase 4 exposes an authenticated workspace-scoped API but only accepts compiled draft jobs", () => {
  const api = read("app/api/internal-ai-jobs/route.ts");
  assert.match(api, /ownerFromRequest\(request, "approve"\)/);
  assert.match(api, /workspace mismatch/i);
  assert.match(api, /assertBusinessAccess/);
  assert.match(api, /runInternalAIJobDraft/);
  assert.match(api, /listInternalAIJobDraftReceipts/);
});
