import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { assertAll, engineVectorsCurrent, schemaModuleCurrent } from '../../helpers/engine.mjs';
import { buildPhpKit, run, dispose } from '../../helpers/php-kit.mjs';

test('engine: consent at send time, one-click unsubscribe, approvals, batch limits, nobody twice', () => {
  assertAll(assert, '^campaign:', 5);
  assert.ok(engineVectorsCurrent().ok, 'the golden vectors include the campaign rules and are current');
  assert.ok(schemaModuleCurrent().ok, 'the schema module includes the campaign tables');
});

test('PHP kit: reproduces the campaign vectors and runs a whole campaign on its own SQLite file', () => {
  const kit = buildPhpKit();
  try {
    const v = run('php', [join(kit, 'local-test/vectors.php'), join(kit, 'local-test/vectors')]);
    assert.equal(v.status, 0, v.stderr || v.stdout);
    assert.ok(JSON.parse(v.stdout).vectorsChecked >= 170, 'campaign vectors are replayed');
    const r = run('php', ['-f', join(kit, 'php-marketing.php')], { cwd: kit });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    const out = JSON.parse(r.stdout);
    for (const name of ['switching on:', 'campaign:', 'message:', 'unsubscribe:', 'erasure and switching off:']) assert.ok(out.checks.some((c) => c.startsWith(name)), name);
  } finally { dispose(kit); }
});

test('both kits expose the same campaign actions, unsubscribe page and scheduled job', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');
  const nodeAdmin = read('client-runtime-adapters/overlays/node/src/app/api/admin/engagement/route.ts');
  const phpAdmin = read('client-runtime-adapters/overlays/php/almachaab-app/src/Api/EngagementApi.php');
  for (const a of ['marketing-settings', 'campaign-create', 'campaign-dry-run', 'campaign-approve', 'campaign-send', 'campaign-cancel']) { assert.ok(nodeAdmin.includes(`"${a}"`), 'node ' + a); assert.ok(phpAdmin.includes(`'${a}'`), 'php ' + a); }
  const routes = read('client-runtime-adapters/overlays/php/almachaab-app/routes.php');
  for (const r of ["'GET', '#^/api/unsubscribe$#'", "'POST', '#^/api/unsubscribe$#'", '/api/cron/campaigns']) assert.ok(routes.includes(r), r);
  assert.match(read('client-runtime-adapters/overlays/php/almachaab-app/cron.php'), /case 'campaigns':/);
  assert.match(read('client-runtime-adapters/overlays/node/src/app/api/unsubscribe/route.ts'), /export async function POST/);
  assert.match(read('client-runtime-adapters/overlays/node/src/app/api/cron/campaigns/route.ts'), /x-cron-secret/);
  const page = read('client-runtime-adapters/shared/engagement-review.html');
  const script = page.split('<script>')[1].split('</script>')[0];
  assert.doesNotThrow(() => new Function(script));
  for (const a of ['campaign-create', 'campaign-dry-run', 'campaign-approve', 'campaign-send', 'marketing-settings']) assert.ok(script.includes(`'${a}'`), a);
  assert.match(read('scripts/upgrade-client-kits.py'), /adapters\/sqlite\/campaigns\.ts/);
});
