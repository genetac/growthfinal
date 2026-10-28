import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('opening the unsubscribe link changes nothing; only the button (POST) unsubscribes', () => {
  const node = read('client-runtime-adapters/overlays/node/src/app/api/unsubscribe/route.ts');
  const get = node.split('export async function GET')[1].split('export async function POST')[0];
  assert.ok(!/unsubscribe\(/.test(get), 'GET never calls unsubscribe');
  const php = read('client-runtime-adapters/overlays/php/almachaab-app/src/Api/UnsubscribeApi.php');
  const phpGet = php.split('public static function get()')[1].split('public static function post()')[0];
  assert.ok(!/MarketingEmail::unsubscribe/.test(phpGet), 'PHP GET never unsubscribes');
  for (const src of [node, php]) assert.match(src, /noindex/);
});

test('marketing e-mail is off by default, only the owner switches it on, and sending refuses while off', () => {
  const node = read('client-runtime-adapters/overlays/node/src/lib/marketing-email.ts');
  const php = read('client-runtime-adapters/overlays/php/almachaab-app/src/MarketingEmail.php');
  assert.match(node, /const DEFAULTS: MarketingSettings = \{ enabled: false/);
  assert.match(php, /'enabled' => false/);
  assert.match(node, /if \(role !== "owner"\) throw/);
  assert.match(php, /if \(\$role !== 'owner'\) throw/);
  assert.match(node, /if \(!s\.enabled\) throw new MarketingError/);
  assert.match(php, /if \(!\$s\['enabled'\]\) throw new HttpError\(409/);
  // the old win-back campaign still never sends e-mail: marketing e-mail goes only through campaigns
  assert.match(read('client-runtime-adapters/overlays/node/src/lib/crm.ts'), /if\(opts\.sendEmail!==false\)throw/);
  assert.match(read('client-runtime-adapters/overlays/php/almachaab-app/src/Loyalty.php'), /Reklaminiai laiškai išjungti/);
});

test('the body is text and every message says who sends it, from where, and how to stop', () => {
  for (const f of ['client-runtime-adapters/overlays/node/src/lib/marketing-email.ts', 'client-runtime-adapters/overlays/php/almachaab-app/src/MarketingEmail.php']) {
    const s = read(f);
    assert.match(s, /List-Unsubscribe-Post/, f);
    assert.match(s, /List-Unsubscribe=One-Click/, f);
    assert.match(s, /postalAddress/, f);
    assert.match(s, /Atsisakyti naujienlaiškių/, f);
  }
  assert.match(read('client-runtime-adapters/overlays/php/almachaab-app/src/Smtp.php'), /preg_match\('\/\[\\r\\n\]\/', \(string\) \$value\)\) throw new SmtpFailure\('failed', 'Invalid message header'\)/);
  // order and account e-mails are untouched: they never pass through the campaign code
  assert.ok(!/marketing-email|MarketingEmail/.test(read('client-runtime-adapters/overlays/php/almachaab-app/src/Mail.php')));
});

test('suppressions are append-only and kept by address hash, so erasure and merges do not undo an unsubscribe', () => {
  const schema = read('engagement/adapters/sqlite/schema.sql');
  assert.match(schema, /CREATE TRIGGER IF NOT EXISTS eng_suppressions_no_delete/);
  assert.match(schema, /CREATE TRIGGER IF NOT EXISTS eng_suppressions_no_update/);
  assert.match(schema, /email_hash TEXT NOT NULL/);
  assert.ok(!/contact_id/.test(schema.split('CREATE TABLE IF NOT EXISTS eng_suppressions')[1].split(');')[0]), 'a suppression is not tied to a contact record');
  const units = read('lib/engagement-units.ts');
  assert.match(units, /id: 'KIT-CRM-2'[\s\S]*?status: 'built'/);
  assert.match(units, /not yet tried against a real mail provider/);
});
