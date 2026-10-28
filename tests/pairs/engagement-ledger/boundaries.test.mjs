import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { assertAll } from '../../helpers/vendor-engine.mjs';

const root = new URL('../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('replays, key conflicts, overspending, stale views, self-approval and edits to history are all refused', () => {
  assertAll(assert, 'reusing a key|cannot overspend|stale|two connections|cannot be edited|nobody approves|self-approval|cool-off|database itself refuses|key_conflict|key conflict|append-only|cannot decide', 8);
});

test('things that must never exist are refused: cash, donations, alcohol rewards, luck, minors, unconfirmed health programs', () => {
  assertAll(assert, 'no cash value|never be rewards|restricted|health programs|members are adults|financial, gambling|luck|cannot be stored|alcohol', 6);
});

test('only the eligible part of an order earns', () => {
  assertAll(assert, 'eligible amount|purchase without|lacks|fixed purchase award', 3);
});

test('the vendored engine matches its lock; an edited, added or removed file is caught', async () => {
  const { verify } = await import(new URL('scripts/verify-vendored.mjs', root).href);
  assert.deepEqual(verify(), []);
  const scratch = mkdtempSync(join(tmpdir(), 'vendor-check-'));
  try {
    const copy = join(scratch, 'vendor');
    cpSync(new URL('vendor/growth-engagement', root).pathname, copy, { recursive: true, filter: (s) => !s.includes('node_modules') });
    const lock = new URL('vendor/growth-engagement.lock.json', root).pathname;
    const target = join(copy, 'packages/engagement-core/src/ledger.ts');
    writeFileSync(target, readFileSync(target, 'utf8') + '\n// edited downstream\n');
    assert.ok(verify(copy, lock).some((e) => e.includes('edited here instead of upstream: packages/engagement-core/src/ledger.ts')));
    writeFileSync(join(copy, 'extra.ts'), 'export {};');
    assert.ok(verify(copy, lock).some((e) => e.startsWith('not in the lock: extra.ts')));
    rmSync(join(copy, 'package.json'));
    assert.ok(verify(copy, lock).some((e) => e.startsWith('missing: package.json')));
    const r = spawnSync(process.execPath, [new URL('scripts/verify-vendored.mjs', root).pathname], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  } finally { rmSync(scratch, { recursive: true, force: true }); }
});

test('the kit never decrements a balance directly, never packages the engine database and keeps the old tables read-only', () => {
  const loyalty = read('client-runtime-adapters/overlays/node/src/lib/loyalty.ts');
  assert.ok(!/loyaltyProfile\.(update|updateMany|create)|loyaltyTransaction\.create|rewardRedemption\.(create|update)/.test(loyalty), 'no writes to the legacy loyalty tables');
  assert.ok(!/decrement|increment/.test(loyalty));
  const py = read('scripts/upgrade-client-kits.py');
  assert.match(py, /ENGINE_NODE_FILES/);
  assert.ok(!/engagement\.db/.test(py), 'the builder never touches a database file');
  assert.match(read('client-runtime-adapters/overlays/node/.gitignore'), /engagement\.db/, 'engagement.db is ignored by the kit');
});

test('the engine has no Node-only modules outside memory.ts and the adapters, so Workers can run it', () => {
  const dir = new URL('vendor/growth-engagement/packages/engagement-core/src/', root);
  for (const f of readdirSync(dir)) {
    const text = readFileSync(new URL(f, dir), 'utf8');
    assert.ok(!/from 'node:/.test(text), `${f} imports a Node built-in`);
  }
});
