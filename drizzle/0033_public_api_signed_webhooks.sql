CREATE TABLE IF NOT EXISTS public_api_credentials (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  name text NOT NULL,
  mode text DEFAULT 'live' NOT NULL,
  secret_hash text NOT NULL,
  secret_fingerprint text NOT NULL,
  token_prefix text NOT NULL,
  token_last_four text NOT NULL,
  scopes_json text DEFAULT '[]' NOT NULL,
  business_scope_json text DEFAULT '["*"]' NOT NULL,
  status text DEFAULT 'active' NOT NULL,
  rate_limit_per_minute integer DEFAULT 120 NOT NULL,
  monthly_request_quota integer DEFAULT 10000 NOT NULL,
  monthly_cost_quota_units integer DEFAULT 25000 NOT NULL,
  predecessor_credential_id text DEFAULT '' NOT NULL,
  successor_credential_id text DEFAULT '' NOT NULL,
  expires_at text,
  last_used_at text,
  rotated_at text,
  revoked_at text,
  created_by text NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS public_api_credential_secret_hash_idx ON public_api_credentials (secret_hash);
CREATE INDEX IF NOT EXISTS public_api_credential_workspace_status_idx ON public_api_credentials (workspace_id, status, updated_at);

CREATE TABLE IF NOT EXISTS public_api_nonces (
  id text PRIMARY KEY NOT NULL,
  credential_id text NOT NULL,
  nonce_hash text NOT NULL,
  request_timestamp text NOT NULL,
  expires_at text NOT NULL,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS public_api_nonce_credential_hash_idx ON public_api_nonces (credential_id, nonce_hash);
CREATE INDEX IF NOT EXISTS public_api_nonce_expiry_idx ON public_api_nonces (expires_at);

CREATE TABLE IF NOT EXISTS public_api_idempotency_records (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  credential_id text NOT NULL,
  idempotency_key text NOT NULL,
  method text NOT NULL,
  path text NOT NULL,
  request_hash text NOT NULL,
  state text DEFAULT 'processing' NOT NULL,
  response_status integer,
  response_headers_json text DEFAULT '{}' NOT NULL,
  response_body text DEFAULT '' NOT NULL,
  error_code text DEFAULT '' NOT NULL,
  expires_at text NOT NULL,
  completed_at text,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS public_api_idempotency_credential_key_idx ON public_api_idempotency_records (credential_id, idempotency_key);
CREATE INDEX IF NOT EXISTS public_api_idempotency_expiry_idx ON public_api_idempotency_records (expires_at);

CREATE TABLE IF NOT EXISTS public_api_rate_windows (
  id text PRIMARY KEY NOT NULL,
  credential_id text NOT NULL,
  window_start text NOT NULL,
  request_count integer DEFAULT 0 NOT NULL,
  cost_units integer DEFAULT 0 NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS public_api_rate_credential_window_idx ON public_api_rate_windows (credential_id, window_start);

CREATE TABLE IF NOT EXISTS public_api_usage_monthly (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  credential_id text NOT NULL,
  period_start text NOT NULL,
  request_count integer DEFAULT 0 NOT NULL,
  cost_units integer DEFAULT 0 NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS public_api_usage_credential_period_idx ON public_api_usage_monthly (credential_id, period_start);
CREATE INDEX IF NOT EXISTS public_api_usage_workspace_period_idx ON public_api_usage_monthly (workspace_id, period_start);

CREATE TABLE IF NOT EXISTS public_api_audit_events (
  id text PRIMARY KEY NOT NULL,
  request_id text NOT NULL,
  workspace_id text NOT NULL,
  credential_id text NOT NULL,
  business_id text,
  actor text NOT NULL,
  method text NOT NULL,
  path text NOT NULL,
  required_scope text NOT NULL,
  outcome text NOT NULL,
  status_code integer NOT NULL,
  idempotency_key text DEFAULT '' NOT NULL,
  request_hash text DEFAULT '' NOT NULL,
  ip_hash text DEFAULT '' NOT NULL,
  user_agent text DEFAULT '' NOT NULL,
  detail text DEFAULT '' NOT NULL,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS public_api_audit_request_idx ON public_api_audit_events (request_id);
CREATE INDEX IF NOT EXISTS public_api_audit_workspace_time_idx ON public_api_audit_events (workspace_id, created_at);
CREATE INDEX IF NOT EXISTS public_api_audit_credential_time_idx ON public_api_audit_events (credential_id, created_at);

CREATE TABLE IF NOT EXISTS webhook_subscriptions (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  name text NOT NULL,
  endpoint_url text NOT NULL,
  event_types_json text DEFAULT '[]' NOT NULL,
  status text DEFAULT 'active' NOT NULL,
  signing_version text DEFAULT 'v1' NOT NULL,
  secret_encrypted text NOT NULL,
  secret_fingerprint text NOT NULL,
  consecutive_failures integer DEFAULT 0 NOT NULL,
  last_delivery_at text,
  last_delivery_status text DEFAULT 'never' NOT NULL,
  created_by text NOT NULL,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS webhook_subscription_workspace_status_idx ON webhook_subscriptions (workspace_id, status, updated_at);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id text PRIMARY KEY NOT NULL,
  workspace_id text NOT NULL,
  business_id text,
  subscription_id text NOT NULL,
  event_id text NOT NULL,
  event_type text NOT NULL,
  payload_json text NOT NULL,
  payload_hash text NOT NULL,
  status text DEFAULT 'queued' NOT NULL,
  attempt_count integer DEFAULT 0 NOT NULL,
  next_attempt_at text,
  lease_token text DEFAULT '' NOT NULL,
  lease_expires_at text,
  last_http_status integer,
  last_error text DEFAULT '' NOT NULL,
  delivered_at text,
  dead_lettered_at text,
  created_at text NOT NULL,
  updated_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS webhook_delivery_subscription_event_idx ON webhook_deliveries (subscription_id, event_id);
CREATE INDEX IF NOT EXISTS webhook_delivery_due_idx ON webhook_deliveries (status, next_attempt_at);
CREATE INDEX IF NOT EXISTS webhook_delivery_lease_idx ON webhook_deliveries (status, lease_expires_at);
CREATE INDEX IF NOT EXISTS webhook_delivery_workspace_time_idx ON webhook_deliveries (workspace_id, created_at);

CREATE TABLE IF NOT EXISTS webhook_delivery_attempts (
  id text PRIMARY KEY NOT NULL,
  delivery_id text NOT NULL,
  subscription_id text NOT NULL,
  attempt_number integer NOT NULL,
  status text NOT NULL,
  http_status integer,
  duration_ms integer DEFAULT 0 NOT NULL,
  error text DEFAULT '' NOT NULL,
  attempted_at text NOT NULL,
  created_at text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS webhook_attempt_delivery_number_idx ON webhook_delivery_attempts (delivery_id, attempt_number);
CREATE INDEX IF NOT EXISTS webhook_attempt_subscription_time_idx ON webhook_delivery_attempts (subscription_id, attempted_at);
