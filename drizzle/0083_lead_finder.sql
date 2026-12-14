-- 0083: Lead finder (10 December 2026).
-- Bulk business finding from OpenStreetMap (ODbL) and from lists the owner supplies (decision U-10). Every lead
-- keeps its source, licence and observation time. Runs and website checks are append-only receipts, and a lead
-- handed to the discovery approval queue stays linked to that business.
CREATE TABLE IF NOT EXISTS `lead_finder_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`source` text NOT NULL,
	`type_id` text DEFAULT '' NOT NULL,
	`query_json` text DEFAULT '{}' NOT NULL,
	`query_text` text DEFAULT '' NOT NULL,
	`endpoint` text DEFAULT '' NOT NULL,
	`status` text NOT NULL,
	`detail` text DEFAULT '' NOT NULL,
	`result_count` integer DEFAULT 0 NOT NULL,
	`new_count` integer DEFAULT 0 NOT NULL,
	`truncated` integer DEFAULT 0 NOT NULL,
	`response_sha256` text DEFAULT '' NOT NULL,
	`source_timestamp` text DEFAULT '' NOT NULL,
	`license` text DEFAULT '' NOT NULL,
	`attribution` text DEFAULT '' NOT NULL,
	`requested_by` text NOT NULL,
	`created_at` text NOT NULL,
	`finished_at` text NOT NULL,
	CHECK (`source` IN ('openstreetmap', 'owner-list')),
	CHECK (`status` IN ('succeeded', 'failed'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `lead_finder_run_workspace_idx` ON `lead_finder_runs` (`workspace_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `lead_finder_leads` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`source` text NOT NULL,
	`source_key` text NOT NULL,
	`first_run_id` text NOT NULL,
	`last_run_id` text NOT NULL,
	`type_id` text DEFAULT '' NOT NULL,
	`name` text NOT NULL,
	`category` text DEFAULT '' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`city` text DEFAULT '' NOT NULL,
	`postcode` text DEFAULT '' NOT NULL,
	`country` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`website` text DEFAULT '' NOT NULL,
	`links_json` text DEFAULT '[]' NOT NULL,
	`opening_hours` text DEFAULT '' NOT NULL,
	`lat` real,
	`lon` real,
	`source_url` text DEFAULT '' NOT NULL,
	`license` text DEFAULT '' NOT NULL,
	`attribution` text DEFAULT '' NOT NULL,
	`observed_at` text NOT NULL,
	`tags_json` text DEFAULT '{}' NOT NULL,
	`search_text` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`business_id` text,
	`duplicate_business_id` text,
	`duplicate_reason` text DEFAULT '' NOT NULL,
	`site_state` text DEFAULT 'not-checked' NOT NULL,
	`site_json` text DEFAULT '{}' NOT NULL,
	`site_checked_at` text,
	`decided_by` text DEFAULT '' NOT NULL,
	`decided_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CHECK (`source` IN ('openstreetmap', 'owner-list')),
	CHECK (`status` IN ('new', 'shortlisted', 'rejected', 'promoted')),
	CHECK (`status` <> 'promoted' OR `business_id` IS NOT NULL),
	CHECK (`site_state` IN ('not-checked', 'observed-working', 'observed-error', 'observed-unreachable', 'robots-disallowed', 'no-website', 'skipped'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `lead_finder_lead_source_idx` ON `lead_finder_leads` (`workspace_id`,`source_key`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `lead_finder_lead_status_idx` ON `lead_finder_leads` (`workspace_id`,`status`,`updated_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `lead_finder_lead_run_idx` ON `lead_finder_leads` (`workspace_id`,`last_run_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `lead_finder_site_checks` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`requested_url` text NOT NULL,
	`final_url` text DEFAULT '' NOT NULL,
	`robots_status` integer,
	`robots_rule` text DEFAULT '' NOT NULL,
	`page_status` integer,
	`state` text NOT NULL,
	`detail` text DEFAULT '' NOT NULL,
	`facts_json` text DEFAULT '{}' NOT NULL,
	`content_sha256` text DEFAULT '' NOT NULL,
	`checked_by` text NOT NULL,
	`checked_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `lead_finder_site_check_time_idx` ON `lead_finder_site_checks` (`workspace_id`,`checked_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `lead_finder_site_check_lead_idx` ON `lead_finder_site_checks` (`workspace_id`,`lead_id`,`checked_at`);
--> statement-breakpoint
-- Database guards: runs and website checks are receipts and never change; a promoted lead keeps its business link.
CREATE TRIGGER IF NOT EXISTS lead_finder_runs_no_update BEFORE UPDATE ON lead_finder_runs
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'lead finder runs are append-only');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS lead_finder_site_checks_no_update BEFORE UPDATE ON lead_finder_site_checks
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'lead finder website checks are append-only');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS lead_finder_promoted_final BEFORE UPDATE ON lead_finder_leads
FOR EACH ROW WHEN OLD.status = 'promoted'
  AND (NEW.status IS NOT OLD.status OR NEW.business_id IS NOT OLD.business_id OR NEW.workspace_id IS NOT OLD.workspace_id OR NEW.source_key IS NOT OLD.source_key)
BEGIN
  SELECT RAISE(ABORT, 'a promoted lead stays linked to its business');
END;
