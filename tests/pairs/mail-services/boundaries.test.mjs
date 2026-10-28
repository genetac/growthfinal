import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');
const ts = read('client-runtime-adapters/overlays/node/src/lib/mail-services.ts');
const php = read('client-runtime-adapters/overlays/php/almachaab-app/src/MailServices.php');

test('only the owner changes the service or sends a test, in both runtimes', () => {
  assert.match(ts, /export async function saveMailService[\s\S]{0,200}if \(role !== "owner"\) throw/);
  assert.match(ts, /export async function testMailService[\s\S]{0,200}if \(role !== "owner"\) throw/);
  assert.match(php, /public static function save[\s\S]{0,200}if \(\$role !== 'owner'\) throw/);
  assert.match(php, /public static function test[\s\S]{0,200}if \(\$role !== 'owner'\) throw/);
});

test('a password or API key is never sent back to the browser and is stored encrypted', () => {
  const viewTs = ts.split('export async function mailServices')[1].split('function validate')[0];
  assert.ok(!/pass:/.test(viewTs.replace(/passwordSet/g, '')), 'the view has no password field');
  const viewPhp = php.split('public static function view()')[1].split('private static function validate')[0];
  assert.ok(!/'pass' =>/.test(viewPhp), 'the PHP view has no password field');
  assert.match(ts, /next\.pass = pass \? encryptSecret\(pass\) : cur\.pass/);
  assert.match(php, /\$next\['pass'\] = \$pass !== null \? Vault::encrypt\(\$pass\) : \$cur\['pass'\]/);
});

test('unencrypted connections are refused, and the connection always requires TLS', () => {
  assert.match(ts, /v\.port === 25 && !v\.secure/);
  assert.match(php, /\$v\['port'\] === 25 && !\$v\['secure'\]/);
  assert.match(ts, /requireTLS: !cfg\.secure, tls: \{ minVersion: "TLSv1\.2" \}/);
  assert.match(read('client-runtime-adapters/overlays/php/almachaab-app/src/Smtp.php'), /STARTTLS/);
});

test('order e-mails never move to the newsletter service, and newsletters fall back to the main service only when no separate one is on', () => {
  assert.match(ts, /if \(target === "newsletter"\) \{\s*const nl = await newsletterStored\(\);\s*if \(!nl\.useMain && nl\.enabled/);
  assert.match(php, /if \(\$target === 'newsletter'\) \{\s*\$n = self::newsletterStored\(\);\s*if \(!\$n\['useMain'\] && \$n\['enabled'\]/);
  assert.match(ts, /headers: target === "newsletter" \? presetOf\(preset\)\?\.newsletterHeaders \?\? \{\} : \{\}/);
});
