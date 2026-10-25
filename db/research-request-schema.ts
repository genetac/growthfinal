// Kept byte-for-byte equivalent to the additive migration; tested as a contract.
export const researchRequestSchema = `
CREATE TABLE IF NOT EXISTS research_requests (
 id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, query_json text NOT NULL,
 discovery_state text NOT NULL DEFAULT 'not-started', identity_state text NOT NULL DEFAULT 'unconfirmed',
 selected_business_id text NOT NULL DEFAULT '', chosen_business_id text NOT NULL DEFAULT '', revision integer NOT NULL DEFAULT 1,
 confirmed_by text NOT NULL DEFAULT '', confirmed_at text, created_by text NOT NULL,
 created_at text NOT NULL, updated_at text NOT NULL, last_error text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS research_request_workspace_idx ON research_requests(workspace_id, updated_at);
CREATE TABLE IF NOT EXISTS research_candidates (
 request_id text NOT NULL, business_id text NOT NULL, observation_json text NOT NULL,
 decision text NOT NULL DEFAULT 'pending', captured_at text NOT NULL,
 PRIMARY KEY(request_id, business_id)
);
CREATE TABLE IF NOT EXISTS research_jobs (
 id text PRIMARY KEY NOT NULL, request_id text NOT NULL, workspace_id text NOT NULL,
 business_id text NOT NULL, revision integer NOT NULL, status text NOT NULL DEFAULT 'queued',
 stage text NOT NULL DEFAULT 'queued', lease_token text NOT NULL DEFAULT '', lease_until text,
 attempts integer NOT NULL DEFAULT 0, error text NOT NULL DEFAULT '', result_json text NOT NULL DEFAULT '{}',
 created_at text NOT NULL, updated_at text NOT NULL,
 UNIQUE(request_id, revision)
);
CREATE INDEX IF NOT EXISTS research_job_due_idx ON research_jobs(status, lease_until);
CREATE TABLE IF NOT EXISTS research_events (
 id text PRIMARY KEY NOT NULL, request_id text NOT NULL, workspace_id text NOT NULL,
 event_type text NOT NULL, actor text NOT NULL, detail text NOT NULL, created_at text NOT NULL
);
CREATE INDEX IF NOT EXISTS research_event_request_idx ON research_events(request_id, created_at);
CREATE TABLE IF NOT EXISTS research_commit_checks (id text PRIMARY KEY NOT NULL, allowed integer NOT NULL CHECK(allowed=1));
`;
