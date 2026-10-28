import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('D7: an imported ladder or referral policy never runs by itself in either kit', () => {
  const ts = read('client-runtime-adapters/overlays/node/src/lib/engagement-runtime.ts');
  assert.match(ts, /points\.ladder = tierSet\.enabled && offered\(cov, "tiers"\) \? ladderFrom\(\{ \.\.\.tierSet, benefits \}\) : null;/);
  assert.match(ts, /points\.referral = refSet\.enabled && offered\(cov, "referrals"\) \? referralPolicyFrom\(refSet\) : null;/);
  const php = read('client-runtime-adapters/overlays/php/almachaab-app/src/Engagement/Runtime.php');
  assert.match(php, /\$points\['ladder'\] = \$tierSet\['enabled'\] && Coverage::offered\(\$cov, 'tiers'\) \? self::ladderFrom\(\$tierSet\) : null;/);
  assert.match(php, /\$points\['referral'\] = \$refSet\['enabled'\] && Coverage::offered\(\$cov, 'referrals'\) \? self::referralPolicyFrom\(\$refSet\) : null;/);
});

test('D4: only a real provider test verifies newsletters; a test transport never does', () => {
  assert.match(read('client-runtime-adapters/overlays/node/src/lib/mail-services.ts'), /if \(result\.ok && cfg && !override\) await setSetting\("engagement:newsletter-verified"/);
  assert.match(read('client-runtime-adapters/overlays/php/almachaab-app/src/MailServices.php'), /if \(\$result\['ok'\] && \$cfg && !self::\$transport\) Settings::set\('engagement:newsletter-verified'/);
});

test('capabilities have one source that the kit builder copies; an exported version is re-signed exactly as first exported', () => {
  const caps = JSON.parse(read('client-runtime-adapters/kit-capabilities.json'));
  assert.deepEqual(Object.keys(caps.runtimes).sort(), ['node', 'php']);
  const builder = read('scripts/upgrade-client-kits.py');
  assert.match(builder, /out\['src\/lib\/kit-capabilities\.json'\]=kit_capabilities\('node'\)/);
  assert.match(builder, /out\['almachaab-app\/src\/Engagement\/kit-capabilities\.json'\]=kit_capabilities\('php'\)/);
  const bp = read('lib/engagement-blueprints.ts');
  assert.match(bp, /if \(i < 0\) throw new BlueprintError\('This version\\'s signed file can no longer be reproduced exactly/);
  assert.match(bp, /payloadFor\(cur, cur\.approvedAt \?\? now\(\), false\)/);
});

test('the admin page shows coverage and the file suggestions with textContent only; a file newer than the kit is provider work', () => {
  const page = read('client-runtime-adapters/shared/engagement-review.html');
  const script = page.split('<script>')[1].split('</script>')[0];
  assert.doesNotThrow(() => new Function(script));
  for (const id of ["$('coverage')", "$('provider-tasks')", "$('t-suggest')", "$('r-suggest')"]) assert.ok(script.includes(id), id);
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(script));
  assert.match(read('engagement/packages/engagement-core/src/coverage.ts'), /input\.fileCoverageVersion > COVERAGE_VERSION/);
});
