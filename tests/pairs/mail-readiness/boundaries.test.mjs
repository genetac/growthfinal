import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('switching on and every batch are gated by the real test; only a recording test transport skips it', () => {
  const node = read('client-runtime-adapters/overlays/node/src/lib/marketing-email.ts');
  const php = read('client-runtime-adapters/overlays/php/almachaab-app/src/MarketingEmail.php');
  assert.equal((node.match(/if \(!\(await realTestPassed\(\)\)\) throw new MarketingError\(NOT_VERIFIED\);/g) || []).length, 2, 'Node: switching on and sending');
  assert.equal((php.match(/if \(!self::realTestPassed\(\)\) throw new HttpError\(409, self::NOT_VERIFIED\);/g) || []).length, 2, 'PHP: switching on and sending');
  assert.match(node, /if \(transportOverride \|\| mailTransportIsTest\(\)\) return true;/);
  assert.match(php, /if \(self::\$transport !== null \|\| MailServices::\$transport !== null\) return true;/);
  // A test transport never records a verification (D4), so it cannot make a real kit ready.
  assert.match(read('client-runtime-adapters/overlays/node/src/lib/mail-services.ts'), /if \(result\.ok && cfg && !override\) await setSetting\("engagement:newsletter-verified"/);
  assert.match(read('client-runtime-adapters/overlays/php/almachaab-app/src/MailServices.php'), /if \(\$result\['ok'\] && \$cfg && !self::\$transport\) Settings::set\('engagement:newsletter-verified'/);
});

test('order e-mails never read the newsletter switch, and the checklist shows no secrets or addresses', () => {
  for (const f of ['client-runtime-adapters/overlays/node/src/lib/mail.ts', 'client-runtime-adapters/overlays/php/almachaab-app/src/Mail.php']) {
    const src = read(f);
    assert.ok(!/marketing-email|MarketingEmail|newsletter-verified/.test(src), `${f} does not depend on newsletters`);
  }
  const both = read('client-runtime-adapters/overlays/node/src/lib/marketing-email.ts') + read('client-runtime-adapters/overlays/php/almachaab-app/src/MarketingEmail.php');
  const readiness = both.slice(both.indexOf('marketingReadiness'));
  assert.ok(!/\.pass\b|\['pass'\]/.test(readiness.slice(0, 3000)), 'no password in the Node checklist');
  assert.match(read('engagement/adapters/sqlite/campaigns.ts'), /SELECT COUNT\(DISTINCT email_hash\) AS n FROM eng_suppressions/);
});
