CREATE TABLE IF NOT EXISTS growth_policies (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  schema_version integer DEFAULT 1 NOT NULL,
  autonomy_level integer DEFAULT 2 NOT NULL,
  currency text DEFAULT 'EUR' NOT NULL,
  max_monthly_spend real,
  max_risk_for_automatic_execution real DEFAULT 0.15 NOT NULL,
  min_confidence_for_automatic_execution real DEFAULT 90 NOT NULL,
  require_reversible_for_automatic_execution integer DEFAULT true NOT NULL,
  external_effects_require_approval integer DEFAULT true NOT NULL,
  unknown_cost_blocks_automatic_execution integer DEFAULT true NOT NULL,
  forbidden_action_types_json text DEFAULT '[]' NOT NULL,
  protected_targets_json text DEFAULT '[]' NOT NULL,
  rules_json text DEFAULT '{}' NOT NULL,
  updated_by text DEFAULT '' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS growth_policy_business_idx ON growth_policies (business_id);
CREATE INDEX IF NOT EXISTS growth_policy_workspace_idx ON growth_policies (workspace_id, updated_at);

CREATE TABLE IF NOT EXISTS policy_action_approvals (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  policy_id text NOT NULL,
  action_id text NOT NULL,
  action_contract_hash text NOT NULL,
  decision text DEFAULT 'approved' NOT NULL,
  note text DEFAULT '' NOT NULL,
  actor text DEFAULT '' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS policy_action_approval_hash_idx
  ON policy_action_approvals (business_id, action_id, action_contract_hash);
CREATE INDEX IF NOT EXISTS policy_action_approval_business_time_idx
  ON policy_action_approvals (business_id, updated_at);

CREATE TABLE IF NOT EXISTS policy_authorization_runs (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  policy_id text NOT NULL,
  action_id text DEFAULT '' NOT NULL,
  action_contract_hash text DEFAULT '' NOT NULL,
  connector_run_id text DEFAULT '' NOT NULL,
  connector_id text DEFAULT '' NOT NULL,
  approval_id text DEFAULT '' NOT NULL,
  decision text NOT NULL,
  autonomy_level integer DEFAULT 2 NOT NULL,
  gates_json text DEFAULT '[]' NOT NULL,
  blockers_json text DEFAULT '[]' NOT NULL,
  reasons_json text DEFAULT '[]' NOT NULL,
  future_automatic_eligibility integer DEFAULT false NOT NULL,
  framework_execution_enabled integer DEFAULT false NOT NULL,
  boundary text DEFAULT '' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS policy_authorization_business_time_idx
  ON policy_authorization_runs (business_id, updated_at);
CREATE INDEX IF NOT EXISTS policy_authorization_action_time_idx
  ON policy_authorization_runs (action_id, updated_at);
