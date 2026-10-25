-- Migration 0058 — RC38 Evidence/Claim Graph + Market Memory
-- Persists the RC38 entity model per the growth store adapter contract.
-- Idempotent and additive only.
--
-- Truth in the schema:
--   * evidence/claim values are JSONB; JSON null means UNKNOWN and is never
--     coerced to false / 0 / "" (§23 UNKNOWN != ZERO).
--   * claims keep state + origin: INFERRED claims cannot promote to the twin.
--   * twin fields carry value/confidence/evidenceIds/sourceMix/conflictState.
--   * market memory records are append-only history; nothing rewrites them.

-- D1 migration runner owns the transaction.

-- ---------------------------------------------------------------------------
-- Evidence (§21): one evidence record per ingested source observation
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc38_evidence (
  id                   TEXT PRIMARY KEY,
  workspace_id         TEXT NOT NULL,
  business_id          TEXT,
  observation_id       TEXT NOT NULL,
  type                 TEXT NOT NULL,
  observed_at          TIMESTAMPTZ,
  valid_at             TIMESTAMPTZ,
  freshness            TEXT NOT NULL,           -- CURRENT|AGING|STALE|UNKNOWN
  status               TEXT NOT NULL DEFAULT 'OBSERVED',
  source_reliability   DOUBLE PRECISION NOT NULL,
  extraction_confidence DOUBLE PRECISION NOT NULL,
  read_depth           TEXT NOT NULL DEFAULT 'READ',
  degraded_provenance  BOOLEAN NOT NULL DEFAULT FALSE,
  raw_hash             TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS rc38_evidence_obs_idx ON rc38_evidence (observation_id);
CREATE INDEX IF NOT EXISTS rc38_evidence_business_idx ON rc38_evidence (business_id, freshness);

-- ---------------------------------------------------------------------------
-- Claims (§22)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc38_claims (
  id                 TEXT PRIMARY KEY,
  workspace_id       TEXT NOT NULL,
  business_id        TEXT NOT NULL,
  subject            TEXT NOT NULL,
  predicate          TEXT NOT NULL,
  value              JSONB,                    -- JSON null = unknown, never coerced
  state              TEXT NOT NULL,             -- OBSERVED|CORROBORATED|INFERRED|CONFLICTED|STALE|REJECTED
  origin             TEXT NOT NULL,             -- OBSERVED | INFERRED
  confidence         DOUBLE PRECISION,
  relation_ids       JSONB NOT NULL DEFAULT '[]',
  created_at         TIMESTAMPTZ NOT NULL,
  updated_at         TIMESTAMPTZ NOT NULL,
  promoted_at        TIMESTAMPTZ,
  promotion_rejected JSONB
);
CREATE INDEX IF NOT EXISTS rc38_claims_business_idx ON rc38_claims (business_id, state);

-- ---------------------------------------------------------------------------
-- Claim-evidence relations (§22)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc38_claim_relations (
  id          TEXT PRIMARY KEY,
  claim_id    TEXT NOT NULL,
  evidence_id TEXT NOT NULL,
  relation    TEXT NOT NULL,                    -- SUPPORTS|CONTRADICTS|CONTEXT
  created_at  TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS rc38_claim_rel_claim_idx ON rc38_claim_relations (claim_id);

-- ---------------------------------------------------------------------------
-- Digital twins (§24): evidence-backed canonical fields per business
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc38_digital_twins (
  id            TEXT PRIMARY KEY,               -- businessId
  workspace_id  TEXT NOT NULL,
  business_id   TEXT NOT NULL,
  fields        JSONB NOT NULL DEFAULT '{}',    -- { "subject|predicate": { value, confidence, evidenceIds, updatedAt, sourceMix, conflictState } }
  updated_at    TIMESTAMPTZ
);

-- ---------------------------------------------------------------------------
-- Competitors (§6): evidence-backed, never invented
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc38_competitors (
  id             TEXT PRIMARY KEY,
  workspace_id   TEXT NOT NULL,
  business_id    TEXT NOT NULL,
  name           TEXT NOT NULL,
  domain         TEXT,
  category       TEXT,
  evidence_refs  JSONB NOT NULL DEFAULT '[]',
  first_seen_at  TIMESTAMPTZ NOT NULL,
  last_seen_at   TIMESTAMPTZ NOT NULL,
  notes          TEXT
);
CREATE INDEX IF NOT EXISTS rc38_competitors_business_idx ON rc38_competitors (business_id);

-- ---------------------------------------------------------------------------
-- Market snapshots / events / memory (§45)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc38_market_snapshots (
  id             TEXT PRIMARY KEY,
  workspace_id   TEXT NOT NULL,
  business_id    TEXT NOT NULL,
  at             TIMESTAMPTZ NOT NULL,
  metrics        JSONB NOT NULL,                -- unmeasured keys stay JSON null
  competitor_ids JSONB NOT NULL DEFAULT '[]',
  evidence_refs  JSONB NOT NULL DEFAULT '[]',
  source         TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS rc38_market_snapshots_idx ON rc38_market_snapshots (business_id, at);

CREATE TABLE IF NOT EXISTS rc38_market_events (
  id                TEXT PRIMARY KEY,
  type              TEXT NOT NULL,
  metric            TEXT,
  from_value        DOUBLE PRECISION,
  to_value          DOUBLE PRECISION,
  change            DOUBLE PRECISION,
  direction         TEXT,
  competitor_id     TEXT,
  business_id       TEXT NOT NULL,
  between_snapshots JSONB,
  recorded_at       TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS rc38_market_events_business_idx ON rc38_market_events (business_id, recorded_at);

CREATE TABLE IF NOT EXISTS rc38_market_memory_records (
  id            TEXT PRIMARY KEY,
  workspace_id  TEXT,
  business_id   TEXT NOT NULL,
  type          TEXT NOT NULL,
  detail        JSONB NOT NULL DEFAULT '{}',
  evidence_refs JSONB NOT NULL DEFAULT '[]',
  source        TEXT NOT NULL,
  recorded_at   TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS rc38_market_memory_idx ON rc38_market_memory_records (business_id, recorded_at);

-- ---------------------------------------------------------------------------
-- Signals: customer / demand / trend (§6)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rc38_signals (
  id            TEXT PRIMARY KEY,
  workspace_id  TEXT,
  business_id   TEXT NOT NULL,
  kind          TEXT NOT NULL,                  -- CUSTOMER|DEMAND|TREND
  content       TEXT NOT NULL,
  confidence    DOUBLE PRECISION NOT NULL,
  evidence_refs JSONB NOT NULL DEFAULT '[]',
  recorded_at   TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS rc38_signals_business_idx ON rc38_signals (business_id, kind);

