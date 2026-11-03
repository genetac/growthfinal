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
  approval_id TEXT,                  -- set when the cost needed a second look first
  note TEXT,
  at TEXT NOT NULL, settled_at TEXT,
  UNIQUE (account_id, key)
);
CREATE UNIQUE INDEX IF NOT EXISTS eng_redemptions_reference ON eng_redemptions(reference) WHERE reference IS NOT NULL;
CREATE INDEX IF NOT EXISTS eng_redemptions_reward ON eng_redemptions(reward_id, state);
CREATE INDEX IF NOT EXISTS eng_redemptions_approval ON eng_redemptions(approval_id);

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

-- Referrals (VALUE-REFER-4). Each member has one code to share; each referred person has at most one
-- referral per program, whatever its outcome, so the same person cannot be referred twice.
CREATE TABLE IF NOT EXISTS eng_referral_codes (
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  program_id TEXT NOT NULL REFERENCES eng_programs(id),
  account_id TEXT NOT NULL REFERENCES eng_accounts(id),
  contact_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, code),
  UNIQUE (account_id)
);

CREATE TABLE IF NOT EXISTS eng_referrals (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  program_id TEXT NOT NULL REFERENCES eng_programs(id),
  code TEXT NOT NULL,                -- the referrer's shared code
  referrer_account_id TEXT NOT NULL REFERENCES eng_accounts(id),
  referrer_contact_id TEXT NOT NULL,
  referee_contact_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('joined','qualified','rewarded','blocked','lapsed','reversed','cancelled')),
  flags TEXT NOT NULL DEFAULT '[]',
  issued_at TEXT NOT NULL,           -- when the referred person used the code
  lapses_at TEXT,                    -- the qualifying activity must happen before this
  qualified_by TEXT,                 -- JSON {kind, source, activityId}
  rewarded_at TEXT,
  release_approval_id TEXT,          -- a blocked referral waiting for (or released by) an approval
  released_by TEXT, released_at TEXT, release_reason TEXT,
  cancelled_by TEXT, cancelled_at TEXT, cancel_reason TEXT,
  UNIQUE (program_id, referee_contact_id)
);
CREATE INDEX IF NOT EXISTS eng_referrals_code ON eng_referrals(tenant_id, code);
CREATE INDEX IF NOT EXISTS eng_referrals_open ON eng_referrals(referee_contact_id, state);

-- What happened, per account, for tiers by spend or visits. Ids and amounts only, never personal data.
CREATE TABLE IF NOT EXISTS eng_activities (
  tenant_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES eng_accounts(id),
  source TEXT NOT NULL,
  activity_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  amount_minor INTEGER,
  eligible_minor INTEGER,
  at TEXT NOT NULL,
  reversed_at TEXT,
  refunded_minor INTEGER NOT NULL DEFAULT 0,   -- eligible amount refunded so far (partial refunds); tiers by spend subtract it
  PRIMARY KEY (account_id, source, activity_id)
);

-- Refunds recorded against an activity, one row per refund reference. Append-only; the total so far decides what is taken back.
CREATE TABLE IF NOT EXISTS eng_refunds (
  tenant_id TEXT NOT NULL,
  source TEXT NOT NULL,
  source_id TEXT NOT NULL,
  refund_key TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  by TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, source, source_id, refund_key)
);
CREATE TRIGGER IF NOT EXISTS eng_refunds_no_update BEFORE UPDATE ON eng_refunds
BEGIN SELECT RAISE(ABORT, 'eng_refunds is append-only'); END;
CREATE TRIGGER IF NOT EXISTS eng_refunds_no_delete BEFORE DELETE ON eng_refunds
BEGIN SELECT RAISE(ABORT, 'eng_refunds is append-only'); END;
CREATE INDEX IF NOT EXISTS eng_activities_at ON eng_activities(account_id, at);

-- Tiers (VALUE-TIERS-3). The tier is recomputed from recorded activity; this row only remembers the result,
-- the current period and a downgrade that waits for the period end.
CREATE TABLE IF NOT EXISTS eng_tier_states (
  account_id TEXT PRIMARY KEY REFERENCES eng_accounts(id),
  tenant_id TEXT NOT NULL,
  tier TEXT,
  period_start TEXT NOT NULL,
  period_ends_at TEXT NOT NULL,
  pending_tier TEXT,
  pending_at TEXT,                   -- set when a downgrade waits for the period end
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS eng_tier_changes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES eng_accounts(id),
  from_tier TEXT,
  to_tier TEXT,
  reason TEXT NOT NULL,              -- activity, period_end, ladder_change
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS eng_tier_changes_account ON eng_tier_changes(account_id, at);
CREATE TRIGGER IF NOT EXISTS eng_tier_changes_no_update BEFORE UPDATE ON eng_tier_changes
BEGIN SELECT RAISE(ABORT, 'eng_tier_changes is append-only'); END;
CREATE TRIGGER IF NOT EXISTS eng_tier_changes_no_delete BEFORE DELETE ON eng_tier_changes
BEGIN SELECT RAISE(ABORT, 'eng_tier_changes is append-only'); END;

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

-- ---------------------------------------------------------------------------
-- Canonical contacts (E1). One row per real person. They live in this file, not in
-- the kit's Prisma database, for the same reason as the ledger (ADR 014): Prisma's
-- tooling can drop tables it does not know. The PHP kit uses the same tables in its
-- single SQLite file.

CREATE TABLE IF NOT EXISTS eng_contacts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  email_norm TEXT,
  phone_norm TEXT,
  user_id TEXT,                      -- the kit's User id when the person has an account
  created_from TEXT NOT NULL CHECK (created_from IN ('user','order','staff','import')),
  created_at TEXT NOT NULL,
  merged_into TEXT REFERENCES eng_contacts(id),
  pseudonymized_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS eng_contacts_email ON eng_contacts(tenant_id, email_norm) WHERE email_norm IS NOT NULL AND merged_into IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS eng_contacts_user ON eng_contacts(tenant_id, user_id) WHERE user_id IS NOT NULL AND merged_into IS NULL;
CREATE INDEX IF NOT EXISTS eng_contacts_phone ON eng_contacts(tenant_id, phone_norm);
CREATE INDEX IF NOT EXISTS eng_contacts_merged ON eng_contacts(tenant_id, merged_into);

-- Which kit record belongs to which contact (orders, bookings, check-ins…).
CREATE TABLE IF NOT EXISTS eng_contact_links (
  tenant_id TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  contact_id TEXT NOT NULL REFERENCES eng_contacts(id),
  PRIMARY KEY (tenant_id, source_type, source_id)
);
CREATE INDEX IF NOT EXISTS eng_contact_links_contact ON eng_contact_links(contact_id);

-- Matches nobody may decide automatically. A person resolves them in admin.
CREATE TABLE IF NOT EXISTS eng_contact_review (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  source TEXT NOT NULL,              -- e.g. order:abc
  candidates TEXT NOT NULL,          -- JSON contact ids
  reason TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('open','linked','dismissed')),
  resolved_contact_id TEXT, resolved_by TEXT, resolved_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (tenant_id, source)
);

CREATE TABLE IF NOT EXISTS eng_consents (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  contact_id TEXT NOT NULL REFERENCES eng_contacts(id),
  purpose TEXT NOT NULL CHECK (purpose IN ('loyalty','push','marketing_email')),
  state TEXT NOT NULL CHECK (state IN ('granted','withdrawn')),
  version TEXT NOT NULL,
  source TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS eng_consents_contact ON eng_consents(contact_id, purpose, at);
CREATE TRIGGER IF NOT EXISTS eng_consents_no_update BEFORE UPDATE ON eng_consents
BEGIN SELECT RAISE(ABORT, 'eng_consents is append-only'); END;
CREATE TRIGGER IF NOT EXISTS eng_consents_no_delete BEFORE DELETE ON eng_consents
BEGIN SELECT RAISE(ABORT, 'eng_consents is append-only'); END;

-- Audit of every merge. Never edited.
CREATE TABLE IF NOT EXISTS eng_merges (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  survivor_id TEXT NOT NULL REFERENCES eng_contacts(id),
  merged_id TEXT NOT NULL REFERENCES eng_contacts(id),
  plan TEXT NOT NULL,                -- JSON: planMerge steps and what was done
  approval_id TEXT,
  by TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS eng_merges_no_update BEFORE UPDATE ON eng_merges
BEGIN SELECT RAISE(ABORT, 'eng_merges is append-only'); END;
CREATE TRIGGER IF NOT EXISTS eng_merges_no_delete BEFORE DELETE ON eng_merges
BEGIN SELECT RAISE(ABORT, 'eng_merges is append-only'); END;

-- Small key/value record for jobs (migration done, last reconcile…). Never holds personal data.
CREATE TABLE IF NOT EXISTS eng_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Things a person has to look at: a refund that could not be taken back in full, a migration mismatch…
CREATE TABLE IF NOT EXISTS eng_attention (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,                 -- what it is about, e.g. order:abc
  detail TEXT NOT NULL,              -- JSON, ids and numbers only
  state TEXT NOT NULL CHECK (state IN ('open','resolved')),
  created_at TEXT NOT NULL,
  resolved_at TEXT, resolved_by TEXT, resolution TEXT,
  UNIQUE (tenant_id, kind, ref)
);

-- Marketing e-mail (KIT-CRM-2). Suppressions are kept by address hash so they survive erasure and merges.
CREATE TABLE IF NOT EXISTS eng_suppressions (
  tenant_id TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('marketing_email')),
  email_hash TEXT NOT NULL,
  reason TEXT NOT NULL,              -- unsubscribe-link, erasure, staff, complaint, bounce
  source TEXT NOT NULL,              -- campaign id or who
  at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, purpose, email_hash, at)
);
CREATE TRIGGER IF NOT EXISTS eng_suppressions_no_update BEFORE UPDATE ON eng_suppressions
BEGIN SELECT RAISE(ABORT, 'eng_suppressions is append-only'); END;
CREATE TRIGGER IF NOT EXISTS eng_suppressions_no_delete BEFORE DELETE ON eng_suppressions
BEGIN SELECT RAISE(ABORT, 'eng_suppressions is append-only'); END;

CREATE TABLE IF NOT EXISTS eng_campaigns (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  audience TEXT NOT NULL CHECK (audience IN ('all','active','at_risk','lapsed')),
  state TEXT NOT NULL CHECK (state IN ('draft','approved','sending','sent','cancelled')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  dry_run_at TEXT, dry_run_count INTEGER,
  approved_by TEXT, approved_at TEXT,
  finished_at TEXT
);

-- One row per person a campaign reached or tried to reach. The primary key makes a resumed run skip people already done.
CREATE TABLE IF NOT EXISTS eng_campaign_sends (
  campaign_id TEXT NOT NULL REFERENCES eng_campaigns(id),
  contact_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  email_hash TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('sent','failed','uncertain')),
  detail TEXT,
  at TEXT NOT NULL,
  PRIMARY KEY (campaign_id, contact_id)
);
CREATE INDEX IF NOT EXISTS eng_campaign_sends_day ON eng_campaign_sends(tenant_id, at);

-- Activities staff record by hand (visits, completed bookings, jobs, membership payments, till sales). One row per kind and
-- reference: the same reference cannot earn twice, and a purchase that was already recorded from the kit's own orders is refused.
CREATE TABLE IF NOT EXISTS eng_manual_activities (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  contact_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('purchase','booking','visit','job','membership')),
  reference TEXT NOT NULL,           -- receipt, booking or job number, normalised
  occurred_at TEXT NOT NULL,
  amount_minor INTEGER,              -- amount that may earn; alcohol and tobacco are left out by the person entering it
  expected TEXT NOT NULL,            -- JSON: what the preview said each program would award
  state TEXT NOT NULL CHECK (state IN ('awaiting_approval','recorded','declined','corrected')),
  approval_id TEXT,
  note TEXT,
  by TEXT NOT NULL,
  at TEXT NOT NULL,
  corrected_by TEXT, corrected_at TEXT, correction TEXT,
  UNIQUE (tenant_id, kind, reference)
);

-- Staff override of a member's tier (approval subject tier_override): the member holds at least this tier until the end
-- date. It can raise the earned tier, never lower it. Rows are kept; state records the outcome.
CREATE TABLE IF NOT EXISTS eng_tier_overrides (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES eng_accounts(id),
  tier TEXT NOT NULL,
  until TEXT NOT NULL,
  reason TEXT NOT NULL,
  approval_id TEXT,
  state TEXT NOT NULL CHECK (state IN ('pending','active','declined','ended','cancelled')),
  by TEXT NOT NULL,
  at TEXT NOT NULL,
  decided_by TEXT, decided_at TEXT
);
CREATE INDEX IF NOT EXISTS eng_tier_overrides_account ON eng_tier_overrides(account_id, state);
