CREATE TABLE `business_economics_profiles` (
  `id` text PRIMARY KEY NOT NULL,
  `workspace_id` text NOT NULL,
  `business_id` text NOT NULL,
  `schema_version` integer DEFAULT 1 NOT NULL,
  `currency` text DEFAULT 'EUR' NOT NULL,
  `profile_json` text DEFAULT '{}' NOT NULL,
  `provenance` text DEFAULT 'owner-reported' NOT NULL,
  `source` text DEFAULT 'business-owner-input' NOT NULL,
  `updated_by` text DEFAULT '' NOT NULL,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `business_economics_profile_business_idx` ON `business_economics_profiles` (`business_id`);
--> statement-breakpoint
CREATE INDEX `business_economics_profile_workspace_idx` ON `business_economics_profiles` (`workspace_id`,`updated_at`);
