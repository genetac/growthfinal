-- Additive location identity/provenance repair. Existing records keep their IDs.
ALTER TABLE businesses ADD COLUMN discovery_json text NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE businesses ADD COLUMN identity_key text NOT NULL DEFAULT '';
--> statement-breakpoint
DROP INDEX IF EXISTS business_workspace_name_idx;
--> statement-breakpoint
CREATE INDEX business_workspace_name_idx ON businesses (workspace_id, name, city);
--> statement-breakpoint
CREATE UNIQUE INDEX business_workspace_identity_idx ON businesses (workspace_id, identity_key) WHERE identity_key != '';
