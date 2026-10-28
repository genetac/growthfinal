import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');
const NODE_RT = 'client-runtime-adapters/overlays/node/src/lib/engagement-runtime.ts';
const PHP_RT = 'client-runtime-adapters/overlays/php/almachaab-app/src/Engagement/Runtime.php';

test('only the owner changes tiers or referral awards, in both kits', () => {
  const ts = read(NODE_RT), php = read(PHP_RT);
  assert.match(ts, /if \(role !== "owner"\) throw new Error\("Tik savininkas gali keisti lygius\."\)/);
  assert.match(ts, /if \(role !== "owner"\) throw new Error\("Tik savininkas gali keisti rekomendacijų programą\."\)/);
  assert.match(php, /if \(\$role !== 'owner'\) throw new EngagementError\('owner_only', 'Tik savininkas gali keisti lygius\.'\)/);
  assert.match(php, /if \(\$role !== 'owner'\) throw new EngagementError\('owner_only', 'Tik savininkas gali keisti rekomendacijų programą\.'\)/);
  for (const f of ['client-runtime-adapters/overlays/node/src/app/api/admin/engagement/route.ts', 'client-runtime-adapters/overlays/php/almachaab-app/src/Api/EngagementApi.php'])
    for (const a of ['tier-settings', 'referral-settings']) assert.ok(read(f).includes(a), `${f}: ${a}`);
});

test('a referral can be blocked but never paid twice; the referred person is never trusted for who referred them', () => {
  const store = read('engagement/adapters/sqlite/referrals.ts');
  assert.match(store, /if \(prior\) return \{ ok: true as const, referral: toRow\(prior\), replayed: true \}/, 'one referral per person per program');
  assert.match(store, /flags\.push\('existing_customer'\)/);
  assert.match(read('engagement/adapters/sqlite/schema.sql'), /UNIQUE \(program_id, referee_contact_id\)/);
  const enrol = read('client-runtime-adapters/overlays/node/src/app/api/me/loyalty/enrol/route.ts');
  assert.match(enrol, /enrolMember\(user\.id, \{/);
  assert.ok(!/contactId:\s*b\./.test(enrol), 'the member is the signed-in user, never a contact id from the request');
  assert.match(read('client-runtime-adapters/overlays/php/almachaab-app/src/Api/CustomerApi.php'), /Loyalty::enrolMember\(\$u\['id'\], \[/);
});

test('both kits limit tiers to 4 and store euros as cents; the admin page has both forms and builds no HTML from data', () => {
  assert.match(read('engagement/packages/engagement-core/src/tiers.ts'), /export const KIT_MAX_TIERS = 4;/);
  assert.match(read('client-runtime-adapters/overlays/php/almachaab-app/src/Engagement/Tiers.php'), /public const KIT_MAX_TIERS = 4;/);
  assert.match(read(NODE_RT), /s\.basis === "spend" \? Math\.round\(t\.threshold \* 100\)/);
  assert.match(read(PHP_RT), /\$s\['basis'\] === 'spend' \? \(float\) \$t\['threshold'\] \* 100/);
  const page = read('client-runtime-adapters/shared/engagement-review.html');
  const script = page.split('<script>')[1].split('</script>')[0];
  assert.doesNotThrow(() => new Function(script));
  for (const a of ["action:'tier-settings'", "action:'referral-settings'", "$('t-levels')", "$('referrals')"]) assert.ok(script.includes(a), a);
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(script), 'DOM is built with textContent only');
});

test('Growth OS shows tiers and referrals as built, with what is still missing', async () => {
  const units = read('lib/engagement-units.ts');
  for (const id of ['VALUE-TIERS-3', 'VALUE-REFER-4']) {
    const block = units.split(`id: '${id}'`)[1].split("id: '")[0];
    assert.match(block, /status: 'built'/, id);
    assert.match(block, /Not deployed to any client\./, id);
  }
  // Revised 28 October 2026 (Phases 6-7): the gaps this test once pinned were closed; it now checks that each unit says what it does and that it is not deployed.
  assert.match(units.split("id: 'VALUE-TIERS-3'")[1].split("id: '")[0], /benefit/);
  assert.match(units.split("id: 'VALUE-REFER-4'")[1].split("id: '")[0], /referral|code/);
});
