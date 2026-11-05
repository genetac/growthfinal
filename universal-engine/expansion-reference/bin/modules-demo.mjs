/** Synthetic, offline module integration demonstration. No live order or message is sent. */
import {ModuleWorkspace} from '../src/module-workspace.mjs';
import {CareStore} from '../src/care-store.mjs';
import {prepareReplenishment} from '../src/supply-integration.mjs';
import {prepareCareObservation} from '../src/care-integration.mjs';
let now=Date.parse('2026-11-04T12:00:00Z');
const w=new ModuleWorkspace(':memory:',{clock:()=>now}),care=new CareStore(':memory:',{clock:()=>now}),s={tenant:'demo-business',installationId:'demo-site',actor:'operator'};
try{
 w.createInstallation({...s,commandKey:'create',name:'Synthetic business'});care.createInstallation(s.tenant,'care-create',{installationId:s.installationId,name:'Synthetic business'});
 for(const m of ['demand-planning','supplier-management','spend-control'])w.configureModule({...s,commandKey:`enable-${m}`,moduleId:m,enabled:true,expectedRevision:0});
 w.putRecord({...s,commandKey:'demand',moduleId:'demand-planning',expectedRevision:0,record:{seriesId:'series',itemId:'item',period:'day',history:[10,12,14]}});
 w.putRecord({...s,commandKey:'offer',moduleId:'supplier-management',expectedRevision:0,record:{supplierId:'supplier',offerId:'offer',unit:'piece',currency:'EUR',unitPriceMinor:'50',leadDays:5}});
 w.configureConnection({...s,commandKey:'connect',moduleA:'demand-planning',moduleB:'supplier-management',enabled:true,expectedRevision:0});
 w.linkRecords({...s,commandKey:'link',fromModule:'demand-planning',fromRecord:'series',toModule:'supplier-management',toRecord:'offer',relation:'supports'});
 const proposal=prepareReplenishment({workspace:w,tenant:s.tenant,installationId:s.installationId,seriesId:'series',offerId:'offer',confirmedItemId:'item',confirmedUnit:'piece',mappingApprovedBy:s.actor,inventoryPosition:'75',safetyStock:'20',targetLevel:'140',packSize:'10'});
 w.putRecord({...s,commandKey:'budget',moduleId:'spend-control',expectedRevision:0,record:{budgetId:'budget',currency:'EUR',budgetMinor:'10000',actualMinor:'12000',commitmentsMinor:'0'}});
 const careProposal=prepareCareObservation({workspace:w,tenant:s.tenant,installationId:s.installationId,moduleId:'spend-control',recordId:'budget',checkId:'budget-floor',observedAt:new Date(now).toISOString(),maxAgeSeconds:60});
 const issue=care.recordObservation(s.tenant,'observation',{...careProposal.observation,actor:'demo-monitor'});
 process.stdout.write(JSON.stringify({mode:'offline-synthetic-review',enabledModules:w.listModules(s),replenishment:{suggestedUnits:proposal.proposal.proposedUnits,status:proposal.status,externalOrderCreated:proposal.externalOrderCreated},
  care:{observation:careProposal.result,findingStatus:issue.finding.status,crossDatabaseAtomic:careProposal.crossDatabaseAtomic},readyForProduction:false},null,2)+'\n');
}finally{w.close();care.close();}
