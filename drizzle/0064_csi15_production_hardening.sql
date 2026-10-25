-- CSI-15 — production persistence, intelligence schedules and artifact versions.
-- SQLite / Cloudflare D1 only. This migration does not convert UNKNOWN to zero
-- and does not make optional source integrations appear healthy.

CREATE TABLE IF NOT EXISTS growth_kernel_entities (
  row_id text PRIMARY KEY NOT NULL,
  collection text NOT NULL,
  entity_id text NOT NULL,
  workspace_id text,
  business_id text,
  entity_json text NOT NULL,
  append_only integer NOT NULL DEFAULT 0,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS growth_kernel_entity_idx
  ON growth_kernel_entities (collection, entity_id);
CREATE INDEX IF NOT EXISTS growth_kernel_workspace_idx
  ON growth_kernel_entities (workspace_id, collection, updated_at);
CREATE INDEX IF NOT EXISTS growth_kernel_business_idx
  ON growth_kernel_entities (workspace_id, business_id, collection, updated_at);

CREATE TABLE IF NOT EXISTS intelligence_schedules (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text,
  schedule_type text NOT NULL,
  cadence text NOT NULL,
  enabled integer NOT NULL DEFAULT 1,
  config_json text NOT NULL DEFAULT '{}',
  last_run_at text,
  next_run_at text NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS intelligence_schedule_due_idx
  ON intelligence_schedules (enabled, next_run_at);
CREATE INDEX IF NOT EXISTS intelligence_schedule_business_idx
  ON intelligence_schedules (workspace_id, business_id, schedule_type);

CREATE TABLE IF NOT EXISTS growth_artifact_versions (
  id text PRIMARY KEY NOT NULL,
  artifact_key text NOT NULL,
  version integer NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  category text NOT NULL,
  name text NOT NULL,
  path text NOT NULL,
  content_type text NOT NULL,
  content_json text NOT NULL,
  evidence_refs_json text NOT NULL DEFAULT '[]',
  created_by_json text NOT NULL DEFAULT '{}',
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS growth_artifact_version_idx
  ON growth_artifact_versions (workspace_id, artifact_key, version);
CREATE INDEX IF NOT EXISTS growth_artifact_business_idx
  ON growth_artifact_versions (workspace_id, business_id, category, created_at);
