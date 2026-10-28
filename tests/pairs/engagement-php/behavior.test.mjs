import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { buildPhpKit, run, dispose } from '../../helpers/php-kit.mjs';

const kit = buildPhpKit();
test.after(() => dispose(kit));

test('the PHP port reproduces every golden vector of the TypeScript engine', () => {
  const r = run('php', [join(kit, 'local-test/vectors.php'), join(kit, 'local-test/vectors')]);
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const out = JSON.parse(r.stdout);
  assert.equal(out.status, 'PASS');
  assert.equal(out.ledgerScenarios, 5);
  assert.ok(out.vectorsChecked >= 140, `only ${out.vectorsChecked} vectors were compared`);
});

test('the PHP kit runs the whole customer-value flow on its own SQLite file', () => {
  const r = run('php', ['-f', join(kit, 'php-engagement.php')], { cwd: kit });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const out = JSON.parse(r.stdout);
  assert.equal(out.status, 'PASS');
  for (const name of ['boot:', 'enrolment:', 'earning:', 'redeem', 'signed configuration:', 'merge:', 'erasure and 24-month retention']) {
    assert.ok(out.checks.some((c) => c.startsWith(name)), `missing check: ${name}`);
  }
});

test('the PHP kit exposes the same member and admin routes as the Node kit', async () => {
  const { readFileSync } = await import('node:fs');
  const routes = readFileSync(join(kit, 'almachaab-app/routes.php'), 'utf8');
  for (const route of ['/api/me/loyalty/enrol', '/api/me/erase', '/api/me/redeem', '/api/admin/engagement', '/api/cron/engagement-reconcile', '/api/cron/retention']) assert.ok(routes.includes(route), route);
  const cron = readFileSync(join(kit, 'almachaab-app/cron.php'), 'utf8');
  for (const cmd of ["'engagement-reconcile'", "'retention'"]) assert.ok(cron.includes(cmd), cmd);
});
