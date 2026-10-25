import type {
  ArtifactEngineResult,
  ArtifactModelSelection,
  ClaimGroundingContext,
  ContentArtifact,
  ContentArtifactReleaseState,
  ContentBrief,
  ContentClaimCandidate,
  CopyQualityContext,
  CopyQualityFinding,
  CopyQualityReport,
  IndependentValidationResult,
  RepositoryScope,
  VoiceProfile,
} from "./types.ts";
import type { ContentIntelligenceRepositories } from "./repositories.ts";
import type { ProtectedSpanIntegrityReport } from "./protected-spans.ts";
import {
  PROTECTED_SPAN_ENGINE_VERSION,
} from "./protected-spans.ts";
import {
  claimReferencesFromGroundingReport,
  groundClaims,
} from "./claim-grounding.ts";
import {
  evaluateCopyQuality,
} from "./copy-quality.ts";
import {
  evaluateVoiceMatch,
  resolveVoiceProfile,
  withVoiceMatchContext,
} from "./voice-profile.ts";
import {
  routeArtifactModels,
  type ArtifactModelRouteInput,
  type OilModelRouterLike,
} from "./model-router-adapter.ts";
import { validateBriefScope } from "./brief-builder.ts";

export const CONTENT_ARTIFACT_ENGINE_VERSION = "csi-artifact-engine-v1" as const;

export type GeneratedArtifactDraft = {
  title?: string;
  subject?: string | null;
  bodyText: string;
  bodyHtml?: string | null;
  claimCandidates: ContentClaimCandidate[];
  /** True only when the generation/extraction step examined the complete body. */
  claimsComplete: boolean;
  /** Mandatory when the brief contains protected spans. */
  protectedIntegrity?: ProtectedSpanIntegrityReport | null;
};

export type ContentGenerationRequest = {
  brief: ContentBrief;
  artifactKey: string;
  revision: number;
  generatorModel: string;
  validatorModel: string | null;
  voiceProfile: VoiceProfile;
};

export interface ContentGenerationAdapter {
  generate(request: ContentGenerationRequest): Promise<GeneratedArtifactDraft>;
}

export type IndependentArtifactValidationRequest = {
  brief: ContentBrief;
  draft: GeneratedArtifactDraft;
  artifact: ContentArtifact;
  generatorModel: string;
  validatorModel: string | null;
  groundingState: ContentArtifactReleaseState;
  qualityState: ContentArtifactReleaseState;
};

export interface IndependentArtifactValidator {
  validate(request: IndependentArtifactValidationRequest): Promise<IndependentValidationResult>;
}

export type GenerateArtifactInput = {
  brief: ContentBrief;
  groundingContext: ClaimGroundingContext;
  artifactKey?: string;
  sourceEntityType?: string;
  sourceEntityId?: string | null;
  qualityContext?: Partial<Omit<CopyQualityContext, "workspaceId" | "businessId" | "artifactId" | "artifactType" | "language">>;
  modelSelection?: ArtifactModelSelection;
  modelRoute?: ArtifactModelRouteInput;
  requireIndependentValidation?: boolean;
  voicePresetId?: "direct-commercial" | "consultative" | "technical-evidence-first" | "warm-local-business" | "premium-minimal";
  preferOperatorVoice?: boolean;
  now?: () => string;
  idFactory?: (prefix: string) => string;
};

export type ContentArtifactEngineDependencies = {
  repositories: ContentIntelligenceRepositories;
  generator: ContentGenerationAdapter;
  validator?: IndependentArtifactValidator | null;
  modelRouter?: OilModelRouterLike | null;
};

const stateRank: Record<ContentArtifactReleaseState, number> = { pass: 0, review: 1, block: 2 };

function strongestState(...states: ContentArtifactReleaseState[]): ContentArtifactReleaseState {
  return states.reduce((current, state) => stateRank[state] > stateRank[current] ? state : current, "pass" as ContentArtifactReleaseState);
}

function defaultId(prefix: string): string {
  const uuid = typeof globalThis.crypto?.randomUUID === "function"
    ? globalThis.crypto.randomUUID()
    : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${uuid}`;
}

function normalizeText(value: string | undefined | null): string {
  return String(value || "").normalize("NFC").trim();
}

function unique(values: readonly string[] = []): string[] {
  return [...new Set(values.map((value) => normalizeText(value)).filter(Boolean))];
}

async function nextRevision(
  repositories: ContentIntelligenceRepositories,
  scope: RepositoryScope,
  artifactKey: string,
): Promise<number> {
  const rows = await repositories.artifacts.list(scope, { artifactKey, limit: 500 });
  return rows.reduce((max, row) => Math.max(max, row.revision), 0) + 1;
}

function missingIntegrityReport(brief: ContentBrief): ProtectedSpanIntegrityReport {
  return {
    ok: false,
    state: "block",
    engineVersion: PROTECTED_SPAN_ENGINE_VERSION,
    violations: [{
      code: "INTEGRITY_REPORT_MISSING",
      message: `Generation returned no protected-span integrity report for ${brief.protectedSpans.length} protected span(s).`,
    }],
    occurrenceChecks: [],
  };
}

function validateIntegrityCoverage(brief: ContentBrief, report: ProtectedSpanIntegrityReport): ProtectedSpanIntegrityReport {
  const violations = [...report.violations];
  if (report.engineVersion !== PROTECTED_SPAN_ENGINE_VERSION) {
    violations.push({
      code: "INTEGRITY_REPORT_VERSION_MISMATCH",
      expected: PROTECTED_SPAN_ENGINE_VERSION,
      actual: String(report.engineVersion),
      message: `Protected-span report version ${String(report.engineVersion)} does not match ${PROTECTED_SPAN_ENGINE_VERSION}.`,
    });
  }
  const covered = new Set(report.occurrenceChecks.map((entry) => entry.spanId));
  for (const span of brief.protectedSpans) {
    if (!span.required || covered.has(span.id)) continue;
    violations.push({
      code: "INTEGRITY_REPORT_MISSING",
      spanId: span.id,
      message: `Required protected span ${span.id} is not covered by the integrity report.`,
    });
  }
  return {
    ...report,
    ok: report.ok && violations.length === 0,
    state: report.ok && violations.length === 0 ? "pass" : "block",
    violations,
  };
}

function finding(
  report: CopyQualityReport,
  ruleId: string,
  state: ContentArtifactReleaseState,
  explanation: string,
  suggestedAction: CopyQualityFinding["suggestedAction"],
  excerpt = "",
): CopyQualityFinding {
  return {
    id: `cq_${String(report.findings.length + 1).padStart(3, "0")}_${ruleId}`,
    ruleId,
    family: "validation",
    state,
    excerpt,
    explanation,
    suggestedAction,
  };
}

function withEngineFindings(
  report: CopyQualityReport,
  additions: CopyQualityFinding[],
): CopyQualityReport {
  if (!additions.length) return report;
  const state = strongestState(report.state, ...additions.map((item) => item.state));
  return { ...report, state, findings: [...report.findings, ...additions] };
}

function exactPhrasePresent(text: string, phrase: string): boolean {
  const source = text.normalize("NFC").toLocaleLowerCase();
  const target = phrase.normalize("NFC").trim().toLocaleLowerCase();
  return Boolean(target) && source.includes(target);
}

function mergeIndependentValidation(
  quality: CopyQualityReport,
  validation: IndependentValidationResult | null,
  required: boolean,
  modelSelection: ArtifactModelSelection,
): CopyQualityReport {
  const additions: CopyQualityFinding[] = [];
  if (!modelSelection.validationIndependent) {
    additions.push(finding(
      quality,
      "validator-not-independent",
      required ? "review" : "review",
      "Generation and validation resolved to the same model. Separation of duties could not be preserved.",
      "verify",
    ));
  }
  if (!validation) {
    if (required) {
      additions.push(finding(
        quality,
        "independent-validation-missing",
        "review",
        "Independent model validation was required but no validation result was produced.",
        "verify",
      ));
    }
    return withEngineFindings(quality, additions);
  }
  if (!validation.independent) {
    additions.push(finding(
      quality,
      "validator-result-not-independent",
      "review",
      "The validation adapter reported that its result was not independent of the generation model.",
      "verify",
    ));
  }
  if (validation.validatorModel && validation.validatorModel !== modelSelection.validatorModel) {
    additions.push(finding(
      quality,
      "validator-model-mismatch",
      "review",
      `Validation was expected from ${modelSelection.validatorModel} but reported ${validation.validatorModel}.`,
      "verify",
    ));
  }
  for (const item of validation.findings) {
    additions.push(finding(
      quality,
      `validator-${item.code}`,
      item.state,
      item.message,
      item.state === "block" ? "verify" : "rewrite",
      item.excerpt || "",
    ));
  }
  if (validation.state !== "pass" && !validation.findings.length) {
    additions.push(finding(
      quality,
      `validator-${validation.state}`,
      validation.state,
      `Independent validator returned ${validation.state.toUpperCase()} without a detailed finding.`,
      validation.state === "block" ? "verify" : "rewrite",
    ));
  }
  return withEngineFindings(quality, additions);
}

function validateModelSelection(selection: ArtifactModelSelection): void {
  if (!selection?.generatorModel) throw new Error("Artifact engine requires a generator model selection.");
  if (!selection.validatorModel) throw new Error("Artifact engine requires a validator model selection.");
}

export class ContentArtifactEngine {
  private readonly dependencies: ContentArtifactEngineDependencies;
  constructor(dependencies: ContentArtifactEngineDependencies) {
    this.dependencies = dependencies;
    if (!dependencies?.repositories) throw new TypeError("ContentArtifactEngine requires repositories.");
    if (!dependencies?.generator?.generate) throw new TypeError("ContentArtifactEngine requires a generation adapter.");
  }

  async generate(input: GenerateArtifactInput): Promise<ArtifactEngineResult> {
    const { repositories } = this.dependencies;
    const brief = structuredClone(input.brief);
    const scope: RepositoryScope = { workspaceId: brief.workspaceId, businessId: brief.businessId };
    validateBriefScope(brief, scope as { workspaceId: string; businessId: string });
    if (input.groundingContext.workspaceId !== brief.workspaceId || input.groundingContext.businessId !== brief.businessId) {
      throw new Error("Grounding context must match the ContentBrief workspace/business scope.");
    }

    const now = input.now || (() => new Date().toISOString());
    const idFactory = input.idFactory || defaultId;
    const artifactKey = normalizeText(input.artifactKey) || `artifact:${brief.id}`;
    const revision = await nextRevision(repositories, scope, artifactKey);

    const voice = await resolveVoiceProfile(repositories, {
      workspaceId: brief.workspaceId,
      businessId: brief.businessId,
      language: brief.language,
      explicitProfileId: brief.voiceProfileId || undefined,
      preferOperatorProfile: Boolean(input.preferOperatorVoice),
      presetId: input.voicePresetId || "consultative",
    });

    const modelSelection = input.modelSelection || (() => {
      if (!this.dependencies.modelRouter) throw new Error("Provide modelSelection or a provider-agnostic modelRouter.");
      return routeArtifactModels(this.dependencies.modelRouter, input.modelRoute || {});
    })();
    validateModelSelection(modelSelection);

    const draft = await this.dependencies.generator.generate({
      brief,
      artifactKey,
      revision,
      generatorModel: modelSelection.generatorModel,
      validatorModel: modelSelection.validatorModel,
      voiceProfile: voice.profile,
    });
    if (!draft || typeof draft.bodyText !== "string" || !draft.bodyText.trim()) {
      throw new Error("Generation adapter returned an empty artifact body.");
    }
    if (!Array.isArray(draft.claimCandidates)) throw new Error("Generation adapter must return claimCandidates.");

    const rawIntegrity = brief.protectedSpans.length
      ? (draft.protectedIntegrity || missingIntegrityReport(brief))
      : (draft.protectedIntegrity || {
          ok: true,
          state: "pass" as const,
          engineVersion: PROTECTED_SPAN_ENGINE_VERSION,
          violations: [],
          occurrenceChecks: [],
        });
    const integrity = validateIntegrityCoverage(brief, rawIntegrity);

    const grounding = groundClaims(draft.claimCandidates, input.groundingContext);
    const artifactId = idFactory("artifact");
    const createdAt = now();

    // Pre-construct the immutable artifact id so child lineage can bind to the exact revision.
    const artifactBase: ContentArtifact = {
      id: artifactId,
      artifactKey,
      workspaceId: brief.workspaceId,
      businessId: brief.businessId,
      type: brief.artifactType,
      status: "validation",
      revision,
      briefId: brief.id,
      briefSnapshot: brief,
      sourceEntityType: normalizeText(input.sourceEntityType) || "business",
      sourceEntityId: input.sourceEntityId === undefined ? brief.businessId : input.sourceEntityId,
      title: normalizeText(draft.title),
      subject: draft.subject === undefined ? null : (draft.subject === null ? null : normalizeText(draft.subject)),
      bodyText: draft.bodyText.normalize("NFC"),
      bodyHtml: draft.bodyHtml === undefined ? null : draft.bodyHtml,
      evidenceIds: unique([
        ...brief.evidenceIds,
        ...grounding.claims.flatMap((claim) => claim.evidenceIds),
      ]),
      opportunityIds: [...brief.opportunityIds],
      actionIds: [...brief.actionIds],
      claimReferenceIds: [],
      protectedSpanIds: brief.protectedSpans.map((span) => span.id),
      voiceProfileId: voice.profile.id,
      qualityReportId: null,
      generatorModel: modelSelection.generatorModel,
      validatorModel: modelSelection.validatorModel,
      createdAt,
      updatedAt: createdAt,
    };

    const claimReferences = claimReferencesFromGroundingReport(grounding, artifactBase, {
      now,
      idFactory: (_prefix, ordinal) => idFactory(`claimref_${ordinal + 1}`),
    });

    const voiceMatch = evaluateVoiceMatch(artifactBase.bodyText, voice.profile, brief.language);
    const qualityContext = withVoiceMatchContext({
      workspaceId: brief.workspaceId,
      businessId: brief.businessId,
      artifactId,
      artifactType: brief.artifactType,
      language: brief.language,
      businessSpecificTerms: input.qualityContext?.businessSpecificTerms || [],
      competitorTerms: input.qualityContext?.competitorTerms || [],
      exactKeywords: input.qualityContext?.exactKeywords || [],
      cityTerms: input.qualityContext?.cityTerms || [],
      evidenceCoverage: grounding.evidenceCoverage,
      unsupportedFactualClaims: grounding.unsupportedFactualClaims,
      protectedSpanViolations: integrity.violations.length,
      protectedSpanIntegrityOk: integrity.ok,
      claimGroundingState: grounding.state,
      ...(input.qualityContext?.policy ? { policy: input.qualityContext.policy } : {}),
    }, voiceMatch);

    let quality = evaluateCopyQuality({
      text: artifactBase.bodyText,
      context: qualityContext,
      now,
      idFactory: () => idFactory("quality"),
    });

    const engineFindings: CopyQualityFinding[] = [];
    if (!draft.claimsComplete) {
      engineFindings.push(finding(
        quality,
        "claim-extraction-incomplete",
        "block",
        "The generation adapter did not certify that claim extraction covered the complete artifact body.",
        "verify",
      ));
    }
    for (const requiredFact of brief.requiredFacts) {
      if (!exactPhrasePresent(artifactBase.bodyText, requiredFact)) {
        engineFindings.push(finding(
          quality,
          "required-fact-missing",
          "review",
          `Required fact is absent from the generated artifact: ${requiredFact}`,
          "rewrite",
          requiredFact,
        ));
      }
    }
    for (const prohibitedClaim of brief.prohibitedClaims) {
      if (exactPhrasePresent(artifactBase.bodyText, prohibitedClaim)) {
        engineFindings.push(finding(
          quality,
          "prohibited-claim-present",
          "block",
          `A claim explicitly prohibited by the ContentBrief appears in the artifact: ${prohibitedClaim}`,
          "remove",
          prohibitedClaim,
        ));
      }
    }
    quality = withEngineFindings(quality, engineFindings);

    let independentValidation: IndependentValidationResult | null = null;
    const requireIndependentValidation = input.requireIndependentValidation !== false;
    if (this.dependencies.validator) {
      try {
        independentValidation = await this.dependencies.validator.validate({
          brief,
          draft,
          artifact: artifactBase,
          generatorModel: modelSelection.generatorModel,
          validatorModel: modelSelection.validatorModel,
          groundingState: grounding.state,
          qualityState: quality.state,
        });
      } catch (error) {
        independentValidation = {
          state: "review",
          validatorModel: modelSelection.validatorModel,
          independent: modelSelection.validationIndependent,
          findings: [{
            id: idFactory("validator_finding"),
            state: "review",
            code: "VALIDATOR_ERROR",
            message: `Independent validation failed to complete: ${error instanceof Error ? error.message : String(error)}`,
          }],
        };
      }
    }
    quality = mergeIndependentValidation(quality, independentValidation, requireIndependentValidation, modelSelection);

    const releaseState = strongestState(
      integrity.ok ? "pass" : "block",
      grounding.state,
      quality.state,
      independentValidation?.state || (requireIndependentValidation ? "review" : "pass"),
      modelSelection.validationIndependent ? "pass" : "review",
      independentValidation && !independentValidation.independent ? "review" : "pass",
    );

    const artifact: ContentArtifact = {
      ...artifactBase,
      status: releaseState === "pass" ? "draft" : releaseState === "review" ? "review" : "blocked",
      claimReferenceIds: claimReferences.map((reference) => reference.id),
      qualityReportId: quality.id,
      validatorModel: independentValidation?.validatorModel || modelSelection.validatorModel,
      updatedAt: now(),
    };

    // One repository operation commits the exact immutable artifact + claims + quality bundle.
    await repositories.bundles.commit(scope, { artifact, claims: claimReferences, quality });

    return {
      artifact,
      claimReferences,
      qualityReport: quality,
      voiceMatch,
      releaseState,
      independentValidation,
      modelSelection,
    };
  }
}
