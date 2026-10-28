// Events the engine announces after a change. Payloads carry ids and numbers
// only; names, emails and phone numbers never travel in events.

import type { Decision, Entry, Hold, Id, Iso } from './types.ts';

export const EVENT_TYPES = [
  'engagement.value.earned.v1',
  'engagement.value.spent.v1',
  'engagement.value.reversed.v1',
  'engagement.value.expired.v1',
  'engagement.value.adjusted.v1',
  'engagement.value.opened.v1',
  'engagement.hold.changed.v1',
  'engagement.account.status_changed.v1',
  'engagement.account.retention_reminder.v1',
  'engagement.account.pseudonymized.v1',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export interface Envelope {
  id: string;
  type: EventType;
  tenant: string;
  program: Id;
  account: Id;
  at: Iso;
  /** Deterministic: the same change always produces the same event id, so consumers can dedupe. */
  data: Record<string, string | number | null>;
}

const byKind: Record<Entry['kind'], EventType> = {
  earn: 'engagement.value.earned.v1',
  spend: 'engagement.value.spent.v1',
  reverse: 'engagement.value.reversed.v1',
  expire: 'engagement.value.expired.v1',
  adjust: 'engagement.value.adjusted.v1',
  opening: 'engagement.value.opened.v1',
};

export function eventsFor(d: Decision, ctx: { tenant: string; program: Id; now: Iso; previousStatus?: string }): Envelope[] {
  if (d.outcome !== 'applied') return [];
  const out: Envelope[] = [];
  for (const e of d.entries) {
    out.push({
      id: `${d.account.id}:${e.key}`, type: byKind[e.kind], tenant: ctx.tenant, program: ctx.program, account: d.account.id, at: e.at,
      data: { entry: e.id, delta: e.delta, balance_after: e.balanceAfter, source_type: e.sourceType, source_id: e.sourceId, undoes: e.undoes, approval: e.approvalId },
    });
  }
  for (const h of d.holds as Hold[]) {
    out.push({
      id: `${d.account.id}:hold:${h.id}:${h.state}`, type: 'engagement.hold.changed.v1', tenant: ctx.tenant, program: ctx.program, account: d.account.id,
      at: h.settledAt ?? h.createdAt, data: { hold: h.id, amount: h.amount, state: h.state },
    });
  }
  if (ctx.previousStatus && ctx.previousStatus !== d.account.status) {
    out.push({
      id: `${d.account.id}:status:${d.account.revision}`, type: 'engagement.account.status_changed.v1', tenant: ctx.tenant, program: ctx.program, account: d.account.id,
      at: ctx.now, data: { from: ctx.previousStatus, to: d.account.status },
    });
  }
  return out;
}

/** An event about an account that is not a ledger change (retention reminder, pseudonymization). Ids only. */
export function accountEvent(type: 'engagement.account.retention_reminder.v1' | 'engagement.account.pseudonymized.v1', ctx: { tenant: string; program: Id; account: Id; at: Iso }, data: Envelope['data'] = {}): Envelope {
  return { id: `${ctx.account}:${type}`, type, tenant: ctx.tenant, program: ctx.program, account: ctx.account, at: ctx.at, data };
}
