import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('the member switch acts only on the signed-in member and needs an e-mail address to say yes', () => {
  const node = read('client-runtime-adapters/overlays/node/src/app/api/me/newsletter/route.ts');
  assert.match(node, /const user = await getCurrentUser\(\);\s*if \(!user\) return NextResponse\.json\(\{ error: "unauthorized" \}, \{ status: 401 \}\)/);
  assert.ok(!/contactId|userId:\s*b\./.test(node), 'nothing about who is taken from the request');
  assert.match(node, /if \(b\.subscribe && !c\.emailNorm\)/);
  const php = read('client-runtime-adapters/overlays/php/almachaab-app/src/Api/CustomerApi.php').split('public static function newsletterPost')[1].split('public static function')[0];
  assert.match(php, /\$u = self::user\(\);/);
  assert.match(php, /if \(\$b\['subscribe'\] && !\$c\['emailNorm'\]\)/);
});

test('staff cannot record a yes for someone without an address, or for a merged record; blocking needs a real address', () => {
  for (const f of ['client-runtime-adapters/overlays/node/src/app/api/admin/engagement/route.ts', 'client-runtime-adapters/overlays/php/almachaab-app/src/Api/EngagementApi.php']) {
    const s = read(f);
    assert.match(s, /Šis klientas neturi el\. pašto adreso/);
    assert.match(s, /mergedInto/);
    assert.match(s, /Įveskite tikrą el\. pašto adresą/);
  }
});

test('only a permanent refusal (5xx for the recipient) blocks an address; timeouts and login errors do not', () => {
  const ts = read('client-runtime-adapters/overlays/node/src/lib/marketing-email.ts');
  assert.match(ts, /permanent: r\.state === "failed" &&/);
  const php = read('client-runtime-adapters/overlays/php/almachaab-app/src/MailServices.php');
  assert.match(php, /'permanent' => \$state === 'failed' && str_starts_with\(\$e->getMessage\(\), 'Recipient refused'\)/);
  assert.match(read('client-runtime-adapters/overlays/php/almachaab-app/src/Smtp.php'), /Recipient refused: /);
  assert.match(read('engagement/adapters/sqlite/campaigns.ts'), /if \(!result\.ok && result\.permanent\) this\.suppress/);
});
