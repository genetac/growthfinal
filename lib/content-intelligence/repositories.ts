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

export class ContentIntelligenceScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ContentIntelligenceScopeError";
  }
}

export class ContentIntelligenceConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ContentIntelligenceConflictError";
  }
}

export function assertTenantScope(
  scope: RepositoryScope,
  record: { workspaceId: string; businessId?: string | null },
) {
  if (!scope?.workspaceId) {
    throw new ContentIntelligenceScopeError("workspaceId is required for every content-intelligence repository operation.");
  }
  if (record.workspaceId !== scope.workspaceId) {
    throw new ContentIntelligenceScopeError("Cross-workspace content-intelligence access is forbidden.");
  }
  if (scope.businessId && record.businessId !== scope.businessId) {
    throw new ContentIntelligenceScopeError("Cross-business content-intelligence access is forbidden for the active scope.");
  }
}

export interface VoiceProfileRepository {
  insert(scope: RepositoryScope, profile: VoiceProfile): Promise<void>;
  getById(scope: RepositoryScope, id: string): Promise<VoiceProfile | null>;
  getLatest(scope: RepositoryScope, profileKey: string): Promise<VoiceProfile | null>;
  list(scope: RepositoryScope, query?: VoiceProfileListQuery): Promise<VoiceProfile[]>;
}

export interface ContentArtifactRepository {
  insert(scope: RepositoryScope, artifact: ContentArtifact): Promise<void>;
  getById(scope: RepositoryScope, id: string): Promise<ContentArtifact | null>;
  getRevision(scope: RepositoryScope, artifactKey: string, revision: number): Promise<ContentArtifact | null>;
  list(scope: RepositoryScope, query?: ContentArtifactListQuery): Promise<ContentArtifact[]>;
}

export interface ClaimReferenceRepository {
  insert(scope: RepositoryScope, claim: ClaimReference): Promise<void>;
  listForArtifact(scope: RepositoryScope, artifactId: string): Promise<ClaimReference[]>;
}

export interface CopyQualityRepository {
  insert(scope: RepositoryScope, report: CopyQualityReport): Promise<void>;
  getById(scope: RepositoryScope, id: string): Promise<CopyQualityReport | null>;
  listForArtifact(scope: RepositoryScope, artifactId: string): Promise<CopyQualityReport[]>;
}

export interface ContentPerformanceRepository {
  insert(scope: RepositoryScope, observation: ContentPerformanceObservation): Promise<void>;
  listForArtifact(scope: RepositoryScope, artifactId: string): Promise<ContentPerformanceObservation[]>;
}



export interface ContentLearningRepository {
  insert(scope: RepositoryScope, record: ContentLearningRecord): Promise<void>;
  listForArtifact(scope: RepositoryScope, artifactId: string): Promise<ContentLearningRecord[]>;
  listForBusiness(scope: RepositoryScope, limit?: number): Promise<ContentLearningRecord[]>;
}

export interface ContentExperimentRepository {
  insert(scope: RepositoryScope, link: ContentExperimentLink): Promise<void>;
  getByExperimentId(scope: RepositoryScope, experimentId: string): Promise<ContentExperimentLink | null>;
  listForBusiness(scope: RepositoryScope, limit?: number): Promise<ContentExperimentLink[]>;
}

export type ContentArtifactBundle = {
  artifact: ContentArtifact;
  claims: ClaimReference[];
  quality: CopyQualityReport;
};

export interface ContentArtifactBundleRepository {
  commit(scope: RepositoryScope, bundle: ContentArtifactBundle): Promise<void>;
}

export type ContentIntelligenceRepositories = {
  voiceProfiles: VoiceProfileRepository;
  artifacts: ContentArtifactRepository;
  claims: ClaimReferenceRepository;
  quality: CopyQualityRepository;
  performance: ContentPerformanceRepository;
  learning: ContentLearningRepository;
  experiments: ContentExperimentRepository;
  bundles: ContentArtifactBundleRepository;
};
