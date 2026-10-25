import { and, desc, eq, isNull } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import {
  contentClaimReferences,
  contentIntelligenceArtifacts,
  contentPerformanceObservations,
  contentLearningRecords,
  contentExperimentLinks,
  contentQualityRuns,
  voiceProfiles,
} from "@/db/schema";
import {
  assertTenantScope,
  type ClaimReferenceRepository,
  type ContentArtifactRepository,
  type ContentIntelligenceRepositories,
  type ContentArtifactBundleRepository,
  type ContentArtifactBundle,
  type ContentPerformanceRepository,
  type ContentLearningRepository,
  type ContentExperimentRepository,
  type CopyQualityRepository,
  type VoiceProfileRepository,
} from "./repositories.ts";
import type {
  ClaimReference,
  ContentArtifact,
  ContentArtifactListQuery,
  ContentBrief,
  ContentPerformanceObservation,
  ContentLearningRecord,
  ContentExperimentLink,
  CopyQualityReport,
  RepositoryScope,
  VoiceProfile,
  VoiceProfileListQuery,
} from "./types.ts";

const boundedLimit = (value: number | undefined, fallback = 100) =>
  Math.max(1, Math.min(500, Number.isFinite(value) ? Number(value) : fallback));

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  try {
    const parsed = JSON.parse(value || "");
    return parsed as T;
  } catch {
    return fallback;
  }
}

function parseStringArray(value: string | null | undefined) {
  const parsed = parseJson<unknown>(value, []);
  return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
}

function profileFromRow(row: typeof voiceProfiles.$inferSelect): VoiceProfile {
  const snapshot = parseJson<Partial<VoiceProfile>>(row.profileJson, {});
  return {
    ...snapshot,
    id: row.id,
    profileKey: row.profileKey,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    scope: row.scope as VoiceProfile["scope"],
    language: row.language,
    version: row.version,
    formality: Number(snapshot.formality ?? 0.5),
    directness: Number(snapshot.directness ?? 0.5),
    warmth: Number(snapshot.warmth ?? 0.5),
    salesPressure: Number(snapshot.salesPressure ?? 0.5),
    technicalDepth: Number(snapshot.technicalDepth ?? 0.5),
    preferredTerms: Array.isArray(snapshot.preferredTerms) ? snapshot.preferredTerms : [],
    avoidedTerms: Array.isArray(snapshot.avoidedTerms) ? snapshot.avoidedTerms : [],
    sentencePreferences: snapshot.sentencePreferences || {
      averageLength: "mixed",
      fragmentsAllowed: false,
      contractionsAllowed: true,
    },
    ctaStyle: snapshot.ctaStyle || "consultative",
    voiceNotes: Array.isArray(snapshot.voiceNotes) ? snapshot.voiceNotes : [],
    sourceArtifactIds: parseStringArray(row.sourceArtifactIdsJson),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function artifactFromRow(row: typeof contentIntelligenceArtifacts.$inferSelect): ContentArtifact {
  const briefSnapshot = parseJson<ContentBrief | null>(row.briefJson, null);
  return {
    id: row.id,
    artifactKey: row.artifactKey,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    type: row.artifactType as ContentArtifact["type"],
    status: row.status as ContentArtifact["status"],
    revision: row.revision,
    briefId: row.briefId,
    briefSnapshot,
    sourceEntityType: row.sourceEntityType,
    sourceEntityId: row.sourceEntityId,
    title: row.title,
    subject: row.subject,
    bodyText: row.bodyText,
    bodyHtml: row.bodyHtml,
    evidenceIds: parseStringArray(row.evidenceIdsJson),
    opportunityIds: parseStringArray(row.opportunityIdsJson),
    actionIds: parseStringArray(row.actionIdsJson),
    claimReferenceIds: parseStringArray(row.claimReferenceIdsJson),
    protectedSpanIds: parseStringArray(row.protectedSpanIdsJson),
    voiceProfileId: row.voiceProfileId,
    qualityReportId: row.qualityReportId,
    generatorModel: row.generatorModel,
    validatorModel: row.validatorModel,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function claimFromRow(row: typeof contentClaimReferences.$inferSelect): ClaimReference {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    artifactId: row.artifactId,
    text: row.claimText,
    claimClass: row.claimClass as ClaimReference["claimClass"],
    evidenceIds: parseStringArray(row.evidenceIdsJson),
    canonicalClaimIds: parseStringArray(row.canonicalClaimIdsJson),
    status: row.status as ClaimReference["status"],
    confidence: row.confidence,
    resolution: row.resolution as ClaimReference["resolution"],
    createdAt: row.createdAt,
  };
}

function qualityFromRow(row: typeof contentQualityRuns.$inferSelect): CopyQualityReport {
  const snapshot = parseJson<Partial<CopyQualityReport>>(row.reportJson, {});
  return {
    ...snapshot,
    id: row.id,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    artifactId: row.artifactId,
    evaluatorVersion: row.evaluatorVersion,
    state: row.state as CopyQualityReport["state"],
    specificityScore: row.specificityScore,
    voiceMatchScore: row.voiceMatchScore,
    evidenceCoverage: row.evidenceCoverage,
    unsupportedFactualClaims: row.unsupportedClaimCount,
    protectedSpanViolations: row.protectedSpanViolationCount,
    genericSentenceCount: row.genericSentenceCount,
    repetitionFindings: row.repetitionFindingCount,
    manipulationRiskFindings: row.manipulationRiskFindingCount,
    seoRiskFindings: Number(snapshot.seoRiskFindings || 0),
    formatFindings: Number(snapshot.formatFindings || 0),
    policyId: String(snapshot.policyId || "legacy-unversioned"),
    findings: Array.isArray(snapshot.findings) ? snapshot.findings : [],
    evaluatedAt: row.evaluatedAt,
  };
}

function performanceFromRow(row: typeof contentPerformanceObservations.$inferSelect): ContentPerformanceObservation {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    artifactId: row.artifactId,
    outcomeType: row.outcomeType,
    valueNumeric: row.valueNumeric,
    valueText: row.valueText,
    measured: row.measured,
    evidenceIds: parseStringArray(row.evidenceIdsJson),
    sourceKind: row.sourceKind as ContentPerformanceObservation["sourceKind"],
    sourceRef: row.sourceRef,
    unit: row.unit,
    windowStart: row.windowStart,
    windowEnd: row.windowEnd,
    experimentId: row.experimentId,
    verificationReceiptId: row.verificationReceiptId,
    verified: row.verified,
    observedAt: row.observedAt,
  };
}

function learningFromRow(row: typeof contentLearningRecords.$inferSelect): ContentLearningRecord {
  return {
    id: row.id, workspaceId: row.workspaceId, businessId: row.businessId, artifactId: row.artifactId,
    experimentId: row.experimentId,
    subjectKind: row.subjectKind as ContentLearningRecord["subjectKind"],
    subjectKey: row.subjectKey,
    outcome: row.outcome as ContentLearningRecord["outcome"],
    mode: row.mode as ContentLearningRecord["mode"],
    confidence: row.confidence,
    evidenceIds: parseStringArray(row.evidenceIdsJson),
    detail: parseJson<Record<string, unknown>>(row.detailJson, {}),
    idempotencyKey: row.idempotencyKey, boundary: row.boundary, recordedAt: row.recordedAt,
  };
}

function experimentFromRow(row: typeof contentExperimentLinks.$inferSelect): ContentExperimentLink {
  return {
    id: row.id, workspaceId: row.workspaceId, businessId: row.businessId, experimentId: row.experimentId,
    controlArtifactId: row.controlArtifactId, variantArtifactId: row.variantArtifactId,
    artifactType: row.artifactType as ContentExperimentLink["artifactType"],
    primaryMetric: row.primaryMetric,
    measurementContract: parseJson<ContentExperimentLink["measurementContract"]>(row.measurementContractJson, {
      aggregation: "count", goalDirection: "increase", minimumSamplePerWindow: 1, windowDays: 7, sourceKind: "system",
    }),
    status: row.status as ContentExperimentLink["status"], createdAt: row.createdAt,
  };
}


function artifactInsertValues(artifact: ContentArtifact) {
  return {
    id: artifact.id,
    artifactKey: artifact.artifactKey,
    workspaceId: artifact.workspaceId,
    businessId: artifact.businessId,
    artifactType: artifact.type,
    sourceEntityType: artifact.sourceEntityType,
    sourceEntityId: artifact.sourceEntityId,
    revision: artifact.revision,
    status: artifact.status,
    briefId: artifact.briefId,
    briefJson: JSON.stringify(artifact.briefSnapshot || {}),
    title: artifact.title,
    subject: artifact.subject,
    bodyText: artifact.bodyText,
    bodyHtml: artifact.bodyHtml,
    evidenceIdsJson: JSON.stringify(artifact.evidenceIds),
    opportunityIdsJson: JSON.stringify(artifact.opportunityIds),
    actionIdsJson: JSON.stringify(artifact.actionIds),
    claimReferenceIdsJson: JSON.stringify(artifact.claimReferenceIds),
    protectedSpanIdsJson: JSON.stringify(artifact.protectedSpanIds),
    voiceProfileId: artifact.voiceProfileId,
    qualityReportId: artifact.qualityReportId,
    generatorModel: artifact.generatorModel,
    validatorModel: artifact.validatorModel,
    createdAt: artifact.createdAt,
    updatedAt: artifact.updatedAt,
  };
}

function claimInsertValues(claim: ClaimReference) {
  return {
    id: claim.id,
    workspaceId: claim.workspaceId,
    businessId: claim.businessId,
    artifactId: claim.artifactId,
    claimClass: claim.claimClass,
    claimText: claim.text,
    evidenceIdsJson: JSON.stringify(claim.evidenceIds),
    canonicalClaimIdsJson: JSON.stringify(claim.canonicalClaimIds),
    status: claim.status,
    confidence: claim.confidence,
    resolution: claim.resolution,
    createdAt: claim.createdAt,
  };
}

function qualityInsertValues(report: CopyQualityReport) {
  return {
    id: report.id,
    workspaceId: report.workspaceId,
    businessId: report.businessId,
    artifactId: report.artifactId,
    evaluatorVersion: report.evaluatorVersion,
    state: report.state,
    specificityScore: report.specificityScore,
    voiceMatchScore: report.voiceMatchScore,
    evidenceCoverage: report.evidenceCoverage,
    unsupportedClaimCount: report.unsupportedFactualClaims,
    protectedSpanViolationCount: report.protectedSpanViolations,
    genericSentenceCount: report.genericSentenceCount,
    repetitionFindingCount: report.repetitionFindings,
    manipulationRiskFindingCount: report.manipulationRiskFindings,
    reportJson: JSON.stringify(report),
    evaluatedAt: report.evaluatedAt,
  };
}

class D1VoiceProfiles implements VoiceProfileRepository {
  private async ready() { await ensureRuntimeSchema(); return getDb(); }

  async insert(scope: RepositoryScope, profile: VoiceProfile) {
    assertTenantScope(scope, profile);
    const db = await this.ready();
    await db.insert(voiceProfiles).values({
      id: profile.id,
      profileKey: profile.profileKey,
      workspaceId: profile.workspaceId,
      businessId: profile.businessId,
      scope: profile.scope,
      language: profile.language,
      version: profile.version,
      profileJson: JSON.stringify(profile),
      sourceArtifactIdsJson: JSON.stringify(profile.sourceArtifactIds),
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
    });
  }

  async getById(scope: RepositoryScope, id: string) {
    const db = await this.ready();
    const conditions = [eq(voiceProfiles.id, id), eq(voiceProfiles.workspaceId, scope.workspaceId)];
    if (scope.businessId) conditions.push(eq(voiceProfiles.businessId, scope.businessId));
    const rows = await db.select().from(voiceProfiles).where(and(...conditions)).limit(1);
    return rows[0] ? profileFromRow(rows[0]) : null;
  }

  async getLatest(scope: RepositoryScope, profileKey: string) {
    const db = await this.ready();
    const conditions = [eq(voiceProfiles.profileKey, profileKey), eq(voiceProfiles.workspaceId, scope.workspaceId)];
    if (scope.businessId) conditions.push(eq(voiceProfiles.businessId, scope.businessId));
    const rows = await db.select().from(voiceProfiles).where(and(...conditions)).orderBy(desc(voiceProfiles.version)).limit(1);
    return rows[0] ? profileFromRow(rows[0]) : null;
  }

  async list(scope: RepositoryScope, query: VoiceProfileListQuery = {}) {
    const db = await this.ready();
    const conditions = [eq(voiceProfiles.workspaceId, scope.workspaceId)];
    if (scope.businessId) conditions.push(eq(voiceProfiles.businessId, scope.businessId));
    if (query.profileKey) conditions.push(eq(voiceProfiles.profileKey, query.profileKey));
    if (query.businessId === null) conditions.push(isNull(voiceProfiles.businessId));
    else if (typeof query.businessId === "string") conditions.push(eq(voiceProfiles.businessId, query.businessId));
    if (query.scope) conditions.push(eq(voiceProfiles.scope, query.scope));
    if (query.language) conditions.push(eq(voiceProfiles.language, query.language));
    const rows = await db.select().from(voiceProfiles).where(and(...conditions)).orderBy(desc(voiceProfiles.updatedAt)).limit(boundedLimit(query.limit));
    return rows.map(profileFromRow);
  }
}

class D1Artifacts implements ContentArtifactRepository {
  private async ready() { await ensureRuntimeSchema(); return getDb(); }

  async insert(scope: RepositoryScope, artifact: ContentArtifact) {
    assertTenantScope(scope, artifact);
    const db = await this.ready();
    await db.insert(contentIntelligenceArtifacts).values(artifactInsertValues(artifact));
  }

  async getById(scope: RepositoryScope, id: string) {
    const db = await this.ready();
    const conditions = [eq(contentIntelligenceArtifacts.id, id), eq(contentIntelligenceArtifacts.workspaceId, scope.workspaceId)];
    if (scope.businessId) conditions.push(eq(contentIntelligenceArtifacts.businessId, scope.businessId));
    const rows = await db.select().from(contentIntelligenceArtifacts).where(and(...conditions)).limit(1);
    return rows[0] ? artifactFromRow(rows[0]) : null;
  }

  async getRevision(scope: RepositoryScope, artifactKey: string, revision: number) {
    const db = await this.ready();
    const conditions = [
      eq(contentIntelligenceArtifacts.workspaceId, scope.workspaceId),
      eq(contentIntelligenceArtifacts.artifactKey, artifactKey),
      eq(contentIntelligenceArtifacts.revision, revision),
    ];
    if (scope.businessId) conditions.push(eq(contentIntelligenceArtifacts.businessId, scope.businessId));
    const rows = await db.select().from(contentIntelligenceArtifacts).where(and(...conditions)).limit(1);
    return rows[0] ? artifactFromRow(rows[0]) : null;
  }

  async list(scope: RepositoryScope, query: ContentArtifactListQuery = {}) {
    const db = await this.ready();
    const conditions = [eq(contentIntelligenceArtifacts.workspaceId, scope.workspaceId)];
    if (scope.businessId) conditions.push(eq(contentIntelligenceArtifacts.businessId, scope.businessId));
    if (query.businessId) conditions.push(eq(contentIntelligenceArtifacts.businessId, query.businessId));
    if (query.artifactKey) conditions.push(eq(contentIntelligenceArtifacts.artifactKey, query.artifactKey));
    if (query.type) conditions.push(eq(contentIntelligenceArtifacts.artifactType, query.type));
    if (query.status) conditions.push(eq(contentIntelligenceArtifacts.status, query.status));
    const rows = await db.select().from(contentIntelligenceArtifacts).where(and(...conditions)).orderBy(desc(contentIntelligenceArtifacts.updatedAt)).limit(boundedLimit(query.limit));
    return rows.map(artifactFromRow);
  }
}

class D1Claims implements ClaimReferenceRepository {
  private async ready() { await ensureRuntimeSchema(); return getDb(); }

  async insert(scope: RepositoryScope, claim: ClaimReference) {
    assertTenantScope(scope, claim);
    const db = await this.ready();
    await db.insert(contentClaimReferences).values(claimInsertValues(claim));
  }

  async listForArtifact(scope: RepositoryScope, artifactId: string) {
    const db = await this.ready();
    const conditions = [eq(contentClaimReferences.workspaceId, scope.workspaceId), eq(contentClaimReferences.artifactId, artifactId)];
    if (scope.businessId) conditions.push(eq(contentClaimReferences.businessId, scope.businessId));
    const rows = await db.select().from(contentClaimReferences).where(and(...conditions)).orderBy(desc(contentClaimReferences.createdAt));
    return rows.map(claimFromRow);
  }
}

class D1Quality implements CopyQualityRepository {
  private async ready() { await ensureRuntimeSchema(); return getDb(); }

  async insert(scope: RepositoryScope, report: CopyQualityReport) {
    assertTenantScope(scope, report);
    const db = await this.ready();
    await db.insert(contentQualityRuns).values(qualityInsertValues(report));
  }

  async getById(scope: RepositoryScope, id: string) {
    const db = await this.ready();
    const conditions = [eq(contentQualityRuns.id, id), eq(contentQualityRuns.workspaceId, scope.workspaceId)];
    if (scope.businessId) conditions.push(eq(contentQualityRuns.businessId, scope.businessId));
    const rows = await db.select().from(contentQualityRuns).where(and(...conditions)).limit(1);
    return rows[0] ? qualityFromRow(rows[0]) : null;
  }

  async listForArtifact(scope: RepositoryScope, artifactId: string) {
    const db = await this.ready();
    const conditions = [eq(contentQualityRuns.workspaceId, scope.workspaceId), eq(contentQualityRuns.artifactId, artifactId)];
    if (scope.businessId) conditions.push(eq(contentQualityRuns.businessId, scope.businessId));
    const rows = await db.select().from(contentQualityRuns).where(and(...conditions)).orderBy(desc(contentQualityRuns.evaluatedAt));
    return rows.map(qualityFromRow);
  }
}

class D1Performance implements ContentPerformanceRepository {
  private async ready() { await ensureRuntimeSchema(); return getDb(); }

  async insert(scope: RepositoryScope, observation: ContentPerformanceObservation) {
    assertTenantScope(scope, observation);
    const db = await this.ready();
    await db.insert(contentPerformanceObservations).values({
      id: observation.id,
      workspaceId: observation.workspaceId,
      businessId: observation.businessId,
      artifactId: observation.artifactId,
      outcomeType: observation.outcomeType,
      valueNumeric: observation.valueNumeric,
      valueText: observation.valueText,
      measured: observation.measured,
      evidenceIdsJson: JSON.stringify(observation.evidenceIds),
      sourceKind: observation.sourceKind || "system",
      sourceRef: observation.sourceRef || null,
      unit: observation.unit || null,
      windowStart: observation.windowStart || null,
      windowEnd: observation.windowEnd || null,
      experimentId: observation.experimentId || null,
      verificationReceiptId: observation.verificationReceiptId || null,
      verified: observation.verified === true,
      observedAt: observation.observedAt,
    });
  }

  async listForArtifact(scope: RepositoryScope, artifactId: string) {
    const db = await this.ready();
    const conditions = [eq(contentPerformanceObservations.workspaceId, scope.workspaceId), eq(contentPerformanceObservations.artifactId, artifactId)];
    if (scope.businessId) conditions.push(eq(contentPerformanceObservations.businessId, scope.businessId));
    const rows = await db.select().from(contentPerformanceObservations).where(and(...conditions)).orderBy(desc(contentPerformanceObservations.observedAt));
    return rows.map(performanceFromRow);
  }
}


class D1Learning implements ContentLearningRepository {
  private async ready() { await ensureRuntimeSchema(); return getDb(); }

  async insert(scope: RepositoryScope, record: ContentLearningRecord) {
    assertTenantScope(scope, record);
    const db = await this.ready();
    await db.insert(contentLearningRecords).values({
      id: record.id, workspaceId: record.workspaceId, businessId: record.businessId, artifactId: record.artifactId,
      experimentId: record.experimentId, subjectKind: record.subjectKind, subjectKey: record.subjectKey,
      outcome: record.outcome, mode: record.mode, confidence: record.confidence,
      evidenceIdsJson: JSON.stringify(record.evidenceIds), detailJson: JSON.stringify(record.detail || {}),
      idempotencyKey: record.idempotencyKey, boundary: record.boundary, recordedAt: record.recordedAt,
    });
  }

  async listForArtifact(scope: RepositoryScope, artifactId: string) {
    const db = await this.ready();
    const conditions = [eq(contentLearningRecords.workspaceId, scope.workspaceId), eq(contentLearningRecords.artifactId, artifactId)];
    if (scope.businessId) conditions.push(eq(contentLearningRecords.businessId, scope.businessId));
    const rows = await db.select().from(contentLearningRecords).where(and(...conditions)).orderBy(desc(contentLearningRecords.recordedAt));
    return rows.map(learningFromRow);
  }

  async listForBusiness(scope: RepositoryScope, limit = 200) {
    const db = await this.ready();
    const conditions = [eq(contentLearningRecords.workspaceId, scope.workspaceId)];
    if (scope.businessId) conditions.push(eq(contentLearningRecords.businessId, scope.businessId));
    const rows = await db.select().from(contentLearningRecords).where(and(...conditions)).orderBy(desc(contentLearningRecords.recordedAt)).limit(boundedLimit(limit, 200));
    return rows.map(learningFromRow);
  }
}

class D1Experiments implements ContentExperimentRepository {
  private async ready() { await ensureRuntimeSchema(); return getDb(); }

  async insert(scope: RepositoryScope, link: ContentExperimentLink) {
    assertTenantScope(scope, link);
    const db = await this.ready();
    await db.insert(contentExperimentLinks).values({
      id: link.id, workspaceId: link.workspaceId, businessId: link.businessId, experimentId: link.experimentId,
      controlArtifactId: link.controlArtifactId, variantArtifactId: link.variantArtifactId, artifactType: link.artifactType,
      primaryMetric: link.primaryMetric, measurementContractJson: JSON.stringify(link.measurementContract), status: link.status, createdAt: link.createdAt,
    });
  }

  async getByExperimentId(scope: RepositoryScope, experimentId: string) {
    const db = await this.ready();
    const conditions = [eq(contentExperimentLinks.workspaceId, scope.workspaceId), eq(contentExperimentLinks.experimentId, experimentId)];
    if (scope.businessId) conditions.push(eq(contentExperimentLinks.businessId, scope.businessId));
    const rows = await db.select().from(contentExperimentLinks).where(and(...conditions)).limit(1);
    return rows[0] ? experimentFromRow(rows[0]) : null;
  }

  async listForBusiness(scope: RepositoryScope, limit = 100) {
    const db = await this.ready();
    const conditions = [eq(contentExperimentLinks.workspaceId, scope.workspaceId)];
    if (scope.businessId) conditions.push(eq(contentExperimentLinks.businessId, scope.businessId));
    const rows = await db.select().from(contentExperimentLinks).where(and(...conditions)).orderBy(desc(contentExperimentLinks.createdAt)).limit(boundedLimit(limit, 100));
    return rows.map(experimentFromRow);
  }
}

class D1Bundles implements ContentArtifactBundleRepository {
  private async ready() { await ensureRuntimeSchema(); return getDb(); }

  async commit(scope: RepositoryScope, bundle: ContentArtifactBundle) {
    const { artifact, claims, quality } = bundle;
    assertTenantScope(scope, artifact);
    assertTenantScope(scope, quality);
    if (quality.artifactId !== artifact.id) throw new Error("Quality report must bind to the exact artifact revision.");
    for (const claim of claims) {
      assertTenantScope(scope, claim);
      if (claim.artifactId !== artifact.id) throw new Error("Claim reference must bind to the exact artifact revision.");
    }

    const db = await this.ready();
    const statements: [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]] = [
      db.insert(contentIntelligenceArtifacts).values(artifactInsertValues(artifact)),
      ...claims.map((claim) => db.insert(contentClaimReferences).values(claimInsertValues(claim))),
      db.insert(contentQualityRuns).values(qualityInsertValues(quality)),
    ];
    // Cloudflare D1 batch is atomic: either the complete immutable artifact bundle lands or none of it does.
    await db.batch(statements);
  }
}

export function createD1ContentIntelligenceRepositories(): ContentIntelligenceRepositories {
  return {
    voiceProfiles: new D1VoiceProfiles(),
    artifacts: new D1Artifacts(),
    claims: new D1Claims(),
    quality: new D1Quality(),
    performance: new D1Performance(),
    learning: new D1Learning(),
    experiments: new D1Experiments(),
    bundles: new D1Bundles(),
  };
}
