import test from 'node:test';
import assert from 'node:assert/strict';
import {ModuleWorkspace} from '../../../src/module-workspace.mjs';
import {CareStore} from '../../../src/care-store.mjs';
import {prepareCareObservation} from '../../../src/care-integration.mjs';
import {getCatalog} from '../../../src/catalog.mjs';
import {fixture} from '../../../fixtures/records.mjs';

test('all declared candidate-to-candidate connections require and preserve both selected module records',()=>{
 const caps=getCatalog().candidateCapabilities,ids=new Set(caps.map(x=>x.id)),pairs=new Set();for(const c of caps)for(const partner of c.optionalBusinessPartners)if(ids.has(partner))pairs.add([c.id,partner].sort().join('|'));
 assert.equal(pairs.size,14);const w=new ModuleWorkspace();try{let n=0;
  for(const p of pairs){const [a,b]=p.split('|'),x={tenant:'tenant',installationId:`site-${n}`,actor:'owner'};const k=(s)=>`${n}-${s}`;
   w.createInstallation({...x,commandKey:k('create'),name:'Synthetic'});for(const m of [a,b])w.configureModule({...x,commandKey:k(`enable-${m}`),moduleId:m,enabled:true,expectedRevision:0});
   const first=w.putRecord({...x,commandKey:k('first'),moduleId:a,record:fixture(a),expectedRevision:0}),second=w.putRecord({...x,commandKey:k('second'),moduleId:b,record:fixture(b),expectedRevision:0});
   w.configureConnection({...x,commandKey:k('connect'),moduleA:a,moduleB:b,enabled:true,expectedRevision:0});
   const link={...x,commandKey:k('link'),fromModule:a,fromRecord:first.id,toModule:b,toRecord:second.id,relation:'related'};
   w.linkRecords(link);const both=w.getLinked(link);assert.deepEqual(both.from.record,fixture(a));assert.deepEqual(both.to.record,fixture(b));n++;
  }
 }finally{w.close();}
});

test('reviewed spend projection can become a care finding and be verified after a correction',()=>{
 let now=Date.parse('2026-11-04T12:00:00Z');const w=new ModuleWorkspace(':memory:',{clock:()=>now}),care=new CareStore(':memory:',{clock:()=>now});
 const s={tenant:'tenant',installationId:'site',actor:'operator'};try{
  w.createInstallation({...s,commandKey:'workspace-create',name:'Synthetic'});care.createInstallation('tenant','care-create',{installationId:'site',name:'Synthetic'});
  w.configureModule({...s,commandKey:'enable-budget',moduleId:'spend-control',enabled:true,expectedRevision:0});
  const record={budgetId:'budget',currency:'EUR',budgetMinor:'10000',actualMinor:'12000',commitmentsMinor:'0'};
  w.putRecord({...s,commandKey:'budget',moduleId:'spend-control',record,expectedRevision:0});
  const prepare=()=>prepareCareObservation({workspace:w,tenant:'tenant',installationId:'site',moduleId:'spend-control',recordId:'budget',checkId:'budget-floor',observedAt:new Date(now).toISOString(),maxAgeSeconds:60});
  const first=prepare();assert.equal(first.result,'fail');assert.equal(first.crossDatabaseAtomic,false);
  care.recordObservation('tenant','observe-bad',{...first.observation,actor:'monitor'});
  care.assign('tenant','assign',{installationId:'site',checkId:'budget-floor',assignee:'operator',actor:'owner'});
  care.startWork('tenant','start',{installationId:'site',checkId:'budget-floor',actor:'operator'});
  care.requestVerification('tenant','ready',{installationId:'site',checkId:'budget-floor',actor:'operator',remedy:'Reviewed actual spend'});
  w.putRecord({...s,commandKey:'budget-revise',moduleId:'spend-control',record:{...record,actualMinor:'8000'},expectedRevision:1});
  now+=1000;const second=prepare();assert.equal(second.result,'pass');const obs=care.recordObservation('tenant','observe-good',{...second.observation,actor:'monitor'});
  assert.equal(care.verify('tenant','verify',{installationId:'site',checkId:'budget-floor',observationId:obs.observationId,actor:'reviewer'}).status,'closed');
 }finally{w.close();care.close();}
});
