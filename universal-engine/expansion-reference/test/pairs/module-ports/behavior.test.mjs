import test from 'node:test';
import assert from 'node:assert/strict';
import {candidateIds,fixture} from '../../../fixtures/records.mjs';
import {ModuleWorkspace} from '../../../src/module-workspace.mjs';
import {createModuleBridge} from '../../../src/module-bridge.mjs';
test('all 22 individual entry points bind only their selected capability',async()=>{
 const w=new ModuleWorkspace(),ctx={tenantId:'tenant',actorId:'owner'};try{
  const bridge=createModuleBridge({workspace:w,authorize:()=>true,isEnabled:()=>true});await bridge.createInstallation(ctx,'create',{installationId:'site',name:'Synthetic'});
  for(const id of candidateIds){const entry=await import(`../../../capabilities/${id}/index.mjs`);assert.equal(entry.capabilityId,id);const p=entry.bind(bridge);assert.equal(p.id,id);
   await p.configure(ctx,`enable-${id}`,{installationId:'site',enabled:true,expectedRevision:0});
   const result=await p.put(ctx,`record-${id}`,{installationId:'site',moduleId:'different',record:fixture(id),expectedRevision:0});assert.equal(result.moduleId,id);
  }
 }finally{w.close();}
});
