CREATE TABLE `workspace_branding` (
	`workspace_id` text PRIMARY KEY NOT NULL,
	`brand_name` text DEFAULT 'Growth OS Studio' NOT NULL,
	`accent_color` text DEFAULT '#D47751' NOT NULL,
	`logo_url` text DEFAULT '' NOT NULL,
	`updated_at` text NOT NULL
);
