CREATE TABLE IF NOT EXISTS workspace_operator_state (
  workspace_id text PRIMARY KEY NOT NULL,
  active_business_id text NOT NULL DEFAULT '',
  last_mobile_tab text NOT NULL DEFAULT 'today',
  updated_by text NOT NULL DEFAULT '',
  updated_at text NOT NULL
);
