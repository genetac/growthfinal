// Domain types for the engagement engine. These are storage-free: adapters map
// them to SQLite (client kits) or PostgreSQL (hosted, row-level security).

export type Id = string;
export type Iso = string;

/** What a program counts. One program = one unit = one ledger per member. */
export type ValueUnit = 'points' | 'stamps' | 'credits';

export type ExpiryPolicy =
  | { mode: 'never' }
  | { mode: 'after_days'; days: number }
  | { mode: 'inactivity_days'; days: number };

/** What happens when a refund or correction needs more value than the member still has. */
export type ShortfallPolicy = 'block' | 'carry_debt';

export type AccountStatus = 'active' | 'suspended' | 'closed';

export interface Account {
  id: Id;
  programId: Id;
  status: AccountStatus;
  /** Posted value: sum of every entry delta. Can only go below zero through carried debt. */
  balance: number;
  /** Value set aside by open holds; spendable = balance - held. */
  held: number;
  /** Value owed after a reversal under the carry_debt policy; repaid by later earning. */
  debt: number;
  totals: { earned: number; spent: number; expired: number; reversed: number; adjusted: number };
  lastActivityAt: Iso | null;
  /** Bumped on every applied change; adapters use it for optimistic locking. */
  revision: number;
}

export type EntryKind = 'earn' | 'spend' | 'expire' | 'reverse' | 'adjust' | 'opening';

export interface LotEffect { lotId: Id; delta: number }

export interface Entry {
  id: Id;
  accountId: Id;
  kind: EntryKind;
  /** Signed change to balance. */
  delta: number;
  balanceAfter: number;
  heldAfter: number;
  /** Unique per account. Replaying the same key never changes value twice. */
  key: string;
  sourceType: string | null;
  sourceId: string | null;
  /** For reverse entries: the entry being undone. */
  undoes: Id | null;
  /** For adjust entries: the approved request. */
  approvalId: Id | null;
  note: string | null;
  actor: string | null;
  at: Iso;
  lotEffects: LotEffect[];
}

export type LotState = 'open' | 'used' | 'expired' | 'withdrawn';

/** A parcel of earned value. Spending and expiry draw from lots oldest-expiry first. */
export interface Lot {
  id: Id;
  accountId: Id;
  entryId: Id;
  original: number;
  remaining: number;
  earnedAt: Iso;
  expiresAt: Iso | null;
  state: LotState;
}

export type HoldState = 'held' | 'captured' | 'released' | 'lapsed';

export interface Hold {
  id: Id;
  accountId: Id;
  amount: number;
  state: HoldState;
  key: string;
  createdAt: Iso;
  expiresAt: Iso;
  settledAt: Iso | null;
}

/** Everything a decision needs about one account. */
export interface AccountView {
  account: Account;
  /** Lots that still hold value (state open). */
  lots: Lot[];
  /** Holds in state held. */
  holds: Hold[];
}

export type Refusal =
  | 'account_closed'
  | 'account_suspended'
  | 'insufficient_value'
  | 'hold_not_found'
  | 'hold_not_open'
  | 'hold_expired'
  | 'nothing_to_undo'
  | 'not_undoable'
  | 'key_conflict';

export interface Decision {
  outcome: 'applied' | 'replayed' | 'refused';
  refusal?: Refusal;
  account: Account;
  entries: Entry[];
  /** Lots created or changed by this decision (full new state). */
  lots: Lot[];
  /** Holds created or changed by this decision (full new state). */
  holds: Hold[];
  /** Value a reversal could not take back under the block policy. Needs a person to decide. */
  unrecovered: number;
}

export interface ProgramPolicy {
  unit: ValueUnit;
  expiry: ExpiryPolicy;
  shortfall: ShortfallPolicy;
  /** Default minutes a redemption hold stays open before it lapses. */
  holdMinutes: number;
}
