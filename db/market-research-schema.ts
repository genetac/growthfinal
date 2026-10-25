export const marketResearchSchema = `
CREATE TABLE IF NOT EXISTS research_market_links (
 request_id text NOT NULL, business_id text NOT NULL, revision integer NOT NULL,
 child_request_id text NOT NULL UNIQUE, created_at text NOT NULL,
 PRIMARY KEY(request_id,business_id,revision)
);
`;
