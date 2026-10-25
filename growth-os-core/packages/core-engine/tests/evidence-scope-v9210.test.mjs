import test from 'node:test';
import assert from 'node:assert/strict';
import { createEvidenceClaim } from '../runtime.mjs';
import { validateEvidenceClaim } from '../../contracts/runtime.mjs';

const context = { now: () => '2026-08-14T10:00:00.000Z', idFactory: prefix => `${prefix}_scope_test` };

test('v9.21 evidence claims retain URL/dimension scope', () => {
  const claim = createEvidenceClaim({
    businessId: 'b1',
    field: 'website.page.title',
    value: 'Alma Chaab',
    provenance: 'direct-observation',
    provider: 'growth-os-website-observer',
    sourceUrl: 'https://example.lt/',
    scope: { url: 'https://example.lt/', role: 'home' },
    payloadHash: 'abc',
  }, context);
  assert.deepEqual(claim.scope, { url: 'https://example.lt/', role: 'home' });
  assert.equal(claim.payloadHash, 'abc');
  assert.equal(validateEvidenceClaim(claim).ok, true);
});
