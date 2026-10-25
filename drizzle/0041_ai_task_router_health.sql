CREATE TABLE IF NOT EXISTS ai_router_routes (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  provider_id text NOT NULL,
  mode text DEFAULT 'cloud' NOT NULL,
  model text NOT NULL,
  base_url text DEFAULT '' NOT NULL,
  auth_type text DEFAULT 'bearer' NOT NULL,
  secret_encrypted text DEFAULT '' NOT NULL,
  credential_fingerprint text DEFAULT '' NOT NULL,
  status text DEFAULT 'saved' NOT NULL,
  enabled integer DEFAULT 1 NOT NULL,
  task_classes_json text DEFAULT '[]' NOT NULL,
  cost_tier integer DEFAULT 3 NOT NULL,
  quality_tier integer DEFAULT 3 NOT NULL,
  last_error text DEFAULT '' NOT NULL,
  connected_by text DEFAULT '' NOT NULL,
  verified_at text,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ai_router_route_workspace_provider_model_idx
  ON ai_router_routes (workspace_id, provider_id, model, base_url);
CREATE INDEX IF NOT EXISTS ai_router_route_workspace_status_idx
  ON ai_router_routes (workspace_id, status, enabled);

CREATE TABLE IF NOT EXISTS ai_task_runs (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text DEFAULT '' NOT NULL,
  task_class text NOT NULL,
  risk_class text DEFAULT 'normal' NOT NULL,
  route_id text NOT NULL,
  provider_id text NOT NULL,
  model text NOT NULL,
  attempt integer DEFAULT 1 NOT NULL,
  status text NOT NULL,
  validator_state text DEFAULT 'not-requested' NOT NULL,
  latency_ms integer DEFAULT 0 NOT NULL,
  cost_tier integer DEFAULT 3 NOT NULL,
  quality_tier integer DEFAULT 3 NOT NULL,
  response_hash text DEFAULT '' NOT NULL,
  error text DEFAULT '' NOT NULL,
  escalation_reason text DEFAULT '' NOT NULL,
  independent_verification_route_id text DEFAULT '' NOT NULL,
  independent_verification_state text DEFAULT 'not-requested' NOT NULL,
  created_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_task_run_workspace_task_time_idx
  ON ai_task_runs (workspace_id, task_class, created_at);
CREATE INDEX IF NOT EXISTS ai_task_run_route_time_idx
  ON ai_task_runs (route_id, created_at);
CREATE INDEX IF NOT EXISTS ai_task_run_business_time_idx
  ON ai_task_runs (business_id, created_at);

-- Preserve the existing verified main route as an initial task-router route on upgrade.
INSERT OR IGNORE INTO ai_router_routes (
  id, workspace_id, provider_id, mode, model, base_url, auth_type,
  secret_encrypted, credential_fingerprint, status, enabled,
  task_classes_json, cost_tier, quality_tier, last_error, connected_by,
  verified_at, created_at, updated_at
)
SELECT
  'ai_route_' || id,
  workspace_id,
  provider_id,
  mode,
  model,
  base_url,
  auth_type,
  secret_encrypted,
  credential_fingerprint,
  status,
  1,
  '["extraction","classification","reasoning","copywriting","summarization","translation","verification"]',
  3,
  3,
  last_error,
  connected_by,
  verified_at,
  created_at,
  updated_at
FROM ai_provider_connections
WHERE status <> 'disconnected';
