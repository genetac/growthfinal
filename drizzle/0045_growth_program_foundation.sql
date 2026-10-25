CREATE TABLE IF NOT EXISTS growth_programs (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  title text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'draft',
  planning_mode text NOT NULL DEFAULT 'adaptive',
  primary_objective text NOT NULL,
  optimization_profile_json text NOT NULL DEFAULT '{}',
  source_ids_json text NOT NULL DEFAULT '[]',
  commitment_ids_json text NOT NULL DEFAULT '[]',
  constraint_ids_json text NOT NULL DEFAULT '[]',
  milestone_ids_json text NOT NULL DEFAULT '[]',
  legacy_campaign_id text NOT NULL DEFAULT '',
  starts_at text,
  target_end_at text,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS growth_program_workspace_status_idx
  ON growth_programs (workspace_id, status, updated_at);
CREATE INDEX IF NOT EXISTS growth_program_business_status_idx
  ON growth_programs (business_id, status, updated_at);

CREATE TABLE IF NOT EXISTS program_sources (
  id text PRIMARY KEY NOT NULL,
  program_id text NOT NULL,
  business_id text NOT NULL,
  source_type text NOT NULL,
  authority text NOT NULL,
  title text NOT NULL,
  source_ref text NOT NULL,
  source_hash text NOT NULL DEFAULT '',
  version text NOT NULL DEFAULT '1',
  immutable integer NOT NULL DEFAULT 0,
  metadata_json text NOT NULL DEFAULT '{}',
  created_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS program_source_program_time_idx
  ON program_sources (program_id, created_at);
CREATE INDEX IF NOT EXISTS program_source_business_type_idx
  ON program_sources (business_id, source_type);

CREATE TABLE IF NOT EXISTS program_commitments (
  id text PRIMARY KEY NOT NULL,
  program_id text NOT NULL,
  business_id text NOT NULL,
  source_id text NOT NULL,
  kind text NOT NULL,
  workstream text NOT NULL,
  title text NOT NULL,
  description text NOT NULL,
  deliverable_type text NOT NULL,
  required integer NOT NULL DEFAULT 0,
  minimum_quantity integer,
  unit text NOT NULL DEFAULT 'item',
  priority text NOT NULL DEFAULT 'P1',
  state text NOT NULL DEFAULT 'planned',
  earliest_start_at text,
  target_start_at text,
  target_end_at text,
  deadline_at text,
  dependency_ids_json text NOT NULL DEFAULT '[]',
  access_requirements_json text NOT NULL DEFAULT '[]',
  evidence_requirements_json text NOT NULL DEFAULT '[]',
  success_metric_keys_json text NOT NULL DEFAULT '[]',
  execution_policy text NOT NULL DEFAULT 'planning-only',
  verification_policy text NOT NULL DEFAULT 'evidence-required',
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS program_commitment_program_state_idx
  ON program_commitments (program_id, state, priority);
CREATE INDEX IF NOT EXISTS program_commitment_business_workstream_idx
  ON program_commitments (business_id, workstream, state);

CREATE TABLE IF NOT EXISTS program_constraints (
  id text PRIMARY KEY NOT NULL,
  program_id text NOT NULL,
  business_id text NOT NULL,
  source_id text NOT NULL,
  kind text NOT NULL,
  state text NOT NULL DEFAULT 'active',
  severity text NOT NULL DEFAULT 'medium',
  title text NOT NULL,
  description text NOT NULL,
  blocks_workstreams_json text NOT NULL DEFAULT '[]',
  blocks_commitment_ids_json text NOT NULL DEFAULT '[]',
  evidence_claim_ids_json text NOT NULL DEFAULT '[]',
  starts_at text,
  expected_resolution_at text,
  resolved_at text,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS program_constraint_program_state_idx
  ON program_constraints (program_id, state, severity);
CREATE INDEX IF NOT EXISTS program_constraint_business_state_idx
  ON program_constraints (business_id, state, updated_at);

CREATE TABLE IF NOT EXISTS program_milestones (
  id text PRIMARY KEY NOT NULL,
  program_id text NOT NULL,
  business_id text NOT NULL,
  source_id text NOT NULL,
  title text NOT NULL,
  objective text NOT NULL,
  commitment_ids_json text NOT NULL DEFAULT '[]',
  exit_criteria_json text NOT NULL DEFAULT '[]',
  verification_json text NOT NULL DEFAULT '{}',
  state text NOT NULL DEFAULT 'planned',
  target_at text,
  verified_at text,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS program_milestone_program_state_idx
  ON program_milestones (program_id, state, target_at);
CREATE INDEX IF NOT EXISTS program_milestone_business_time_idx
  ON program_milestones (business_id, target_at);
