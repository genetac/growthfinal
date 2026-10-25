import test from 'node:test';
import assert from 'node:assert/strict';
import { routeKey, canRun, sanitizeAiJob, rolePolicy, canRolePerform } from '../runtime.mjs';
test('route verification key includes route/provider/fingerprint', () => assert.equal(routeKey('client-review',{provider:'openai',credentialFingerprint:'abc'}),'client-review:openai:abc'));
test('budget policy blocks exceeded requests', () => assert.equal(canRun({dailyRequests:2,dailyTokens:100,dailyEstimatedCost:1},{requests:2,tokens:0,estimatedCost:0}).ok,false));
test('job sanitizer removes secrets recursively', () => assert.deepEqual(sanitizeAiJob({ apiKey:'x', nested:{ token:'y', model:'z' } }),{ nested:{ model:'z' } }));
test('strategist may augment but cannot execute or mutate action', () => {
  const policy = rolePolicy('strategist');
  assert.equal(policy.mayReadEvidence, true);
  assert.equal(policy.mayCreateDrafts, true);
  assert.equal(policy.mayMutateGrowthAction, false);
  assert.equal(policy.mayExecuteConnectors, false);
  assert.equal(canRolePerform('strategist','strategy-augmentation').ok, true);
  assert.equal(canRolePerform('strategist','execution').ok, false);
});
test('executor connector execution remains disabled until policy engine phase', () => {
  assert.equal(canRolePerform('executor','execution').ok, false);
  assert.equal(rolePolicy('verifier').mayExecuteConnectors, false);
  assert.equal(rolePolicy('verifier').mayVerify, true);
});
