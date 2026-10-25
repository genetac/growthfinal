import type {
  ClaimGroundingContext,
  ClaimGroundingFinding,
  ClaimGroundingReport,
  ClaimReference,
  ClaimResolution,
  ClaimGroundingStatus,
  ContentArtifact,
  ContentClaimCandidate,
  ContentClaimClass,
  GroundedClaimDecision,
  GroundingCanonicalClaimSnapshot,
  GroundingEvidenceSnapshot,
  RepositoryScope,
} from "./types.ts";
import type { ContentIntelligenceRepositories } from "./repositories.ts";

export const CLAIM_GROUNDING_ENGINE_VERSION = "csi-claim-grounding-v1" as const;

const FACT_CLASSES = new Set<ContentClaimClass>(["factual", "measured", "quote"]);
const ALWAYS_EVIDENCE_CLASSES = new Set<ContentClaimClass>(["factual", "measured", "inference", "quote"]);

const INFERENCE_PATTERNS = [
  /\b(may|might|could|likely|appears?|suggests?|seems?|potentially|possibly)\b/i,
  /\b(gali|galėtų|tikėtina|tikriausiai|atrodo|rodo|leidžia manyti|galimai)\b/i,
];
const RECOMMENDATION_PATTERNS = [
  /\b(we recommend|recommend|should|consider|it would be worth|worth testing)\b/i,
  /\b(rekomenduojame|rekomenduoti|reikėtų|vertėtų|siūlome|siūlyčiau|apsvarstyti)\b/i,
];
const CTA_PATTERNS = [
  /^\s*(contact|reply|book|schedule|call|email|send|choose|start|open|review)\b/i,
  /^\s*(susisiek|atsak|rezervuok|skambink|parašyk|siųsk|pasirink|pradėk|atidaryk|peržiūrėk)\b/i,
];
const OPINION_PATTERNS = [
  /\b(i think|we think|in my view|in our view|our opinion|my opinion)\b/i,
  /\b(manau|mes manome|mano nuomone|mūsų nuomone)\b/i,
];
const PROMISE_PATTERNS = [
  /\b(guarantee(?:d|s)?|will increase|will grow|will double|will triple|will deliver|will generate|ensure(?:s|d)? results?)\b/i,
  /\b(garantuo(?:ja|s|ti)|padidins|išaugins|padvigubins|patrigubins|užtikrins rezultat)\b/i,
];
const MEASURED_PATTERNS = [
  /(?:^|\s)(?:€|\$|£)?\d+(?:[.,]\d+)?\s*(?:%|€|eur|usd|gbp|ms|s|sec|seconds?|minutes?|hours?|days?|reviews?|keywords?|clicks?|impressions?|visits?|users?|points?)\b/i,
  /\b(?:rating|score|conversion|ctr|cpc|traffic|position|rank|reviews?|keywords?|impressions?|clicks?)\s*(?:is|=|of|at|:)?\s*(?:€|\$|£)?\d+(?:[.,]\d+)?/i,
  /\b(?:įvertinimas|reitingas|pozicija|paspaudimai|parodymai|raktažodžiai|atsiliepimai|konversija)\s*(?:yra|=|:)?\s*\d+(?:[.,]\d+)?/i,
];

export type ClaimGroundingOptions = {
  /** Direct Evidence ids may ground factual/quote claims when explicitly linked by the extractor. */
  allowDirectEvidenceGrounding?: boolean;
};

export type GrowthStoreLike = {
  get(type: string, id: string): unknown;
  list(type: string, filter?: (record: unknown) => boolean): unknown[];
};

/** Narrows an untyped store record into a string-keyed view; runtime behavior is unchanged. */
type GroundingStoreRecord = Record<string, unknown>;
const storeRecord = (value: unknown): GroundingStoreRecord =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as GroundingStoreRecord) : {};

function uniqueStrings(values: readonly string[] | undefined): string[] {
  return [...new Set((values || []).map((v) => String(v || "").trim()).filter(Boolean))];
}

function clampConfidence(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(1, Math.round(value * 1000) / 1000));
}

function average(values: Array<number | null>): number | null {
  const measured = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (!measured.length) return null;
  return clampConfidence(measured.reduce((sum, value) => sum + value, 0) / measured.length);
}

function evidenceConfidence(evidence: GroundingEvidenceSnapshot): number | null {
  const source = clampConfidence(evidence.sourceReliability);
  const extraction = clampConfidence(evidence.extractionConfidence);
  if (source == null && extraction == null) return null;
  const base = (source ?? 0.5) * (extraction ?? 0.5);
  return clampConfidence(evidence.degradedProvenance ? base * 0.75 : base);
}

function candidateId(candidate: ContentClaimCandidate, ordinal: number): string {
  const supplied = String(candidate.id || "").trim();
  return supplied || `content_claim_${String(ordinal + 1).padStart(3, "0")}`;
}

export function hasExplicitInferenceLanguage(text: string): boolean {
  return INFERENCE_PATTERNS.some((pattern) => pattern.test(text));
}

export function containsFactualPromise(text: string): boolean {
  return PROMISE_PATTERNS.some((pattern) => pattern.test(text));
}

/**
 * Deterministic fallback classification. Model/structured extraction may supply an explicit class;
 * this classifier exists so CSI-03 can still fail safely without a model call.
 */
export function classifyClaimCandidate(candidate: Pick<ContentClaimCandidate, "text" | "claimClass">): ContentClaimClass {
  if (candidate.claimClass) return candidate.claimClass;
  const text = String(candidate.text || "").trim();
  if (!text) return "factual";
  if (/^["“'‘][\s\S]*["”'’]$/.test(text)) return "quote";
  if (OPINION_PATTERNS.some((pattern) => pattern.test(text))) return "opinion";
  if (RECOMMENDATION_PATTERNS.some((pattern) => pattern.test(text))) return "recommendation";
  if (CTA_PATTERNS.some((pattern) => pattern.test(text))) return "cta";
  if (hasExplicitInferenceLanguage(text)) return "inference";
  if (MEASURED_PATTERNS.some((pattern) => pattern.test(text))) return "measured";
  return "factual";
}

function evidenceRequired(candidate: ContentClaimCandidate, claimClass: ContentClaimClass): boolean {
  if (candidate.requiresEvidence) return true;
  if (ALWAYS_EVIDENCE_CLASSES.has(claimClass)) return true;
  if (claimClass === "cta" && containsFactualPromise(candidate.text)) return true;
  return false;
}

function addFinding(
  findings: ClaimGroundingFinding[],
  input: Omit<ClaimGroundingFinding, "claimId"> & { claimId: string },
) {
  findings.push(input);
}

function findingSeverityForInvalidReference(required: boolean): "review" | "block" {
  return required ? "block" : "review";
}

function canonicalClaimUsableForClass(claim: GroundingCanonicalClaimSnapshot, claimClass: ContentClaimClass) {
  if (claim.state === "REJECTED") return { usable: false, code: "CLAIM_REJECTED" as const, severity: "block" as const };
  if (claim.state === "CONFLICTED" || claim.contradictEvidenceIds.length) {
    return { usable: false, code: "CLAIM_CONFLICTED" as const, severity: "block" as const };
  }
  if (claim.state === "STALE") return { usable: true, partial: true, code: "CLAIM_STALE" as const, severity: "review" as const };
  if (claim.state === "INFERRED" && claimClass !== "inference") {
    return { usable: false, code: "CLAIM_INFERRED_ONLY" as const, severity: "block" as const };
  }
  if (!claim.supportEvidenceIds.length) {
    if (claimClass === "inference" && claim.state === "INFERRED") {
      return { usable: false, code: "CLAIM_HAS_NO_SUPPORT" as const, severity: "review" as const };
    }
    return { usable: false, code: "CLAIM_HAS_NO_SUPPORT" as const, severity: "block" as const };
  }
  return { usable: true, partial: claimClass === "inference" || claim.state === "INFERRED" };
}

function evaluateEvidence(
  evidence: GroundingEvidenceSnapshot,
  claimId: string,
  findings: ClaimGroundingFinding[],
): { usable: boolean; partial: boolean; confidence: number | null } {
  if (evidence.status === "REJECTED") {
    addFinding(findings, {
      code: "EVIDENCE_REJECTED", claimId, severity: "block", evidenceId: evidence.id,
      message: `Evidence ${evidence.id} is REJECTED and cannot ground generated copy.`,
    });
    return { usable: false, partial: false, confidence: null };
  }
  if (evidence.status === "CONFLICTED") {
    addFinding(findings, {
      code: "EVIDENCE_CONFLICTED", claimId, severity: "block", evidenceId: evidence.id,
      message: `Evidence ${evidence.id} is CONFLICTED and cannot be presented as settled fact.`,
    });
    return { usable: false, partial: false, confidence: null };
  }
  if (evidence.freshness === "STALE") {
    addFinding(findings, {
      code: "EVIDENCE_STALE", claimId, severity: "review", evidenceId: evidence.id,
      message: `Evidence ${evidence.id} is stale and requires review before reuse.`,
    });
    return { usable: true, partial: true, confidence: evidenceConfidence(evidence) };
  }
  if (evidence.freshness === "UNKNOWN") {
    addFinding(findings, {
      code: "EVIDENCE_FRESHNESS_UNKNOWN", claimId, severity: "review", evidenceId: evidence.id,
      message: `Evidence ${evidence.id} has unknown freshness.`,
    });
    return { usable: true, partial: true, confidence: evidenceConfidence(evidence) };
  }
  return { usable: true, partial: false, confidence: evidenceConfidence(evidence) };
}

/**
 * Adapts the existing RC38 Growth Store into an immutable grounding snapshot.
 * CSI-03 deliberately does not create another Evidence/Claim graph.
 */
export function buildGroundingContextFromGrowthStore(
  store: GrowthStoreLike,
  scope: { workspaceId: string; businessId: string },
): ClaimGroundingContext {
  if (!scope.workspaceId || !scope.businessId) throw new TypeError("workspaceId and businessId are required");

  const evidence: GroundingEvidenceSnapshot[] = store
    .list("evidence", (record) => {
      const row = storeRecord(record);
      return row.workspaceId === scope.workspaceId && row.businessId === scope.businessId;
    })
    .map((record) => {
      const row = storeRecord(record);
      return {
        id: String(row.id),
        workspaceId: String(row.workspaceId),
        businessId: row.businessId == null ? null : String(row.businessId),
        status: String(row.status || "UNVERIFIED"),
        freshness: String(row.freshness || "UNKNOWN"),
        sourceReliability: clampConfidence(row.sourceReliability),
        extractionConfidence: clampConfidence(row.extractionConfidence),
        degradedProvenance: Boolean(row.degradedProvenance),
        observationId: row.observationId == null ? null : String(row.observationId),
      };
    });

  const claims: GroundingCanonicalClaimSnapshot[] = store
    .list("claims", (record) => {
      const row = storeRecord(record);
      return row.workspaceId === scope.workspaceId && row.businessId === scope.businessId;
    })
    .map((record) => {
      const row = storeRecord(record);
      const relations = uniqueStrings(row.relationIds as readonly string[] | undefined).map((id) => store.get("claimRelations", id)).filter(Boolean);
      const idsFor = (relation: string) => uniqueStrings(relations.filter((raw) => storeRecord(raw).relation === relation).map((raw) => storeRecord(raw).evidenceId as string));
      return {
        id: String(row.id),
        workspaceId: String(row.workspaceId),
        businessId: String(row.businessId),
        subject: String(row.subject || ""),
        predicate: String(row.predicate || ""),
        value: row.value === undefined ? null : row.value,
        state: String(row.state || "INFERRED"),
        origin: String(row.origin || "INFERRED"),
        confidence: clampConfidence(row.confidence),
        supportEvidenceIds: idsFor("SUPPORTS"),
        contradictEvidenceIds: idsFor("CONTRADICTS"),
        contextEvidenceIds: idsFor("CONTEXT"),
      };
    });

  return { workspaceId: scope.workspaceId, businessId: scope.businessId, evidence, claims };
}

export function groundClaimCandidate(
  candidate: ContentClaimCandidate,
  context: ClaimGroundingContext,
  ordinal = 0,
  options: ClaimGroundingOptions = {},
): GroundedClaimDecision {
  const id = candidateId(candidate, ordinal);
  const text = String(candidate.text || "").trim();
  const claimClass = classifyClaimCandidate(candidate);
  const required = evidenceRequired(candidate, claimClass);
  const findings: ClaimGroundingFinding[] = [];

  if (!text) {
    addFinding(findings, { code: "EMPTY_CLAIM", claimId: id, severity: "block", message: "Claim text must not be empty." });
    return {
      candidateId: id, text, claimClass, status: "unsupported", resolution: "remove",
      evidenceIds: [], canonicalClaimIds: [], confidence: null, findings,
    };
  }

  const evidenceById = new Map(context.evidence.map((record) => [record.id, record]));
  const claimById = new Map(context.claims.map((record) => [record.id, record]));
  const requestedEvidenceIds = uniqueStrings(candidate.evidenceIds);
  const requestedClaimIds = uniqueStrings(candidate.canonicalClaimIds);
  const usableEvidence = new Map<string, { evidence: GroundingEvidenceSnapshot; partial: boolean; confidence: number | null }>();
  const usableClaims: GroundingCanonicalClaimSnapshot[] = [];
  let partial = false;

  for (const evidenceId of requestedEvidenceIds) {
    const evidence = evidenceById.get(evidenceId);
    if (!evidence) {
      addFinding(findings, {
        code: "UNKNOWN_EVIDENCE_ID", claimId: id, severity: findingSeverityForInvalidReference(required), evidenceId,
        message: `Referenced Evidence ${evidenceId} does not exist in the active grounding context.`,
      });
      continue;
    }
    if (evidence.workspaceId !== context.workspaceId) {
      addFinding(findings, {
        code: "CROSS_WORKSPACE_REFERENCE", claimId: id, severity: "block", evidenceId,
        message: `Evidence ${evidenceId} belongs to another workspace.`,
      });
      continue;
    }
    if (evidence.businessId && evidence.businessId !== context.businessId) {
      addFinding(findings, {
        code: "CROSS_BUSINESS_REFERENCE", claimId: id, severity: "block", evidenceId,
        message: `Evidence ${evidenceId} belongs to another business.`,
      });
      continue;
    }
    const evaluated = evaluateEvidence(evidence, id, findings);
    if (evaluated.usable) {
      usableEvidence.set(evidence.id, { evidence, partial: evaluated.partial, confidence: evaluated.confidence });
      partial ||= evaluated.partial;
    }
  }

  for (const canonicalClaimId of requestedClaimIds) {
    const canonical = claimById.get(canonicalClaimId);
    if (!canonical) {
      addFinding(findings, {
        code: "UNKNOWN_CANONICAL_CLAIM_ID", claimId: id, severity: findingSeverityForInvalidReference(required), canonicalClaimId,
        message: `Referenced canonical Claim ${canonicalClaimId} does not exist in the active grounding context.`,
      });
      continue;
    }
    if (canonical.workspaceId !== context.workspaceId) {
      addFinding(findings, {
        code: "CROSS_WORKSPACE_REFERENCE", claimId: id, severity: "block", canonicalClaimId,
        message: `Canonical Claim ${canonicalClaimId} belongs to another workspace.`,
      });
      continue;
    }
    if (canonical.businessId !== context.businessId) {
      addFinding(findings, {
        code: "CROSS_BUSINESS_REFERENCE", claimId: id, severity: "block", canonicalClaimId,
        message: `Canonical Claim ${canonicalClaimId} belongs to another business.`,
      });
      continue;
    }

    const claimEvaluation = canonicalClaimUsableForClass(canonical, claimClass);
    if (claimEvaluation.code) {
      addFinding(findings, {
        code: claimEvaluation.code,
        claimId: id,
        severity: claimEvaluation.severity || "review",
        canonicalClaimId,
        message: `Canonical Claim ${canonicalClaimId} is ${canonical.state} and is not strong enough for ${claimClass} copy.`,
      });
    }
    if (!claimEvaluation.usable) continue;
    partial ||= Boolean(claimEvaluation.partial);

    let supportCount = 0;
    for (const evidenceId of canonical.supportEvidenceIds) {
      const evidence = evidenceById.get(evidenceId);
      if (!evidence) {
        addFinding(findings, {
          code: "UNKNOWN_EVIDENCE_ID", claimId: id, severity: "block", evidenceId, canonicalClaimId,
          message: `Canonical Claim ${canonicalClaimId} references Evidence ${evidenceId}, which is unavailable in scope.`,
        });
        continue;
      }
      const evaluated = evaluateEvidence(evidence, id, findings);
      if (evaluated.usable) {
        usableEvidence.set(evidence.id, { evidence, partial: evaluated.partial, confidence: evaluated.confidence });
        partial ||= evaluated.partial;
        supportCount += 1;
      }
    }
    if (!supportCount) {
      addFinding(findings, {
        code: "CLAIM_HAS_NO_SUPPORT", claimId: id,
        severity: claimClass === "inference" ? "review" : "block",
        canonicalClaimId,
        message: `Canonical Claim ${canonicalClaimId} has no usable supporting Evidence in the active scope.`,
      });
      continue;
    }
    usableClaims.push(canonical);
  }

  if (claimClass === "measured" && usableClaims.length === 0) {
    addFinding(findings, {
      code: "MEASURED_CLAIM_NEEDS_CANONICAL_CLAIM", claimId: id, severity: "block",
      message: "Measured copy must resolve to a canonical Claim with supporting Evidence; a loose Evidence id is not enough.",
    });
  }

  if (claimClass === "inference") {
    const hedged = candidate.explicitInferenceLanguage ?? hasExplicitInferenceLanguage(text);
    if (!hedged) {
      addFinding(findings, {
        code: "INFERENCE_NOT_HEDGED", claimId: id, severity: "review",
        message: "Inference must remain visibly uncertain and must not read as an observed fact.",
      });
      partial = true;
    }
  }

  if (claimClass === "cta" && containsFactualPromise(text) && usableEvidence.size === 0 && usableClaims.length === 0) {
    addFinding(findings, {
      code: "UNSUPPORTED_PROMISE", claimId: id, severity: "block",
      message: "CTA contains a factual outcome promise but no canonical support.",
    });
  }

  const blockingFindings = findings.filter((finding) => finding.severity === "block");
  const reviewFindings = findings.filter((finding) => finding.severity === "review");
  const hasSupport = usableEvidence.size > 0 || usableClaims.length > 0;

  let status: ClaimGroundingStatus;
  let resolution: ClaimResolution;

  if (!required && !hasSupport && blockingFindings.length === 0) {
    status = "not-evidence-required";
    resolution = reviewFindings.length ? "human-review" : "keep";
  } else if (blockingFindings.length > 0) {
    status = "unsupported";
    resolution = claimClass === "measured" || claimClass === "quote" || (claimClass === "cta" && containsFactualPromise(text))
      ? "remove"
      : "rewrite";
  } else if (!hasSupport) {
    addFinding(findings, {
      code: "EVIDENCE_REQUIRED", claimId: id, severity: required ? "block" : "review",
      message: `The ${claimClass} claim requires canonical support before release.`,
    });
    status = required ? "unsupported" : "not-evidence-required";
    resolution = required ? "rewrite" : "human-review";
  } else if (claimClass === "inference") {
    status = "partially-grounded";
    resolution = reviewFindings.length ? "human-review" : "keep";
  } else if (partial || reviewFindings.length > 0) {
    status = "partially-grounded";
    resolution = "human-review";
  } else if (usableClaims.length === 0 && FACT_CLASSES.has(claimClass) && !options.allowDirectEvidenceGrounding && claimClass !== "quote") {
    addFinding(findings, {
      code: "DIRECT_EVIDENCE_ONLY", claimId: id, severity: "review",
      message: "Factual copy is linked only to raw Evidence; map it to a canonical Claim or explicitly allow direct Evidence grounding.",
    });
    status = "partially-grounded";
    resolution = "human-review";
  } else {
    status = "grounded";
    resolution = "keep";
  }

  const confidence = average([
    ...usableClaims.map((claim) => clampConfidence(claim.confidence)),
    ...[...usableEvidence.values()].map((entry) => entry.confidence),
  ]);

  return {
    candidateId: id,
    text,
    claimClass,
    status,
    resolution,
    evidenceIds: [...usableEvidence.keys()].sort(),
    canonicalClaimIds: usableClaims.map((claim) => claim.id).sort(),
    confidence,
    findings,
  };
}

export function groundClaims(
  candidates: readonly ContentClaimCandidate[],
  context: ClaimGroundingContext,
  options: ClaimGroundingOptions = {},
): ClaimGroundingReport {
  if (!context.workspaceId || !context.businessId) throw new TypeError("groundClaims requires workspaceId and businessId");
  const claims = candidates.map((candidate, index) => groundClaimCandidate(candidate, context, index, options));
  const findings = claims.flatMap((claim) => claim.findings);
  const block = findings.some((finding) => finding.severity === "block") || claims.some((claim) => claim.status === "unsupported");
  const review = !block && (findings.some((finding) => finding.severity === "review") || claims.some((claim) => claim.status === "partially-grounded"));
  const evidenceRequiredClaims = claims.filter((claim, index) => evidenceRequired(candidates[index], claim.claimClass));
  const groundedClaimCount = claims.filter((claim) => claim.status === "grounded").length;
  const partiallyGroundedClaimCount = claims.filter((claim) => claim.status === "partially-grounded").length;
  const unsupportedClaimCount = claims.filter((claim) => claim.status === "unsupported").length;
  const unsupportedFactualClaims = claims.filter((claim) => FACT_CLASSES.has(claim.claimClass) && claim.status === "unsupported").length;
  const evidenceCoverage = evidenceRequiredClaims.length
    ? Math.round((evidenceRequiredClaims.filter((claim) => claim.status === "grounded").length / evidenceRequiredClaims.length) * 1000) / 1000
    : null;

  return {
    engineVersion: CLAIM_GROUNDING_ENGINE_VERSION,
    workspaceId: context.workspaceId,
    businessId: context.businessId,
    state: block ? "block" : review ? "review" : "pass",
    claims,
    findings,
    factualClaimCount: claims.filter((claim) => FACT_CLASSES.has(claim.claimClass)).length,
    evidenceRequiredClaimCount: evidenceRequiredClaims.length,
    groundedClaimCount,
    partiallyGroundedClaimCount,
    unsupportedClaimCount,
    unsupportedFactualClaims,
    evidenceCoverage,
  };
}

export function claimReferencesFromGroundingReport(
  report: ClaimGroundingReport,
  artifact: Pick<ContentArtifact, "id" | "workspaceId" | "businessId">,
  options: { now?: () => string; idFactory?: (prefix: string, ordinal: number) => string } = {},
): ClaimReference[] {
  if (artifact.workspaceId !== report.workspaceId || artifact.businessId !== report.businessId) {
    throw new Error("Claim grounding report and ContentArtifact must have the same tenant/business scope.");
  }
  const now = options.now || (() => new Date().toISOString());
  const idFactory = options.idFactory || ((prefix: string, ordinal: number) => `${prefix}_${artifact.id}_${ordinal + 1}`);

  return report.claims.map((decision, index) => ({
    id: idFactory("cref", index),
    workspaceId: artifact.workspaceId,
    businessId: artifact.businessId,
    artifactId: artifact.id,
    text: decision.text,
    claimClass: decision.claimClass,
    evidenceIds: [...decision.evidenceIds],
    canonicalClaimIds: [...decision.canonicalClaimIds],
    status: decision.status,
    confidence: decision.confidence,
    resolution: decision.resolution,
    createdAt: now(),
  }));
}

export async function persistClaimReferences(
  repositories: Pick<ContentIntelligenceRepositories, "claims">,
  scope: RepositoryScope,
  references: readonly ClaimReference[],
): Promise<void> {
  for (const reference of references) {
    await repositories.claims.insert(scope, reference);
  }
}
