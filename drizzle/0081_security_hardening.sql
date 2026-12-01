-- Security hardening (phase 2).
-- 1. Rate-limit counters for unauthenticated writes. Keys are hashes of bucket, client address and hour; raw
--    addresses are never stored. Rows expire after two hours and are purged by the scheduled task.
CREATE TABLE IF NOT EXISTS `public_rate_limits` (
	`bucket_key` text NOT NULL,
	`window_start` text NOT NULL,
	`hits` integer NOT NULL DEFAULT 0,
	`expires_at` text NOT NULL,
	PRIMARY KEY (`bucket_key`,`window_start`)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `public_rate_limit_expiry_idx` ON `public_rate_limits` (`expires_at`);
--> statement-breakpoint
-- 2. Tamper-evident activity log. Each seal hashes a batch of activity events and links to the previous seal's
--    hash, so changing, removing or inserting a sealed event breaks verification. `activity_event_chain` records
--    which seal covers each event.
CREATE TABLE IF NOT EXISTS `activity_event_seals` (
	`seq` integer PRIMARY KEY NOT NULL,
	`event_count` integer NOT NULL,
	`first_created_at` text NOT NULL,
	`last_created_at` text NOT NULL,
	`events_hash` text NOT NULL,
	`previous_hash` text NOT NULL,
	`seal_hash` text NOT NULL,
	`sealed_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `activity_event_chain` (
	`event_id` text PRIMARY KEY NOT NULL,
	`seal_seq` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `activity_event_chain_seal_idx` ON `activity_event_chain` (`seal_seq`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `activity_event_created_idx` ON `activity_events` (`created_at`,`id`);
--> statement-breakpoint
-- Activity events can never be edited. A sealed event can never be deleted; an unsealed one can (demo cleanup).
DROP TRIGGER IF EXISTS activity_events_no_update;
--> statement-breakpoint
CREATE TRIGGER activity_events_no_update BEFORE UPDATE ON activity_events
FOR EACH ROW BEGIN
  SELECT RAISE(ABORT, 'activity_events is append-only');
END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS activity_events_sealed_no_delete;
--> statement-breakpoint
CREATE TRIGGER activity_events_sealed_no_delete BEFORE DELETE ON activity_events
FOR EACH ROW WHEN EXISTS (SELECT 1 FROM activity_event_chain WHERE event_id = OLD.id) BEGIN
  SELECT RAISE(ABORT, 'sealed activity events cannot be deleted');
END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS activity_event_seals_no_update;
--> statement-breakpoint
CREATE TRIGGER activity_event_seals_no_update BEFORE UPDATE ON activity_event_seals
FOR EACH ROW BEGIN
  SELECT RAISE(ABORT, 'activity_event_seals is append-only');
END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS activity_event_seals_no_delete;
--> statement-breakpoint
CREATE TRIGGER activity_event_seals_no_delete BEFORE DELETE ON activity_event_seals
FOR EACH ROW BEGIN
  SELECT RAISE(ABORT, 'activity_event_seals is append-only');
END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS activity_event_chain_no_update;
--> statement-breakpoint
CREATE TRIGGER activity_event_chain_no_update BEFORE UPDATE ON activity_event_chain
FOR EACH ROW BEGIN
  SELECT RAISE(ABORT, 'activity_event_chain is append-only');
END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS activity_event_chain_no_delete;
--> statement-breakpoint
CREATE TRIGGER activity_event_chain_no_delete BEFORE DELETE ON activity_event_chain
FOR EACH ROW BEGIN
  SELECT RAISE(ABORT, 'activity_event_chain is append-only');
END;
