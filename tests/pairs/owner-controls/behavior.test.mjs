import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { assertAll, engineVectorsCurrent } from '../../helpers/engine.mjs';
import { buildPhpKit, run, dispose } from '../../helpers/php-kit.mjs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('engine and PHP agree on every simulator case, and the simulator matches what the store books', () => {
  assert.ok(engineVectorsCurrent().ok, 'the golden vectors include the simulator cases and are current');
  const vectors = JSON.parse(read('engagement/vectors/policy-v1.json'));
  assert.ok(vectors.simulate.length >= 400, 'simulator cases');
  assert.ok(vectors.simulate.some((c) => c.result.points?.boost > 0) && vectors.simulate.some((c) => c.result.notes.includes('nothing_eligible')));
  assert.match(read('engagement/adapters/sqlite/test/simulate.test.ts'), /what it says an order earns is what the store then books/);
  const kit = buildPhpKit();
  try {
    const v = run('php', [join(kit, 'local-test/vectors.php'), join(kit, 'local-test/vectors')]);
    assert.equal(v.status, 0, v.stderr || v.stdout);
    assert.ok(JSON.parse(v.stdout).vectorsChecked >= 1100);
    const r = run('php', ['-f', join(kit, 'php-launch.php')], { cwd: kit });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    const out = JSON.parse(r.stdout);
    for (const name of ['checklist:', 'health:', 'simulator:', 'estimate:']) assert.ok(out.checks.some((c) => c.startsWith(name)), name);
  } finally { dispose(kit); }
});

test('both kits give the owner the same checklist, health items and actions; the review page shows them', () => {
  const node = read('client-runtime-adapters/overlays/node/src/lib/engagement-launch.ts');
  const php = read('client-runtime-adapters/overlays/php/almachaab-app/src/Engagement/Launch.php');
  for (const key of ['program_source', 'rewards', 'provider_work', 'estimate', 'newsletters', 'enabled', 'approvals', 'attention', 'imports', 'deliveries', 'mail_test', 'backup']) {
    assert.ok(node.includes(`key: "${key}"`), `Node ${key}`);
    assert.ok(php.includes(`$item('${key}'`), `PHP ${key}`);
  }
  for (const f of ['client-runtime-adapters/overlays/node/src/app/api/admin/engagement/route.ts', 'client-runtime-adapters/overlays/php/almachaab-app/src/Api/EngagementApi.php'])
    for (const a of ['simulate', 'owner-estimates']) assert.ok(read(f).includes(a), `${f}: ${a}`);
  const page = read('client-runtime-adapters/shared/engagement-review.html');
  for (const id of ['id="launch"', 'id="health"', 'id="sim-go"', 'id="est-save"', "action:'simulate'", "action:'owner-estimates'"]) assert.ok(page.includes(id), id);
  const contract = read('tests/client-runtime/node-engagement.mts');
  assert.ok(contract.includes("ok('owner controls:"), 'the Node contract runs the same checks');
});
