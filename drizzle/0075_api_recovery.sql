-- Additive recovery receipts. Never delete a processing key to retry an
-- unknown effect; retention expiry does not establish permission to replay.
ALTER TABLE public_api_idempotency_records ADD COLUMN lease_token text NOT NULL DEFAULT '';
ALTER TABLE public_api_idempotency_records ADD COLUMN lease_expires_at text;
CREATE INDEX public_api_idempotency_workspace_state_idx ON public_api_idempotency_records(workspace_id,state,updated_at);
CREATE TABLE public_api_receipt_outbox (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  record_id text NOT NULL,
  audit_json text NOT NULL,
  event_json text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0 CONSTRAINT public_api_receipt_attempts_nonnegative CHECK(attempts >= 0),
  next_attempt_at text NOT NULL,
  last_error text NOT NULL DEFAULT '',
  lease_token text NOT NULL DEFAULT '',
  lease_expires_at text,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX public_api_receipt_record_idx ON public_api_receipt_outbox(record_id);
CREATE INDEX public_api_receipt_due_idx ON public_api_receipt_outbox(state,next_attempt_at);
CREATE INDEX public_api_receipt_workspace_idx ON public_api_receipt_outbox(workspace_id,updated_at);
