import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildPhpKit, run, dispose } from '../../helpers/php-kit.mjs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('PHP kit: a provider is connected by hand, keys are stored encrypted, a test message goes out, newsletters can use their own service', () => {
  const kit = buildPhpKit();
  try {
    const r = run('php', ['-f', join(kit, 'php-marketing.php')], { cwd: kit });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    assert.ok(JSON.parse(r.stdout).checks.some((c) => c.startsWith('mail services:')));
  } finally { dispose(kit); }
});

test('both kits offer the same providers with the same connection details', () => {
  const ts = read('client-runtime-adapters/overlays/node/src/lib/mail-services.ts');
  const php = read('client-runtime-adapters/overlays/php/almachaab-app/src/MailServices.php');
  const tsRows = [...ts.matchAll(/\{ id: "([a-z0-9-]+)", name: "[^"]+", host: "([^"]*)", port: (\d+), secure: (true|false)/g)].map((m) => m.slice(1).join('|'));
  const phpRows = [...php.matchAll(/\['id' => '([a-z0-9-]+)', 'name' => '[^']+', 'host' => '([^']*)', 'port' => (\d+), 'secure' => (true|false)/g)].map((m) => m.slice(1).join('|'));
  assert.ok(tsRows.length >= 12, `${tsRows.length} providers`);
  assert.deepEqual(phpRows, tsRows);
  for (const id of ['gmail', 'microsoft365', 'brevo', 'sendgrid', 'mailgun-eu', 'ses', 'postmark', 'mailjet', 'zoho', 'custom']) assert.ok(tsRows.some((r) => r.startsWith(id + '|')), id);
});

test('the admin panel has the mail service form and test button in both runtimes', () => {
  const page = read('client-runtime-adapters/shared/engagement-review.html');
  const script = page.split('<script>')[1].split('</script>')[0];
  assert.doesNotThrow(() => new Function(script));
  for (const a of ["'mail-service-save'", "'mail-service-test'", 'svcForm']) assert.ok(script.includes(a), a);
  for (const f of ['client-runtime-adapters/overlays/node/src/app/api/admin/engagement/route.ts', 'client-runtime-adapters/overlays/php/almachaab-app/src/Api/EngagementApi.php'])
    for (const a of ['mail-service-save', 'mail-service-test']) assert.ok(read(f).includes(a), `${f}: ${a}`);
});
