/** Offline synthetic demonstration. No network, credentials, provider actions or real clients. */
import {CareStore} from '../src/care-store.mjs';
import {createReviewBridge} from '../src/host-bridge.mjs';
import {documentTotals,cashScenario,smsEstimate} from '../src/calculations.mjs';

let now=Date.parse('2026-11-04T12:00:00Z');
const store=new CareStore(':memory:',{clock:()=>now});
try{
 const bridge=createReviewBridge({store,authorize:()=>true,isEnabled:()=>true});
 const ctx={tenantId:'synthetic-business',actorId:'demo-operator'},installationId='synthetic-site',checkId='scheduler';
 await bridge.createInstallation(ctx,'create',{installationId,name:'Synthetic restaurant'});
 const bad=await bridge.recordObservation(ctx,'fail',{installationId,checkId,sourceId:'synthetic-monitor',result:'fail',observedAt:new Date(now).toISOString(),maxAgeSeconds:300,summary:'Synthetic worker stopped'});
 await bridge.assign(ctx,'assign',{installationId,checkId,assignee:'demo-operator'});
 await bridge.startWork(ctx,'start',{installationId,checkId});
 await bridge.requestVerification(ctx,'ready',{installationId,checkId,remedy:'Simulated worker restart'});
 now+=60000;
 const pass=await bridge.recordObservation(ctx,'pass',{installationId,checkId,sourceId:'synthetic-monitor',result:'pass',observedAt:new Date(now).toISOString(),maxAgeSeconds:300,summary:'Synthetic worker responds'});
 const verified=await bridge.verify(ctx,'verify',{installationId,checkId,observationId:pass.observationId});
 const catalog=await bridge.catalog(ctx);
 const selection=await bridge.plan(ctx,{selected:[{id:'cash-flow',mode:'manual'},{id:'inventory',mode:'manual'}]});
 const totals=documentTotals({currency:'EUR',unitMinor:'1999',quantity:3,discountBps:1000,taxBps:2100});
 const cash=cashScenario({currency:'EUR',openingMinor:'500000',asOf:'2026-11-01',horizon:'2026-12-01',flows:[{id:'in',economicEventId:'invoice-1',date:'2026-11-10',currency:'EUR',amountMinor:'250000',kind:'forecast',direction:'in',quality:'fresh'},{id:'out',economicEventId:'expense-1',date:'2026-11-12',currency:'EUR',amountMinor:'400000',kind:'committed',direction:'out',quality:'fresh'}]});
 process.stdout.write(JSON.stringify({mode:'offline-synthetic-review',counts:{existingCatalogAreas:catalog.existingAreas.length,engineCards:catalog.engines.length,candidateCapabilities:catalog.candidateCapabilities.length},
   care:{initial:bad.finding.status,afterVerification:verified.status,events:(await bridge.listEvents(ctx,installationId)).length},
   selection:{businessModules:selection.selected.map(x=>x.id),autoSelected:selection.autoSelectedBusinessModules,activationReady:selection.activationReady},
   examples:{invoiceGrossMinor:totals.grossMinor,cashScenarioEndingMinor:cash.endingMinor,smsSegments:smsEstimate({message:'^'.repeat(160),currency:'EUR'}).segments},externalActionsEnabled:false},null,2)+'\n');
}finally{store.close();}
