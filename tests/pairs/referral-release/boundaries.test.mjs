import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('self-referral and a second referral of one person can never be released; other flags only if the owner allows them', () => {
  const core = read('engagement/packages/engagement-core/src/referrals.ts');
  assert.match(core, /if \(flags\.includes\('self_referral'\) \|\| flags\.includes\('already_referred'\)\) return 'never_releasable';/);
  assert.match(read('client-runtime-adapters/overlays/php/almachaab-app/src/Engagement/Referrals.php'), /in_array\('self_referral', \$flags, true\) \|\| in_array\('already_referred', \$flags, true\)\) return 'never_releasable'/);
  assert.match(read('engagement/packages/engagement-core/src/approvals.ts'), /case 'referral_release':/);
});

test('a release is decided by another person; a waiting request is not duplicated; a release pays only for activity after the referral and before its deadline', () => {
  const store = read('engagement/adapters/sqlite/referrals.ts');
  assert.match(store, /if \(prior\?\.state === 'pending'\) return \{ ok: true as const, approval: prior, replayed: true \}/);
  assert.match(store, /AND v\.reversed_at IS NULL AND v\.at >= \?/);
  assert.match(store, /if \(r\.lapsesAt && Date\.parse\(String\(v\.at\)\) >= Date\.parse\(r\.lapsesAt\)\) break;/);
  assert.match(store, /state IN \('joined','blocked'\)/, 'only unpaid referrals can be cancelled');
});

test('both kits expose release and cancel to staff and choose releasable blocks in owner settings; the page builds no HTML from data', () => {
  for (const f of ['client-runtime-adapters/overlays/node/src/app/api/admin/engagement/route.ts', 'client-runtime-adapters/overlays/php/almachaab-app/src/Api/EngagementApi.php'])
    for (const a of ['referral-release-request', 'referral-cancel']) assert.ok(read(f).includes(a), `${f}: ${a}`);
  const script = read('client-runtime-adapters/shared/engagement-review.html').split('<script>')[1].split('</script>')[0];
  assert.doesNotThrow(() => new Function(script));
  for (const a of ["action:'referral-release-request'", "action:'referral-cancel'", "$('r-rel-email')"]) assert.ok(script.includes(a), a);
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(script));
});
