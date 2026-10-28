// The value ledger. Every function here is a pure decision: it receives the
// current view of one account and returns what should be written. Adapters run
// the decision inside one transaction and persist the returned rows.
//
// Model in one paragraph: earning creates a lot; spending, expiry and
// withdrawal draw value out of lots, earliest expiry first. A hold sets value
// aside for a pending redemption without writing an entry; capturing the hold
// writes the spend. Balance is always the sum of entry deltas, and also the sum
// of lot remainders minus any carried debt. Nothing is ever edited in place:
// corrections are new entries.

import { addDays, assertWhole, before, daysToMs, notAfter, EngagementError } from './units.ts';
import type { Account, AccountView, Decision, Entry, EntryKind, Hold, Id, Iso, Lot, ProgramPolicy, Refusal } from './types.ts';

export interface DecideContext {
  now: Iso;
  policy: ProgramPolicy;
  newId: (kind: 'entry' | 'lot' | 'hold') => Id;
}

export function openAccount(id: Id, programId: Id): Account {
  return {
    id, programId, status: 'active', balance: 0, held: 0, debt: 0,
    totals: { earned: 0, spent: 0, expired: 0, reversed: 0, adjusted: 0 },
    lastActivityAt: null, revision: 0,
  };
}

/** Lots ordered for drawing value: soonest expiry first, never-expiring last, then oldest. */
export function drawOrder(lots: Lot[]): Lot[] {
  const exp = (l: Lot) => (l.expiresAt ? Date.parse(l.expiresAt) : Number.POSITIVE_INFINITY);
  return [...lots]
    .filter((l) => l.state === 'open' && l.remaining > 0)
    .sort((a, b) => exp(a) - exp(b) || Date.parse(a.earnedAt) - Date.parse(b.earnedAt) || (a.id < b.id ? -1 : 1));
}

export const spendable = (a: Account) => a.balance - a.held;

// ---------------------------------------------------------------------------
// internals

type Draft = { account: Account; lots: Map<Id, Lot>; holds: Map<Id, Hold>; entries: Entry[]; touchedLots: Set<Id>; touchedHolds: Set<Id> };

function draft(view: AccountView): Draft {
  return {
    account: structuredClone(view.account),
    lots: new Map(view.lots.map((l) => [l.id, structuredClone(l)])),
    holds: new Map(view.holds.map((h) => [h.id, structuredClone(h)])),
    entries: [], touchedLots: new Set(), touchedHolds: new Set(),
  };
}

function refused(view: AccountView, refusal: Refusal): Decision {
  return { outcome: 'refused', refusal, account: view.account, entries: [], lots: [], holds: [], unrecovered: 0 };
}

function replayed(view: AccountView, prior: Entry): Decision {
  return { outcome: 'replayed', account: view.account, entries: [prior], lots: [], holds: [], unrecovered: 0 };
}

function finish(d: Draft, unrecovered = 0): Decision {
  d.account.revision += 1;
  return {
    outcome: 'applied', account: d.account, entries: d.entries,
    lots: [...d.touchedLots].map((id) => d.lots.get(id)!),
    holds: [...d.touchedHolds].map((id) => d.holds.get(id)!),
    unrecovered,
  };
}

function lotState(l: Lot): Lot['state'] {
  if (l.remaining > 0) return 'open';
  return l.state === 'open' ? 'used' : l.state;
}

function post(d: Draft, ctx: DecideContext, kind: EntryKind, delta: number, key: string, extra: Partial<Entry> & { lotEffects?: Entry['lotEffects'] } = {}): Entry {
  d.account.balance += delta;
  const entry: Entry = {
    id: ctx.newId('entry'), accountId: d.account.id, kind, delta,
    balanceAfter: d.account.balance, heldAfter: d.account.held, key,
    sourceType: null, sourceId: null, undoes: null, approvalId: null, note: null, actor: null,
    at: ctx.now, lotEffects: [], ...extra,
  };
  d.entries.push(entry);
  return entry;
}

function newLot(d: Draft, ctx: DecideContext, entryId: Id, amount: number, expiresAt: Iso | null): Lot {
  // Earning first repays any carried debt.
  const repay = Math.min(d.account.debt, amount);
  d.account.debt -= repay;
  const lot: Lot = {
    id: ctx.newId('lot'), accountId: d.account.id, entryId, original: amount,
    remaining: amount - repay, earnedAt: ctx.now, expiresAt, state: 'open',
  };
  lot.state = lotState(lot);
  d.lots.set(lot.id, lot);
  d.touchedLots.add(lot.id);
  return lot;
}

/** Take `amount` out of open lots in draw order. Returns per-lot effects and any shortfall. */
function draw(d: Draft, amount: number, mark: 'used' | 'withdrawn' = 'used'): { effects: Entry['lotEffects']; short: number } {
  let left = amount;
  const effects: Entry['lotEffects'] = [];
  for (const lot of drawOrder([...d.lots.values()])) {
    if (left === 0) break;
    const take = Math.min(lot.remaining, left);
    lot.remaining -= take;
    if (lot.remaining === 0) lot.state = mark;
    left -= take;
    effects.push({ lotId: lot.id, delta: -take });
    d.touchedLots.add(lot.id);
  }
  return { effects, short: left };
}

function expiryFor(ctx: DecideContext): Iso | null {
  const e = ctx.policy.expiry;
  return e.mode === 'after_days' ? addDays(ctx.now, e.days) : null;
}

function guardActive(view: AccountView): Refusal | null {
  if (view.account.status === 'closed') return 'account_closed';
  if (view.account.status === 'suspended') return 'account_suspended';
  return null;
}

function checkPrior(view: AccountView, prior: Entry | undefined, kind: EntryKind, delta?: number): Decision | null {
  if (!prior) return null;
  if (prior.accountId !== view.account.id || prior.kind !== kind || (delta !== undefined && prior.delta !== delta)) return refused(view, 'key_conflict');
  return replayed(view, prior);
}

// ---------------------------------------------------------------------------
// commands

export interface EarnCommand { key: string; amount: number; sourceType: string; sourceId: string; note?: string; actor?: string }

/** Add value for a qualifying activity. `prior` is the entry already stored under this key, if any. */
export function earn(view: AccountView, cmd: EarnCommand, ctx: DecideContext, prior?: Entry): Decision {
  assertWhole(cmd.amount, 'amount', { min: 1 });
  const again = checkPrior(view, prior, 'earn', cmd.amount);
  if (again) return again;
  const blocked = guardActive(view);
  if (blocked) return refused(view, blocked);
  const d = draft(view);
  const entry = post(d, ctx, 'earn', cmd.amount, cmd.key, { sourceType: cmd.sourceType, sourceId: cmd.sourceId, note: cmd.note ?? null, actor: cmd.actor ?? null });
  const lot = newLot(d, ctx, entry.id, cmd.amount, expiryFor(ctx));
  entry.lotEffects = [{ lotId: lot.id, delta: cmd.amount }];
  d.account.totals.earned += cmd.amount;
  d.account.lastActivityAt = ctx.now;
  return finish(d);
}

/** Starting balance carried over from an older system. Does not count as activity. */
export function opening(view: AccountView, cmd: { key: string; amount: number; expiresAt?: Iso | null; note?: string }, ctx: DecideContext, prior?: Entry): Decision {
  assertWhole(cmd.amount, 'amount', { min: 1 });
  const again = checkPrior(view, prior, 'opening', cmd.amount);
  if (again) return again;
  if (view.account.status === 'closed') return refused(view, 'account_closed');
  const d = draft(view);
  const entry = post(d, ctx, 'opening', cmd.amount, cmd.key, { note: cmd.note ?? null, sourceType: 'migration' });
  const lot = newLot(d, ctx, entry.id, cmd.amount, cmd.expiresAt === undefined ? expiryFor(ctx) : cmd.expiresAt);
  entry.lotEffects = [{ lotId: lot.id, delta: cmd.amount }];
  d.account.totals.earned += cmd.amount;
  return finish(d);
}

/** Set value aside for a redemption. No entry is written until capture. */
export function hold(view: AccountView, cmd: { key: string; amount: number; minutes?: number }, ctx: DecideContext, priorHold?: Hold): Decision {
  assertWhole(cmd.amount, 'amount', { min: 1 });
  if (priorHold) {
    if (priorHold.accountId !== view.account.id || priorHold.amount !== cmd.amount) return refused(view, 'key_conflict');
    return { outcome: 'replayed', account: view.account, entries: [], lots: [], holds: [priorHold], unrecovered: 0 };
  }
  const blocked = guardActive(view);
  if (blocked) return refused(view, blocked);
  if (spendable(view.account) < cmd.amount) return refused(view, 'insufficient_value');
  const d = draft(view);
  const h: Hold = {
    id: ctx.newId('hold'), accountId: d.account.id, amount: cmd.amount, state: 'held', key: cmd.key,
    createdAt: ctx.now, expiresAt: new Date(Date.parse(ctx.now) + (cmd.minutes ?? ctx.policy.holdMinutes) * 60_000).toISOString(), settledAt: null,
  };
  d.account.held += cmd.amount;
  d.holds.set(h.id, h);
  d.touchedHolds.add(h.id);
  return finish(d);
}

/** Turn a hold into a spend. */
export function capture(view: AccountView, cmd: { holdId: Id; key: string; sourceType?: string; sourceId?: string; actor?: string }, ctx: DecideContext, prior?: Entry): Decision {
  const h = view.holds.find((x) => x.id === cmd.holdId);
  const again = checkPrior(view, prior, 'spend', h ? -h.amount : undefined);
  if (again) return again;
  if (!h) return refused(view, 'hold_not_found');
  if (h.state !== 'held') return refused(view, 'hold_not_open');
  if (!before(ctx.now, h.expiresAt)) return refused(view, 'hold_expired');
  const blocked = guardActive(view);
  if (blocked) return refused(view, blocked);
  const inLots = [...view.lots].reduce((s, l) => s + (l.state === 'open' ? l.remaining : 0), 0);
  if (inLots < h.amount) return refused(view, 'insufficient_value');
  const d = draft(view);
  const dh = d.holds.get(h.id)!;
  dh.state = 'captured';
  dh.settledAt = ctx.now;
  d.touchedHolds.add(h.id);
  d.account.held -= h.amount;
  const { effects } = draw(d, h.amount);
  post(d, ctx, 'spend', -h.amount, cmd.key, { lotEffects: effects, sourceType: cmd.sourceType ?? 'redemption', sourceId: cmd.sourceId ?? h.id, actor: cmd.actor ?? null });
  d.account.totals.spent += h.amount;
  d.account.lastActivityAt = ctx.now;
  return finish(d);
}

/** Give held value back without spending it. Safe to repeat. */
export function release(view: AccountView, cmd: { holdId: Id }, ctx: DecideContext): Decision {
  const h = view.holds.find((x) => x.id === cmd.holdId);
  if (!h) return refused(view, 'hold_not_found');
  if (h.state !== 'held') return { outcome: 'replayed', account: view.account, entries: [], lots: [], holds: [h], unrecovered: 0 };
  const d = draft(view);
  const dh = d.holds.get(h.id)!;
  dh.state = 'released';
  dh.settledAt = ctx.now;
  d.touchedHolds.add(h.id);
  d.account.held -= h.amount;
  return finish(d);
}

/** Release every hold whose time has run out. */
export function lapseHolds(view: AccountView, ctx: DecideContext): Decision {
  const due = view.holds.filter((h) => h.state === 'held' && notAfter(h.expiresAt, ctx.now));
  if (due.length === 0) return { outcome: 'replayed', account: view.account, entries: [], lots: [], holds: [], unrecovered: 0 };
  const d = draft(view);
  for (const h of due) {
    const dh = d.holds.get(h.id)!;
    dh.state = 'lapsed';
    dh.settledAt = ctx.now;
    d.touchedHolds.add(h.id);
    d.account.held -= h.amount;
  }
  return finish(d);
}

export interface UndoCommand {
  key: string;
  /** The entry being undone (an earn, spend, opening or adjust). */
  target: Entry;
  /** Lots created by the target, needed when undoing earned value. */
  targetLots: Lot[];
  /** Sum of value already undone for this target by earlier reverse entries (positive). */
  alreadyUndone: number;
  /** Portion to undo; defaults to everything not yet undone. Supports partial refunds. */
  amount?: number;
  note?: string;
  actor?: string;
}

/**
 * Undo an earlier entry, fully or partly. Undoing earned value withdraws what is
 * still in that entry's lot. If the member already spent it, the block policy
 * records the gap as `unrecovered` for a person to resolve; carry_debt keeps it
 * as debt that later earning repays.
 */
export function undo(view: AccountView, cmd: UndoCommand, ctx: DecideContext, prior?: Entry): Decision {
  const t = cmd.target;
  if (t.accountId !== view.account.id) return refused(view, 'key_conflict');
  if (!['earn', 'spend', 'opening', 'adjust'].includes(t.kind)) return refused(view, 'not_undoable');
  const left = Math.abs(t.delta) - cmd.alreadyUndone;
  const want = cmd.amount ?? left;
  if (left <= 0 || want <= 0) return prior ? checkPrior(view, prior, 'reverse')! : refused(view, 'nothing_to_undo');
  assertWhole(want, 'amount', { min: 1, max: left });
  if (prior) return checkPrior(view, prior, 'reverse')!;

  const d = draft(view);
  const meta = { undoes: t.id, sourceType: t.sourceType, sourceId: t.sourceId, note: cmd.note ?? null, actor: cmd.actor ?? null };

  if (t.delta > 0) {
    // Take value back out of the target's own lot first.
    let taken = 0;
    const effects: Entry['lotEffects'] = [];
    for (const tl of cmd.targetLots) {
      const lot = d.lots.get(tl.id);
      if (!lot || lot.state !== 'open') continue;
      const take = Math.min(lot.remaining, want - taken);
      if (take === 0) continue;
      lot.remaining -= take;
      if (lot.remaining === 0) lot.state = 'withdrawn';
      taken += take;
      effects.push({ lotId: lot.id, delta: -take });
      d.touchedLots.add(lot.id);
    }
    const gap = want - taken;
    let delta = -taken;
    let unrecovered = 0;
    if (gap > 0 && ctx.policy.shortfall === 'carry_debt') {
      d.account.debt += gap;
      delta = -want;
    } else {
      unrecovered = gap;
    }
    if (delta === 0) {
      // Nothing could be taken back and nothing carried: record nothing, report the gap.
      return { outcome: 'applied', account: view.account, entries: [], lots: [], holds: [], unrecovered };
    }
    post(d, ctx, 'reverse', delta, cmd.key, { ...meta, lotEffects: effects });
    d.account.totals.reversed += -delta;
    return finish(d, unrecovered);
  }

  // Undoing a spend or a negative adjustment gives value back as a fresh lot.
  const entry = post(d, ctx, 'reverse', want, cmd.key, meta);
  const lot = newLot(d, ctx, entry.id, want, expiryFor(ctx));
  entry.lotEffects = [{ lotId: lot.id, delta: want }];
  d.account.totals.reversed += want;
  return finish(d);
}

/** Expire value whose time has passed. Value covering open holds is protected until the hold settles. */
export function expire(view: AccountView, ctx: DecideContext): Decision {
  const policy = ctx.policy.expiry;
  if (policy.mode === 'never') return { outcome: 'replayed', account: view.account, entries: [], lots: [], holds: [], unrecovered: 0 };
  const now = Date.parse(ctx.now);
  const inactive = policy.mode === 'inactivity_days' && view.account.lastActivityAt !== null && now - Date.parse(view.account.lastActivityAt) >= daysToMs(policy.days);
  const d = draft(view);
  // Allocate value promised to still-valid holds to lots in draw order; that value
  // is not expirable yet. Holds past their own deadline no longer protect anything.
  let shield = view.holds.filter((h) => h.state === 'held' && Date.parse(h.expiresAt) > now).reduce((s, h) => s + h.amount, 0);
  const order = drawOrder([...d.lots.values()]);
  for (const lot of order) {
    const covered = Math.min(lot.remaining, shield);
    shield -= covered;
    const due = inactive || (lot.expiresAt !== null && Date.parse(lot.expiresAt) <= now);
    const amount = lot.remaining - covered;
    if (!due || amount <= 0) continue;
    lot.remaining -= amount;
    if (lot.remaining === 0) lot.state = 'expired';
    d.touchedLots.add(lot.id);
    post(d, ctx, 'expire', -amount, `expire:${lot.id}:${lot.original - lot.remaining}`, { lotEffects: [{ lotId: lot.id, delta: -amount }], sourceType: 'lot', sourceId: lot.id });
    d.account.totals.expired += amount;
  }
  if (d.entries.length === 0) return { outcome: 'replayed', account: view.account, entries: [], lots: [], holds: [], unrecovered: 0 };
  return finish(d);
}

/** Apply an approved manual adjustment. Approval is checked by approvals.ts before this runs. */
export function adjust(view: AccountView, cmd: { key: string; amount: number; approvalId: Id; note: string; actor: string }, ctx: DecideContext, prior?: Entry): Decision {
  if (!Number.isSafeInteger(cmd.amount) || cmd.amount === 0) throw new EngagementError('invalid_amount', 'adjustment must be a non-zero whole number');
  const again = checkPrior(view, prior, 'adjust', cmd.amount);
  if (again) return again;
  if (view.account.status === 'closed') return refused(view, 'account_closed');
  const d = draft(view);
  const meta = { approvalId: cmd.approvalId, note: cmd.note, actor: cmd.actor, sourceType: 'adjustment', sourceId: cmd.approvalId };
  if (cmd.amount > 0) {
    const entry = post(d, ctx, 'adjust', cmd.amount, cmd.key, meta);
    const lot = newLot(d, ctx, entry.id, cmd.amount, expiryFor(ctx));
    entry.lotEffects = [{ lotId: lot.id, delta: cmd.amount }];
  } else {
    const need = -cmd.amount;
    if (spendable(view.account) < need && ctx.policy.shortfall === 'block') return refused(view, 'insufficient_value');
    const { effects, short } = draw(d, need, 'withdrawn');
    d.account.debt += short;
    post(d, ctx, 'adjust', cmd.amount, cmd.key, { ...meta, lotEffects: effects });
  }
  d.account.totals.adjusted += cmd.amount;
  return finish(d);
}

/** Suspend, reactivate or close. Closing keeps all history; it only stops new activity. */
export function setStatus(view: AccountView, status: Account['status']): Decision {
  if (view.account.status === 'closed' && status !== 'closed') return refused(view, 'account_closed');
  if (view.account.status === status) return { outcome: 'replayed', account: view.account, entries: [], lots: [], holds: [], unrecovered: 0 };
  const d = draft(view);
  d.account.status = status;
  return finish(d);
}

export type ForfeitReason = 'erasure' | 'inactivity';

/**
 * Close an account and write off whatever value is left: used when the person
 * asks to be erased and when an account has been inactive past the retention
 * limit. Open holds are released first. The write-off is an `expire` entry, so
 * totals and invariants need no new kind. History is untouched.
 */
export function forfeit(view: AccountView, cmd: { key: string; reason: ForfeitReason; actor?: string }, ctx: DecideContext, prior?: Entry): Decision {
  const again = checkPrior(view, prior, 'expire');
  if (again) return again;
  const openHolds = view.holds.filter((h) => h.state === 'held');
  const remaining = view.lots.filter((l) => l.state === 'open').reduce((s, l) => s + l.remaining, 0);
  if (view.account.status === 'closed' && openHolds.length === 0 && remaining === 0) return { outcome: 'replayed', account: view.account, entries: [], lots: [], holds: [], unrecovered: 0 };
  const d = draft(view);
  for (const h of openHolds) {
    const dh = d.holds.get(h.id)!;
    dh.state = 'released';
    dh.settledAt = ctx.now;
    d.touchedHolds.add(h.id);
    d.account.held -= h.amount;
  }
  if (remaining > 0) {
    const effects: Entry['lotEffects'] = [];
    for (const lot of drawOrder([...d.lots.values()])) {
      effects.push({ lotId: lot.id, delta: -lot.remaining });
      lot.remaining = 0;
      lot.state = 'expired';
      d.touchedLots.add(lot.id);
    }
    post(d, ctx, 'expire', -remaining, cmd.key, { lotEffects: effects, sourceType: 'forfeit', sourceId: cmd.reason, note: `forfeited on ${cmd.reason}`, actor: cmd.actor ?? null });
    d.account.totals.expired += remaining;
  }
  d.account.status = 'closed';
  return finish(d);
}
