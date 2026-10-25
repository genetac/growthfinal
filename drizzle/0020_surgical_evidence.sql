CREATE TABLE `evidence_claims` (
  `id` text PRIMARY KEY NOT NULL,
  `workspace_id` text NOT NULL,
  `business_id` text NOT NULL,
  `scan_id` text DEFAULT '' NOT NULL,
  `field` text NOT NULL,
  `value_json` text NOT NULL,
  `value_text` text DEFAULT '' NOT NULL,
  `provenance` text NOT NULL,
  `quality_state` text NOT NULL,
  `provider` text NOT NULL,
  `source_url` text DEFAULT '' NOT NULL,
  `observed_at` text NOT NULL,
  `confidence` real NOT NULL,
  `confidence_components_json` text DEFAULT '{}' NOT NULL,
  `evidence_ids_json` text DEFAULT '[]' NOT NULL,
  `scope_json` text DEFAULT '{}' NOT NULL,
  `payload_hash` text NOT NULL,
  `note` text DEFAULT '' NOT NULL,
  `superseded_by` text DEFAULT '' NOT NULL,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
CREATE INDEX `evidence_claim_business_field_time_idx` ON `evidence_claims` (`business_id`,`field`,`observed_at`);
CREATE INDEX `evidence_claim_scan_idx` ON `evidence_claims` (`scan_id`);
CREATE INDEX `evidence_claim_provider_idx` ON `evidence_claims` (`provider`,`observed_at`);
CREATE UNIQUE INDEX `evidence_claim_scan_payload_idx` ON `evidence_claims` (`scan_id`,`field`,`provider`,`payload_hash`);

CREATE TABLE `business_digital_twins` (
  `id` text PRIMARY KEY NOT NULL,
  `workspace_id` text NOT NULL,
  `business_id` text NOT NULL,
  `schema_version` integer DEFAULT 1 NOT NULL,
  `identity_json` text DEFAULT '{}' NOT NULL,
  `snapshot_json` text DEFAULT '{}' NOT NULL,
  `evidence_claim_ids_json` text DEFAULT '[]' NOT NULL,
  `resolution_json` text DEFAULT '{}' NOT NULL,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
CREATE UNIQUE INDEX `business_digital_twin_business_idx` ON `business_digital_twins` (`business_id`);
CREATE INDEX `business_digital_twin_workspace_idx` ON `business_digital_twins` (`workspace_id`,`updated_at`);
