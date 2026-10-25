-- Convergence-2: canonical sales campaign/contact/attempt/suppression model.
-- Preparation and tracking only; external send/call execution remains separately approval-gated.

CREATE TABLE IF NOT EXISTS sales_campaigns (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  objective TEXT NOT NULL DEFAULT '',
  segment_key TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft',
  created_by TEXT NOT NULL DEFAULT 'operator',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sales_campaign_workspace_status_idx
  ON sales_campaigns (workspace_id, status, updated_at);

CREATE TABLE IF NOT EXISTS sales_contacts (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  prospect_id TEXT,
  name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  provenance_json TEXT NOT NULL DEFAULT '[]',
  verified_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sales_contact_workspace_business_idx
  ON sales_contacts (workspace_id, business_id, updated_at);
CREATE INDEX IF NOT EXISTS sales_contact_email_idx
  ON sales_contacts (workspace_id, email);
CREATE INDEX IF NOT EXISTS sales_contact_phone_idx
  ON sales_contacts (workspace_id, phone);

CREATE TABLE IF NOT EXISTS sales_campaign_targets (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL,
  campaign_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  prospect_id TEXT,
  contact_id TEXT,
  status TEXT NOT NULL DEFAULT 'queued',
  priority_score REAL,
  artifact_revision_id TEXT,
  next_action TEXT NOT NULL DEFAULT '',
  last_attempt_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS sales_campaign_target_unique_idx
  ON sales_campaign_targets (campaign_id, business_id, contact_id);
CREATE INDEX IF NOT EXISTS sales_campaign_target_workspace_status_idx
  ON sales_campaign_targets (workspace_id, status, updated_at);

CREATE TABLE IF NOT EXISTS sales_contact_attempts (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL,
  campaign_id TEXT,
  target_id TEXT,
  business_id TEXT NOT NULL,
  contact_id TEXT,
  channel TEXT NOT NULL,
  artifact_revision_id TEXT,
  status TEXT NOT NULL DEFAULT 'prepared',
  outcome TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS sales_contact_attempt_idempotency_idx
  ON sales_contact_attempts (workspace_id, idempotency_key);
CREATE INDEX IF NOT EXISTS sales_contact_attempt_business_time_idx
  ON sales_contact_attempts (business_id, occurred_at);
CREATE INDEX IF NOT EXISTS sales_contact_attempt_target_time_idx
  ON sales_contact_attempts (target_id, occurred_at);

CREATE TABLE IF NOT EXISTS sales_suppressions (
  id TEXT PRIMARY KEY NOT NULL,
  suppression_key TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  business_id TEXT,
  contact_id TEXT,
  channel TEXT NOT NULL DEFAULT 'all',
  source TEXT NOT NULL DEFAULT 'operator',
  campaign_id TEXT,
  reason TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL DEFAULT 'contact',
  contacted_at TEXT,
  opt_out_at TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS sales_suppression_key_idx
  ON sales_suppressions (suppression_key);
CREATE INDEX IF NOT EXISTS sales_suppression_workspace_business_idx
  ON sales_suppressions (workspace_id, business_id, active);
CREATE INDEX IF NOT EXISTS sales_suppression_contact_idx
  ON sales_suppressions (contact_id, active);
