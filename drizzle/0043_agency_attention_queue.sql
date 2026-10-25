CREATE TABLE IF NOT EXISTS agency_attention_states (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  attention_key text NOT NULL,
  state text NOT NULL DEFAULT 'active',
  snoozed_until text,
  note text NOT NULL DEFAULT '',
  updated_by text NOT NULL DEFAULT '',
  created_at text NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS agency_attention_workspace_key_idx ON agency_attention_states (workspace_id, attention_key);
CREATE INDEX IF NOT EXISTS agency_attention_workspace_state_time_idx ON agency_attention_states (workspace_id, state, updated_at);
CREATE INDEX IF NOT EXISTS agency_attention_workspace_snooze_idx ON agency_attention_states (workspace_id, snoozed_until);
