// PostgreSQL adapter. Each command runs in one transaction that first sets the
// tenant for row-level security, then locks the account row (FOR UPDATE) so
// concurrent commands for the same member queue behind each other.
// Works with any client exposing query(text, params) -> { rows } (PGlite, pg).

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  decideCommand, eventsFor, lookupsFor,
  type Account, type Command, type Decision, type Entry, type Hold, type Lot, type ProgramPolicy,
} from '../../packages/engagement-core/src/index.ts';

export interface Sql { query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: T[]; affectedRows?: number; rowCount?: number | null }> }

export const schemaSql = () => readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
export const rolesSql = () => readFileSync(new URL('./roles.sql', import.meta.url), 'utf8');

type Row = Record<string, any>;
const n = (v: unknown) => Number(v);
const t = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());
const changed = (r: { affectedRows?: number; rowCount?: number | null }) => r.affectedRows ?? r.rowCount ?? 0;

const toAccount = (r: Row): Account => ({
  id: r.id, programId: r.program_id, status: r.status, balance: n(r.balance), held: n(r.held), debt: n(r.debt),
  totals: { earned: n(r.earned), spent: n(r.spent), expired: n(r.expired), reversed: n(r.reversed), adjusted: n(r.adjusted) },
  lastActivityAt: t(r.last_activity_at), revision: n(r.revision),
});
const toEntry = (r: Row): Entry => ({
  id: r.id, accountId: r.account_id, kind: r.kind, delta: n(r.delta), balanceAfter: n(r.balance_after), heldAfter: n(r.held_after),
  key: r.key, sourceType: r.source_type, sourceId: r.source_id, undoes: r.undoes, approvalId: r.approval_id, note: r.note, actor: r.actor,
  at: t(r.at)!, lotEffects: r.lot_effects,
});
const toLot = (r: Row): Lot => ({ id: r.id, accountId: r.account_id, entryId: r.entry_id, original: n(r.original), remaining: n(r.remaining), earnedAt: t(r.earned_at)!, expiresAt: t(r.expires_at), state: r.state });
const toHold = (r: Row): Hold => ({ id: r.id, accountId: r.account_id, amount: n(r.amount), state: r.state, key: r.key, createdAt: t(r.created_at)!, expiresAt: t(r.expires_at)!, settledAt: t(r.settled_at) });

export class PgEngagement {
  sql: Sql;
  constructor(sql: Sql) { this.sql = sql; }

  async inTenant<T>(tenant: string, fn: () => Promise<T>): Promise<T> {
    await this.sql.query('begin');
    try {
      await this.sql.query("select set_config('app.tenant_id', $1, true)", [tenant]);
      const out = await fn();
      await this.sql.query('commit');
      return out;
    } catch (e) {
      await this.sql.query('rollback');
      throw e;
    }
  }

  addProgram(tenant: string, id: string, config: Record<string, unknown> & { key: string; status: string }) {
    return this.inTenant(tenant, () => this.sql.query('insert into eng_programs (id, tenant_id, key, config, status) values ($1,$2,$3,$4,$5)', [id, tenant, config.key, JSON.stringify(config), config.status]));
  }

  enrol(tenant: string, programId: string, subject: { type: 'contact' | 'organization'; id: string }): Promise<Account> {
    return this.inTenant(tenant, async () => {
      const id = randomUUID();
      await this.sql.query(`insert into eng_accounts (id, tenant_id, program_id, subject_type, subject_id, status, balance, held, debt, earned, spent, expired, reversed, adjusted, revision)
        values ($1,$2,$3,$4,$5,'active',0,0,0,0,0,0,0,0,0) on conflict (tenant_id, program_id, subject_type, subject_id) do nothing`, [id, tenant, programId, subject.type, subject.id]);
      const { rows } = await this.sql.query('select * from eng_accounts where program_id = $1 and subject_type = $2 and subject_id = $3', [programId, subject.type, subject.id]);
      return toAccount(rows[0]);
    });
  }

  run(tenant: string, accountId: string, command: Command, now = new Date().toISOString()): Promise<Decision> {
    return this.inTenant(tenant, async () => {
      const q = (text: string, p: unknown[]) => this.sql.query<Row>(text, p).then((r) => r.rows);
      const [row] = await q('select * from eng_accounts where id = $1 for update', [accountId]);
      if (!row) throw new Error('account_not_found'); // includes "belongs to another tenant"
      const account = toAccount(row);
      const [prog] = await q('select config from eng_programs where id = $1', [account.programId]);
      const c = prog.config;
      const policy: ProgramPolicy = { unit: c.unit, expiry: c.expiry, shortfall: c.shortfall, holdMinutes: c.holdMinutes };
      const lots = (await q("select * from eng_lots where account_id = $1 and state = 'open'", [accountId])).map(toLot);
      const holds = (await q("select * from eng_holds where account_id = $1 and state = 'held'", [accountId])).map(toHold);
      const need = lookupsFor(command);
      const prior = need.entryKey ? (await q('select * from eng_entries where account_id = $1 and key = $2', [accountId, need.entryKey]))[0] : undefined;
      const priorHold = need.holdKey ? (await q('select * from eng_holds where account_id = $1 and key = $2', [accountId, need.holdKey]))[0] : undefined;
      const target = need.targetEntryId ? (await q('select * from eng_entries where id = $1 and account_id = $2', [need.targetEntryId, accountId]))[0] : undefined;
      const targetLots = target ? (await q('select * from eng_lots where entry_id = $1', [target.id])).map(toLot) : undefined;
      const undone = target ? n((await q('select coalesce(sum(abs(delta)),0) as s from eng_entries where undoes = $1', [target.id]))[0].s) : undefined;

      const d = decideCommand({ view: { account, lots, holds }, prior: prior && toEntry(prior), priorHold: priorHold && toHold(priorHold), target: target && toEntry(target), targetLots, alreadyUndone: undone },
        command, { now, policy, newId: () => randomUUID() });
      if (d.outcome !== 'applied') return d;

      const a = d.account;
      const up = await this.sql.query(`update eng_accounts set status=$1, balance=$2, held=$3, debt=$4, earned=$5, spent=$6, expired=$7, reversed=$8, adjusted=$9, last_activity_at=$10, revision=$11
        where id=$12 and revision=$13`, [a.status, a.balance, a.held, a.debt, a.totals.earned, a.totals.spent, a.totals.expired, a.totals.reversed, a.totals.adjusted, a.lastActivityAt, a.revision, a.id, account.revision]);
      if (changed(up) !== 1) throw new Error('stale_revision');
      let [{ s: seq }] = await q('select coalesce(max(seq),0) as s from eng_entries where account_id = $1', [a.id]);
      seq = n(seq);
      for (const e of d.entries) {
        await q(`insert into eng_entries (id, tenant_id, account_id, seq, kind, delta, balance_after, held_after, key, source_type, source_id, undoes, approval_id, note, actor, lot_effects, at)
          values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
        [e.id, tenant, a.id, ++seq, e.kind, e.delta, e.balanceAfter, e.heldAfter, e.key, e.sourceType, e.sourceId, e.undoes, e.approvalId, e.note, e.actor, JSON.stringify(e.lotEffects), e.at]);
      }
      for (const l of d.lots) {
        await q(`insert into eng_lots (id, tenant_id, account_id, entry_id, original, remaining, earned_at, expires_at, state) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
          on conflict (id) do update set remaining = excluded.remaining, state = excluded.state`, [l.id, tenant, l.accountId, l.entryId, l.original, l.remaining, l.earnedAt, l.expiresAt, l.state]);
      }
      for (const h of d.holds) {
        await q(`insert into eng_holds (id, tenant_id, account_id, amount, state, key, created_at, expires_at, settled_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
          on conflict (id) do update set state = excluded.state, settled_at = excluded.settled_at`, [h.id, tenant, h.accountId, h.amount, h.state, h.key, h.createdAt, h.expiresAt, h.settledAt]);
      }
      for (const ev of eventsFor(d, { tenant, program: a.programId, now, previousStatus: account.status })) {
        await q('insert into eng_outbox (id, tenant_id, type, payload) values ($1,$2,$3,$4) on conflict (id) do nothing', [ev.id, tenant, ev.type, JSON.stringify(ev)]);
      }
      return d;
    });
  }

  history(tenant: string, accountId: string) {
    return this.inTenant(tenant, async () => {
      const q = (text: string) => this.sql.query<Row>(text, [accountId]).then((r) => r.rows);
      const [a] = await q('select * from eng_accounts where id = $1');
      return {
        account: toAccount(a),
        entries: (await q('select * from eng_entries where account_id = $1 order by seq')).map(toEntry),
        lots: (await q('select * from eng_lots where account_id = $1')).map(toLot),
        holds: (await q('select * from eng_holds where account_id = $1')).map(toHold),
      };
    });
  }
}
