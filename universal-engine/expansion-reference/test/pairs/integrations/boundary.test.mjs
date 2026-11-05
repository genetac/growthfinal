import test from 'node:test';
import assert from 'node:assert/strict';
import {ModuleWorkspace} from '../../../src/module-workspace.mjs';
import {prepareCareObservation} from '../../../src/care-integration.mjs';
test('incomplete cash inputs become unknown and no care write happens implicitly',()=>{
 const w=new ModuleWorkspace(),s={tenant:'t',installationId:'site',actor:'owner'};try{
  w.createInstallation({...s,commandKey:'create',name:'Demo'});w.configureModule({...s,commandKey:'enable',moduleId:'cash-flow',enabled:true,expectedRevision:0});
  w.putRecord({...s,commandKey:'scenario',moduleId:'cash-flow',expectedRevision:0,record:{scenarioId:'s',currency:'EUR',openingMinor:'100',asOf:'2026-11-01',horizon:'2026-12-01'}});
  w.saveCashFlow({...s,commandKey:'flow',scenarioId:'s',expectedRevision:0,flow:{id:'f',economicEventId:'e',date:'2026-11-05',currency:'EUR',direction:'in',kind:'forecast',quality:'unknown',amountMinor:'20'}});
  const proposal=prepareCareObservation({workspace:w,tenant:'t',installationId:'site',moduleId:'cash-flow',recordId:'s',checkId:'cash-check',observedAt:'2026-11-04T12:00:00Z',maxAgeSeconds:60});
  assert.equal(proposal.result,'unknown');assert.equal(proposal.valueMinor,null);assert.equal(proposal.crossDatabaseAtomic,false);
  assert.throws(()=>prepareCareObservation({workspace:w,tenant:'other',installationId:'site',moduleId:'cash-flow',recordId:'s',checkId:'x',observedAt:'2026-11-04T12:00:00Z',maxAgeSeconds:60}),/unavailable/);
 }finally{w.close();}
});
