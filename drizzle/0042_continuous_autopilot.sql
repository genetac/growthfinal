ALTER TABLE monitoring_profiles ADD COLUMN continuous_autopilot_enabled integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS continuous_autopilot_runs (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  monitoring_run_id text NOT NULL,
  status text NOT NULL DEFAULT 'observed',
  decision text NOT NULL DEFAULT 'observe-only',
  prior_next_best_action_id text NOT NULL DEFAULT '',
  current_next_best_action_id text NOT NULL DEFAULT '',
  strategy_compiler_run_id text NOT NULL DEFAULT '',
  connector_run_id text NOT NULL DEFAULT '',
  policy_run_id text NOT NULL DEFAULT '',
  policy_decision text NOT NULL DEFAULT '',
  execution_disposition text NOT NULL DEFAULT 'not-requested',
  workflow_id text NOT NULL DEFAULT '',
  dispatch_id text NOT NULL DEFAULT '',
  steps_json text NOT NULL DEFAULT '[]',
  note text NOT NULL DEFAULT '',
  created_by text NOT NULL DEFAULT 'system',
  created_at text NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS continuous_autopilot_monitoring_run_idx ON continuous_autopilot_runs (monitoring_run_id);
CREATE INDEX IF NOT EXISTS continuous_autopilot_business_time_idx ON continuous_autopilot_runs (business_id, updated_at);
CREATE INDEX IF NOT EXISTS continuous_autopilot_status_time_idx ON continuous_autopilot_runs (status, updated_at);
