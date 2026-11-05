import test from 'node:test';
import assert from 'node:assert/strict';
import {CareStore} from '../../../src/care-store.mjs';
import {createReviewBridge} from '../../../src/host-bridge.mjs';
test('host must permit every operation, disabled module and spoofed scope fail closed',async()=>{
 const store=new CareStore();try{
  assert.throws(()=>createReviewBridge({store}),/authorization/);
  const deny=createReviewBridge({store,authorize:()=>false,isEnabled:()=>true});const ctx={tenantId:'alpha',actorId:'owner'};
  await assert.rejects(deny.catalog(ctx),/forbidden/);
  const disabled=createReviewBridge({store,authorize:()=>true,isEnabled:()=>false});await assert.rejects(disabled.catalog(ctx),/disabled/);
  const allow=createReviewBridge({store,authorize:()=>true,isEnabled:()=>true});
  await assert.rejects(allow.createInstallation(ctx,'create',{installationId:'site',name:'Site',tenantId:'other'}),/trusted host context/);
  await assert.rejects(allow.executeExternalEffect(),/not implemented/);
 }finally{store.close();}
});
test('care authorization sees check identity and snapshots input before async permission',async()=>{
 let now=Date.parse('2026-11-04T12:00:00Z');const store=new CareStore(':memory:',{clock:()=>now});try{
  store.createInstallation('alpha','create',{installationId:'site',name:'Site'});
  let release;const gate=new Promise(r=>{release=r}),seen=[];
  const bridge=createReviewBridge({store,isEnabled:()=>true,authorize:(_ctx,_action,_installation,resource)=>{seen.push(resource);return gate;}});
  const input={installationId:'site',checkId:'allowed',sourceId:'probe',result:'fail',observedAt:new Date(now).toISOString(),maxAgeSeconds:60,summary:'Observed'};
  const pending=bridge.recordObservation({tenantId:'alpha',actorId:'owner'},'record',input);input.checkId='changed';release(true);await pending;
  assert.equal(seen[0].checkId,'allowed');assert.equal(store.getFinding('alpha','site','allowed').status,'new');assert.equal(store.getFinding('alpha','site','changed'),null);
 }finally{store.close();}
});
