CREATE TABLE IF NOT EXISTS execution_workflows (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  action_id text NOT NULL,
  action_type text NOT NULL,
  action_contract_hash text NOT NULL,
  authorization_run_id text NOT NULL,
  authorization_snapshot_hash text NOT NULL,
  authorization_snapshot_json text DEFAULT '{}' NOT NULL,
  connector_run_id text DEFAULT '' NOT NULL,
  connector_id text DEFAULT 'manual-operator' NOT NULL,
  idempotency_key text NOT NULL,
  correlation_id text NOT NULL,
  state text DEFAULT 'queued' NOT NULL,
  desired_state text DEFAULT '' NOT NULL,
  retry_safety text DEFAULT 'manual' NOT NULL,
  attempt_count integer DEFAULT 0 NOT NULL,
  max_attempts integer DEFAULT 1 NOT NULL,
  lease_owner text DEFAULT '' NOT NULL,
  lease_token text DEFAULT '' NOT NULL,
  lease_expires_at text,
  next_attempt_at text,
  waiting_reason text DEFAULT '' NOT NULL,
  reconciliation_required integer DEFAULT false NOT NULL,
  last_error text DEFAULT '' NOT NULL,
  input_json text DEFAULT '{}' NOT NULL,
  result_json text DEFAULT '{}' NOT NULL,
  rollback_json text DEFAULT '{}' NOT NULL,
  dead_letter_at text,
  started_at text,
  completed_at text,
  cancelled_at text,
  created_by text DEFAULT '' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS execution_workflow_idempotency_idx ON execution_workflows (idempotency_key);
CREATE INDEX IF NOT EXISTS execution_workflow_business_state_time_idx ON execution_workflows (business_id, state, updated_at);
CREATE INDEX IF NOT EXISTS execution_workflow_action_time_idx ON execution_workflows (action_id, updated_at);
CREATE INDEX IF NOT EXISTS execution_workflow_lease_idx ON execution_workflows (state, lease_expires_at);

CREATE TABLE IF NOT EXISTS execution_attempts (
  id text PRIMARY KEY NOT NULL,
  workflow_id text NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  attempt_number integer NOT NULL,
  connector_id text NOT NULL,
  lease_token text NOT NULL,
  status text DEFAULT 'running' NOT NULL,
  input_hash text DEFAULT '' NOT NULL,
  output_json text DEFAULT '{}' NOT NULL,
  error text DEFAULT '' NOT NULL,
  started_at text NOT NULL,
  completed_at text,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS execution_attempt_workflow_number_idx ON execution_attempts (workflow_id, attempt_number);
CREATE INDEX IF NOT EXISTS execution_attempt_business_time_idx ON execution_attempts (business_id, started_at);

CREATE TABLE IF NOT EXISTS execution_events (
  id text PRIMARY KEY NOT NULL,
  workflow_id text NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  sequence integer NOT NULL,
  event_type text NOT NULL,
  from_state text DEFAULT '' NOT NULL,
  to_state text NOT NULL,
  actor text DEFAULT 'system' NOT NULL,
  note text DEFAULT '' NOT NULL,
  payload_json text DEFAULT '{}' NOT NULL,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS execution_event_workflow_sequence_idx ON execution_events (workflow_id, sequence);
CREATE INDEX IF NOT EXISTS execution_event_business_time_idx ON execution_events (business_id, created_at);

CREATE TABLE IF NOT EXISTS execution_outbox (
  id text PRIMARY KEY NOT NULL,
  workflow_id text NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  event_type text NOT NULL,
  idempotency_key text NOT NULL,
  payload_json text DEFAULT '{}' NOT NULL,
  status text DEFAULT 'queued' NOT NULL,
  attempt_count integer DEFAULT 0 NOT NULL,
  next_attempt_at text,
  acked_at text,
  last_error text DEFAULT '' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS execution_outbox_idempotency_idx ON execution_outbox (idempotency_key);
CREATE INDEX IF NOT EXISTS execution_outbox_status_time_idx ON execution_outbox (status, updated_at);

CREATE TABLE IF NOT EXISTS workflow_ingress_events (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text,
  source text DEFAULT 'scout' NOT NULL,
  event_type text NOT NULL,
  idempotency_key text NOT NULL,
  payload_json text DEFAULT '{}' NOT NULL,
  received_at text NOT NULL,
  processed_at text,
  status text DEFAULT 'received' NOT NULL,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS workflow_ingress_workspace_idempotency_idx ON workflow_ingress_events (workspace_id, idempotency_key);
CREATE INDEX IF NOT EXISTS workflow_ingress_workspace_time_idx ON workflow_ingress_events (workspace_id, received_at);
