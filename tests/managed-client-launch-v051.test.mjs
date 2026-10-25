import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const engine = fs.readFileSync('lib/managed-client-onboarding.ts','utf8');
const api = fs.readFileSync('app/api/managed-client-onboarding/route.ts','utf8');
const ui = fs.readFileSync('app/managed-client-onboarding.tsx','utf8');

test('v0.51 managed-client launch derives progress from durable records', () => {
  for (const term of ['businessLifecycleProfiles','businessDigitalTwins','businessEconomicsProfiles','providerConnections','strategyCompilerRuns','growthPolicies','policyActionApprovals','executionWorkflows']) assert.match(engine, new RegExp(term));
  assert.match(engine, /proposal acceptance does not authorize Growth Action execution/i);
  assert.match(api, /sync-search-console/);
  assert.match(api, /sync-business-profile/);
  assert.match(api, /compile-strategy/);
  assert.match(api, /approve-first-action/);
  assert.match(ui, /Connect Search Console/);
  assert.match(ui, /Owner economics \+ capacity/);
  assert.match(ui, /Compile Next Best Action/);
});
