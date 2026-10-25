ALTER TABLE execution_workflows ADD COLUMN action_snapshot_json text DEFAULT '{}' NOT NULL;

CREATE TABLE IF NOT EXISTS verification_receipts (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  workflow_id text NOT NULL,
  execution_attempt_id text DEFAULT '' NOT NULL,
  action_id text NOT NULL,
  action_contract_hash text NOT NULL,
  authorization_snapshot_hash text NOT NULL,
  connector_id text NOT NULL,
  verifier_type text NOT NULL,
  status text DEFAULT 'pending' NOT NULL,
  precondition_json text DEFAULT '{}' NOT NULL,
  expected_postcondition_json text DEFAULT '{}' NOT NULL,
  observed_postcondition_json text DEFAULT '{}' NOT NULL,
  measurement_json text DEFAULT '{}' NOT NULL,
  checks_json text DEFAULT '[]' NOT NULL,
  evidence_claim_ids_json text DEFAULT '[]' NOT NULL,
  attempt_count integer DEFAULT 0 NOT NULL,
  last_error text DEFAULT '' NOT NULL,
  note text DEFAULT '' NOT NULL,
  checked_at text,
  created_by text DEFAULT '' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS verification_receipt_workflow_idx ON verification_receipts (workflow_id);
CREATE INDEX IF NOT EXISTS verification_receipt_business_time_idx ON verification_receipts (business_id, updated_at);
CREATE INDEX IF NOT EXISTS verification_receipt_action_time_idx ON verification_receipts (action_id, updated_at);

CREATE TABLE IF NOT EXISTS verification_attempts (
  id text PRIMARY KEY NOT NULL,
  receipt_id text NOT NULL,
  workflow_id text NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  attempt_number integer NOT NULL,
  verifier_type text NOT NULL,
  status text NOT NULL,
  observation_hash text DEFAULT '' NOT NULL,
  checks_json text DEFAULT '[]' NOT NULL,
  observation_json text DEFAULT '{}' NOT NULL,
  evidence_claim_ids_json text DEFAULT '[]' NOT NULL,
  error text DEFAULT '' NOT NULL,
  started_at text NOT NULL,
  completed_at text NOT NULL,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS verification_attempt_receipt_number_idx ON verification_attempts (receipt_id, attempt_number);
CREATE INDEX IF NOT EXISTS verification_attempt_business_time_idx ON verification_attempts (business_id, completed_at);
