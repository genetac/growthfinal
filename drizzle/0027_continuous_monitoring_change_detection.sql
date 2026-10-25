CREATE TABLE IF NOT EXISTS monitoring_profiles (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  enabled integer DEFAULT true NOT NULL,
  cadence_hours integer DEFAULT 24 NOT NULL,
  sources_json text DEFAULT '[]' NOT NULL,
  paid_external_enabled integer DEFAULT false NOT NULL,
  thresholds_json text DEFAULT '{}' NOT NULL,
  baseline_run_id text DEFAULT '' NOT NULL,
  last_run_at text,
  next_run_at text,
  updated_by text DEFAULT '' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS monitoring_profile_business_idx ON monitoring_profiles (business_id);
CREATE INDEX IF NOT EXISTS monitoring_profile_due_idx ON monitoring_profiles (enabled, next_run_at);

CREATE TABLE IF NOT EXISTS monitoring_runs (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  profile_id text NOT NULL,
  status text DEFAULT 'running' NOT NULL,
  previous_run_id text DEFAULT '' NOT NULL,
  sources_json text DEFAULT '[]' NOT NULL,
  refresh_json text DEFAULT '{}' NOT NULL,
  snapshot_hash text DEFAULT '' NOT NULL,
  snapshot_json text DEFAULT '{}' NOT NULL,
  point_count integer DEFAULT 0 NOT NULL,
  change_count integer DEFAULT 0 NOT NULL,
  regression_count integer DEFAULT 0 NOT NULL,
  recovery_count integer DEFAULT 0 NOT NULL,
  critical_count integer DEFAULT 0 NOT NULL,
  high_count integer DEFAULT 0 NOT NULL,
  requires_strategy_recompile integer DEFAULT false NOT NULL,
  requires_policy_reevaluation integer DEFAULT false NOT NULL,
  verification_regressed integer DEFAULT false NOT NULL,
  note text DEFAULT '' NOT NULL,
  started_at text NOT NULL,
  completed_at text,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS monitoring_run_business_time_idx ON monitoring_runs (business_id, updated_at);
CREATE INDEX IF NOT EXISTS monitoring_run_profile_time_idx ON monitoring_runs (profile_id, updated_at);

CREATE TABLE IF NOT EXISTS monitoring_change_events (
  id text PRIMARY KEY NOT NULL,
  run_id text NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  source text NOT NULL,
  point_key text NOT NULL,
  field text NOT NULL,
  scope_json text DEFAULT '{}' NOT NULL,
  change_type text NOT NULL,
  severity text NOT NULL,
  previous_claim_id text DEFAULT '' NOT NULL,
  current_claim_id text DEFAULT '' NOT NULL,
  previous_value_json text DEFAULT 'null' NOT NULL,
  current_value_json text DEFAULT 'null' NOT NULL,
  invalidates_verification integer DEFAULT false NOT NULL,
  requires_strategy_recompile integer DEFAULT false NOT NULL,
  requires_policy_reevaluation integer DEFAULT false NOT NULL,
  note text DEFAULT '' NOT NULL,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS monitoring_change_run_point_idx ON monitoring_change_events (run_id, point_key);
CREATE INDEX IF NOT EXISTS monitoring_change_business_severity_idx ON monitoring_change_events (business_id, severity, created_at);
