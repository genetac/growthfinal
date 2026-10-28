// One entry point for every ledger change, so every adapter runs the same
// three steps inside one transaction:
//   1. lookupsFor(command)  -> what to read besides the account view
//   2. decideCommand(...)   -> pure decision
//   3. persist the decision (append entries, upsert lots/holds, compare-and-set account.revision)

import { adjust, capture, earn, expire, forfeit, hold, lapseHolds, opening, release, setStatus, undo, type DecideContext, type EarnCommand, type ForfeitReason } from './ledger.ts';
import type { AccountView, Decision, Entry, Hold, Id, Iso, Lot } from './types.ts';

export type Command =
  | ({ type: 'earn' } & EarnCommand)
  | { type: 'opening'; key: string; amount: number; expiresAt?: Iso | null; note?: string }
  | { type: 'hold'; key: string; amount: number; minutes?: number }
  | { type: 'capture'; holdId: Id; key: string; sourceType?: string; sourceId?: string; actor?: string }
  | { type: 'release'; holdId: Id }
  | { type: 'lapse' }
  | { type: 'undo'; key: string; targetId: Id; amount?: number; note?: string; actor?: string }
  | { type: 'expire' }
  | { type: 'adjust'; key: string; amount: number; approvalId: Id; note: string; actor: string }
  | { type: 'status'; status: 'active' | 'suspended' | 'closed' }
  | { type: 'forfeit'; key: string; reason: ForfeitReason; actor?: string };

export interface Lookups { entryKey?: string; holdKey?: string; targetEntryId?: Id }

export function lookupsFor(c: Command): Lookups {
  switch (c.type) {
    case 'earn': case 'opening': case 'capture': case 'adjust': case 'forfeit': return { entryKey: c.key };
    case 'hold': return { holdKey: c.key };
    case 'undo': return { entryKey: c.key, targetEntryId: c.targetId };
    default: return {};
  }
}

export interface Loaded {
  view: AccountView;
  prior?: Entry;
  priorHold?: Hold;
  target?: Entry;
  /** Lots created by the target entry. */
  targetLots?: Lot[];
  /** Sum of |delta| of reverse entries already pointing at the target. */
  alreadyUndone?: number;
}

export function decideCommand(l: Loaded, c: Command, ctx: DecideContext): Decision {
  switch (c.type) {
    case 'earn': { const { type: _t, ...cmd } = c; return earn(l.view, cmd, ctx, l.prior); }
    case 'opening': return opening(l.view, c, ctx, l.prior);
    case 'hold': return hold(l.view, c, ctx, l.priorHold);
    case 'capture': return capture(l.view, c, ctx, l.prior);
    case 'release': return release(l.view, c, ctx);
    case 'lapse': return lapseHolds(l.view, ctx);
    case 'expire': return expire(l.view, ctx);
    case 'adjust': return adjust(l.view, c, ctx, l.prior);
    case 'status': return setStatus(l.view, c.status);
    case 'forfeit': return forfeit(l.view, c, ctx, l.prior);
    case 'undo': {
      if (!l.target) return { outcome: 'refused', refusal: 'nothing_to_undo', account: l.view.account, entries: [], lots: [], holds: [], unrecovered: 0 };
      return undo(l.view, { key: c.key, target: l.target, targetLots: l.targetLots ?? [], alreadyUndone: l.alreadyUndone ?? 0, amount: c.amount, note: c.note, actor: c.actor }, ctx, l.prior);
    }
  }
}
