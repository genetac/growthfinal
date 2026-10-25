CREATE TABLE IF NOT EXISTS growth_experiments (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  workflow_id text NOT NULL,
  action_id text NOT NULL,
  verification_receipt_id text NOT NULL,
  action_contract_hash text NOT NULL,
  authorization_snapshot_hash text NOT NULL,
  hypothesis text NOT NULL,
  metric_source text DEFAULT 'privacy-analytics' NOT NULL,
  metric_names_json text DEFAULT '[]' NOT NULL,
  primary_metric text NOT NULL,
  sample_metric text NOT NULL,
  aggregation text DEFAULT 'rate' NOT NULL,
  goal_direction text DEFAULT 'increase' NOT NULL,
  baseline_window_start text NOT NULL,
  baseline_window_end text NOT NULL,
  outcome_window_start text NOT NULL,
  outcome_window_end text NOT NULL,
  decision_rule_json text DEFAULT '{}' NOT NULL,
  experiment_hash text NOT NULL,
  idempotency_key text NOT NULL,
  baseline_observation_id text DEFAULT '' NOT NULL,
  outcome_observation_id text DEFAULT '' NOT NULL,
  overlap_workflow_ids_json text DEFAULT '[]' NOT NULL,
  status text DEFAULT 'collecting' NOT NULL,
  outcome text DEFAULT 'not-evaluated' NOT NULL,
  result_json text DEFAULT '{}' NOT NULL,
  created_by text DEFAULT '' NOT NULL,
  evaluated_at text,
  created_at text NOT NULL,
  updated_at text NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS growth_experiment_idempotency_idx
  ON growth_experiments (idempotency_key);
CREATE UNIQUE INDEX IF NOT EXISTS growth_experiment_hash_idx
  ON growth_experiments (experiment_hash);
CREATE INDEX IF NOT EXISTS growth_experiment_business_time_idx
  ON growth_experiments (business_id, updated_at);
CREATE INDEX IF NOT EXISTS growth_experiment_workflow_time_idx
  ON growth_experiments (workflow_id, updated_at);
CREATE INDEX IF NOT EXISTS growth_experiment_status_end_idx
  ON growth_experiments (status, outcome_window_end);

CREATE TABLE IF NOT EXISTS experiment_observations (
  id text PRIMARY KEY NOT NULL,
  experiment_id text NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  phase text NOT NULL,
  source text DEFAULT 'privacy-analytics' NOT NULL,
  metric_names_json text DEFAULT '[]' NOT NULL,
  primary_metric text NOT NULL,
  sample_metric text NOT NULL,
  aggregation text NOT NULL,
  window_start text NOT NULL,
  window_end text NOT NULL,
  metric_values_json text DEFAULT '{}' NOT NULL,
  primary_value real,
  sample_size integer DEFAULT 0 NOT NULL,
  unit text NOT NULL,
  observation_hash text NOT NULL,
  evidence_claim_ids_json text DEFAULT '[]' NOT NULL,
  observed_at text NOT NULL,
  created_at text NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS experiment_observation_phase_idx
  ON experiment_observations (experiment_id, phase);
CREATE UNIQUE INDEX IF NOT EXISTS experiment_observation_hash_idx
  ON experiment_observations (observation_hash);
CREATE INDEX IF NOT EXISTS experiment_observation_business_time_idx
  ON experiment_observations (business_id, observed_at);
