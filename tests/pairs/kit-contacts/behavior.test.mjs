import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { assertAll } from '../../helpers/vendor-engine.mjs';

test('one contact per real person: phone-only customers earn, orders join the right person, a funded-by-one merge re-points', () => {
  assertAll(assert, 'backfill: a phone-only|backfill: one contact per real person|backfill reuses existing|merge: an account only one contact|identifiers are normalised|duplicate candidates', 5);
});

test('the kit review page and admin routes for customers exist and share one API shape', async () => {
  const root = new URL('../../../', import.meta.url);
  for (const f of ['client-runtime-adapters/shared/engagement-review.html', 'client-runtime-adapters/overlays/node/src/app/api/admin/engagement/route.ts', 'client-runtime-adapters/overlays/node/src/app/api/admin/customers/route.ts'])
    assert.ok(existsSync(new URL(f, root)), f);
  const { readFileSync } = await import('node:fs');
  const page = readFileSync(new URL('client-runtime-adapters/shared/engagement-review.html', root), 'utf8');
  const script = page.split('<script>')[1].split('</script>')[0];
  assert.doesNotThrow(() => new Function(script));
  for (const action of ['merge-plan', 'merge-request', 'merge', 'review-resolve', 'use-voucher', 'decide']) assert.ok(script.includes(action), action);
});
