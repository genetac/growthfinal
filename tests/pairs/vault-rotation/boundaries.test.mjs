import {migratedD1,newKey,useKeys,legacyValue,storeValues,stored} from './fixtures.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const shim=migratedD1();
const vault=await import('../../../lib/credential-vault.ts');
const {rotateStoredCredentials,vaultRotationStatus}=await import('../../../lib/credential-rotation.ts');
const A=newKey(),B=newKey(),C=newKey();

test('a swapped key id or edited ciphertext is refused',async()=>{
  useKeys(B,[A]);
  const underB=await vault.encryptCredential('secret');
  const idA=(await (async()=>{useKeys(A);return vault.vaultKeyRing();})()).current;
  useKeys(B,[A]);
  const [, , iv, data]=underB.split('.');
  await assert.rejects(vault.decryptCredential(`v2.${idA}.${iv}.${data}`),/altered/,'the header is bound to the ciphertext');
  const flipped=data.slice(0,-2)+(data.at(-2)==='A'?'B':'A')+data.at(-1);
  await assert.rejects(vault.decryptCredential(`v2.${underB.split('.')[1]}.${iv}.${flipped}`),/altered/);
});

test('a value under a key that is no longer configured says so',async()=>{
  useKeys(A);
  const underA=await vault.encryptCredential('secret');
  useKeys(C);
  await assert.rejects(vault.decryptCredential(underA),/no longer configured/);
  await assert.rejects(vault.decryptCredential(await legacyValue(A,'x')),/cannot be decrypted/);
  await assert.rejects(vault.decryptCredential('v3.a.b.c'),/unreadable/);
});

test('rotation never clears what it cannot read',async()=>{
  useKeys(A);
  storeValues(shim,{integration:await vault.encryptCredential('i'),ai:await vault.encryptCredential('a'),webhook:'v1.not.valid'});
  const lost=stored(shim,'ai_provider_connections','ai1');
  useKeys(C);
  const result=await rotateStoredCredentials(shim);
  assert.equal(result.rotated,0);assert.equal(result.failed,3);
  assert.equal(stored(shim,'ai_provider_connections','ai1'),lost,'left exactly as it was');
  const status=await vaultRotationStatus(shim);
  assert.equal(status.pending,3);
});

test('a value changed during rotation is left for the next run',async()=>{
  const fresh=migratedD1();
  useKeys(A);
  storeValues(fresh,{integration:await vault.encryptCredential('i'),ai:await vault.encryptCredential('a'),webhook:await vault.encryptCredential('w')});
  useKeys(B,[A]);
  const racing={prepare:query=>({bind:(...args)=>{
    const statement=fresh.prepare(query).bind(...args);
    if(!query.startsWith('UPDATE ai_provider_connections'))return statement;
    return {...statement,run:async()=>{fresh.sqlite.prepare("UPDATE ai_provider_connections SET secret_encrypted='changed-elsewhere' WHERE id='ai1'").run();return statement.run();}};
  }})};
  const result=await rotateStoredCredentials(racing);
  assert.equal(result.skipped,1);assert.equal(result.rotated,2);
  assert.equal(stored(fresh,'ai_provider_connections','ai1'),'changed-elsewhere');
});

test('malformed keys are refused with a clear message',async()=>{
  useKeys('c2hvcnQ');
  await assert.rejects(vault.encryptCredential('x'),/exactly 32 bytes/);
  useKeys(A,['c2hvcnQ']);
  await assert.rejects(vault.decryptCredential(await legacyValue(A,'x')),/previous credential-encryption key must decode to exactly 32 bytes/);
});

test('rotation and status are owner-only and return no secrets',()=>{
  const route=readFileSync(new URL('../../../app/api/security/route.ts',import.meta.url),'utf8');
  assert.match(route,/access\.role!=='owner'\|\|access\.businessIds!==null/);
  assert.match(route,/rotate-vault/);
  assert.doesNotMatch(route,/decryptCredential/);
});
