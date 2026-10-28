import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { assertAll, engineVectorsCurrent, schemaModuleCurrent } from '../../helpers/engine.mjs';
import { buildPhpKit, run, dispose } from '../../helpers/php-kit.mjs';

test('engine: a blocked referral is released after approval and paid for a qualifying order made while it was blocked; cancel; migration', () => {
  assertAll(assert, '^referral release:', 3);
  assert.ok(engineVectorsCurrent().ok, 'the release rules are in the golden vectors');
  assert.ok(schemaModuleCurrent().ok);
});

test('PHP kit: release with approval, cancellation and the self-referral limit on its own SQLite file', () => {
  const kit = buildPhpKit();
  try {
    const r = run('php', ['-f', join(kit, 'php-referral-release.php')], { cwd: kit });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    for (const p of ['release:', 'cancel and limits:']) assert.ok(JSON.parse(r.stdout).checks.some((c) => c.startsWith(p)), p);
  } finally { dispose(kit); }
});
