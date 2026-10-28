import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fixture } from '../../helpers/stage-fixture.mjs';

const require = createRequire(import.meta.url);
const { validateArchive } = require('../../test-workflow.cjs');
const pass = "const test=require('node:test');test('controlled',()=>{});\n";
const fail = "const test=require('node:test');test('controlled failure',()=>{throw Error('no')});\n";

test('a kept test cannot change silently, and a file at a deleted path must be the restored original', () => {
  const f = fixture();
  try {
    assert.equal(f.node(['scripts/complete-test-pair.mjs', 'a']).status, 0);
    assert.equal(f.node(['scripts/archive-test-stage.mjs']).status, 0);
    writeFileSync(join(f.dir, 'tests/pairs/a/behavior.test.cjs'), pass + '// edited\n');
    let r = f.node(['tests/run-all-tests.cjs', '--regression']);
    assert.notEqual(r.status, 0); assert.match(r.stderr, /Archived test changed/);
    const ledgerFile = join(f.dir, 'tests/archive/stage-1.json');
    const ledger = JSON.parse(readFileSync(ledgerFile, 'utf8'));
    ledger.files[0].state = 'deleted';
    writeFileSync(ledgerFile, JSON.stringify(ledger));
    r = f.node(['tests/run-all-tests.cjs']);
    assert.notEqual(r.status, 0); assert.match(r.stderr, /restored from Git history/);
  } finally { rmSync(f.dir, { recursive: true, force: true }); }
});

test('a stage with an active pair or a failing test (its own or a regression test) is not closed', () => {
  let f = fixture();
  try {
    const r = f.node(['scripts/archive-test-stage.mjs']);
    assert.notEqual(r.status, 0); assert.match(r.stderr, /active pairs/);
    assert.ok(existsSync(join(f.dir, 'tests/pairs/a/behavior.test.cjs')));
  } finally { rmSync(f.dir, { recursive: true, force: true }); }
  f = fixture({ behavior: fail, boundaries: pass });
  try {
    const reg = JSON.parse(readFileSync(join(f.dir, 'tests/pairs/registry.json'), 'utf8'));
    reg.pairs[0].status = 'completed'; reg.pairs[0].receipt = 'tests/completed/a-1.json';
    writeFileSync(join(f.dir, 'tests/pairs/registry.json'), JSON.stringify(reg));
    const r = f.node(['scripts/archive-test-stage.mjs']);
    assert.notEqual(r.status, 0); assert.match(r.stderr, /did not pass cleanly/);
    assert.equal(existsSync(join(f.dir, 'tests/archive/stage-1.json')), false);
  } finally { rmSync(f.dir, { recursive: true, force: true }); }
  const ledger = { schemaVersion: 1, stage: 1, status: 'archived', lastRun: { total: 1, passed: 1, failed: 0, skipped: 0, cancelled: 0 }, files: [{ path: 'tests/x.test.mjs', sha256: 'a'.repeat(64), state: 'retired' }] };
  assert.throws(() => validateArchive(ledger), /reason/);
  assert.throws(() => validateArchive({ ...ledger, lastRun: { total: 2, passed: 1, failed: 1, skipped: 0, cancelled: 0 } }), /last passing run/);
});
