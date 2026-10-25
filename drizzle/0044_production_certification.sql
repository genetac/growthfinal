CREATE TABLE IF NOT EXISTS production_certification_runs (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  release_version text NOT NULL,
  status text NOT NULL DEFAULT 'running',
  passive_json text NOT NULL DEFAULT '{}',
  active_json text NOT NULL DEFAULT '{}',
  queue_observed_at text,
  workflow_observed_at text,
  workflow_instance_id text NOT NULL DEFAULT '',
  last_error text NOT NULL DEFAULT '',
  requested_by text NOT NULL DEFAULT '',
  started_at text NOT NULL,
  completed_at text,
  created_at text NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS production_certification_workspace_time_idx
  ON production_certification_runs (workspace_id, started_at);
CREATE INDEX IF NOT EXISTS production_certification_status_time_idx
  ON production_certification_runs (status, updated_at);
