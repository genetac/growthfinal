import type { ContentArtifactType, CopyQualityPolicy } from "./types.ts";

export const COPY_QUALITY_POLICY_VERSION = "csi-copy-policy-v1" as const;

const BASE: Omit<CopyQualityPolicy, "id" | "artifactType"> = {
  minimumSpecificity: 0.55,
  minimumEvidenceCoverage: 0.8,
  minimumVoiceMatch: null,
  maxGenericSentences: 2,
  maxRepetitionFindings: 2,
  maxManipulationRiskFindings: 0,
  maxUnsupportedFactualClaims: 0,
  maxProtectedSpanViolations: 0,
  maxExactKeywordDensity: null,
  allowHeadings: true,
  allowEmoji: false,
  requireSingleClearCta: false,
};

const OVERRIDES: Partial<Record<ContentArtifactType, Partial<CopyQualityPolicy>>> = {
  "sales-pitch": {
    minimumSpecificity: 0.7,
    minimumVoiceMatch: 0.60,
    minimumEvidenceCoverage: 0.8,
    maxGenericSentences: 1,
    allowHeadings: false,
    requireSingleClearCta: true,
  },
  "cold-email": {
    minimumSpecificity: 0.75,
    minimumVoiceMatch: 0.65,
    minimumEvidenceCoverage: 0.8,
    maxGenericSentences: 1,
    maxRepetitionFindings: 1,
    allowHeadings: false,
    requireSingleClearCta: true,
  },
  "follow-up-email": {
    minimumSpecificity: 0.7,
    minimumVoiceMatch: 0.60,
    minimumEvidenceCoverage: 0.75,
    maxGenericSentences: 1,
    maxRepetitionFindings: 1,
    allowHeadings: false,
    requireSingleClearCta: true,
  },
  "seo-plan": {
    minimumSpecificity: 0.6,
    minimumEvidenceCoverage: 0.9,
    maxGenericSentences: 3,
    maxExactKeywordDensity: 0.04,
    allowHeadings: true,
  },
  "keyword-plan": {
    minimumSpecificity: 0.6,
    minimumEvidenceCoverage: 0.9,
    maxGenericSentences: 2,
    maxExactKeywordDensity: 0.05,
  },
  "backlink-plan": {
    minimumSpecificity: 0.65,
    minimumEvidenceCoverage: 0.85,
    maxGenericSentences: 2,
    maxManipulationRiskFindings: 0,
  },
  "backlink-outreach": {
    minimumSpecificity: 0.75,
    minimumVoiceMatch: 0.60,
    minimumEvidenceCoverage: 0.8,
    maxGenericSentences: 1,
    maxManipulationRiskFindings: 0,
    allowHeadings: false,
    requireSingleClearCta: true,
  },
  proposal: {
    minimumSpecificity: 0.65,
    minimumVoiceMatch: 0.55,
    minimumEvidenceCoverage: 0.85,
    maxGenericSentences: 3,
  },
  "client-report": {
    minimumSpecificity: 0.65,
    minimumVoiceMatch: 0.50,
    minimumEvidenceCoverage: 0.95,
    maxGenericSentences: 2,
  },
  "landing-page": {
    minimumSpecificity: 0.65,
    minimumEvidenceCoverage: 0.85,
    maxExactKeywordDensity: 0.04,
  },
  "article-draft": {
    minimumSpecificity: 0.55,
    minimumEvidenceCoverage: 0.85,
    maxGenericSentences: 4,
    maxExactKeywordDensity: 0.035,
  },
  "local-page": {
    minimumSpecificity: 0.65,
    minimumEvidenceCoverage: 0.9,
    maxExactKeywordDensity: 0.04,
  },
};

export function getCopyQualityPolicy(
  artifactType: ContentArtifactType,
  overrides: Partial<CopyQualityPolicy> = {},
): CopyQualityPolicy {
  return {
    ...BASE,
    ...(OVERRIDES[artifactType] || {}),
    ...overrides,
    artifactType,
    id: `${COPY_QUALITY_POLICY_VERSION}:${artifactType}`,
  };
}
