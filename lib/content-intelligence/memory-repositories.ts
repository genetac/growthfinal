import {
  assertTenantScope,
  ContentIntelligenceConflictError,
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

function newestFirst<T extends { createdAt?: string; updatedAt?: string }>(rows: T[]) {
  return [...rows].sort((a, b) =>
    String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || "")),
  );
}

class MemoryVoiceProfiles implements VoiceProfileRepository {
  private readonly rows: Map<string, VoiceProfile>;
  constructor(rows: Map<string, VoiceProfile>) { this.rows = rows; }

  async insert(scope: RepositoryScope, profile: VoiceProfile) {
    assertTenantScope(scope, profile);
    if (this.rows.has(profile.id)) throw new ContentIntelligenceConflictError(`Voice profile revision ${profile.id} already exists.`);
    for (const existing of this.rows.values()) {
      if (existing.profileKey === profile.profileKey && existing.version === profile.version) {
        throw new ContentIntelligenceConflictError(`Voice profile ${profile.profileKey} version ${profile.version} already exists.`);
      }
    }
    this.rows.set(profile.id, structuredClone(profile));
  }

  async getById(scope: RepositoryScope, id: string) {
    const row = this.rows.get(id);
    if (!row) return null;
    assertTenantScope(scope, row);
    return structuredClone(row);
  }

  async getLatest(scope: RepositoryScope, profileKey: string) {
    const rows = [...this.rows.values()]
      .filter((row) => row.profileKey === profileKey && row.workspaceId === scope.workspaceId)
      .filter((row) => !scope.businessId || row.businessId === scope.businessId)
      .sort((a, b) => b.version - a.version);
    return rows[0] ? structuredClone(rows[0]) : null;
  }

  async list(scope: RepositoryScope, query: VoiceProfileListQuery = {}) {
    if (!scope.workspaceId) assertTenantScope(scope, { workspaceId: "" });
    const rows = [...this.rows.values()].filter((row) => {
      if (row.workspaceId !== scope.workspaceId) return false;
      if (scope.businessId && row.businessId !== scope.businessId) return false;
      if (query.profileKey && row.profileKey !== query.profileKey) return false;
      if (query.businessId !== undefined && row.businessId !== query.businessId) return false;
      if (query.scope && row.scope !== query.scope) return false;
      if (query.language && row.language !== query.language) return false;
      return true;
    });
    return newestFirst(rows).slice(0, boundedLimit(query.limit)).map((row) => structuredClone(row));
  }
}

class MemoryArtifacts implements ContentArtifactRepository {
  private readonly rows: Map<string, ContentArtifact>;
  constructor(rows: Map<string, ContentArtifact>) { this.rows = rows; }

  async insert(scope: RepositoryScope, artifact: ContentArtifact) {
    assertTenantScope(scope, artifact);
    if (this.rows.has(artifact.id)) throw new ContentIntelligenceConflictError(`Content artifact revision ${artifact.id} already exists.`);
    for (const existing of this.rows.values()) {
      if (existing.artifactKey === artifact.artifactKey && existing.revision === artifact.revision) {
        throw new ContentIntelligenceConflictError(`Content artifact ${artifact.artifactKey} revision ${artifact.revision} already exists.`);
      }
    }
    this.rows.set(artifact.id, structuredClone(artifact));
  }

  async getById(scope: RepositoryScope, id: string) {
    const row = this.rows.get(id);
    if (!row) return null;
    assertTenantScope(scope, row);
    return structuredClone(row);
  }

  async getRevision(scope: RepositoryScope, artifactKey: string, revision: number) {
    const row = [...this.rows.values()].find((candidate) =>
      candidate.workspaceId === scope.workspaceId &&
      candidate.artifactKey === artifactKey &&
      candidate.revision === revision &&
      (!scope.businessId || candidate.businessId === scope.businessId));
    return row ? structuredClone(row) : null;
  }

  async list(scope: RepositoryScope, query: ContentArtifactListQuery = {}) {
    if (!scope.workspaceId) assertTenantScope(scope, { workspaceId: "" });
    const rows = [...this.rows.values()].filter((row) => {
      if (row.workspaceId !== scope.workspaceId) return false;
      if (scope.businessId && row.businessId !== scope.businessId) return false;
      if (query.businessId && row.businessId !== query.businessId) return false;
      if (query.artifactKey && row.artifactKey !== query.artifactKey) return false;
      if (query.type && row.type !== query.type) return false;
      if (query.status && row.status !== query.status) return false;
      return true;
    });
    return newestFirst(rows).slice(0, boundedLimit(query.limit)).map((row) => structuredClone(row));
  }
}

class MemoryClaims implements ClaimReferenceRepository {
  private readonly rows: Map<string, ClaimReference>;
  constructor(rows: Map<string, ClaimReference>) { this.rows = rows; }

  async insert(scope: RepositoryScope, claim: ClaimReference) {
    assertTenantScope(scope, claim);
    if (this.rows.has(claim.id)) throw new ContentIntelligenceConflictError(`Claim reference ${claim.id} already exists.`);
    this.rows.set(claim.id, structuredClone(claim));
  }

  async listForArtifact(scope: RepositoryScope, artifactId: string) {
    return newestFirst([...this.rows.values()].filter((row) =>
      row.workspaceId === scope.workspaceId &&
      row.artifactId === artifactId &&
      (!scope.businessId || row.businessId === scope.businessId),
    )).map((row) => structuredClone(row));
  }
}

class MemoryQuality implements CopyQualityRepository {
  private readonly rows: Map<string, CopyQualityReport>;
  constructor(rows: Map<string, CopyQualityReport>) { this.rows = rows; }

  async insert(scope: RepositoryScope, report: CopyQualityReport) {
    assertTenantScope(scope, report);
    if (this.rows.has(report.id)) throw new ContentIntelligenceConflictError(`Copy quality run ${report.id} already exists.`);
    this.rows.set(report.id, structuredClone(report));
  }

  async getById(scope: RepositoryScope, id: string) {
    const row = this.rows.get(id);
    if (!row) return null;
    assertTenantScope(scope, row);
    return structuredClone(row);
  }

  async listForArtifact(scope: RepositoryScope, artifactId: string) {
    return [...this.rows.values()]
      .filter((row) => row.workspaceId === scope.workspaceId && row.artifactId === artifactId && (!scope.businessId || row.businessId === scope.businessId))
      .sort((a, b) => b.evaluatedAt.localeCompare(a.evaluatedAt))
      .map((row) => structuredClone(row));
  }
}

class MemoryPerformance implements ContentPerformanceRepository {
  private readonly rows: Map<string, ContentPerformanceObservation>;
  constructor(rows: Map<string, ContentPerformanceObservation>) { this.rows = rows; }

  async insert(scope: RepositoryScope, observation: ContentPerformanceObservation) {
    assertTenantScope(scope, observation);
    if (this.rows.has(observation.id)) throw new ContentIntelligenceConflictError(`Content performance observation ${observation.id} already exists.`);
    this.rows.set(observation.id, structuredClone(observation));
  }

  async listForArtifact(scope: RepositoryScope, artifactId: string) {
    return [...this.rows.values()]
      .filter((row) => row.workspaceId === scope.workspaceId && row.artifactId === artifactId && (!scope.businessId || row.businessId === scope.businessId))
      .sort((a, b) => b.observedAt.localeCompare(a.observedAt))
      .map((row) => structuredClone(row));
  }
}

class MemoryLearning implements ContentLearningRepository {
  private readonly rows: Map<string, ContentLearningRecord>;
  constructor(rows: Map<string, ContentLearningRecord>) { this.rows = rows; }

  async insert(scope: RepositoryScope, record: ContentLearningRecord) {
    assertTenantScope(scope, record);
    if (this.rows.has(record.id)) throw new ContentIntelligenceConflictError(`Content learning record ${record.id} already exists.`);
    for (const existing of this.rows.values()) {
      if (existing.workspaceId === record.workspaceId && existing.idempotencyKey === record.idempotencyKey) {
        throw new ContentIntelligenceConflictError(`Content learning idempotency key ${record.idempotencyKey} already exists.`);
      }
    }
    this.rows.set(record.id, structuredClone(record));
  }

  async listForArtifact(scope: RepositoryScope, artifactId: string) {
    return [...this.rows.values()]
      .filter((row) => row.workspaceId === scope.workspaceId && row.artifactId === artifactId && (!scope.businessId || row.businessId === scope.businessId))
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
      .map((row) => structuredClone(row));
  }

  async listForBusiness(scope: RepositoryScope, limit = 200) {
    return [...this.rows.values()]
      .filter((row) => row.workspaceId === scope.workspaceId && (!scope.businessId || row.businessId === scope.businessId))
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
      .slice(0, boundedLimit(limit, 200))
      .map((row) => structuredClone(row));
  }
}

class MemoryExperiments implements ContentExperimentRepository {
  private readonly rows: Map<string, ContentExperimentLink>;
  constructor(rows: Map<string, ContentExperimentLink>) { this.rows = rows; }

  async insert(scope: RepositoryScope, link: ContentExperimentLink) {
    assertTenantScope(scope, link);
    if (this.rows.has(link.id)) throw new ContentIntelligenceConflictError(`Content experiment link ${link.id} already exists.`);
    for (const existing of this.rows.values()) {
      if (existing.workspaceId === link.workspaceId && existing.experimentId === link.experimentId) {
        throw new ContentIntelligenceConflictError(`Content experiment ${link.experimentId} is already linked.`);
      }
    }
    this.rows.set(link.id, structuredClone(link));
  }

  async getByExperimentId(scope: RepositoryScope, experimentId: string) {
    const row = [...this.rows.values()].find((item) => item.workspaceId === scope.workspaceId && item.experimentId === experimentId && (!scope.businessId || item.businessId === scope.businessId));
    return row ? structuredClone(row) : null;
  }

  async listForBusiness(scope: RepositoryScope, limit = 100) {
    return [...this.rows.values()]
      .filter((row) => row.workspaceId === scope.workspaceId && (!scope.businessId || row.businessId === scope.businessId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, boundedLimit(limit, 100))
      .map((row) => structuredClone(row));
  }
}

class MemoryBundles implements ContentArtifactBundleRepository {
  private readonly artifacts: Map<string, ContentArtifact>;
  private readonly claims: Map<string, ClaimReference>;
  private readonly quality: Map<string, CopyQualityReport>;
  constructor(
    artifacts: Map<string, ContentArtifact>,
    claims: Map<string, ClaimReference>,
    quality: Map<string, CopyQualityReport>,
  ) {
    this.artifacts = artifacts;
    this.claims = claims;
    this.quality = quality;
  }

  async commit(scope: RepositoryScope, bundle: ContentArtifactBundle) {
    const { artifact, claims, quality } = bundle;
    assertTenantScope(scope, artifact);
    assertTenantScope(scope, quality);
    if (quality.artifactId !== artifact.id) throw new ContentIntelligenceConflictError("Quality report must bind to the exact artifact revision.");
    for (const claim of claims) {
      assertTenantScope(scope, claim);
      if (claim.artifactId !== artifact.id) throw new ContentIntelligenceConflictError("Claim reference must bind to the exact artifact revision.");
    }

    if (this.artifacts.has(artifact.id)) throw new ContentIntelligenceConflictError(`Content artifact revision ${artifact.id} already exists.`);
    for (const existing of this.artifacts.values()) {
      if (existing.artifactKey === artifact.artifactKey && existing.revision === artifact.revision) {
        throw new ContentIntelligenceConflictError(`Content artifact ${artifact.artifactKey} revision ${artifact.revision} already exists.`);
      }
    }
    if (this.quality.has(quality.id)) throw new ContentIntelligenceConflictError(`Copy quality run ${quality.id} already exists.`);
    const claimIds = new Set<string>();
    for (const claim of claims) {
      if (claimIds.has(claim.id) || this.claims.has(claim.id)) throw new ContentIntelligenceConflictError(`Claim reference ${claim.id} already exists.`);
      claimIds.add(claim.id);
    }

    // All preflight checks complete before mutation: the in-memory adapter commits the bundle atomically.
    this.artifacts.set(artifact.id, structuredClone(artifact));
    for (const claim of claims) this.claims.set(claim.id, structuredClone(claim));
    this.quality.set(quality.id, structuredClone(quality));
  }
}

export function createMemoryContentIntelligenceRepositories(): ContentIntelligenceRepositories {
  const voiceRows = new Map<string, VoiceProfile>();
  const artifactRows = new Map<string, ContentArtifact>();
  const claimRows = new Map<string, ClaimReference>();
  const qualityRows = new Map<string, CopyQualityReport>();
  const performanceRows = new Map<string, ContentPerformanceObservation>();
  const learningRows = new Map<string, ContentLearningRecord>();
  const experimentRows = new Map<string, ContentExperimentLink>();
  return {
    voiceProfiles: new MemoryVoiceProfiles(voiceRows),
    artifacts: new MemoryArtifacts(artifactRows),
    claims: new MemoryClaims(claimRows),
    quality: new MemoryQuality(qualityRows),
    performance: new MemoryPerformance(performanceRows),
    learning: new MemoryLearning(learningRows),
    experiments: new MemoryExperiments(experimentRows),
    bundles: new MemoryBundles(artifactRows, claimRows, qualityRows),
  };
}
