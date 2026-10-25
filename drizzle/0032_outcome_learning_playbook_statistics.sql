CREATE TABLE IF NOT EXISTS outcome_learning_settings (
  workspace_id text PRIMARY KEY NOT NULL,
  contribute_anonymized_outcomes integer DEFAULT false NOT NULL,
  updated_by text DEFAULT '' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS outcome_learning_settings_contribution_idx
  ON outcome_learning_settings (contribute_anonymized_outcomes, updated_at);

CREATE TABLE IF NOT EXISTS outcome_learning_records (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  experiment_id text NOT NULL,
  experiment_hash text NOT NULL,
  action_id text NOT NULL,
  action_contract_hash text NOT NULL,
  verification_receipt_id text NOT NULL,
  baseline_observation_hash text NOT NULL,
  outcome_observation_hash text NOT NULL,
  outcome text NOT NULL,
  vertical text NOT NULL,
  market_size_band text DEFAULT 'unknown' NOT NULL,
  starting_state_band text NOT NULL,
  action_type text NOT NULL,
  primary_metric text NOT NULL,
  aggregation text NOT NULL,
  goal_direction text NOT NULL,
  time_horizon_band text NOT NULL,
  confidence_band text NOT NULL,
  baseline_value real,
  outcome_value real,
  absolute_delta real,
  relative_delta real,
  baseline_sample_size integer DEFAULT 0 NOT NULL,
  outcome_sample_size integer DEFAULT 0 NOT NULL,
  minimum_sample_per_window integer DEFAULT 1 NOT NULL,
  time_horizon_days integer DEFAULT 1 NOT NULL,
  observation_volume_band text NOT NULL,
  learning_hash text NOT NULL,
  idempotency_key text NOT NULL,
  attribution text NOT NULL,
  boundary text NOT NULL,
  recorded_at text NOT NULL,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS outcome_learning_experiment_idx
  ON outcome_learning_records (experiment_id);
CREATE UNIQUE INDEX IF NOT EXISTS outcome_learning_hash_idx
  ON outcome_learning_records (learning_hash);
CREATE UNIQUE INDEX IF NOT EXISTS outcome_learning_idempotency_idx
  ON outcome_learning_records (idempotency_key);
CREATE INDEX IF NOT EXISTS outcome_learning_business_time_idx
  ON outcome_learning_records (business_id, recorded_at);
CREATE INDEX IF NOT EXISTS outcome_learning_workspace_time_idx
  ON outcome_learning_records (workspace_id, recorded_at);
CREATE INDEX IF NOT EXISTS outcome_learning_pattern_dimensions_idx
  ON outcome_learning_records (action_type, primary_metric, outcome);

CREATE TABLE IF NOT EXISTS outcome_pattern_statistics (
  id text PRIMARY KEY NOT NULL,
  pattern_hash text NOT NULL,
  vertical text NOT NULL,
  market_size_band text NOT NULL,
  starting_state_band text NOT NULL,
  action_type text NOT NULL,
  primary_metric text NOT NULL,
  aggregation text NOT NULL,
  goal_direction text NOT NULL,
  time_horizon_band text NOT NULL,
  confidence_band text NOT NULL,
  sample_count integer DEFAULT 0 NOT NULL,
  distinct_business_count integer DEFAULT 0 NOT NULL,
  distinct_workspace_count integer DEFAULT 0 NOT NULL,
  winner_count integer DEFAULT 0 NOT NULL,
  neutral_count integer DEFAULT 0 NOT NULL,
  regression_count integer DEFAULT 0 NOT NULL,
  inconclusive_count integer DEFAULT 0 NOT NULL,
  conclusive_count integer DEFAULT 0 NOT NULL,
  directional_sample_count integer DEFAULT 0 NOT NULL,
  observed_winner_rate real DEFAULT 0 NOT NULL,
  regression_rate real DEFAULT 0 NOT NULL,
  neutral_rate real DEFAULT 0 NOT NULL,
  inconclusive_rate real DEFAULT 0 NOT NULL,
  directional_winner_rate real,
  wilson_lower_bound real,
  wilson_upper_bound real,
  mean_absolute_delta real,
  median_absolute_delta real,
  mean_relative_delta real,
  median_relative_delta real,
  eligible integer DEFAULT false NOT NULL,
  eligibility_reasons_json text DEFAULT '[]' NOT NULL,
  playbook_score real DEFAULT 0 NOT NULL,
  boundary text NOT NULL,
  aggregated_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS outcome_pattern_hash_idx
  ON outcome_pattern_statistics (pattern_hash);
CREATE INDEX IF NOT EXISTS outcome_pattern_eligible_score_idx
  ON outcome_pattern_statistics (eligible, playbook_score);
CREATE INDEX IF NOT EXISTS outcome_pattern_match_idx
  ON outcome_pattern_statistics (action_type, primary_metric, vertical);

CREATE TABLE IF NOT EXISTS playbook_recommendations (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  action_id text NOT NULL,
  action_contract_hash text NOT NULL,
  action_type text NOT NULL,
  source_pattern_id text NOT NULL,
  source_pattern_hash text NOT NULL,
  recommendation_hash text NOT NULL,
  playbook_id text DEFAULT 'outcome-backed-action-v1' NOT NULL,
  score real DEFAULT 0 NOT NULL,
  status text DEFAULT 'advisory' NOT NULL,
  recommendation_json text DEFAULT '{}' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS playbook_recommendation_hash_idx
  ON playbook_recommendations (recommendation_hash);
CREATE UNIQUE INDEX IF NOT EXISTS playbook_action_pattern_idx
  ON playbook_recommendations (action_id, action_contract_hash, source_pattern_hash);
CREATE INDEX IF NOT EXISTS playbook_business_time_idx
  ON playbook_recommendations (business_id, updated_at);
