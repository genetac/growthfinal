-- Engagement ledger for SQLite (client kits: one deployment per business).
-- tenant_id is kept on every row so the same data can later move into the hosted
-- PostgreSQL product without a remodel. In a kit it is always the one business.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS eng_programs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  key TEXT NOT NULL,
  config TEXT NOT NULL,              -- validated ProgramConfig JSON
  status TEXT NOT NULL CHECK (status IN ('draft','active','paused','retired')),
  created_at TEXT NOT NULL,
  UNIQUE (tenant_id, key)
);

CREATE TABLE IF NOT EXISTS eng_accounts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  program_id TEXT NOT NULL REFERENCES eng_programs(id),
  subject_type TEXT NOT NULL CHECK (subject_type IN ('contact','organization')),
  subject_id TEXT NOT NULL,          -- the kit's customer/user id
  status TEXT NOT NULL CHECK (status IN ('active','suspended','closed')),
  balance INTEGER NOT NULL,
  held INTEGER NOT NULL CHECK (held >= 0),
  debt INTEGER NOT NULL CHECK (debt >= 0),
  earned INTEGER NOT NULL, spent INTEGER NOT NULL, expired INTEGER NOT NULL, reversed INTEGER NOT NULL, adjusted INTEGER NOT NULL,
  last_activity_at TEXT,
  consent_at TEXT, consent_version TEXT,
  opened_at TEXT,                    -- enrolment time; the retention clock starts here until the first activity
  adult_confirmed_at TEXT,           -- member confirmed they are 18 or older (H6)
  reminded_at TEXT,                  -- 18-month inactivity reminder sent (H4)
  pseudonymized_at TEXT,             -- person link removed (H4); only subject_id and consent_* change afterwards
  revision INTEGER NOT NULL,
  UNIQUE (program_id, subject_type, subject_id)
);

CREATE TABLE IF NOT EXISTS eng_entries (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES eng_accounts(id),
  seq INTEGER NOT NULL,              -- per-account order
  kind TEXT NOT NULL CHECK (kind IN ('earn','spend','expire','reverse','adjust','opening')),
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  held_after INTEGER NOT NULL,
  key TEXT NOT NULL,
  source_type TEXT, source_id TEXT,
  undoes TEXT REFERENCES eng_entries(id),
  approval_id TEXT,
  note TEXT, actor TEXT,
  lot_effects TEXT NOT NULL,         -- JSON [{lotId, delta}]
  at TEXT NOT NULL,
  UNIQUE (account_id, key),
  UNIQUE (account_id, seq)
);
CREATE INDEX IF NOT EXISTS eng_entries_undoes ON eng_entries(undoes);
CREATE INDEX IF NOT EXISTS eng_entries_source ON eng_entries(source_type, source_id);

-- History is append-only: corrections are new entries.
CREATE TRIGGER IF NOT EXISTS eng_entries_no_update BEFORE UPDATE ON eng_entries
BEGIN SELECT RAISE(ABORT, 'eng_entries is append-only'); END;
CREATE TRIGGER IF NOT EXISTS eng_entries_no_delete BEFORE DELETE ON eng_entries
BEGIN SELECT RAISE(ABORT, 'eng_entries is append-only'); END;

CREATE TABLE IF NOT EXISTS eng_lots (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES eng_accounts(id),
  entry_id TEXT NOT NULL REFERENCES eng_entries(id),
  original INTEGER NOT NULL CHECK (original > 0),
  remaining INTEGER NOT NULL CHECK (remaining >= 0 AND remaining <= original),
  earned_at TEXT NOT NULL,
  expires_at TEXT,
  state TEXT NOT NULL CHECK (state IN ('open','used','expired','withdrawn'))
);
CREATE INDEX IF NOT EXISTS eng_lots_open ON eng_lots(account_id, state, expires_at);
CREATE INDEX IF NOT EXISTS eng_lots_entry ON eng_lots(entry_id);

CREATE TABLE IF NOT EXISTS eng_holds (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES eng_accounts(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  state TEXT NOT NULL CHECK (state IN ('held','captured','released','lapsed')),
  key TEXT NOT NULL,
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL, settled_at TEXT,
  UNIQUE (account_id, key)
);

CREATE TABLE IF NOT EXISTS eng_rewards (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  program_id TEXT NOT NULL REFERENCES eng_programs(id),
  key TEXT NOT NULL,
  name TEXT NOT NULL,
  cost INTEGER NOT NULL CHECK (cost > 0),
  stock INTEGER, per_member_limit INTEGER,
  available_from TEXT, available_until TEXT,
  status TEXT NOT NULL CHECK (status IN ('draft','active','paused','retired')),
  fulfilment TEXT NOT NULL CHECK (fulfilment <> 'donation'),   -- no cash-like rewards (H3)
  approval_above INTEGER,
  restricted INTEGER NOT NULL DEFAULT 0 CHECK (restricted = 0),  -- alcohol, tobacco: never a reward (H6)
  cash_value INTEGER NOT NULL DEFAULT 0 CHECK (cash_value = 0),  -- never redeemable for money (H3)
  luck_based INTEGER NOT NULL DEFAULT 0 CHECK (luck_based = 0),  -- no draws or random prizes (H6)
  UNIQUE (program_id, key)
);

CREATE TABLE IF NOT EXISTS eng_redemptions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES eng_accounts(id),
  reward_id TEXT NOT NULL REFERENCES eng_rewards(id),
  cost INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('requested','awaiting_approval','held','fulfilled','cancelled','lapsed','reversed')),
  key TEXT NOT NULL,
  hold_id TEXT REFERENCES eng_holds(id),
  reference TEXT,
  requested_by TEXT NOT NULL, approved_by TEXT,
  at TEXT NOT NULL, settled_at TEXT,
  UNIQUE (account_id, key)
);

CREATE TABLE IF NOT EXISTS eng_approvals (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  account_id TEXT REFERENCES eng_accounts(id),
  amount INTEGER NOT NULL,
  reason TEXT NOT NULL,
  requested_by TEXT NOT NULL, requested_at TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending','approved','declined','withdrawn','lapsed')),
  decided_by TEXT, decided_at TEXT, lapses_at TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'team' CHECK (mode IN ('team','solo')),
  cool_off_until TEXT,                        -- solo mode: earliest moment the requester may approve their own request
  needs TEXT NOT NULL DEFAULT '[]',           -- JSON roles that must each grant
  grants TEXT NOT NULL DEFAULT '[]',          -- JSON [{by, role, at}]
  direct INTEGER NOT NULL DEFAULT 0 CHECK (direct IN (0,1)),   -- small change that needed no approval
  -- A request is approved by someone else, except: solo mode after the cool-off for in-house changes,
  -- or a two-party request where each party grants their own role.
  CHECK (decided_by IS NULL OR state <> 'approved' OR decided_by <> requested_by
         OR (mode = 'solo' AND subject NOT IN ('balance_transfer','bulk_import') AND cool_off_until IS NOT NULL AND decided_at >= cool_off_until)
         OR json_array_length(needs) >= 2),
  CHECK (state <> 'approved' OR decided_by IS NOT NULL OR direct = 1)
);

CREATE TABLE IF NOT EXISTS eng_referrals (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  program_id TEXT NOT NULL REFERENCES eng_programs(id),
  code TEXT NOT NULL,
  referrer_account_id TEXT NOT NULL REFERENCES eng_accounts(id),
  referrer_contact_id TEXT NOT NULL,
  referee_contact_id TEXT,
  state TEXT NOT NULL CHECK (state IN ('issued','joined','qualified','rewarded','blocked','lapsed')),
  flags TEXT NOT NULL DEFAULT '[]',
  issued_at TEXT NOT NULL, lapses_at TEXT,
  qualified_by TEXT,
  UNIQUE (tenant_id, code)
);
CREATE UNIQUE INDEX IF NOT EXISTS eng_referrals_one_referee
  ON eng_referrals(program_id, referee_contact_id) WHERE referee_contact_id IS NOT NULL AND state IN ('joined','qualified','rewarded');

-- Written in the same transaction as the change; a worker delivers them.
CREATE TABLE IF NOT EXISTS eng_outbox (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  type TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  delivered_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS eng_outbox_pending ON eng_outbox(delivered_at, created_at);
