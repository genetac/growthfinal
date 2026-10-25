CREATE TABLE IF NOT EXISTS program_growth_action_compilations (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  program_id text NOT NULL,
  commitment_id text NOT NULL,
  opportunity_id text NOT NULL,
  compiler_run_id text NOT NULL,
  action_id text NOT NULL,
  action_type text NOT NULL,
  action_contract_hash text NOT NULL,
  binding_hash text NOT NULL,
  execution_window text NOT NULL,
  planning_priority_score real DEFAULT 0 NOT NULL,
  evidence_claim_ids_json text DEFAULT '[]' NOT NULL,
  action_snapshot_json text DEFAULT '{}' NOT NULL,
  compiled_by text NOT NULL,
  compiled_at text NOT NULL,
  status text DEFAULT 'compiled' NOT NULL,
  boundary text DEFAULT '' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS program_growth_action_compilation_lock_idx
  ON program_growth_action_compilations (program_id, commitment_id, opportunity_id, action_contract_hash);
CREATE INDEX IF NOT EXISTS program_growth_action_compilation_business_time_idx
  ON program_growth_action_compilations (business_id, compiled_at);
CREATE INDEX IF NOT EXISTS program_growth_action_compilation_action_time_idx
  ON program_growth_action_compilations (action_id, compiled_at);
