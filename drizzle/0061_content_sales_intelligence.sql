-- Migration 0061 — Content & Sales Intelligence foundation (CSI-01)
-- Cloudflare D1 / SQLite. Additive only.
--
-- Guarantees:
--   * every row is workspace-scoped;
--   * business-scoped records retain business_id;
--   * voice and content revisions are append-only at the schema identity level;
--   * quality/claim/outcome rows bind to an exact immutable artifact revision id;
--   * unknown metric values remain NULL rather than being coerced to 0.

CREATE TABLE IF NOT EXISTS voice_profiles (
  id TEXT PRIMARY KEY NOT NULL,
  profile_key TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  business_id TEXT,
  scope TEXT NOT NULL,
  language TEXT NOT NULL,
  version INTEGER NOT NULL,
  profile_json TEXT NOT NULL DEFAULT '{}',
  source_artifact_ids_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS voice_profile_key_version_idx
  ON voice_profiles (workspace_id, profile_key, version);
CREATE INDEX IF NOT EXISTS voice_profile_workspace_business_idx
  ON voice_profiles (workspace_id, business_id, scope, updated_at);
CREATE INDEX IF NOT EXISTS voice_profile_workspace_language_idx
  ON voice_profiles (workspace_id, scope, language, updated_at);

CREATE TABLE IF NOT EXISTS content_intelligence_artifacts (
  id TEXT PRIMARY KEY NOT NULL,
  artifact_key TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  artifact_type TEXT NOT NULL,
  source_entity_type TEXT NOT NULL,
  source_entity_id TEXT,
  revision INTEGER NOT NULL,
  status TEXT NOT NULL,
  brief_id TEXT NOT NULL,
  brief_json TEXT NOT NULL DEFAULT '{}',
  title TEXT NOT NULL DEFAULT '',
  subject TEXT,
  body_text TEXT NOT NULL DEFAULT '',
  body_html TEXT,
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  opportunity_ids_json TEXT NOT NULL DEFAULT '[]',
  action_ids_json TEXT NOT NULL DEFAULT '[]',
  claim_reference_ids_json TEXT NOT NULL DEFAULT '[]',
  protected_span_ids_json TEXT NOT NULL DEFAULT '[]',
  voice_profile_id TEXT,
  quality_report_id TEXT,
  generator_model TEXT NOT NULL,
  validator_model TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS content_intelligence_artifact_revision_idx
  ON content_intelligence_artifacts (workspace_id, artifact_key, revision);
CREATE INDEX IF NOT EXISTS content_intelligence_artifact_business_type_idx
  ON content_intelligence_artifacts (workspace_id, business_id, artifact_type, updated_at);
CREATE INDEX IF NOT EXISTS content_intelligence_artifact_status_idx
  ON content_intelligence_artifacts (workspace_id, business_id, status, updated_at);

CREATE TABLE IF NOT EXISTS content_claim_references (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  artifact_id TEXT NOT NULL,
  claim_class TEXT NOT NULL,
  claim_text TEXT NOT NULL,
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  canonical_claim_ids_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL,
  confidence REAL,
  resolution TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS content_claim_artifact_idx
  ON content_claim_references (workspace_id, business_id, artifact_id, created_at);
CREATE INDEX IF NOT EXISTS content_claim_status_idx
  ON content_claim_references (workspace_id, business_id, status, created_at);

CREATE TABLE IF NOT EXISTS content_quality_runs (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  artifact_id TEXT NOT NULL,
  evaluator_version TEXT NOT NULL,
  state TEXT NOT NULL,
  specificity_score REAL NOT NULL,
  voice_match_score REAL,
  evidence_coverage REAL,
  unsupported_claim_count INTEGER NOT NULL DEFAULT 0,
  protected_span_violation_count INTEGER NOT NULL DEFAULT 0,
  generic_sentence_count INTEGER NOT NULL DEFAULT 0,
  repetition_finding_count INTEGER NOT NULL DEFAULT 0,
  manipulation_risk_finding_count INTEGER NOT NULL DEFAULT 0,
  report_json TEXT NOT NULL DEFAULT '{}',
  evaluated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS content_quality_artifact_idx
  ON content_quality_runs (workspace_id, business_id, artifact_id, evaluated_at);
CREATE INDEX IF NOT EXISTS content_quality_state_idx
  ON content_quality_runs (workspace_id, business_id, state, evaluated_at);

CREATE TABLE IF NOT EXISTS content_performance_observations (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  artifact_id TEXT NOT NULL,
  outcome_type TEXT NOT NULL,
  value_numeric REAL,
  value_text TEXT,
  measured INTEGER NOT NULL DEFAULT 0,
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  observed_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS content_performance_artifact_idx
  ON content_performance_observations (workspace_id, business_id, artifact_id, observed_at);
CREATE INDEX IF NOT EXISTS content_performance_outcome_idx
  ON content_performance_observations (workspace_id, business_id, outcome_type, observed_at);
