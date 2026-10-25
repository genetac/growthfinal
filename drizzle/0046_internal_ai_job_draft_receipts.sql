CREATE TABLE IF NOT EXISTS internal_ai_job_runs (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  program_id text NOT NULL,
  commitment_id text NOT NULL DEFAULT '',
  recipe_id text NOT NULL,
  recipe_version integer NOT NULL DEFAULT 1,
  task_class text NOT NULL,
  risk_class text NOT NULL DEFAULT 'normal',
  status text NOT NULL,
  request_hash text NOT NULL,
  response_hash text NOT NULL DEFAULT '',
  route_id text NOT NULL DEFAULT '',
  provider_id text NOT NULL DEFAULT '',
  provider_label text NOT NULL DEFAULT '',
  model text NOT NULL DEFAULT '',
  cost_tier integer,
  quality_tier integer,
  latency_ms integer,
  validator_state text NOT NULL DEFAULT 'failed',
  independent_verification_route_id text NOT NULL DEFAULT '',
  independent_verification_state text NOT NULL DEFAULT 'not-requested',
  attempts_json text NOT NULL DEFAULT '[]',
  approved_fact_refs_json text NOT NULL DEFAULT '[]',
  evidence_claim_ids_json text NOT NULL DEFAULT '[]',
  source_refs_json text NOT NULL DEFAULT '[]',
  output_json text NOT NULL DEFAULT '{}',
  error text NOT NULL DEFAULT '',
  created_at text NOT NULL,
  completed_at text NOT NULL
);

CREATE INDEX IF NOT EXISTS internal_ai_job_run_workspace_time_idx
  ON internal_ai_job_runs (workspace_id, created_at);
CREATE INDEX IF NOT EXISTS internal_ai_job_run_business_time_idx
  ON internal_ai_job_runs (business_id, created_at);
CREATE INDEX IF NOT EXISTS internal_ai_job_run_program_time_idx
  ON internal_ai_job_runs (program_id, created_at);
CREATE INDEX IF NOT EXISTS internal_ai_job_run_commitment_time_idx
  ON internal_ai_job_runs (commitment_id, created_at);
CREATE INDEX IF NOT EXISTS internal_ai_job_run_recipe_time_idx
  ON internal_ai_job_runs (recipe_id, created_at);
