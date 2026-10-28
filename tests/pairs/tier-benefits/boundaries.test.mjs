import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('a benefit runs only while switched on and offered; only the owner changes benefits or tier-only rewards', () => {
  const ts = read('client-runtime-adapters/overlays/node/src/lib/engagement-runtime.ts');
  assert.match(ts, /boost: tierSet\.benefits\?\.boost === true && offered\(cov, "tier_boost"\)/);
  assert.match(ts, /if \(role !== "owner"\) throw new Error\("Tik savininkas gali keisti, kuriems lygiams skirtas prizas\."\)/);
  const php = read('client-runtime-adapters/overlays/php/almachaab-app/src/Engagement/Runtime.php');
  assert.match(php, /'boost' => !empty\(\$ben\['boost'\]\) && Coverage::offered\(\$cov, 'tier_boost'\)/);
  assert.match(php, /if \(\$role !== 'owner'\) throw new EngagementError\('owner_only', 'Tik savininkas gali keisti, kuriems lygiams skirtas prizas\.'\)/);
});

test('an override never lowers the tier and needs another person; no thank-you for a tier given by hand', () => {
  assert.match(read('engagement/packages/engagement-core/src/tiers.ts'), /rank\(override\.tier\) > rank\(earned\)/);
  assert.match(read('engagement/packages/engagement-core/src/approvals.ts'), /case 'tier_override':/);
  const store = read('engagement/adapters/sqlite/tiers.ts');
  assert.match(store, /if \(r\.change === 'up'\) this\.thank\(accountId, ladder, current, r\.tier, now\);/, 'thank-yous follow earned tiers only');
  assert.match(store, /this\.change\(String\(o\.account_id\), null, null, 'override', now, true\)/);
});

test('tier-only rewards are enforced where the voucher is made, not only on the page', () => {
  assert.match(read('engagement/adapters/sqlite/store.ts'), /member: rank\(this\.effectiveTierOf\(input\.accountId, input\.now\)\.tier\)/);
  assert.match(read('client-runtime-adapters/overlays/php/almachaab-app/src/Engagement/Store.php'), /'member' => \$rank\(\$this->effectiveTierOf\(\$in\['accountId'\], \$in\['now'\]\)\['tier'\]\)/);
  const caps = JSON.parse(read('client-runtime-adapters/kit-capabilities.json'));
  for (const r of ['node', 'php']) assert.ok(caps.runtimes[r].includes('tier_benefits'), r);
  const script = read('client-runtime-adapters/shared/engagement-review.html').split('<script>')[1].split('</script>')[0];
  assert.doesNotThrow(() => new Function(script));
  for (const a of ["action:'reward-tier'", "action:'tier-override-request'", "action:'tier-override-cancel'", "$('t-b-boost')"]) assert.ok(script.includes(a), a);
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(script));
});
