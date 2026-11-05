import test from 'node:test';
import assert from 'node:assert/strict';
import {CareStore} from '../../../src/care-store.mjs';
import {createReviewBridge} from '../../../src/host-bridge.mjs';
test('host context supplies tenant and actor; authorized review flows work',async()=>{
 const store=new CareStore();try{
  const bridge=createReviewBridge({store,authorize:()=>true,isEnabled:()=>true});const ctx={tenantId:'alpha',actorId:'owner'};
  await bridge.createInstallation(ctx,'create',{installationId:'site',name:'Site'});
  const o=await bridge.recordObservation(ctx,'sample',{installationId:'site',checkId:'health',sourceId:'manual',result:'fail',observedAt:new Date().toISOString(),maxAgeSeconds:60,summary:'Issue'});
  assert.equal((await bridge.getFinding(ctx,'site','health')).latest_observation_id,o.observationId);assert.equal((await bridge.listEvents(ctx,'site')).length,1);
 }finally{store.close();}
});
