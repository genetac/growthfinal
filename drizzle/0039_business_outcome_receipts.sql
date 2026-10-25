CREATE TABLE IF NOT EXISTS business_outcome_receipts (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  event_type text NOT NULL,
  status text DEFAULT 'active' NOT NULL,
  quantity integer DEFAULT 1 NOT NULL,
  amount real,
  currency text DEFAULT 'EUR' NOT NULL,
  source_type text NOT NULL,
  source_system text NOT NULL,
  provenance text NOT NULL,
  source_event_id_hash text DEFAULT '' NOT NULL,
  idempotency_hash text NOT NULL,
  journey_hash text DEFAULT '' NOT NULL,
  subject_hash text DEFAULT '' NOT NULL,
  service text DEFAULT '' NOT NULL,
  channel text DEFAULT '' NOT NULL,
  related_action_id text DEFAULT '' NOT NULL,
  related_experiment_id text DEFAULT '' NOT NULL,
  association text DEFAULT 'unattributed' NOT NULL,
  note text DEFAULT '' NOT NULL,
  metadata_json text DEFAULT '{}' NOT NULL,
  receipt_hash text NOT NULL,
  occurred_at text NOT NULL,
  recorded_by text NOT NULL,
  recorded_at text NOT NULL,
  voided_at text,
  voided_by text DEFAULT '' NOT NULL,
  void_reason text DEFAULT '' NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS business_outcome_receipt_hash_idx ON business_outcome_receipts (receipt_hash);
CREATE UNIQUE INDEX IF NOT EXISTS business_outcome_idempotency_idx ON business_outcome_receipts (workspace_id, business_id, idempotency_hash);
CREATE INDEX IF NOT EXISTS business_outcome_business_time_idx ON business_outcome_receipts (business_id, occurred_at);
CREATE INDEX IF NOT EXISTS business_outcome_business_type_time_idx ON business_outcome_receipts (business_id, event_type, occurred_at);
CREATE INDEX IF NOT EXISTS business_outcome_action_time_idx ON business_outcome_receipts (related_action_id, occurred_at);
CREATE INDEX IF NOT EXISTS business_outcome_experiment_time_idx ON business_outcome_receipts (related_experiment_id, occurred_at);

CREATE TABLE IF NOT EXISTS business_outcome_receipt_events (
  id text PRIMARY KEY NOT NULL,
  receipt_id text NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  event text NOT NULL,
  actor text NOT NULL,
  detail text DEFAULT '' NOT NULL,
  payload_json text DEFAULT '{}' NOT NULL,
  created_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS business_outcome_receipt_event_receipt_time_idx ON business_outcome_receipt_events (receipt_id, created_at);
CREATE INDEX IF NOT EXISTS business_outcome_receipt_event_business_time_idx ON business_outcome_receipt_events (business_id, created_at);
