-- Migration 0059 — RC39 Growth Experiment Engine + Learning
-- Persists the RC39 entity model per the growth store adapter contract.
-- Idempotent and additive only.
--
-- Honesty in the schema:
--   * experiment node results keep missing[] explicitly; missing metrics are
--     never coerced to 0 (§23 UNKNOWN != ZERO).
--   * frozen nodes are immutable history: the application refuses edits, and
--     the result snapshot is archived in rc40_artifacts (migration 0060).
--   * effectiveness priors are LEARNING, separate from evidence tables; nothing
--     in this migration can rewrite rc37_source_observations or rc38_evidence.

-- D1 migration runner owns the transaction.

-- ---------------------------------------------------------------------------
-- Measurement contracts (§41): comparable variants share exactly one contract
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc39_measurement_contracts (
  id                 TEXT PRIMARY KEY,
  metrics            JSONB NOT NULL,              -- [metricId, ...]
  measurement_window JSONB,
  success_criteria   JSONB NOT NULL DEFAULT '[]', -- [{ metricId, operator, value }]
  data_sources       JSONB NOT NULL DEFAULT '[]',
  missing_data_policy TEXT NOT NULL DEFAULT 'UNVERIFIABLE', -- UNVERIFIABLE|WAIT|PARTIAL
  baseline_rules     JSONB NOT NULL,
  normalization      JSONB,
  created_at         TIMESTAMPTZ NOT NULL
);

-- ---------------------------------------------------------------------------
-- Growth experiments (§38)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc39_experiments (
  id                      TEXT PRIMARY KEY,
  workspace_id            TEXT NOT NULL,
  business_id             TEXT NOT NULL,
  name                    TEXT NOT NULL,
  hypothesis              TEXT NOT NULL,
  measurement_contract_id TEXT NOT NULL,
  node_ids                JSONB NOT NULL DEFAULT '[]',
  winner_node_ids         JSONB NOT NULL DEFAULT '[]',
  created_at              TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS rc39_experiments_business_idx ON rc39_experiments (business_id, created_at);

-- ---------------------------------------------------------------------------
-- Experiment nodes (§39) — lineage tree with the freeze rule (§40)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc39_experiment_nodes (
  id                        TEXT PRIMARY KEY,
  experiment_id             TEXT NOT NULL,
  parent_id                 TEXT,
  hypothesis                TEXT NOT NULL,
  change_set                JSONB,
  measurement_contract_id   TEXT NOT NULL,
  state                     TEXT NOT NULL,      -- PROVISIONAL|RUNNING|ANSWERED|FAILED_TO_RUN|FROZEN
  baseline_metric_snapshot_id TEXT,
  result_metric_snapshot_id TEXT,
  baseline                  JSONB,               -- inherited from the winner parent when present
  result                    JSONB,               -- { state, values, missing[], partial, success, criteriaResults[] }
  evidence_ids              JSONB NOT NULL DEFAULT '[]',
  frozen_at                 TIMESTAMPTZ,
  repaired_count            INTEGER NOT NULL DEFAULT 0,
  created_at                TIMESTAMPTZ NOT NULL,
  warnings                  JSONB NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS rc39_nodes_experiment_idx ON rc39_experiment_nodes (experiment_id, parent_id);

-- ---------------------------------------------------------------------------
-- Learning records (§44): append-only observations about outcomes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc39_learning_records (
  id            TEXT PRIMARY KEY,
  workspace_id  TEXT,
  business_id   TEXT,
  kind          TEXT NOT NULL,
  subject       TEXT NOT NULL,
  outcome       BOOLEAN,                        -- NULL = unknown outcome
  detail        JSONB NOT NULL DEFAULT '{}',
  evidence_refs JSONB NOT NULL DEFAULT '[]',
  recorded_at   TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS rc39_learning_subject_idx ON rc39_learning_records (kind, subject);

-- ---------------------------------------------------------------------------
-- Effectiveness priors (§44): what was LEARNED — separate from evidence
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc39_effectiveness_priors (
  id                TEXT PRIMARY KEY,            -- "<kind>::<key>"
  kind              TEXT NOT NULL,
  key               TEXT NOT NULL,
  successes         INTEGER NOT NULL DEFAULT 0,
  failures          INTEGER NOT NULL DEFAULT 0,
  samples           INTEGER NOT NULL DEFAULT 0,
  first_observed_at TIMESTAMPTZ NOT NULL,
  last_observed_at  TIMESTAMPTZ,
  notes             TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS rc39_priors_kind_key_idx ON rc39_effectiveness_priors (kind, key);

