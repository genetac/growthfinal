import test from 'node:test';
import assert from 'node:assert/strict';
import {ModuleWorkspace} from '../../../src/module-workspace.mjs';
import {prepareReplenishment} from '../../../src/supply-integration.mjs';
test('a reviewed supplier and daily demand series produce a bounded purchase suggestion',()=>{
 const w=new ModuleWorkspace(),s={tenant:'t',installationId:'site',actor:'owner'};try{
  w.createInstallation({...s,commandKey:'create',name:'Demo'});for(const m of ['demand-planning','supplier-management'])w.configureModule({...s,commandKey:`enable-${m}`,moduleId:m,enabled:true,expectedRevision:0});
  w.putRecord({...s,commandKey:'series',moduleId:'demand-planning',expectedRevision:0,record:{seriesId:'series',itemId:'item',period:'day',history:[10,12,14]}});
  w.putRecord({...s,commandKey:'offer',moduleId:'supplier-management',expectedRevision:0,record:{supplierId:'supplier',offerId:'offer',unit:'piece',currency:'EUR',unitPriceMinor:'50',leadDays:5}});
  w.configureConnection({...s,commandKey:'connect',moduleA:'demand-planning',moduleB:'supplier-management',enabled:true,expectedRevision:0});
  w.linkRecords({...s,commandKey:'link',fromModule:'demand-planning',fromRecord:'series',toModule:'supplier-management',toRecord:'offer',relation:'supports'});
  const p=prepareReplenishment({workspace:w,tenant:'t',installationId:'site',seriesId:'series',offerId:'offer',confirmedItemId:'item',confirmedUnit:'piece',mappingApprovedBy:'owner',inventoryPosition:'75',safetyStock:'20',targetLevel:'140',packSize:'10'});
  assert.equal(p.averageDailyUnits,'12');assert.equal(p.proposal.reorderPoint,'80');assert.equal(p.proposal.proposedUnits,'70');assert.equal(p.externalOrderCreated,false);
  assert.throws(()=>prepareReplenishment({workspace:w,tenant:'t',installationId:'site',seriesId:'series',offerId:'offer',confirmedItemId:'item',confirmedUnit:'box',mappingApprovedBy:'owner',inventoryPosition:'75',safetyStock:'20',targetLevel:'140',packSize:'10'}),/unit confirmation/);
 }finally{w.close();}
});
