import {migratedD1,newKey,useKeys,legacyValue,storeValues,stored} from './fixtures.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

const shim=migratedD1();
const vault=await import('../../../lib/credential-vault.ts');
const {rotateStoredCredentials,vaultRotationStatus,VAULT_COLUMNS}=await import('../../../lib/credential-rotation.ts');
const A=newKey(),B=newKey();

test('new values carry the id of the key that wrote them',async()=>{
  useKeys(A);
  const sealed=await vault.encryptCredential('sk-live-123');
  assert.match(sealed,/^v2\.[0-9a-f]{8}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.equal(vault.credentialKeyId(sealed),(await vault.vaultKeyRing()).current);
  assert.equal(await vault.decryptCredential(sealed),'sk-live-123');
  assert.notEqual(await vault.encryptCredential('sk-live-123'),sealed,'a fresh IV every time');
  assert.equal(await vault.credentialNeedsRotation(sealed),false);
});

test('values written before key ids still open, with the current or a previous key',async()=>{
  useKeys(A);
  const old=await legacyValue(A,'legacy-secret');
  assert.equal(vault.credentialKeyId(old),'legacy');
  assert.equal(await vault.decryptCredential(old),'legacy-secret');
  useKeys(B,[A]);
  assert.equal(await vault.decryptCredential(old),'legacy-secret','found under the previous key');
  assert.equal(await vault.credentialNeedsRotation(old),true);
});

test('rotation re-encrypts every stored value onto the new key',async()=>{
  useKeys(A);
  storeValues(shim,{integration:await vault.encryptCredential('{"KEY":"places"}'),ai:await legacyValue(A,'sk-ai'),webhook:await vault.encryptCredential('whsec')});
  useKeys(B,[A]);
  const before=await vaultRotationStatus(shim);
  assert.equal(before.pending,3);assert.equal(before.unreadable,0);
  const result=await rotateStoredCredentials(shim);
  assert.deepEqual({rotated:result.rotated,skipped:result.skipped,failed:result.failed},{rotated:3,skipped:0,failed:0});
  const after=await vaultRotationStatus(shim);
  assert.equal(after.pending,0);assert.deepEqual(after.valuesByKey,{[after.currentKey]:3});
  useKeys(B);
  assert.equal(await vault.decryptCredential(stored(shim,'ai_provider_connections','ai1')),'sk-ai','readable without the retired key');
  assert.equal(await vault.decryptCredential(stored(shim,'webhook_subscriptions','wh1')),'whsec');
  assert.equal((await rotateStoredCredentials(shim)).rotated,0,'a second run has nothing to do');
});

test('status lists key ids and counts only',async()=>{
  useKeys(B,[A]);
  const status=JSON.stringify(await vaultRotationStatus(shim));
  for(const secret of [A,B,'sk-ai','whsec','places'])assert.ok(!status.includes(secret),'no key or secret in status');
  assert.equal(VAULT_COLUMNS.length,8,'every encrypted column is covered');
});

test('customer status links accept both token versions',()=>{
  assert.ok(vault.VAULT_TOKEN_PATTERN.test('v1.abc.def'));
  assert.ok(vault.VAULT_TOKEN_PATTERN.test('v2.0a1b2c3d.abc.def'));
});
