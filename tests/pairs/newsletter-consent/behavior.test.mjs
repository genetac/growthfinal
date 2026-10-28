import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertAll } from '../../helpers/engine.mjs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('a hard bounce blocks the address; a temporary failure does not', () => {
  assertAll(assert, 'hard bounce', 1);
});

test('members switch newsletters on and off themselves, in both runtimes; every change is a consent record', () => {
  const node = read('client-runtime-adapters/overlays/node/src/app/api/me/newsletter/route.ts');
  assert.match(node, /export async function GET/);
  assert.match(node, /recordConsent\(c\.id, "marketing_email", b\.subscribe \? "granted" : "withdrawn", \{ version: "member-page-v1", source: "member-page"/);
  const php = read('client-runtime-adapters/overlays/php/almachaab-app/src/Api/CustomerApi.php');
  assert.match(php, /public static function newsletterPost[\s\S]*recordConsent\(\$c\['id'\], 'marketing_email', \$b\['subscribe'\] \? 'granted' : 'withdrawn'/);
  const routes = read('client-runtime-adapters/overlays/php/almachaab-app/routes.php');
  for (const r of ["'GET', '#^/api/me/newsletter$#'", "'POST', '#^/api/me/newsletter$#'"]) assert.ok(routes.includes(r), r);
  assert.match(read('client-runtime-adapters/overlays/node/src/components/site/AccountClient.tsx'), /function NewsletterSwitch/);
});

test('staff record a customer’s yes or no, and block an address by hand, from the review page', () => {
  const page = read('client-runtime-adapters/shared/engagement-review.html');
  for (const a of ["'consent-record'", "'suppress-address'"]) assert.ok(page.includes(a), a);
  for (const f of ['client-runtime-adapters/overlays/node/src/app/api/admin/engagement/route.ts', 'client-runtime-adapters/overlays/php/almachaab-app/src/Api/EngagementApi.php']) {
    const s = read(f);
    assert.ok(s.includes('consent-record') && s.includes('suppress-address'), f);
    assert.match(s, /source['"]?\s*(:|=>)\s*[`'"]staff:/);
  }
});
