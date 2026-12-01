/**
 * Tamper-evident activity log (migration 0081).
 *
 * `sealActivityLog` takes the oldest unsealed activity events (by created_at,
 * id), hashes them, and writes one seal that links to the previous seal's
 * hash, together with one `activity_event_chain` row per event, in a single
 * atomic batch. Triggers refuse any edit of an event and any delete of a
 * sealed one.
 *
 * `verifyActivityLog` recomputes every seal from the stored events and the
 * chain. A changed, removed or re-assigned sealed event, or an edited seal,
 * breaks verification at the first affected seal.
 *
 * Limit: someone with direct write access to the database could drop the
 * triggers and rebuild the whole chain. Copying the latest seal hash somewhere
 * the database cannot reach (`latestSeal`) closes that gap; until that copy is
 * automated it stays a documented manual step.
 */

export type SealDb = {
  prepare(query: string): { bind(...args: unknown[]): SealStatement };
  batch(statements: SealStatement[]): Promise<unknown>;
};
type SealStatement = {
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<unknown>;
};

type EventRow = { id: string; workspace_id: string; business_id: string | null; actor: string; action: string; detail: string; created_at: string };
type SealRow = { seq: number; event_count: number; first_created_at: string; last_created_at: string; events_hash: string; previous_hash: string; seal_hash: string; sealed_at: string };

export const GENESIS_HASH = '0'.repeat(64);
export const SEAL_BATCH_LIMIT = 500;
/** Events younger than this are left for the next run, so slow concurrent writers are not skipped. */
export const SEAL_SETTLE_MS = 60_000;

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** One canonical line per event; field order is fixed. */
export function canonicalEvent(row: EventRow) {
  return JSON.stringify([row.id, row.workspace_id, row.business_id ?? null, row.actor, row.action, row.detail, row.created_at]);
}

export async function eventsHash(rows: EventRow[]) {
  return sha256Hex(rows.map(canonicalEvent).join('\n'));
}

export async function sealHash(seal: Omit<SealRow, 'seal_hash'>) {
  return sha256Hex([seal.previous_hash, seal.seq, seal.event_count, seal.first_created_at, seal.last_created_at, seal.events_hash, seal.sealed_at].join('|'));
}

const EVENT_COLUMNS = 'e.id,e.workspace_id,e.business_id,e.actor,e.action,e.detail,e.created_at';

export async function latestSeal(db: SealDb): Promise<SealRow | null> {
  return db.prepare('SELECT * FROM activity_event_seals ORDER BY seq DESC LIMIT 1').bind().first<SealRow>();
}

/** Seal the next batch of settled, unsealed events. Returns the new seal, or null when there is nothing to seal. */
export async function sealActivityLog(db: SealDb, options: { now?: Date; limit?: number } = {}): Promise<SealRow | null> {
  const now = options.now || new Date();
  const limit = Math.max(1, Math.min(SEAL_BATCH_LIMIT, options.limit || SEAL_BATCH_LIMIT));
  const settledBefore = new Date(now.getTime() - SEAL_SETTLE_MS).toISOString();
  const { results: rows } = await db.prepare(
    `SELECT ${EVENT_COLUMNS} FROM activity_events e WHERE e.created_at <= ? AND NOT EXISTS (SELECT 1 FROM activity_event_chain c WHERE c.event_id = e.id) ORDER BY e.created_at, e.id LIMIT ?`,
  ).bind(settledBefore, limit).all<EventRow>();
  if (!rows.length) return null;
  const previous = await latestSeal(db);
  const draft = {
    seq: (previous?.seq || 0) + 1,
    event_count: rows.length,
    first_created_at: rows[0].created_at,
    last_created_at: rows[rows.length - 1].created_at,
    events_hash: await eventsHash(rows),
    previous_hash: previous?.seal_hash || GENESIS_HASH,
    sealed_at: now.toISOString(),
  };
  const seal: SealRow = { ...draft, seal_hash: await sealHash(draft) };
  // seq is the primary key, so a concurrent sealer with the same seq fails the whole batch and nothing is written.
  await db.batch([
    db.prepare('INSERT INTO activity_event_seals (seq,event_count,first_created_at,last_created_at,events_hash,previous_hash,seal_hash,sealed_at) VALUES (?,?,?,?,?,?,?,?)')
      .bind(seal.seq, seal.event_count, seal.first_created_at, seal.last_created_at, seal.events_hash, seal.previous_hash, seal.seal_hash, seal.sealed_at),
    db.prepare('INSERT INTO activity_event_chain (event_id,seal_seq) SELECT value, ? FROM json_each(?)').bind(seal.seq, JSON.stringify(rows.map(row => row.id))),
  ]);
  return seal;
}

export type ActivityLogVerification = {
  ok: boolean;
  seals: number;
  events: number;
  unsealed: number;
  latestSealHash: string;
  broken: null | { seq: number; reason: 'seal-link' | 'seal-hash' | 'event-count' | 'events-hash' | 'sequence' };
};

/** Recompute every seal from the stored events. Stops at the first break. */
export async function verifyActivityLog(db: SealDb): Promise<ActivityLogVerification> {
  const { results: seals } = await db.prepare('SELECT * FROM activity_event_seals ORDER BY seq').bind().all<SealRow>();
  let previousHash = GENESIS_HASH;
  let events = 0;
  let broken: ActivityLogVerification['broken'] = null;
  for (const [index, seal] of seals.entries()) {
    const fail = (reason: NonNullable<ActivityLogVerification['broken']>['reason']) => { broken = { seq: seal.seq, reason }; };
    if (seal.seq !== index + 1) { fail('sequence'); break; }
    if (seal.previous_hash !== previousHash) { fail('seal-link'); break; }
    const { seal_hash: stored, ...rest } = seal;
    if (await sealHash(rest) !== stored) { fail('seal-hash'); break; }
    const { results: chained } = await db.prepare('SELECT COUNT(*) AS n FROM activity_event_chain WHERE seal_seq = ?').bind(seal.seq).all<{ n: number }>();
    const { results: rows } = await db.prepare(
      `SELECT ${EVENT_COLUMNS} FROM activity_event_chain c JOIN activity_events e ON e.id = c.event_id WHERE c.seal_seq = ? ORDER BY e.created_at, e.id`,
    ).bind(seal.seq).all<EventRow>();
    if (Number(chained[0]?.n || 0) !== seal.event_count || rows.length !== seal.event_count) { fail('event-count'); break; }
    if (await eventsHash(rows) !== seal.events_hash) { fail('events-hash'); break; }
    events += rows.length;
    previousHash = stored;
  }
  const unsealed = await db.prepare('SELECT COUNT(*) AS n FROM activity_events e WHERE NOT EXISTS (SELECT 1 FROM activity_event_chain c WHERE c.event_id = e.id)').bind().first<{ n: number }>();
  return { ok: broken === null, seals: seals.length, events, unsealed: Number(unsealed?.n || 0), latestSealHash: seals.length ? seals[seals.length - 1].seal_hash : GENESIS_HASH, broken };
}
