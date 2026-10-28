import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MemoryStore, eventsFor } from '../../engagement-core/src/index.ts';

// Small validator for the subset of JSON Schema these contracts use.
function validate(schema: any, v: any, path = '$'): string[] {
  const e: string[] = [];
  const types = schema.type ? [].concat(schema.type) : null;
  const kind = v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;
  if (types && !types.some((t: string) => t === kind || (t === 'number' && kind === 'integer'))) return [`${path}: ${kind} not ${types}`];
  if (schema.enum && !schema.enum.includes(v)) e.push(`${path}: not in enum`);
  if ('const' in schema && schema.const !== v) e.push(`${path}: not const`);
  for (const rule of schema.allOf ?? []) if (validate(rule.if, v, path).length === 0) e.push(...validate(rule.then, v, path));
  if (schema.pattern && !new RegExp(schema.pattern).test(v)) e.push(`${path}: pattern`);
  if (schema.minLength && v.length < schema.minLength) e.push(`${path}: too short`);
  if (kind === 'object') {
    for (const r of schema.required ?? []) if (!(r in v)) e.push(`${path}.${r}: required`);
    for (const [k, val] of Object.entries(v)) {
      const sub = schema.properties?.[k] ?? (typeof schema.additionalProperties === 'object' ? schema.additionalProperties : null);
      if (!sub && schema.additionalProperties === false) e.push(`${path}.${k}: not allowed`);
      else if (sub) e.push(...validate(sub, val, `${path}.${k}`));
    }
  }
  return e;
}

const envelope = JSON.parse(readFileSync(new URL('../events/envelope.schema.json', import.meta.url), 'utf8'));
const inbound = JSON.parse(readFileSync(new URL('../events/inbound-activity.schema.json', import.meta.url), 'utf8'));

test('every event the engine emits matches the published envelope', () => {
  const s = new MemoryStore({ unit: 'points', expiry: { mode: 'after_days', days: 1 }, shortfall: 'block', holdMinutes: 30 }, () => '2026-01-01T00:00:00.000Z');
  const a = s.open('p1');
  const ctx = { tenant: 't1', program: 'p1', now: '2026-01-01T00:00:00.000Z' };
  const all = [
    s.run(a.id, { type: 'earn', key: 'k1', amount: 50, sourceType: 'orders', sourceId: 'o1' }),
    s.run(a.id, { type: 'hold', key: 'h1', amount: 10 }),
    s.run(a.id, { type: 'expire' }, '2026-01-03T00:00:00.000Z'),
  ].flatMap((d) => eventsFor(d, ctx));
  assert.ok(all.length >= 3);
  for (const ev of all) assert.deepEqual(validate(envelope, ev), [], JSON.stringify(ev));
  const ids = all.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('inbound activities are checked before the engine sees them', () => {
  assert.deepEqual(validate(inbound, { id: 'o1', kind: 'purchase', source: 'orders', at: '2026-01-01T00:00:00Z', amountMinor: 1250, eligibleAmountMinor: 1000, currency: 'EUR' }), []);
  assert.ok(validate(inbound, { id: 'o1', kind: 'purchase', source: 'orders', at: '2026-01-01T00:00:00Z', amountMinor: 1250 }).some((m) => m.includes('eligibleAmountMinor: required')), 'a purchase without an eligible amount is refused');
  assert.deepEqual(validate(inbound, { id: 'v1', kind: 'visit', source: 'checkins', at: '2026-01-01T00:00:00Z' }), []);
  assert.ok(validate(inbound, { id: 'o1', kind: 'purchase', source: 'orders', at: 'x', amountMinor: 12.5 }).length > 0);
  assert.ok(validate(inbound, { id: 'o1', kind: 'purchase', source: 'orders', at: 'x', email: 'a@b.c' }).some((m) => m.includes('not allowed')));
});
