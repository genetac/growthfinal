import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertAll } from '../../helpers/vendor-engine.mjs';

test('an ambiguous match is never merged; two funded accounts cannot merge without an approval made for exactly that pair', () => {
  assertAll(assert, 'ambiguous order is never merged|matching: user first|two funded accounts need an approved transfer|solo mode needs the operator|merge: consent follows', 5);
});

test('merge history is kept and cannot be edited', () => {
  assertAll(assert, 'merge: an account only one contact|history cannot be edited', 2);
});

test('the review page builds its DOM from text, never from markup', () => {
  const page = readFileSync(new URL('../../../client-runtime-adapters/shared/engagement-review.html', import.meta.url), 'utf8');
  assert.ok(!/innerHTML|insertAdjacentHTML|document\.write|eval\(/.test(page));
  assert.match(page, /robots" content="noindex,nofollow"/);
});

test('a member cannot read another member through the member routes: they take the user from the session, never from the request', () => {
  const root = new URL('../../../client-runtime-adapters/overlays/node/src/app/api/me/', import.meta.url);
  for (const f of ['loyalty/route.ts', 'redeem/route.ts', 'loyalty/enrol/route.ts', 'erase/route.ts']) {
    const text = readFileSync(new URL(f, root), 'utf8');
    assert.match(text, /getCurrentUser\(\)/, f);
    assert.ok(!/body\.(userId|contactId|accountId)|searchParams\.get\(["'](user|contact|account)/.test(text), `${f} must not accept a person from the request`);
  }
});
