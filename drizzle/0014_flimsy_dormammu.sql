CREATE TABLE `business_profile_reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_id` text NOT NULL,
	`provider_review_name` text NOT NULL,
	`review_id` text NOT NULL,
	`reviewer_display_name` text DEFAULT 'Anonymous reviewer' NOT NULL,
	`reviewer_profile_photo_url` text DEFAULT '' NOT NULL,
	`reviewer_is_anonymous` integer DEFAULT false NOT NULL,
	`star_rating` integer DEFAULT 0 NOT NULL,
	`comment` text DEFAULT '' NOT NULL,
	`review_create_time` text NOT NULL,
	`review_update_time` text NOT NULL,
	`existing_reply_comment` text DEFAULT '' NOT NULL,
	`existing_reply_update_time` text,
	`existing_reply_state` text DEFAULT '' NOT NULL,
	`existing_reply_policy_violation` text DEFAULT '' NOT NULL,
	`review_reply_url` text DEFAULT '' NOT NULL,
	`source` text DEFAULT 'Google Business Profile API' NOT NULL,
	`evidence_hash` text NOT NULL,
	`observed_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`draft_comment` text DEFAULT '' NOT NULL,
	`draft_status` text DEFAULT 'not_prepared' NOT NULL,
	`draft_payload_hash` text DEFAULT '' NOT NULL,
	`source_review_hash` text DEFAULT '' NOT NULL,
	`approved_by` text DEFAULT '' NOT NULL,
	`approved_at` text,
	`published_at` text,
	`response_json` text DEFAULT '{}' NOT NULL,
	`error` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `business_profile_review_business_time_idx` ON `business_profile_reviews` (`business_id`,`review_update_time`);--> statement-breakpoint
CREATE INDEX `business_profile_review_expiry_idx` ON `business_profile_reviews` (`expires_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `business_profile_review_workspace_name_idx` ON `business_profile_reviews` (`workspace_id`,`provider_review_name`);