export const standaloneDiscoverySchema = `
CREATE TABLE IF NOT EXISTS research_discovery_runs (
 request_id text NOT NULL, revision integer NOT NULL, status text NOT NULL DEFAULT 'running',
 lease_token text NOT NULL DEFAULT '', lease_until text NOT NULL DEFAULT '', attempts integer NOT NULL DEFAULT 0,
 provider text NOT NULL DEFAULT '', detail text NOT NULL DEFAULT '', updated_at text NOT NULL,
 PRIMARY KEY(request_id,revision)
);
`;
