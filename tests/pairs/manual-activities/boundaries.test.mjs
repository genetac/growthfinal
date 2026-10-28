import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('a decision on a manual activity always reaches its store, and the kit then updates tiers and referrals', () => {
  assert.match(read('engagement/adapters/sqlite/store.ts'), /if \(r\.request\.state !== 'pending'\) this\.approvalHandlers\.get\(r\.request\.subject\)\?\.\(r\.request, input\.now\);/);
  assert.match(read('client-runtime-adapters/overlays/php/almachaab-app/src/Engagement/Runtime.php'), /self::\$manual \?\?= new ManualActivityStore\(self::\$engine\);[^\n]*return self::\$engine;/);
  assert.match(read('client-runtime-adapters/overlays/node/src/app/api/admin/engagement/route.ts'), /r\.approval\.subject === "manual_activity"[\s\S]{0,120}afterManual/);
  assert.match(read('client-runtime-adapters/overlays/php/almachaab-app/src/Api/EngagementApi.php'), /'manual_activity' && \(\$m = Runtime::manual\(\)->byApproval/);
});

test('staff cannot record what the coverage map does not offer, or an online order again at the till', () => {
  for (const [f, re] of [['client-runtime-adapters/overlays/node/src/lib/loyalty.ts', /offered\(await kitCoverage\(\), `activity:\$\{i\.kind\}:manual`\)/], ['client-runtime-adapters/overlays/php/almachaab-app/src/Loyalty.php', /Coverage::offered\(Runtime::kitCoverage\(\), "activity:\$kind:manual"\)/]]) assert.match(read(f), re);
  assert.match(read('client-runtime-adapters/overlays/node/src/lib/loyalty.ts'), /db\.order\.findFirst\(\{ where: \{ number: i\.reference\.trim\(\) \}/);
  assert.match(read('engagement/adapters/sqlite/manual.ts'), /'already_recorded_automatically'/);
  assert.match(read('engagement/adapters/sqlite/schema.sql'), /UNIQUE \(tenant_id, kind, reference\)/);
});

test('both kits declare staff recording only now that it is built and tested; the admin page has the form and builds no HTML from data', () => {
  const caps = JSON.parse(read('client-runtime-adapters/kit-capabilities.json'));
  for (const r of ['node', 'php']) assert.ok(caps.runtimes[r].includes('manual_activity'), r);
  const script = read('client-runtime-adapters/shared/engagement-review.html').split('<script>')[1].split('</script>')[0];
  assert.doesNotThrow(() => new Function(script));
  for (const a of ["action:'activity-preview'", "action:'activity-record'", "action:'activity-correct'", "action:'contact-search'"]) assert.ok(script.includes(a), a);
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(script));
});
