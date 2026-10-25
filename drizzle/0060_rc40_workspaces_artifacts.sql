-- Migration 0060 — RC40 Workspaces, Artifacts, and runtime hardening
-- Persists the RC40 entity model per the growth store adapter contract and
-- completes the RC36 -> RC40 release line schema. Idempotent and additive only.

-- D1 migration runner owns the transaction.

-- ---------------------------------------------------------------------------
-- Workspaces: the tenant boundary (§6, §50)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc40_workspaces (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  business_ids  JSONB NOT NULL DEFAULT '[]',
  created_at    TIMESTAMPTZ NOT NULL,
  settings      JSONB NOT NULL DEFAULT '{}'
);

-- ---------------------------------------------------------------------------
-- Artifacts (§47): /business/{businessId}/{category}/... logical organization
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc40_artifacts (
  id           TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  business_id  TEXT NOT NULL,
  path         TEXT NOT NULL,          -- /business/{id}/{category}/{name}
  category     TEXT NOT NULL,           -- snapshots|evidence|research|competitors|opportunities|plans|experiments|reports|implementation|verification
  content_type TEXT NOT NULL DEFAULT 'application/json',
  content      JSONB,                  -- may be null for metadata-only entries
  created_at   TIMESTAMPTZ NOT NULL,
  created_by   JSONB NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS rc40_artifacts_path_idx ON rc40_artifacts (path);
CREATE INDEX IF NOT EXISTS rc40_artifacts_business_idx ON rc40_artifacts (business_id, category);

-- ---------------------------------------------------------------------------
-- Views used by the certification checks (§74): provenance joins that make the
-- closed loop auditable from SQL without application code.
-- ---------------------------------------------------------------------------
DROP VIEW IF EXISTS rc40_twin_field_provenance;
CREATE VIEW rc40_twin_field_provenance AS
SELECT
  t.business_id,
  field.key                      AS field_key,
  CASE json_type(field.value, '$.value') WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE CAST(json_extract(field.value, '$.value') AS TEXT) END        AS value,
  CASE json_type(field.value, '$.confidence') WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE CAST(json_extract(field.value, '$.confidence') AS TEXT) END   AS confidence,
  CASE json_type(field.value, '$.updatedAt') WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE CAST(json_extract(field.value, '$.updatedAt') AS TEXT) END    AS updated_at,
  CASE json_type(field.value, '$.sourceMix') WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE CAST(json_extract(field.value, '$.sourceMix') AS TEXT) END    AS source_mix,
  field.value -> '$.evidenceIds'   AS evidence_ids
FROM rc38_digital_twins t,
  json_each(t.fields) AS field;

DROP VIEW IF EXISTS rc40_action_outcome_lineage;
CREATE VIEW rc40_action_outcome_lineage AS
SELECT
  a.id                AS action_id,
  a.business_id,
  o.id                AS outcome_id,
  o.metric_id,
  o.delta_vs_action_baseline AS delta
FROM rc36_growth_actions a
LEFT JOIN rc36_outcomes o ON o.action_id = a.id;

DROP VIEW IF EXISTS rc40_experiment_lineage;
CREATE VIEW rc40_experiment_lineage AS
SELECT
  e.id               AS experiment_id,
  e.business_id,
  n.id               AS node_id,
  n.parent_id,
  n.state,
  n.frozen_at,
  CASE WHEN n.id IS NULL THEN NULL ELSE EXISTS (
    SELECT 1 FROM json_each(e.winner_node_ids) winner
    WHERE (json_type(e.winner_node_ids) = 'array' AND winner.type = 'text' AND winner.value = n.id)
       OR (json_type(e.winner_node_ids) = 'object' AND winner.key = n.id)
  ) END AS was_promoted
FROM rc39_experiments e
LEFT JOIN rc39_experiment_nodes n ON n.experiment_id = e.id;

