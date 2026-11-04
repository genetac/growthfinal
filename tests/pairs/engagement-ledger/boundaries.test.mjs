import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assertAll } from '../../helpers/engine.mjs';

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

test('the kits get the engine straight from engagement/: same code, only import extensions changed, and a recorded content digest', () => {
  const r = spawnSync('python3', [fileURLToPath(new URL('scripts/upgrade-client-kits.py', root)), '--emit-engine', mkdtempSync(join(tmpdir(), 'engine-copy-'))], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const provenance = JSON.parse(r.stdout);
  assert.equal(provenance.version, JSON.parse(read('engagement/package.json')).version);
  assert.match(provenance.contentSha256, /^[0-9a-f]{64}$/);
  const scratch = mkdtempSync(join(tmpdir(), 'engine-copy-'));
  try {
    spawnSync('python3', [fileURLToPath(new URL('scripts/upgrade-client-kits.py', root)), '--emit-engine', scratch]);
    const source = read('engagement/packages/engagement-core/src/ledger.ts');
    const copy = readFileSync(join(scratch, 'src/lib/engagement/packages/engagement-core/src/ledger.ts'), 'utf8');
    assert.equal(copy.split('\n').slice(2).join('\n'), source.replace(/((?:from|import)\s*\(?\s*['"])(\.{1,2}\/[^'"]+?)\.ts(['"])/g, '$1$2$3'));
    assert.match(copy, /Edit engagement\/, not this copy/);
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
  const dir = new URL('engagement/packages/engagement-core/src/', root);
  for (const f of readdirSync(dir)) {
    const text = readFileSync(new URL(f, dir), 'utf8');
    assert.ok(!/from 'node:/.test(text), `${f} imports a Node built-in`);
  }
});
