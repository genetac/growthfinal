import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { buildPhpKit, run, dispose } from '../../helpers/php-kit.mjs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('PHP kit: newsletters are ready only after a real test with the current settings, and stop again when they change', () => {
  const kit = buildPhpKit();
  try {
    const r = run('php', ['-f', join(kit, 'php-mail-readiness.php')], { cwd: kit });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    const out = JSON.parse(r.stdout);
    for (const name of ['fresh kit:', 'configured but untested:', 'failed test:', 'real test passed:', 'settings changed after switching on:', 'blocked addresses counted']) assert.ok(out.checks.some((c) => c.startsWith(name)), name);
  } finally { dispose(kit); }
});

test('both kits give the owner the same checklist and the same refusal', () => {
  const node = read('client-runtime-adapters/overlays/node/src/lib/marketing-email.ts');
  const php = read('client-runtime-adapters/overlays/php/almachaab-app/src/MarketingEmail.php');
  for (const key of ['service', 'real_test', 'sender', 'postal_address', 'unsubscribe_key', 'bounces', 'enabled']) {
    assert.ok(node.includes(`key: "${key}"`), `Node: ${key}`);
    assert.ok(php.includes(`$item('${key}'`), `PHP: ${key}`);
  }
  const msg = 'Pirmiausia išsiųskite bandomąjį laišką per naujienlaiškių paslaugą: be sėkmingo tikro bandymo naujienlaiškiai nesiunčiami.';
  assert.ok(node.includes(msg) && php.includes(msg));
  assert.ok(read('client-runtime-adapters/overlays/node/src/app/api/admin/engagement/route.ts').includes('readiness: await marketingReadiness()'));
  assert.ok(read('client-runtime-adapters/overlays/php/almachaab-app/src/Api/EngagementApi.php').includes("'readiness' => MarketingEmail::readiness()"));
  const contract = read('tests/client-runtime/node-engagement.mts');
  assert.ok(contract.includes('/bandomąjį laišką/') && contract.includes("[false, ['real_test']]"), 'the Node contract checks the refusal and the checklist');
});

test('the review page shows the checklist and the launch steps are documented', () => {
  const script = read('client-runtime-adapters/shared/engagement-review.html');
  assert.ok(script.includes('id="mk-ready"') && script.includes('data.marketing.readiness.items'));
  const js = script.split('<script>')[1].split('</script>')[0];
  assert.doesNotThrow(() => new Function(js));
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(js));
  const doc = read('docs/current/NEWSLETTER-LAUNCH.md');
  for (const s of ['SPF, DKIM', 'Bounces and spam complaints that arrive later', 'never against a real provider']) assert.ok(doc.includes(s), s);
});
