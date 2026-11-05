import test from 'node:test';
import assert from 'node:assert/strict';
import {ModuleWorkspace} from '../../../src/module-workspace.mjs';
import {fixture,candidateIds} from '../../../fixtures/records.mjs';
const base={tenant:'t',installationId:'site',actor:'staff'};
test('all 22 candidate capabilities support independently selected manual record slices',()=>{
 assert.equal(candidateIds.length,22);
 for(const moduleId of candidateIds){const w=new ModuleWorkspace();try{
  w.createInstallation({...base,commandKey:'install',name:'Synthetic'});
  w.configureModule({...base,commandKey:'enable',moduleId,enabled:true,expectedRevision:0});
  const record=fixture(moduleId),saved=w.putRecord({...base,commandKey:'save',moduleId,record,expectedRevision:0});
  assert.equal(saved.revision,1,moduleId);assert.deepEqual(w.getRecord({...base,moduleId,recordId:saved.id}).record,record,moduleId);
  assert.equal(w.listModules(base).length,1,moduleId);assert.equal(w.listRecords({...base,moduleId}).items.length,1,moduleId);
 }finally{w.close();}}
});
test('manual cash scenario combines classified inputs, exact amounts and a reviewed spend projection',()=>{
 const w=new ModuleWorkspace();try{
  w.createInstallation({...base,commandKey:'install',name:'Synthetic'});w.configureModule({...base,commandKey:'cash-enable',moduleId:'cash-flow',enabled:true,expectedRevision:0});
  const record={scenarioId:'scenario',currency:'EUR',openingMinor:'500000',asOf:'2026-11-01',horizon:'2026-12-01'};
  w.putRecord({...base,commandKey:'scenario',moduleId:'cash-flow',record,expectedRevision:0});
  const a={id:'one',economicEventId:'invoice-1',date:'2026-11-05',currency:'EUR',direction:'in',kind:'forecast',quality:'fresh',amountMinor:'250000'};
  const b={id:'two',economicEventId:'expense-1',date:'2026-11-08',currency:'EUR',direction:'out',kind:'committed',quality:'fresh',amountMinor:'400000'};
  const input={...base,commandKey:'flow1',scenarioId:'scenario',expectedRevision:0,flow:a};
  assert.deepEqual(w.saveCashFlow(input),w.saveCashFlow(input));w.saveCashFlow({...base,commandKey:'flow2',scenarioId:'scenario',expectedRevision:0,flow:b});
  assert.equal(w.preview({...base,moduleId:'cash-flow',recordId:'scenario'}).endingMinor,'350000');
  const voidInput={...base,commandKey:'void-flow1',scenarioId:'scenario',flowId:'one',expectedRevision:1};assert.equal(w.voidCashFlow(voidInput).voided,true);assert.equal(w.voidCashFlow(voidInput).revision,2);
  assert.equal(w.preview({...base,moduleId:'cash-flow',recordId:'scenario'}).endingMinor,'100000');assert.equal(w.listCashFlows({...base,scenarioId:'scenario'}).items.length,1);assert.equal(w.listCashFlows({...base,scenarioId:'scenario',includeVoided:true}).items.length,2);
  w.configureModule({...base,commandKey:'spend-enable',moduleId:'spend-control',enabled:true,expectedRevision:0});
  w.putRecord({...base,commandKey:'budget',moduleId:'spend-control',record:{budgetId:'budget',currency:'EUR',budgetMinor:'100000',actualMinor:'60000',commitmentsMinor:'25000'},expectedRevision:0});
  assert.equal(w.preview({...base,moduleId:'spend-control',recordId:'budget'}).availableMinor,'15000');
 }finally{w.close();}
});
test('explicit module connection links authoritative records and can be safely disabled',()=>{
 const w=new ModuleWorkspace();try{
  w.createInstallation({...base,commandKey:'install',name:'Synthetic'});
  for(const moduleId of ['risk-register','continuity'])w.configureModule({...base,commandKey:`enable-${moduleId}`,moduleId,enabled:true,expectedRevision:0});
  const risk=w.putRecord({...base,commandKey:'risk',moduleId:'risk-register',record:fixture('risk-register'),expectedRevision:0});
  const continuity=w.putRecord({...base,commandKey:'continuity',moduleId:'continuity',record:fixture('continuity'),expectedRevision:0});
  w.configureConnection({...base,commandKey:'connect',moduleA:'risk-register',moduleB:'continuity',enabled:true,expectedRevision:0});
  const link={...base,commandKey:'link',fromModule:'risk-register',fromRecord:risk.id,toModule:'continuity',toRecord:continuity.id,relation:'impacts'};
  w.linkRecords(link);assert.equal(w.getLinked(link).from.record.riskId,risk.id);
  assert.equal(w.listLinks({...base,moduleA:'risk-register',moduleB:'continuity'}).items.length,1);
  assert.equal(w.configureModule({...base,commandKey:'disable',moduleId:'risk-register',enabled:false,expectedRevision:1}).disabledConnections,1);
  assert.equal(w.getConnection({...base,moduleA:'risk-register',moduleB:'continuity'}).revision,2);assert.equal(w.listLinks({...base,moduleA:'risk-register',moduleB:'continuity'}).items.length,1);
  assert.throws(()=>w.getLinked(link),/disabled/);w.configureModule({...base,commandKey:'reenable',moduleId:'risk-register',enabled:true,expectedRevision:2});
  assert.throws(()=>w.getLinked(link),/connection disabled/);w.configureConnection({...base,commandKey:'reconnect',moduleA:'risk-register',moduleB:'continuity',enabled:true,expectedRevision:2});
  assert.equal(w.getLinked(link).to.id,continuity.id);
  w.unlinkRecords({...link,commandKey:'unlink'});assert.equal(w.listLinks({...base,moduleA:'risk-register',moduleB:'continuity'}).items.length,0);
 }finally{w.close();}
});
test('data remains available after database reopen and records can be paginated',async()=>{
 const {mkdtempSync,rmSync}=await import('node:fs');const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const dir=mkdtempSync(join(tmpdir(),'growth-workspace-')),path=join(dir,'workspace.sqlite');let w=new ModuleWorkspace(path);try{
  w.createInstallation({...base,commandKey:'install',name:'Synthetic'});w.configureModule({...base,commandKey:'enable',moduleId:'risk-register',enabled:true,expectedRevision:0});
  for(let n=0;n<3;n++)w.putRecord({...base,commandKey:`risk-${n}`,moduleId:'risk-register',record:{...fixture('risk-register'),riskId:`risk-${n}`},expectedRevision:0});
  w.close();w=new ModuleWorkspace(path);const first=w.listRecords({...base,moduleId:'risk-register',limit:2});assert.equal(first.items.length,2);assert.equal(w.listRecords({...base,moduleId:'risk-register',after:first.next}).items.length,1);
  const events=w.listEvents({...base,limit:2});assert.equal(events.items.length,2);assert.ok(events.next);
 }finally{w.close();rmSync(dir,{recursive:true,force:true});}
});
