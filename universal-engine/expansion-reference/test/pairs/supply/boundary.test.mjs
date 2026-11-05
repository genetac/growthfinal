import test from 'node:test';
import assert from 'node:assert/strict';
import {ModuleWorkspace} from '../../../src/module-workspace.mjs';
import {prepareReplenishment} from '../../../src/supply-integration.mjs';
test('a purchase proposal requires an explicit active connection and reviewed mapping',()=>{
 const w=new ModuleWorkspace(),s={tenant:'t',installationId:'site',actor:'owner'};try{
  w.createInstallation({...s,commandKey:'create',name:'Demo'});for(const m of ['demand-planning','supplier-management'])w.configureModule({...s,commandKey:`enable-${m}`,moduleId:m,enabled:true,expectedRevision:0});
  const args={workspace:w,tenant:'t',installationId:'site',seriesId:'s',offerId:'o',confirmedItemId:'i',confirmedUnit:'piece',mappingApprovedBy:'owner',inventoryPosition:'0',safetyStock:'0',targetLevel:'10',packSize:'1'};
  assert.throws(()=>prepareReplenishment(args),/connection disabled/);assert.throws(()=>prepareReplenishment({...args,mappingApprovedBy:''}),/mapping owner/);
 }finally{w.close();}
});
