import test from 'node:test';
import assert from 'node:assert/strict';
import {ModuleWorkspace} from '../../../src/module-workspace.mjs';
import {createModuleBridge} from '../../../src/module-bridge.mjs';
import {fixture} from '../../../fixtures/records.mjs';
test('bridge enforces host permission, enabled state and host-derived scope',async()=>{
 const w=new ModuleWorkspace(),s={tenant:'t',installationId:'site',actor:'owner'};try{
  w.createInstallation({...s,commandKey:'create',name:'Demo'});w.configureModule({...s,commandKey:'enable',moduleId:'risk-register',enabled:true,expectedRevision:0});
  const ctx={tenantId:'t',actorId:'owner'};
  const denied=createModuleBridge({workspace:w,authorize:()=>false,isEnabled:()=>true});await assert.rejects(denied.getRecord(ctx,{installationId:'site',moduleId:'risk-register',recordId:'sample'}),/forbidden/);
  const disabled=createModuleBridge({workspace:w,authorize:()=>true,isEnabled:()=>false});await assert.rejects(disabled.listRecords(ctx,{installationId:'site',moduleId:'risk-register'}),/disabled/);
  const allowed=createModuleBridge({workspace:w,authorize:()=>true,isEnabled:()=>true});await assert.rejects(allowed.putRecord(ctx,'record',{installationId:'site',moduleId:'risk-register',record:fixture('risk-register'),expectedRevision:0,tenant:'other'}),/untrusted/);
  await assert.rejects(allowed.executeExternalEffect(),/not implemented/);
 }finally{w.close();}
});
test('bridge captures payload before awaiting asynchronous authorization',async()=>{
 const w=new ModuleWorkspace(),s={tenant:'t',installationId:'site',actor:'owner'};try{
  w.createInstallation({...s,commandKey:'create',name:'Demo'});w.configureModule({...s,commandKey:'enable',moduleId:'risk-register',enabled:true,expectedRevision:0});
  let release;const gate=new Promise(r=>{release=r});const bridge=createModuleBridge({workspace:w,authorize:()=>gate,isEnabled:()=>true});
  const record=fixture('risk-register');const p=bridge.putRecord({tenantId:'t',actorId:'owner'},'record',{installationId:'site',moduleId:'risk-register',record,expectedRevision:0});record.impact=5;release(true);
  await p;assert.equal(w.getRecord({...s,moduleId:'risk-register',recordId:'sample'}).record.impact,1);
 }finally{w.close();}
});
test('authorization sees the actual object and collection scope',async()=>{
 const w=new ModuleWorkspace(),s={tenant:'t',installationId:'site',actor:'owner'};try{
  w.createInstallation({...s,commandKey:'create',name:'Demo'});w.configureModule({...s,commandKey:'enable',moduleId:'risk-register',enabled:true,expectedRevision:0});
  const record=fixture('risk-register');w.putRecord({...s,commandKey:'insert',moduleId:'risk-register',record,expectedRevision:0});
  const seen=[];const bridge=createModuleBridge({workspace:w,isEnabled:()=>true,authorize:(_ctx,_action,resource)=>{seen.push(resource);return !resource.collection&&resource.recordRefs.every(r=>r.recordId!=='sample');}});
  await assert.rejects(bridge.getRecord({tenantId:'t',actorId:'u'},{installationId:'site',moduleId:'risk-register',recordId:'sample'}),/forbidden/);
  await assert.rejects(bridge.listRecords({tenantId:'t',actorId:'u'},{installationId:'site',moduleId:'risk-register'}),/forbidden/);
  assert.deepEqual(seen[0].recordRefs,[{moduleId:'risk-register',recordId:'sample'}]);assert.equal(seen[1].collection,true);
 }finally{w.close();}
});
test('a child-flow list remains a collection even when its parent scenario is identified',async()=>{
 const w=new ModuleWorkspace(),ctx={tenantId:'t',actorId:'owner'};try{
  let observed;const bridge=createModuleBridge({workspace:w,isEnabled:()=>true,authorize:(_ctx,_action,resource)=>{observed=resource;return !resource.collection;}});
  await assert.rejects(bridge.listCashFlows(ctx,{installationId:'site',scenarioId:'scenario'}),/forbidden/);
  assert.equal(observed.collection,true);assert.deepEqual(observed.recordRefs,[{moduleId:'cash-flow',recordId:'scenario'}]);
 }finally{w.close();}
});
