import test from 'node:test';
import assert from 'node:assert/strict';
import {harness} from '../../../fixtures/workflow-harness.mjs';
import {createEncryptedCodec} from '../../../src/storage-codec.mjs';
import {SecureRuntime,allOperatorGrants} from '../../../src/secure-runtime.mjs';
import {createGrowthfinalModuleApi} from '../../../src/growthfinal-adapter.mjs';
test('host adapter rejects another actor credential and payload-supplied module or installation',async()=>{const codec=createEncryptedCodec({keyId:'test',keys:{test:Buffer.alloc(32,1)},fingerprintKey:Buffer.alloc(32,2)}),h=harness('cash-flow',{codec});try{const runtime=new SecureRuntime({workspace:h.w}),token=runtime.access.issueToken({...h.scope,actor:'owner',grants:allOperatorGrants(),expiresAtMs:h.now()+60000}).token,api=createGrowthfinalModuleApi({moduleId:'cash-flow',permission:'orders',runtime,tenant:'tenant',installationId:'site',credentialForActor:async()=>token});await assert.rejects(api.queries.getRecord.run({actor:'staff'},new URLSearchParams({input:'{"recordId":"sample"}'})),/scope mismatch/);for(const input of [{recordId:'sample',moduleId:'spend-control'},{recordId:'sample',installationId:'other'}])await assert.rejects(api.queries.getRecord.run({actor:'owner'},new URLSearchParams({input:JSON.stringify(input)})),/host scope/);}finally{h.w.close();}});
