-- 0084: Voice desk, shadow mode (10 December 2026).
-- A call recording or a typed call becomes a case for staff: the transcript, the fields read from it with the
-- words each came from, and checks against the business profile. Nothing is said or booked automatically.
-- Recordings are never stored: a case keeps only the audio's SHA-256, size and type. Staff reviews are
-- append-only; the latest review of each field counts towards the accuracy gate.
CREATE TABLE IF NOT EXISTS `voice_desk_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`name` text NOT NULL,
	`vertical` text NOT NULL,
	`timezone` text DEFAULT 'Europe/Vilnius' NOT NULL,
	`hours_json` text DEFAULT '{}' NOT NULL,
	`max_party` integer DEFAULT 0 NOT NULL,
	`vocabulary_json` text DEFAULT '[]' NOT NULL,
	`updated_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CHECK (`vertical` IN ('restaurant', 'beauty', 'trades', 'automotive', 'professional', 'other')),
	CHECK (`max_party` >= 0 AND `max_party` <= 500)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `voice_desk_profile_workspace_idx` ON `voice_desk_profiles` (`workspace_id`,`updated_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `voice_desk_cases` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`profile_id` text NOT NULL,
	`source` text NOT NULL,
	`language` text DEFAULT '' NOT NULL,
	`transcript` text NOT NULL,
	`transcript_sha256` text NOT NULL,
	`audio_sha256` text DEFAULT '' NOT NULL,
	`audio_bytes` integer DEFAULT 0 NOT NULL,
	`audio_type` text DEFAULT '' NOT NULL,
	`stt_route_id` text DEFAULT '' NOT NULL,
	`stt_provider` text DEFAULT '' NOT NULL,
	`stt_model` text DEFAULT '' NOT NULL,
	`reading_json` text NOT NULL,
	`ai_state` text DEFAULT 'not-requested' NOT NULL,
	`ai_json` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`status_note` text DEFAULT '' NOT NULL,
	`called_back_at` text,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CHECK (`source` IN ('recording', 'upload', 'typed')),
	CHECK (`ai_state` IN ('not-requested', 'used', 'unavailable', 'failed')),
	CHECK (`status` IN ('new', 'called-back', 'closed'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `voice_desk_case_workspace_idx` ON `voice_desk_cases` (`workspace_id`,`created_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `voice_desk_case_status_idx` ON `voice_desk_cases` (`workspace_id`,`status`,`created_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `voice_desk_reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`case_id` text NOT NULL,
	`field` text NOT NULL,
	`extracted` text DEFAULT '' NOT NULL,
	`verdict` text NOT NULL,
	`corrected` text DEFAULT '' NOT NULL,
	`critical` integer DEFAULT 1 NOT NULL,
	`reviewed_by` text NOT NULL,
	`created_at` text NOT NULL,
	CHECK (`verdict` IN ('correct', 'wrong', 'missed'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `voice_desk_review_case_idx` ON `voice_desk_reviews` (`workspace_id`,`case_id`,`created_at`);
--> statement-breakpoint
-- Database guard: a review is never edited; a later review of the same field supersedes it.
CREATE TRIGGER IF NOT EXISTS voice_desk_reviews_no_update BEFORE UPDATE ON voice_desk_reviews
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'voice desk reviews are append-only');
END;
