import test from 'node:test';
import assert from 'node:assert/strict';
import {harness} from '../../../fixtures/workflow-harness.mjs';
import {createEncryptedCodec} from '../../../src/storage-codec.mjs';
import {SecureRuntime,allOperatorGrants} from '../../../src/secure-runtime.mjs';
const codec=()=>createEncryptedCodec({keyId:'synthetic',keys:{synthetic:Buffer.alloc(32,1)},fingerprintKey:Buffer.alloc(32,2)});
function setup(fn){const h=harness('cash-flow',{codec:codec()});try{const r=new SecureRuntime({workspace:h.w}),g=allOperatorGrants(),c=r.access.issueToken({...h.scope,actor:'owner',grants:g,expiresAtMs:h.now()+60000});fn(h,r,c,g);}finally{h.w.close();}}
test('forged or revoked credentials and exact expiry fail even for a previously replayable command',()=>setup((h,r,c)=>{
 const req={operation:'getRecord',commandKey:null,input:{moduleId:'cash-flow',recordId:'sample'}};assert.equal(r.handle(c.token,req).id,'sample');assert.throws(()=>r.handle(c.token.slice(0,-1)+(c.token.endsWith('x')?'y':'x'),req),/invalid_credentials/);
 r.access.revokeToken(c.tokenId);assert.throws(()=>r.handle(c.token,req),/invalid_credentials/);const d=r.access.issueToken({...h.scope,actor:'owner',grants:allOperatorGrants(),expiresAtMs:h.now()+1000});h.setNow(h.now()+1000);assert.throws(()=>r.handle(d.token,req),/invalid_credentials/);
}));
test('spoofed context and another installation cannot enter a trusted runtime call',()=>setup((h,r,c)=>{
 for(const extra of [{tenant:'another'},{actor:'admin'},{installationId:'other'}])assert.throws(()=>r.handle(c.token,{operation:'getRecord',commandKey:null,input:{moduleId:'cash-flow',recordId:'sample',...extra}}),/untrusted|forbidden/);
 assert.throws(()=>r.handle(c.token,{operation:'executeExternalEffect',commandKey:'send',input:{}}),/unknown operation/);
}));
test('record-only grants cannot enumerate the module, use a different record or add a connection',()=>setup((h,r,c,g)=>{
 g.records={'cash-flow':['sample']};g.modules=['cash-flow'];g.workflowActions={};g.installationAdmin=false;const token=r.access.issueToken({...h.scope,actor:'reader',grants:g,expiresAtMs:h.now()+60000}).token;
 assert.equal(r.handle(token,{operation:'getRecord',commandKey:null,input:{moduleId:'cash-flow',recordId:'sample'}}).id,'sample');
 for(const [operation,input] of [['listRecords',{moduleId:'cash-flow'}],['getRecord',{moduleId:'cash-flow',recordId:'other'}],['getRecord',{moduleId:'spend-control',recordId:'sample'}],['getConnection',{moduleA:'cash-flow',moduleB:'spend-control'}],['listModules',{}],['exportSubject',{subjectRef:'p'}]])assert.throws(()=>r.handle(token,{operation,commandKey:null,input}),/forbidden/);
}));
test('module disablement rejects reads and writes after authentication and a failed write leaves no command receipt',()=>setup((h,r,c)=>{
 h.w.configureModule({...h.command(),moduleId:'cash-flow',enabled:false,expectedRevision:1});assert.throws(()=>r.handle(c.token,{operation:'getRecord',commandKey:null,input:{moduleId:'cash-flow',recordId:'sample'}}),/disabled/);
 assert.throws(()=>r.handle(c.token,{operation:'createWorkflow',commandKey:'blocked',input:{moduleId:'cash-flow',recordId:'sample',config:{minimumReserveMinor:'0'},expectedRevision:0}}),/disabled/);assert.equal(h.w.db.prepare('SELECT COUNT(*) AS n FROM mw_commands WHERE command_key=?').get('blocked').n,0);
}));
test('plaintext storage cannot be mounted as the authenticated service',()=>{const h=harness('cash-flow');try{assert.throws(()=>new SecureRuntime({workspace:h.w}),/encrypted/);}finally{h.w.close();}});
