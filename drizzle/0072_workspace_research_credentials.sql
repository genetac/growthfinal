CREATE TABLE workspace_integration_credentials (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  secret_encrypted TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'saved',
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX workspace_integration_credential_provider_idx ON workspace_integration_credentials(workspace_id,provider_id);
