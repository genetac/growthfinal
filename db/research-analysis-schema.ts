export const researchAnalysisSchema = `
CREATE TABLE IF NOT EXISTS research_analysis_runs (
 id text PRIMARY KEY NOT NULL, workspace_id text NOT NULL, business_id text NOT NULL,
 operation text NOT NULL, evidence_hash text NOT NULL, compiler_run_id text NOT NULL,
 status text NOT NULL, lease_token text NOT NULL DEFAULT '', lease_until text NOT NULL DEFAULT '',
 last_error text NOT NULL DEFAULT '', updated_at text NOT NULL
);
`;
