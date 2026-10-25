-- Migration 0062 — CSI-07 outreach artifact lineage
-- Cloudflare D1 / SQLite. Additive only.
-- Links an outreach_drafts snapshot to the exact immutable Content Intelligence artifact revision
-- that produced its subject/body. Approval/send state remains owned by the existing outreach lifecycle.

ALTER TABLE outreach_drafts ADD COLUMN content_artifact_id TEXT;
CREATE INDEX IF NOT EXISTS outreach_content_artifact_idx
  ON outreach_drafts (workspace_id, business_id, content_artifact_id);
