CREATE TABLE IF NOT EXISTS program_verification_receipts (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  program_id text NOT NULL,
  commitment_id text NOT NULL,
  compilation_id text NOT NULL,
  opportunity_id text NOT NULL,
  compiler_run_id text NOT NULL,
  workflow_id text NOT NULL,
  execution_attempt_id text DEFAULT '' NOT NULL,
  action_id text NOT NULL,
  action_type text NOT NULL,
  action_contract_hash text NOT NULL,
  binding_hash text NOT NULL,
  verification_receipt_id text NOT NULL,
  verification_attempt_id text NOT NULL,
  verification_observation_hash text NOT NULL,
  verified_units integer DEFAULT 1 NOT NULL,
  evidence_claim_ids_json text DEFAULT '[]' NOT NULL,
  measurement_snapshot_json text DEFAULT '{}' NOT NULL,
  receipt_hash text NOT NULL,
  verified_by text NOT NULL,
  verified_at text NOT NULL,
  boundary text DEFAULT '' NOT NULL,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS program_verification_receipt_action_idx
  ON program_verification_receipts (program_id, commitment_id, action_id);
CREATE UNIQUE INDEX IF NOT EXISTS program_verification_receipt_hash_idx
  ON program_verification_receipts (receipt_hash);
CREATE INDEX IF NOT EXISTS program_verification_receipt_commitment_time_idx
  ON program_verification_receipts (commitment_id, verified_at);
CREATE INDEX IF NOT EXISTS program_verification_receipt_source_idx
  ON program_verification_receipts (verification_receipt_id, verified_at);
