// In-memory store. It is the reference for what a real adapter must do, and it
// backs the tests and the browser preview.

import { decideCommand, lookupsFor, type Command } from './commands.ts';
import { openAccount, type DecideContext } from './ledger.ts';
import type { Account, Decision, Entry, Hold, Id, Lot, ProgramPolicy } from './types.ts';

export class MemoryStore {
  accounts = new Map<Id, Account>();
  entries: Entry[] = [];
  lots = new Map<Id, Lot>();
  holds = new Map<Id, Hold>();
  policy: ProgramPolicy;
  clock: () => string;
  private seq = 0;
  constructor(policy: ProgramPolicy, clock: () => string = () => new Date().toISOString()) {
    this.policy = policy;
    this.clock = clock;
  }

  newId = (kind: string) => `${kind}_${(++this.seq).toString(36).padStart(5, '0')}`;

  open(programId: Id, id = this.newId('acct')): Account {
    const a = openAccount(id, programId);
    this.accounts.set(id, a);
    return a;
  }

  view(accountId: Id) {
    const account = this.accounts.get(accountId);
    if (!account) throw new Error(`no account ${accountId}`);
    return {
      account,
      lots: [...this.lots.values()].filter((l) => l.accountId === accountId && l.state === 'open'),
      holds: [...this.holds.values()].filter((h) => h.accountId === accountId && h.state === 'held'),
    };
  }

  run(accountId: Id, command: Command, now = this.clock()): Decision {
    const need = lookupsFor(command);
    const view = this.view(accountId);
    const mine = this.entries.filter((e) => e.accountId === accountId);
    const target = need.targetEntryId ? mine.find((e) => e.id === need.targetEntryId) : undefined;
    const ctx: DecideContext = { now, policy: this.policy, newId: this.newId };
    const decision = decideCommand({
      view,
      prior: need.entryKey ? mine.find((e) => e.key === need.entryKey) : undefined,
      priorHold: need.holdKey ? [...this.holds.values()].find((h) => h.accountId === accountId && h.key === need.holdKey) : undefined,
      target,
      targetLots: target ? [...this.lots.values()].filter((l) => l.entryId === target.id) : undefined,
      alreadyUndone: target ? mine.filter((e) => e.undoes === target.id).reduce((s, e) => s + Math.abs(e.delta), 0) : undefined,
    }, command, ctx);
    if (decision.outcome === 'applied') this.persist(decision, view.account.revision);
    return decision;
  }

  /** Compare-and-set on revision, then append. A real adapter does this inside its transaction. */
  persist(d: Decision, expectedRevision: number) {
    const current = this.accounts.get(d.account.id)!;
    if (current.revision !== expectedRevision) throw new Error('stale_revision');
    for (const e of d.entries) {
      if (this.entries.some((x) => x.accountId === e.accountId && x.key === e.key)) throw new Error(`duplicate key ${e.key}`);
    }
    this.entries.push(...d.entries);
    for (const l of d.lots) this.lots.set(l.id, l);
    for (const h of d.holds) this.holds.set(h.id, h);
    this.accounts.set(d.account.id, d.account);
  }

  history(accountId: Id) {
    return {
      account: this.accounts.get(accountId)!,
      entries: this.entries.filter((e) => e.accountId === accountId),
      lots: [...this.lots.values()].filter((l) => l.accountId === accountId),
      holds: [...this.holds.values()].filter((h) => h.accountId === accountId),
    };
  }
}
