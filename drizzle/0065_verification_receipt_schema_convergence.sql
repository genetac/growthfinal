-- Post-CSI15 convergence patch: keep legacy RC34 verification receipts
-- physically separate from the canonical execution verification_receipts table.
-- This migration is intentionally idempotent and safe for databases where
-- migration 0053 was never applied successfully. The commercial baseline was
-- not live-D1-certified before this correction, so no automatic destructive
-- copy from an ambiguous legacy verification_receipts shape is attempted.

CREATE TABLE IF NOT EXISTS rc34_verification_receipts (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text NOT NULL,
  baseline_run_id text NOT NULL,
  verify_run_id text NOT NULL,
  receipt_json text DEFAULT '{}' NOT NULL,
  receipt_hash text NOT NULL,
  created_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS rc34_verification_idx
  ON rc34_verification_receipts (business_id, verify_run_id);
