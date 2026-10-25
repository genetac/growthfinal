import type {
  InternalAIJobCandidate,
  InternalAIJobContext,
  InternalAIJobDraftRequest,
  InternalAIJobRecipe,
  InternalAIJobRecipeId,
  ProgramCommitment,
} from "./types";

import { internalAIJobOutputSchema, INTERNAL_AI_METRIC_OUTPUT_RULE } from "./internal-ai-job-output-contract.ts";

export const INTERNAL_AI_JOB_REGISTRY_VERSION = "v2";

export const INTERNAL_AI_JOB_BOUNDARY =
  "Internal AI Jobs are draft/research work instructions only. They cannot authorize, execute, mutate canonical evidence, change Growth Program commitments, or compile themselves into an executable GrowthAction. Unsupported facts and metrics must remain unavailable until backed by approved facts or observed evidence.";

const truthRules = [
  "Use only the approved business facts and observed evidence supplied in this job context.",
  "Never invent search volume, ranking position, traffic, revenue, profit, backlinks, competitor facts, customer facts, or performance forecasts.",
  "When evidence is missing or insufficient, mark the field unavailable and state what evidence is needed.",
  "SEO, GEO, authority and technical metrics are diagnostic evidence; optimize recommendations toward the company's stated measurable business outcomes.",
  "Do not contact anyone, publish anything, change an account, edit a website, create a backlink, modify DNS, or perform any other external mutation.",
  "Return structured JSON only and do not claim that an action has been approved, executed, verified, or caused an outcome.",
].join(" ");

const recipe = (
  values: Omit<InternalAIJobRecipe,
    | "version"
    | "outputMode"
    | "humanApprovalRequiredBeforeExternalUse"
    | "decisionAuthority"
    | "externalMutation"
    | "canonicalEvidenceMutation"
    | "directGrowthActionCompilation"
    | "systemInstruction"
  > & { systemFocus: string },
): InternalAIJobRecipe => {
  const { systemFocus, ...recipeValues } = values;
  return ({
  ...recipeValues,
  version: 2,
  outputMode: "structured-json",
  humanApprovalRequiredBeforeExternalUse: true,
  decisionAuthority: "none",
  externalMutation: "forbidden",
  canonicalEvidenceMutation: "forbidden",
  directGrowthActionCompilation: "forbidden",
  systemInstruction: `You are an internal Growth OS ${values.label} job. ${systemFocus} ${truthRules}`,
});
};

export const INTERNAL_AI_JOB_REGISTRY: ReadonlyArray<InternalAIJobRecipe> = [
  recipe({
    id: "competitor_analysis",
    label: "Competitor Analysis",
    category: "market-intelligence",
    description: "Compare observed competitors and surface evidence-backed differentiation opportunities without copying competitors or inventing market facts.",
    taskClass: "reasoning",
    riskClass: "normal",
    evidencePolicy: "required-and-approved-facts",
    contextSelectors: ["business", "program-objective", "approved-facts", "competitor-evidence", "target-metrics"],
    requiredInputFields: ["market", "competitorCandidates"],
    requiredOutputFields: ["competitors", "observedStrengths", "observedGaps", "differentiationOpportunities", "missingEvidence"],
    independentVerificationRecommended: true,
    systemFocus: "Analyze only observed competitor evidence and separate observations from recommendations.",
    taskInstruction: "Build an evidence-linked competitor landscape for the supplied market and explain which gaps are worth investigating for this business.",
  }),
  recipe({
    id: "keyword_intent_cluster",
    label: "Keyword + Intent Clustering",
    category: "demand-intelligence",
    description: "Cluster observed or client-approved search directions by intent and map them to useful destinations without fabricating demand metrics.",
    taskClass: "reasoning",
    riskClass: "normal",
    evidencePolicy: "required-and-approved-facts",
    contextSelectors: ["business", "program-objective", "approved-facts", "search-evidence", "target-metrics"],
    requiredInputFields: ["seedQueries", "market", "availableProviderMetrics"],
    requiredOutputFields: ["clusters", "intentMap", "destinationMap", "cannibalizationRisks", "unmeasuredMetrics", "missingEvidence"],
    independentVerificationRecommended: true,
    systemFocus: "Treat keyword volume, difficulty, positions and SERP composition as measured values only when they are present in supplied provider evidence.",
    taskInstruction: "Cluster the supplied queries by real user intent and map each important cluster to one primary destination while flagging possible cannibalization.",
  }),
  recipe({
    id: "content_gap",
    label: "Content Gap Analysis",
    category: "content-strategy",
    description: "Find unanswered customer questions and missing proof/content coverage from observed business, competitor and search evidence.",
    taskClass: "reasoning",
    riskClass: "normal",
    evidencePolicy: "required-and-approved-facts",
    contextSelectors: ["business", "approved-facts", "existing-pages", "competitor-evidence", "search-evidence"],
    requiredInputFields: ["existingContent", "targetIntents"],
    requiredOutputFields: ["gaps", "priorityQuestions", "proofNeeded", "recommendedDestinations", "missingEvidence"],
    independentVerificationRecommended: false,
    systemFocus: "Identify useful coverage gaps; do not turn missing content into a claim that rankings will improve.",
    taskInstruction: "Compare current owned content with the supplied intent/evidence set and return the most useful unanswered topics and proof requirements.",
  }),
  recipe({
    id: "page_blueprint",
    label: "Page Blueprint",
    category: "content-strategy",
    description: "Design an evidence-safe page structure around one customer intent, business proof and conversion goal.",
    taskClass: "reasoning",
    riskClass: "normal",
    evidencePolicy: "required-and-approved-facts",
    contextSelectors: ["business", "approved-facts", "search-evidence", "program-objective", "target-metrics"],
    requiredInputFields: ["targetIntent", "destination", "conversionGoal"],
    requiredOutputFields: ["pagePurpose", "sections", "proofRequirements", "internalLinks", "schemaCandidates", "conversionActions", "missingEvidence"],
    independentVerificationRecommended: false,
    systemFocus: "Structure pages for user usefulness and measurable conversion outcomes, with SEO/GEO as evidence-informed discovery support.",
    taskInstruction: "Create a page blueprint for the supplied intent and conversion goal using only approved business facts and observed evidence.",
  }),
  recipe({
    id: "article_brief",
    label: "Article Brief",
    category: "content-strategy",
    description: "Produce a factual content brief with intent, outline, proof requirements, internal links and conversion role.",
    taskClass: "reasoning",
    riskClass: "normal",
    evidencePolicy: "required-and-approved-facts",
    contextSelectors: ["business", "approved-facts", "search-evidence", "existing-pages", "target-metrics"],
    requiredInputFields: ["topic", "targetIntent", "targetPage"],
    requiredOutputFields: ["audienceNeed", "angle", "outline", "factsAllowed", "proofNeeded", "internalLinks", "cta", "missingEvidence"],
    independentVerificationRecommended: false,
    systemFocus: "Create a brief, not publishable factual claims beyond the supplied evidence.",
    taskInstruction: "Prepare an article brief that answers the supplied intent and supports the specified business outcome without keyword stuffing or unsupported claims.",
  }),
  recipe({
    id: "content_creation",
    label: "Content Creation",
    category: "content-production",
    description: "Draft content from an approved brief and approved facts while clearly preserving unsupported or missing details as unavailable.",
    taskClass: "copywriting",
    riskClass: "normal",
    evidencePolicy: "required-and-approved-facts",
    contextSelectors: ["business", "approved-facts", "approved-brief", "evidence", "brand-language"],
    requiredInputFields: ["approvedBrief", "contentType", "targetLanguage"],
    requiredOutputFields: ["title", "body", "metaTitle", "metaDescription", "internalLinkSuggestions", "factRefsUsed", "missingEvidence"],
    independentVerificationRecommended: true,
    systemFocus: "Draft only from approved facts and evidence. Preserve brand voice without inventing business history, prices, services, guarantees or performance claims.",
    taskInstruction: "Draft the requested content from the approved brief and return traceable fact references for factual statements.",
  }),
  recipe({
    id: "backlink_qualification",
    label: "Backlink / Source Qualification",
    category: "authority",
    description: "Assess a real observed publication, directory or partner candidate for relevance, legitimacy and business value before any outreach.",
    taskClass: "reasoning",
    riskClass: "high",
    evidencePolicy: "required-and-approved-facts",
    contextSelectors: ["business", "approved-facts", "candidate-source-evidence", "authority-evidence", "target-page"],
    requiredInputFields: ["candidateSource", "targetAsset"],
    requiredOutputFields: ["relevance", "legitimacySignals", "risks", "businessFit", "recommendedAngle", "qualification", "missingEvidence"],
    independentVerificationRecommended: true,
    systemFocus: "Reject bulk-link logic, paid-link-network assumptions and sources that cannot be supported by observed evidence.",
    taskInstruction: "Qualify the supplied real source as a possible legitimate authority opportunity. Do not contact it and do not claim a backlink exists.",
  }),
  recipe({
    id: "gbp_content",
    label: "Google Business Profile Content",
    category: "local",
    description: "Draft factual local-profile content from approved offers, events, hours and business facts without publishing it.",
    taskClass: "copywriting",
    riskClass: "normal",
    evidencePolicy: "approved-facts-required",
    contextSelectors: ["business", "approved-facts", "local-profile", "brand-language"],
    requiredInputFields: ["postPurpose", "targetLanguage"],
    requiredOutputFields: ["postText", "cta", "factRefsUsed", "missingEvidence"],
    independentVerificationRecommended: false,
    systemFocus: "Use only current approved business facts, offers, events, hours and services. Do not publish or imply publication.",
    taskInstruction: "Draft one Google Business Profile content item for human review and later governed publication.",
  }),
  recipe({
    id: "technical_qa",
    label: "Technical QA",
    category: "technical",
    description: "Interpret observed crawl, indexation, schema and performance evidence and classify actual technical issues without changing the site.",
    taskClass: "verification",
    riskClass: "high",
    evidencePolicy: "required",
    contextSelectors: ["technical-evidence", "site-structure", "target-metrics"],
    requiredInputFields: ["observations"],
    requiredOutputFields: ["confirmedIssues", "nonIssues", "severity", "evidenceRefs", "recommendedChecks", "missingEvidence"],
    independentVerificationRecommended: true,
    systemFocus: "Interpret measured technical evidence conservatively and separate confirmed defects from hypotheses.",
    taskInstruction: "Classify the supplied technical observations and return only evidence-backed issues plus the checks needed to resolve uncertainty.",
  }),
  recipe({
    id: "outcome_review",
    label: "Outcome Review",
    category: "measurement",
    description: "Review observed business outcomes and leading SEO/GEO/local signals without claiming causality that the evidence does not establish.",
    taskClass: "reasoning",
    riskClass: "high",
    evidencePolicy: "required",
    contextSelectors: ["program-objective", "target-metrics", "first-party-outcomes", "search-evidence", "local-evidence", "execution-receipts"],
    requiredInputFields: ["measurementWindow", "observedMetrics"],
    requiredOutputFields: ["businessOutcomeChanges", "leadingSignalChanges", "confidence", "possibleExplanations", "nextEvidence", "noCausalityClaims"],
    independentVerificationRecommended: true,
    systemFocus: "Put measured leads, bookings, sales, revenue or gross profit above ranking diagnostics and never convert correlation into a causal claim.",
    taskInstruction: "Summarize the supplied measurement window, distinguish business outcomes from leading indicators, and identify what should be investigated next.",
  }),
] as const;

const byId = new Map(INTERNAL_AI_JOB_REGISTRY.map((item) => [item.id, item]));

export function listInternalAIJobRecipes(): InternalAIJobRecipe[] {
  return INTERNAL_AI_JOB_REGISTRY.map((item) => ({
    ...item,
    contextSelectors: [...item.contextSelectors],
    requiredInputFields: [...item.requiredInputFields],
    requiredOutputFields: [...item.requiredOutputFields],
  }));
}

export function getInternalAIJobRecipe(id: InternalAIJobRecipeId): InternalAIJobRecipe {
  const item = byId.get(id);
  if (!item) throw new Error(`Unknown internal AI job recipe: ${id}`);
  return {
    ...item,
    contextSelectors: [...item.contextSelectors],
    requiredInputFields: [...item.requiredInputFields],
    requiredOutputFields: [...item.requiredOutputFields],
  };
}

export function eligibleInternalAIJobsForCommitment(
  commitment: Pick<ProgramCommitment, "id" | "title" | "description" | "deliverableType" | "workstream">,
): InternalAIJobCandidate[] {
  const candidates: InternalAIJobCandidate[] = [];
  const add = (recipeId: InternalAIJobRecipeId, reason: string) => {
    if (!candidates.some((item) => item.recipeId === recipeId)) {
      candidates.push({ recipeId, commitmentId: commitment.id, reason, draftOnly: true });
    }
  };

  // Mapping is intentionally deliverable-led rather than broad keyword matching.
  // This avoids forcing AI into operational/access work where deterministic checks are safer.
  switch (commitment.deliverableType) {
    case "competitor-evidence-set":
    case "competitive-gap-analysis":
      add("competitor_analysis", "Observed competitor evidence requires structured comparison or differentiation analysis.");
      break;
    case "keyword-intent-map":
      add("keyword_intent_cluster", "Approved/search-evidence-backed queries need intent clustering and destination mapping.");
      break;
    case "content-topic-reserve":
      add("content_gap", "Topic reserve should come from observed unanswered intents and content gaps.");
      break;
    case "authority-opportunity-set":
      add("backlink_qualification", "Observed publisher/partner candidates require legitimacy and topical-fit qualification before outreach.");
      break;
    case "website-information-architecture":
    case "target-page":
      add("page_blueprint", "Page architecture can be drafted from approved facts, intent evidence and conversion goals.");
      break;
    case "technical-seo-baseline":
    case "structured-data":
    case "conversion-qa":
    case "launch-verification":
    case "performance-review":
    case "dns-https-cutover":
      add("technical_qa", "Observed technical state can be classified conservatively before any governed change is considered.");
      break;
    case "seo-content-unit":
      add("article_brief", "Evidence-backed content requires a factual brief before drafting.");
      add("content_creation", "Approved brief and facts can be used for draft content production.");
      break;
    case "faq-and-internal-links":
      add("content_gap", "FAQ coverage should answer observed customer/search questions rather than fill word-count targets.");
      add("article_brief", "The resulting FAQ/internal-link work can be structured as an approved content brief.");
      break;
    case "verified-backlink":
    case "partner-outreach":
      add("backlink_qualification", "A real source/partner must be qualified before outreach or any backlink claim.");
      break;
    case "organic-opportunity-review":
    case "outcome-review-and-next-program":
      add("outcome_review", "Observed business outcomes and leading signals require a non-causal measurement review.");
      break;
    case "local-profile-draft":
      add("gbp_content", "Approved local-profile facts can support a draft for later human review and governed publication.");
      break;
    default:
      break;
  }

  return candidates;
}

function compact(value: unknown, limit = 12_000): string {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, limit);
}

function validateContext(recipe: InternalAIJobRecipe, context: InternalAIJobContext) {
  const evidenceRequired = recipe.evidencePolicy === "required" || recipe.evidencePolicy === "required-and-approved-facts";
  const factsRequired = recipe.evidencePolicy === "approved-facts-required" || recipe.evidencePolicy === "required-and-approved-facts";
  if (evidenceRequired && !context.evidenceClaims.length) {
    throw new Error(`${recipe.id} requires one or more observed evidence claims.`);
  }
  if (factsRequired && !context.approvedFacts.length) {
    throw new Error(`${recipe.id} requires one or more approved business facts.`);
  }
  for (const claim of context.evidenceClaims) {
    if (!compact(claim.claimId) || !compact(claim.sourceRef) || !compact(claim.summary)) {
      throw new Error(`${recipe.id} received an incomplete evidence claim.`);
    }
    const observed = Date.parse(claim.observedAt);
    if (!Number.isFinite(observed)) throw new Error(`${recipe.id} received an invalid evidence observation timestamp.`);
  }
  for (const fact of context.approvedFacts) {
    if (!compact(fact.factRef) || !compact(fact.label) || !compact(fact.value)) {
      throw new Error(`${recipe.id} received an incomplete approved fact.`);
    }
  }
}

function validatePayload(recipe: InternalAIJobRecipe, payload: Record<string, unknown>) {
  const missing = recipe.requiredInputFields.filter((field) => {
    const value = payload[field];
    if (Array.isArray(value)) return value.length === 0;
    if (value && typeof value === "object") return Object.keys(value as Record<string, unknown>).length === 0;
    return value === undefined || value === null || compact(value) === "";
  });
  if (missing.length) throw new Error(`${recipe.id} is missing required input field(s): ${missing.join(", ")}.`);
}

export function assertInternalAIJobRegistrySafety(
  registry: ReadonlyArray<InternalAIJobRecipe> = INTERNAL_AI_JOB_REGISTRY,
) {
  const ids = new Set<string>();
  for (const item of registry) {
    if (ids.has(item.id)) throw new Error(`Duplicate internal AI job recipe id: ${item.id}`);
    ids.add(item.id);
    if (item.version < 1) throw new Error(`${item.id} must be versioned.`);
    if (item.decisionAuthority !== "none") throw new Error(`${item.id} cannot have decision authority.`);
    if (item.externalMutation !== "forbidden") throw new Error(`${item.id} cannot mutate external systems.`);
    if (item.canonicalEvidenceMutation !== "forbidden") throw new Error(`${item.id} cannot mutate canonical evidence.`);
    if (item.directGrowthActionCompilation !== "forbidden") throw new Error(`${item.id} cannot directly compile a GrowthAction.`);
    if (!item.humanApprovalRequiredBeforeExternalUse) throw new Error(`${item.id} must require human approval before external use.`);
    if (!item.requiredOutputFields.length) throw new Error(`${item.id} requires a structured output contract.`);
    const schemaFields = Object.keys(internalAIJobOutputSchema(item.id));
    if (schemaFields.length !== item.requiredOutputFields.length || item.requiredOutputFields.some((field) => !schemaFields.includes(field))) {
      throw new Error(`${item.id} output fields do not match its validation schema.`);
    }
  }
  return true;
}

export function compileInternalAIJobDraft(input: {
  recipeId: InternalAIJobRecipeId;
  workspaceId: string;
  businessId: string;
  programId: string;
  commitmentId?: string | null;
  context: InternalAIJobContext;
  payload: Record<string, unknown>;
  createdAt?: string;
}): InternalAIJobDraftRequest {
  const recipe = getInternalAIJobRecipe(input.recipeId);
  validateContext(recipe, input.context);
  validatePayload(recipe, input.payload);

  const createdAt = input.createdAt || new Date().toISOString();
  const createdTime = Date.parse(createdAt);
  if (!Number.isFinite(createdTime)) throw new Error("Internal AI job createdAt must be a valid ISO timestamp.");
  for (const claim of input.context.evidenceClaims) {
    if (Date.parse(claim.observedAt) > createdTime) {
      throw new Error(`${recipe.id} cannot use evidence observed after the job was created.`);
    }
    if (claim.measurement) {
      const measurement = claim.measurement;
      if (measurement.businessId !== input.businessId || typeof measurement.value !== "number" || !Number.isFinite(measurement.value)
        || typeof measurement.metric !== "string" || !measurement.metric.trim()
        || typeof measurement.unit !== "string" || !measurement.unit.trim()
        || !measurement.scope || Array.isArray(measurement.scope) || typeof measurement.scope !== "object"
        || !Object.keys(measurement.scope).length
        || Object.values(measurement.scope).some((value) => typeof value !== "string" || !value.trim())) {
        throw new Error(`${recipe.id} received an invalid structured measurement or business scope.`);
      }
    }
  }

  const evidence = input.context.evidenceClaims.map((claim) => ({
    claimId: compact(claim.claimId, 300),
    sourceRef: compact(claim.sourceRef, 2_000),
    observedAt: claim.observedAt,
    summary: compact(claim.summary),
    ...(claim.provenance ? { provenance: claim.provenance } : {}),
    ...(claim.qualityState ? { qualityState: claim.qualityState } : {}),
    ...(claim.confidence !== undefined ? { confidence: claim.confidence } : {}),
    ...(claim.scope ? { scope: JSON.parse(JSON.stringify(claim.scope)) as Record<string, unknown> } : {}),
    ...(claim.measurement ? { measurement: { ...claim.measurement, scope: { ...claim.measurement.scope } } } : {}),
  }));
  const approvedFacts = input.context.approvedFacts.map((fact) => ({
    factRef: compact(fact.factRef, 300),
    label: compact(fact.label, 400),
    value: compact(fact.value),
  }));

  const prompt = [
    `JOB: ${recipe.id}@${recipe.version} — ${recipe.label}`,
    `PURPOSE: ${recipe.taskInstruction}`,
    `BUSINESS: ${compact(input.context.businessSummary)}`,
    `PROGRAM OBJECTIVE: ${compact(input.context.programObjective)}`,
    `COMMITMENT: ${compact(input.context.commitmentTitle) || "not-bound"}`,
    `TARGET METRICS: ${input.context.targetMetricKeys.join(", ") || "not-specified"}`,
    `LANGUAGE: ${compact(input.context.language, 120) || "unspecified"}`,
    `CANONICAL EVIDENCE HASH: ${compact(input.context.evidenceHash, 160) || "compatibility-unbound"}`,
    `STRATEGY COMPILER RUN: ${compact(input.context.compilerRunId, 300) || "not-bound"}`,
    `CURRENT NEXT BEST ACTION: ${compact(input.context.nextBestActionId, 300) || "not-bound"}`,
    `APPROVED FACTS: ${JSON.stringify(approvedFacts)}`,
    `OBSERVED EVIDENCE: ${JSON.stringify(evidence)}`,
    `SOURCE REFS: ${JSON.stringify(input.context.sourceRefs.map((value) => compact(value, 2_000)))}`,
    `TASK INPUT: ${JSON.stringify(input.payload)}`,
    `REQUIRED OUTPUT FIELDS: ${recipe.requiredOutputFields.join(", ")}`,
    `OUTPUT FIELD TYPES: ${JSON.stringify(internalAIJobOutputSchema(recipe.id))}. Strings must be non-empty; true means the literal boolean true.`,
    INTERNAL_AI_METRIC_OUTPUT_RULE,
    'OUTPUT RULE: Return one JSON object only. Use null or "unavailable" for unsupported metric values; preserve the declared top-level field types and explain missing evidence. Do not guess.',
  ].join("\n\n");

  return {
    schemaVersion: 1,
    recipeId: recipe.id,
    recipeVersion: recipe.version,
    workspaceId: compact(input.workspaceId, 300),
    businessId: compact(input.businessId, 300),
    programId: compact(input.programId, 300),
    commitmentId: input.commitmentId ? compact(input.commitmentId, 300) : null,
    createdAt,
    taskClass: recipe.taskClass,
    riskClass: recipe.riskClass,
    context: {
      businessSummary: compact(input.context.businessSummary),
      programObjective: compact(input.context.programObjective),
      commitmentTitle: compact(input.context.commitmentTitle),
      language: compact(input.context.language, 120),
      evidenceHash: compact(input.context.evidenceHash, 160),
      compilerRunId: compact(input.context.compilerRunId, 300),
      nextBestActionId: compact(input.context.nextBestActionId, 300),
      targetMetricKeys: [...input.context.targetMetricKeys],
      approvedFacts,
      evidenceClaims: evidence,
      sourceRefs: input.context.sourceRefs.map((value) => compact(value, 2_000)),
    },
    payload: { ...input.payload },
    outputContract: {
      mode: "structured-json",
      requiredFields: [...recipe.requiredOutputFields],
      unsupportedClaimsMustBeMarkedUnavailable: true,
      syntheticMetricsForbidden: true,
    },
    safety: {
      draftOnly: true,
      decisionAuthority: "none",
      externalMutation: "forbidden",
      canonicalEvidenceMutation: "forbidden",
      directGrowthActionCompilation: "forbidden",
      humanApprovalRequiredBeforeExternalUse: true,
    },
    system: recipe.systemInstruction,
    prompt,
  };
}

assertInternalAIJobRegistrySafety();
