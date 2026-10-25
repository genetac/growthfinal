import assert from "node:assert/strict";
import test from "node:test";
import { compileInternalAIJobDraft, getInternalAIJobRecipe, listInternalAIJobRecipes } from "../lib/internal-ai-job-registry.ts";
import { validateInternalAIJobStructuredOutput } from "../lib/internal-ai-job-validation.ts";

function request(measurement) {
  return compileInternalAIJobDraft({
    recipeId: "keyword_intent_cluster", workspaceId: "workspace", businessId: "business", programId: "program",
    createdAt: "2026-09-09T12:00:00.000Z",
    context: {
      businessSummary: "Restaurant", programObjective: "Bookings", commitmentTitle: "Keyword map", language: "en", targetMetricKeys: ["bookings"],
      approvedFacts: [{ factRef: "name", label: "Name", value: "Restaurant" }], sourceRefs: [],
      evidenceClaims: [{ claimId: "claim", sourceRef: "provider:test", summary: "No measured rankings in this summary; unrelated number 900.", observedAt: "2026-08-19T18:30:00.000Z", ...(measurement ? { measurement } : {}) }],
    },
    payload: { seedQueries: ["restaurant"], market: "test", availableProviderMetrics: { rankingPosition: 2, searchVolume: 900 } },
  });
}

const base = () => ({ clusters: [], intentMap: {}, destinationMap: {}, cannibalizationRisks: [], unmeasuredMetrics: [], missingEvidence: [] });
const measurement = () => ({ metric: "searchVolume", value: 900, unit: "searches/month", businessId: "business", scope: { query: "restaurant", market: "LT", language: "lt", month: "2026-08" } });
const supportedValue = () => {
  const value = measurement();
  delete value.metric;
  return { ...value, evidenceClaimId: "claim" };
};
const validate = (output, input = request(), recipeId = "keyword_intent_cluster") => validateInternalAIJobStructuredOutput({ recipe: getInternalAIJobRecipe(recipeId), request: input, output });

test("A06 rejects timestamp, summary, and unbound payload number collisions", () => {
  for (const value of [0, 2, 19, 900]) {
    assert.throws(() => validate({ ...base(), clusters: [{ rankingPosition: value }] }), /unsupported measured metric value/i);
  }
});

test("A06 rejects numeric strings, arbitrary markers and metric wrappers", () => {
  for (const value of ["900", "9e2", "900 searches", "", false, [900], { value: 900 }, { value: "900" }, { status: "measured", value: 900 }]) {
    assert.throws(() => validate({ ...base(), clusters: [{ search_volume: value }] }), /unsupported measured metric value/i);
  }
  for (const value of [null, "unavailable"]) assert.equal(validate({ ...base(), clusters: [{ searchVolume: value }] }).state, "passed");
});

test("A06 accepts only a metric bound to the exact supplied measurement", () => {
  const input = request(measurement());
  assert.equal(validate({ ...base(), clusters: [{ searchVolume: supportedValue() }] }, input).state, "passed");
  for (const change of [{ value: 90 }, { value: "900" }, { unit: "searches/day" }, { businessId: "other" }, { scope: { ...measurement().scope, query: "dentist" } }, { scope: { ...measurement().scope, market: "US" } }, { scope: { ...measurement().scope, month: "2026-07" } }, { scope: {} }, { evidenceClaimId: "invented" }, { extra: 900 }]) {
    assert.throws(() => validate({ ...base(), clusters: [{ searchVolume: { ...supportedValue(), ...change } }] }, input), /unsupported measured metric value/i);
  }
  assert.throws(() => validate({ ...base(), clusters: [{ rankingPosition: supportedValue() }] }, input), /unsupported measured metric value/i);
  assert.throws(() => validate({ ...base(), clusters: [{ searchVolume: supportedValue() }] }), /unsupported measured metric value/i);
  input.context.evidenceClaims.push({ ...input.context.evidenceClaims[0] });
  assert.throws(() => validate({ ...base(), clusters: [{ searchVolume: supportedValue() }] }, input), /unsupported measured metric value/i);
});

test("A06 compiles measurement metadata into the prompt and copies its scope", () => {
  const supplied = measurement();
  const input = request(supplied);
  supplied.scope.query = "changed after compilation";
  assert.equal(input.context.evidenceClaims[0].measurement.scope.query, "restaurant");
  assert.match(input.prompt, /OUTPUT FIELD TYPES/);
  assert.match(input.prompt, /searches\/month/);
  assert.match(input.prompt, /evidenceClaimId/);
  assert.equal(input.recipeVersion, 2);
  for (const change of [{ businessId: "other" }, { value: "900" }, { value: Infinity }, { scope: {} }, { scope: { query: "" } }, { unit: "" }]) {
    assert.throws(() => request({ ...measurement(), ...change }), /invalid structured measurement/i);
  }
});

test("A06 rejects null required fields for every recipe", () => {
  for (const recipe of listInternalAIJobRecipes()) {
    const output = Object.fromEntries(recipe.requiredOutputFields.map((field) => [field, null]));
    assert.throws(() => validate(output, request(), recipe.id), /output field .* must be/);
  }
});

test("A06 enforces collection types, nonempty content, and exact reference arrays", () => {
  for (const change of [{ clusters: {} }, { intentMap: [] }, { missingEvidence: "none" }]) {
    assert.throws(() => validate({ ...base(), ...change }), /output field .* must be/);
  }
  const content = { title: "Title", body: "Draft", metaTitle: "Title", metaDescription: "Description", internalLinkSuggestions: [], factRefsUsed: ["name"], missingEvidence: [] };
  assert.equal(validate(content, request(), "content_creation").state, "passed");
  assert.throws(() => validate({ ...content, body: " " }, request(), "content_creation"), /body must be string/);
  for (const refs of [null, "name", [42], [""], [" name "], ["invented"]]) {
    assert.throws(() => validate({ ...content, factRefsUsed: refs }, request(), "content_creation"));
  }
  assert.throws(() => validate({ ...base(), evidenceRefs: null }), /references must be arrays/);
});

test("A06 requires the outcome review non-causality flag to be true", () => {
  const output = { businessOutcomeChanges: [], leadingSignalChanges: [], confidence: "Insufficient evidence", possibleExplanations: [], nextEvidence: [], noCausalityClaims: true };
  assert.equal(validate(output, request(), "outcome_review").state, "passed");
  for (const flag of [false, "true", null]) assert.throws(() => validate({ ...output, noCausalityClaims: flag }, request(), "outcome_review"), /noCausalityClaims must be true/);
});
