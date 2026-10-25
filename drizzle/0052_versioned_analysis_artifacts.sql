CREATE TABLE IF NOT EXISTS analysis_artifacts (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  artifact_type text NOT NULL,
  artifact_version integer DEFAULT 1 NOT NULL,
  status text DEFAULT 'current' NOT NULL,
  evidence_hash text NOT NULL,
  evidence_packet_hash text DEFAULT '' NOT NULL,
  compiler_run_id text DEFAULT '' NOT NULL,
  next_best_action_id text DEFAULT '' NOT NULL,
  provider_id text DEFAULT 'deterministic' NOT NULL,
  model text DEFAULT '' NOT NULL,
  source_ref text DEFAULT '' NOT NULL,
  input_json text DEFAULT '{}' NOT NULL,
  output_json text DEFAULT '{}' NOT NULL,
  validation_json text DEFAULT '{}' NOT NULL,
  boundary text DEFAULT '' NOT NULL,
  created_by text DEFAULT 'system' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS analysis_artifact_business_type_time_idx ON analysis_artifacts (business_id, artifact_type, updated_at);
CREATE INDEX IF NOT EXISTS analysis_artifact_workspace_time_idx ON analysis_artifacts (workspace_id, updated_at);
CREATE INDEX IF NOT EXISTS analysis_artifact_evidence_hash_idx ON analysis_artifacts (business_id, evidence_hash);
CREATE UNIQUE INDEX IF NOT EXISTS analysis_artifact_identity_idx ON analysis_artifacts (business_id, artifact_type, artifact_version, evidence_hash, compiler_run_id, provider_id, model);
