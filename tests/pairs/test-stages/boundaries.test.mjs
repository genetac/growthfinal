import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fixture } from '../../helpers/stage-fixture.mjs';

const require = createRequire(import.meta.url);
const { validateArchive } = require('../../test-workflow.cjs');
const pass = "const test=require('node:test');test('controlled',()=>{});\n";
const fail = "const test=require('node:test');test('controlled failure',()=>{throw Error('no')});\n";

test('a finished test is never run again: restoring it, or copying it under a new name, is refused', () => {
  const f = fixture();
  try {
    assert.equal(f.node(['scripts/complete-test-pair.mjs', 'a']).status, 0);
    assert.equal(f.node(['scripts/archive-test-stage.mjs']).status, 0);
    mkdirSync(join(f.dir, 'tests/pairs/a'), { recursive: true });
    writeFileSync(join(f.dir, 'tests/pairs/a/behavior.test.cjs'), pass);
    let r = f.node(['tests/run-all-tests.cjs']);
    assert.notEqual(r.status, 0); assert.match(r.stderr, /finished in stage 1 and deleted/);
    rmSync(join(f.dir, 'tests/pairs/a'), { recursive: true });
    mkdirSync(join(f.dir, 'tests/pairs/b'), { recursive: true });
    for (const role of ['behavior', 'boundaries']) writeFileSync(join(f.dir, `tests/pairs/b/${role}.test.cjs`), pass);
    const reg = JSON.parse(readFileSync(join(f.dir, 'tests/pairs/registry.json'), 'utf8'));
    reg.pairs.push({ id: 'b', purpose: 'the same test again', status: 'active', tests: ['behavior', 'boundaries'].map((role) => ({ role, path: `tests/pairs/b/${role}.test.cjs` })) });
    writeFileSync(join(f.dir, 'tests/pairs/registry.json'), JSON.stringify(reg));
    r = f.node(['tests/run-all-tests.cjs']);
    assert.notEqual(r.status, 0); assert.match(r.stderr, /is a copy of tests\/pairs\/a\//);
  } finally { rmSync(f.dir, { recursive: true, force: true }); }
});

test('a stage with an active pair or a failing test is not closed, and nothing is deleted', () => {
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
    assert.ok(existsSync(join(f.dir, 'tests/pairs/a/behavior.test.cjs')), 'a failing stage keeps its files');
  } finally { rmSync(f.dir, { recursive: true, force: true }); }
  const ledger = { schemaVersion: 1, stage: 1, status: 'archived', lastRun: { total: 1, passed: 1, failed: 0, skipped: 0, cancelled: 0 }, files: [{ path: 'tests/x.test.mjs', sha256: 'a'.repeat(64), state: 'retired' }] };
  assert.throws(() => validateArchive(ledger), /reason/);
  assert.throws(() => validateArchive({ ...ledger, lastRun: { total: 2, passed: 1, failed: 1, skipped: 0, cancelled: 0 } }), /last passing run/);
});
