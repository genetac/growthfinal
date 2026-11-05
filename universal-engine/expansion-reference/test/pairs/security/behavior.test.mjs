import test from 'node:test';
import assert from 'node:assert/strict';
import {harness} from '../../../fixtures/workflow-harness.mjs';
import {createEncryptedCodec} from '../../../src/storage-codec.mjs';
import {SecureRuntime,allOperatorGrants} from '../../../src/secure-runtime.mjs';
import {createModuleBridge} from '../../../src/module-bridge.mjs';
const codec=()=>createEncryptedCodec({keyId:'synthetic',keys:{synthetic:Buffer.alloc(32,1)},fingerprintKey:Buffer.alloc(32,2)});
test('authenticated service binds tenant, actor, installation and exact workflow actions',()=>{
 const h=harness('delivery-quality',{codec:codec()});try{const runtime=new SecureRuntime({workspace:h.w}),grants=allOperatorGrants();grants.operations=['createWorkflow','actWorkflow','getWorkflow'];grants.modules=['delivery-quality'];grants.workflowActions={'delivery-quality':['assign','start']};const c=runtime.access.issueToken({...h.scope,actor:'owner',grants,expiresAtMs:h.now()+60000});
  const call=(operation,commandKey,input)=>runtime.handle(c.token,{operation,commandKey,input});const result=call('createWorkflow','start',{moduleId:'delivery-quality',recordId:'sample',config:{checkpoints:[{checkpointId:'q',title:'Verified quality'}]},expectedRevision:0});assert.equal(result.revision,1);
  assert.equal(call('actWorkflow','assign',{moduleId:'delivery-quality',recordId:'sample',action:'assign',input:{assigneeId:'worker'},evidenceIds:[],expectedRevision:1}).state,'assigned');assert.equal(call('getWorkflow',null,{moduleId:'delivery-quality',recordId:'sample'}).createdBy,'owner');
  assert.throws(()=>call('actWorkflow','forbidden-action',{moduleId:'delivery-quality',recordId:'sample',action:'accept',input:{},evidenceIds:[],expectedRevision:2}),/forbidden/);
 }finally{h.w.close();}
});
test('per-capability host bridge exposes workflow authorization resource and cannot inject another module',async()=>{
 const h=harness('delivery-quality'),calls=[];try{const bridge=createModuleBridge({workspace:h.w,authorize:(ctx,action,resource)=>{calls.push({ctx,action,resource});return true;},isEnabled:()=>true});const {bind}=await import('../../../capabilities/delivery-quality/index.mjs');const port=bind(bridge),ctx={tenantId:'tenant',actorId:'owner'};
  const result=await port.startWorkflow(ctx,'port-start',{installationId:'site',moduleId:'cash-flow',recordId:'sample',config:{checkpoints:[{checkpointId:'q',title:'Check'}]},expectedRevision:0});assert.equal(result.moduleId,'delivery-quality');assert.deepEqual(calls.at(-1).resource.recordRefs,[{moduleId:'delivery-quality',recordId:'sample'}]);assert.equal(calls.at(-1).action,'module.workflow.write');
 }finally{h.w.close();}
});
