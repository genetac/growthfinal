-- CSI-14 — exact artifact outcome lineage + advisory content learning.
-- D1/SQLite migration. Additive only.
--
-- Boundaries:
-- * every observation binds to one immutable content_intelligence_artifacts.id;
-- * NOT_MEASURED stays null and is never converted to numeric zero;
-- * measured/verified observations retain source + evidence provenance;
-- * learning is advisory and cannot rewrite canonical evidence or grant execution permission;
-- * controlled experiments bind exact control/variant artifact revisions.

ALTER TABLE content_performance_observations ADD COLUMN source_kind text NOT NULL DEFAULT 'system';
ALTER TABLE content_performance_observations ADD COLUMN source_ref text;
ALTER TABLE content_performance_observations ADD COLUMN unit text;
ALTER TABLE content_performance_observations ADD COLUMN window_start text;
ALTER TABLE content_performance_observations ADD COLUMN window_end text;
ALTER TABLE content_performance_observations ADD COLUMN experiment_id text;
ALTER TABLE content_performance_observations ADD COLUMN verification_receipt_id text;
ALTER TABLE content_performance_observations ADD COLUMN verified integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS content_performance_experiment_idx
  ON content_performance_observations (workspace_id, business_id, experiment_id, observed_at);
CREATE INDEX IF NOT EXISTS content_performance_source_idx
  ON content_performance_observations (workspace_id, business_id, source_kind, observed_at);

CREATE TABLE IF NOT EXISTS content_learning_records (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  artifact_id text NOT NULL,
  experiment_id text,
  subject_kind text NOT NULL,
  subject_key text NOT NULL,
  outcome text NOT NULL,
  mode text NOT NULL,
  confidence real,
  evidence_ids_json text NOT NULL DEFAULT '[]',
  detail_json text NOT NULL DEFAULT '{}',
  idempotency_key text NOT NULL,
  boundary text NOT NULL,
  recorded_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS content_learning_idempotency_idx
  ON content_learning_records (workspace_id, idempotency_key);
CREATE INDEX IF NOT EXISTS content_learning_artifact_idx
  ON content_learning_records (workspace_id, business_id, artifact_id, recorded_at);
CREATE INDEX IF NOT EXISTS content_learning_subject_idx
  ON content_learning_records (workspace_id, business_id, subject_kind, subject_key, recorded_at);

CREATE TABLE IF NOT EXISTS content_experiment_links (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  experiment_id text NOT NULL,
  control_artifact_id text NOT NULL,
  variant_artifact_id text NOT NULL,
  artifact_type text NOT NULL,
  primary_metric text NOT NULL,
  measurement_contract_json text NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'prepared',
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS content_experiment_id_idx
  ON content_experiment_links (workspace_id, experiment_id);
CREATE INDEX IF NOT EXISTS content_experiment_business_idx
  ON content_experiment_links (workspace_id, business_id, artifact_type, created_at);
