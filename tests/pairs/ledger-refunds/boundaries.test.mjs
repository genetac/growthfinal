import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('a refund can never exceed the order or go without a reference, in either kit', () => {
  const ts = read('client-runtime-adapters/overlays/node/src/lib/loyalty.ts');
  assert.match(ts, /if \(amountMinor > totalMinor\) throw new Error\("Grąžinama suma negali viršyti užsakymo sumos\."\)/);
  assert.match(ts, /if \(!input\.reference\.trim\(\)\) throw new Error/);
  const php = read('client-runtime-adapters/overlays/php/almachaab-app/src/Loyalty.php');
  assert.match(php, /if \(\$amount > \$total\) throw new HttpError\(400, 'Grąžinama suma negali viršyti užsakymo sumos\.'\)/);
  for (const f of ['client-runtime-adapters/overlays/node/src/app/api/admin/engagement/route.ts', 'client-runtime-adapters/overlays/php/almachaab-app/src/Api/EngagementApi.php'])
    for (const a of ['order-refund', 'order-explain']) assert.ok(read(f).includes(a), `${f}: ${a}`);
});

test('refund rows are append-only; referral payouts go back only on a full refund; the gap is never raised twice', () => {
  const schema = read('engagement/adapters/sqlite/schema.sql');
  assert.match(schema, /eng_refunds_no_update BEFORE UPDATE ON eng_refunds/);
  assert.match(schema, /eng_refunds_no_delete BEFORE DELETE ON eng_refunds/);
  assert.match(read('client-runtime-adapters/overlays/node/src/lib/loyalty.ts'), /const referralsReversed = r\.full \? referrals\.onReversed/);
  assert.match(read('client-runtime-adapters/overlays/php/almachaab-app/src/Loyalty.php'), /\$r\['full'\] \? Runtime::referrals\(\)->onReversed/);
  assert.match(read('engagement/adapters/sqlite/store.ts'), /awardToTakeBack\(num\(e\.delta\), undone \+ unrec, share\)/);
});

test('the PHP kit copies its database before the first migration; the Node contract can run on the real Prisma Client', () => {
  assert.match(read('client-runtime-adapters/overlays/php/almachaab-app/src/Engagement/Runtime.php'), /VACUUM INTO/);
  const contract = read('tests/client-runtime/node-engagement.mts');
  assert.match(contract, /process\.env\.REAL_PRISMA_DIR/);
  assert.match(contract, /await shim\.reward\.create\(/, 'Prisma queries run only when awaited; the contract awaits them');
  assert.match(read('scripts/prepare-real-prisma.mjs'), /engineType      = "client"/);
});
