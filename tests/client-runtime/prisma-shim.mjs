// A small stand-in for the kit's Prisma client, backed by the kit's real SQLite schema (db/seed.sql).
// It exists because the Prisma query engine cannot be downloaded in every environment; it implements
// only the calls the engagement modules make. It is NOT a substitute for running the kit on real Prisma:
// see tests/client-runtime/README.md.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const DATE_COLUMNS = new Set(['createdAt', 'updatedAt', 'paidAt', 'prepSetAt', 'usedAt']);
const cuid = () => 'c' + randomBytes(11).toString('hex');

export function createShim(databaseFile, seedSql) {
  const sql = new DatabaseSync(databaseFile);
  if (seedSql) sql.exec(readFileSync(seedSql, 'utf8'));
  const fromRow = (row) => {
    if (!row) return row;
    const out = {};
    for (const [k, v] of Object.entries(row)) out[k] = DATE_COLUMNS.has(k) && v !== null ? new Date(typeof v === 'number' ? v : /^\d+$/.test(String(v)) ? Number(v) : String(v).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(v)) ? '' : 'Z')) : k === 'active' || k === 'marketingConsent' || k === 'isRead' ? Boolean(v) : v;
    return out;
  };
  const toDb = (v) => (v instanceof Date ? v.getTime() : typeof v === 'boolean' ? (v ? 1 : 0) : v);
  const matches = (row, where = {}) => Object.entries(where).every(([k, cond]) => {
    if (k === 'OR' || k === 'AND') return true; // callers that use them filter again in code
    const v = row[k];
    if (cond === null || typeof cond !== 'object' || cond instanceof Date) return cond instanceof Date ? v?.getTime() === cond.getTime() : v === cond;
    return Object.entries(cond).every(([op, x]) => {
      if (op === 'not') return x === null ? v !== null : v !== x;
      if (op === 'gte') return v >= x;
      if (op === 'gt') return v > x;
      if (op === 'lt') return v < x;
      if (op === 'in') return x.includes(v);
      if (op === 'startsWith') return String(v).startsWith(x);
      return true;
    });
  });
  const table = (name, { joins = (r) => r } = {}) => {
    const all = () => sql.prepare(`SELECT * FROM "${name}"`).all().map(fromRow).map(joins);
    const sorted = (rows, orderBy) => {
      const list = Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : [];
      return [...rows].sort((a, b) => { for (const o of list) { const [k, d] = Object.entries(o)[0]; if (a[k] < b[k]) return d === 'desc' ? 1 : -1; if (a[k] > b[k]) return d === 'desc' ? -1 : 1; } return 0; });
    };
    const api = {
      findMany: async ({ where, orderBy, take } = {}) => sorted(all().filter((r) => matches(r, where)), orderBy).slice(0, take ?? undefined),
      findFirst: async ({ where, orderBy } = {}) => sorted(all().filter((r) => matches(r, where)), orderBy)[0] ?? null,
      findUnique: async ({ where }) => all().find((r) => matches(r, where)) ?? null,
      findUniqueOrThrow: async ({ where }) => { const r = all().find((x) => matches(x, where)); if (!r) throw new Error(`${name} not found`); return r; },
      count: async ({ where } = {}) => all().filter((r) => matches(r, where)).length,
      create: async ({ data }) => {
        const row = { id: cuid(), createdAt: new Date(), updatedAt: new Date(), ...data };
        const cols = sql.prepare(`PRAGMA table_info("${name}")`).all().map((c) => c.name);
        const keys = Object.keys(row).filter((k) => cols.includes(k));
        sql.prepare(`INSERT INTO "${name}" (${keys.map((k) => `"${k}"`).join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...keys.map((k) => toDb(row[k])));
        return fromRow(sql.prepare(`SELECT * FROM "${name}" WHERE id = ?`).get(row.id));
      },
      update: async ({ where, data }) => {
        const row = all().find((r) => matches(r, where));
        if (!row) throw new Error(`${name} not found`);
        const keys = Object.keys(data);
        sql.prepare(`UPDATE "${name}" SET ${keys.map((k) => `"${k}" = ?`).join(',')} WHERE id = ?`).run(...keys.map((k) => toDb(data[k])), row.id);
        return fromRow(sql.prepare(`SELECT * FROM "${name}" WHERE id = ?`).get(row.id));
      },
      delete: async ({ where }) => { const row = all().find((r) => matches(r, where)); sql.prepare(`DELETE FROM "${name}" WHERE id = ?`).run(row.id); return row; },
      deleteMany: async ({ where } = {}) => { const rows = all().filter((r) => matches(r, where)); for (const r of rows) sql.prepare(`DELETE FROM "${name}" WHERE id = ?`).run(r.id); return { count: rows.length }; },
      upsert: async ({ where, create, update }) => ((await api.findUnique({ where })) ? api.update({ where, data: update }) : api.create({ data: create })),
      groupBy: async ({ by, where, _max }) => {
        const groups = new Map();
        for (const r of all().filter((x) => matches(x, where))) {
          const k = by.map((b) => r[b]).join('|');
          const g = groups.get(k) ?? { ...Object.fromEntries(by.map((b) => [b, r[b]])), _max: Object.fromEntries(Object.keys(_max).map((m) => [m, null])) };
          for (const m of Object.keys(_max)) if (!g._max[m] || r[m] > g._max[m]) g._max[m] = r[m];
          groups.set(k, g);
        }
        return [...groups.values()];
      },
    };
    return api;
  };
  // Settings use `key` as the identity, not `id`.
  const setting = (() => {
    const t = table('Setting');
    const row = (key) => fromRow(sql.prepare('SELECT * FROM "Setting" WHERE key = ?').get(key));
    return {
      ...t,
      findUnique: async ({ where }) => row(where.key) ?? null,
      findMany: async ({ where } = {}) => sql.prepare('SELECT * FROM "Setting"').all().map(fromRow).filter((r) => matches(r, where?.key ? { key: where.key } : {})),
      create: async ({ data }) => { sql.prepare('INSERT INTO "Setting" (key, value, updatedAt) VALUES (?,?,?)').run(data.key, data.value, Date.now()); return row(data.key); },
      upsert: async ({ where, create, update }) => { sql.prepare('INSERT INTO "Setting" (key, value, updatedAt) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt').run(where.key, (update ?? create).value, Date.now()); return row(where.key); },
    };
  })();
  const menuItem = table('MenuItem', { joins: (r) => ({ ...r, category: fromRow(sql.prepare('SELECT * FROM "Category" WHERE id = ?').get(r.categoryId)) }) });
  const db = {
    user: table('User'), order: table('Order'), reward: table('Reward'), rewardRedemption: table('RewardRedemption'),
    pushSubscription: table('PushSubscription'), loyaltyProfile: table('LoyaltyProfile'), loyaltyTransaction: table('LoyaltyTransaction'),
    category: table('Category'), menuItem, setting, settings: table('Settings'),
    $disconnect: async () => {},
  };
  return { db, sql };
}
