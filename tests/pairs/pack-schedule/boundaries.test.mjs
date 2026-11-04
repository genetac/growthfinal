// Edges of scheduling and first-need setup: owner or unknown commands never run, a failing job marks the run failed
// without stopping the others, a partner is set up on first need (and a failing setup still fails safely), and kits
// ship the runner only when a selected pack declares a schedule.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {runScheduled} from '../../../client-runtime-adapters/kernel/node/schedule.ts';
import {setIntegrationCheck,setIntegrationInit} from '../../../client-runtime-adapters/kernel/node/kernel.ts';
import {CheckInStore} from '../../../client-runtime-adapters/modules/check-in/store.ts';
import {MembershipsStore} from '../../../client-runtime-adapters/modules/memberships/store.ts';
import {build} from '../../helpers/standalone-crm.mjs';

test('owner and unknown commands are refused, and one failing job does not stop the others',async()=>{
 const pack={api:{commands:{safe:{run:async()=>({done:true})},boss:{owner:true,run:async()=>({})},boom:{run:async()=>{throw Error('provider down');}}}},store:()=>({})};
 const jobs=['boss','missing','boom','safe'].map(command=>({module:'m',command,env:{field:'GROWTH_TEST_VALUE'},load:async()=>pack}));
 const r=await runScheduled(jobs,{enabled:()=>true,env:{GROWTH_TEST_VALUE:'x'}});
 assert.equal(r.ok,false);
 assert.deepEqual(r.results.map(x=>x.error??x.result),['Owner commands are never scheduled.','Unknown scheduled command.','provider down',{done:true}]);
});

test('an enabled partner is set up on first need; a failing setup still fails safely',()=>{
 const db=new DatabaseSync(':memory:'),checkIn=new CheckInStore(db,'local');checkIn.migrate();
 setIntegrationCheck(m=>['check-in','memberships'].includes(m));
 try{
  setIntegrationInit(()=>{throw Error('cannot open');});
  assert.throws(()=>checkIn.checkIn({location:'Desk',email:'ada@example.test',member:true},'staff','2026-11-04T10:00:00.000Z'),e=>e.code==='unavailable');
  let calls=0;setIntegrationInit(m=>{calls++;if(m==='memberships')new MembershipsStore(db,'local').migrate();});
  assert.throws(()=>checkIn.checkIn({location:'Desk',email:'ada@example.test',member:true},'staff','2026-11-04T10:00:00.000Z'),e=>e.code!=='unavailable','memberships is now set up, so the check is a real membership check (no membership yet)');
  // The setup ran inside the refused check-in's transaction, so it was rolled back with it and simply runs again next time.
  assert.equal(calls,1,'the partner is set up once, on first need');
 }finally{setIntegrationCheck(null);setIntegrationInit(null);db.close();}
});

test('kits ship a schedule runner only with a scheduled pack, and every pack route loads the partner setup',()=>{
 const node=build('node',['payment-requests','online-store']),php=build('php',['payment-requests','online-store']),none=build('node',['quotes']);
 assert.match(node.text('scripts/growth-schedule.mts'),/take-asks[\s\S]*GROWTH_CHECKOUT_SUCCESS_URL/);
 assert.match(node.text('src/lib/growth-integrations.ts'),/"payment-requests":s\d[\s\S]*setIntegrationInit/);
 assert.match(php.text('almachaab-app/growth-schedule.php'),/PHP_SAPI!=='cli'[\s\S]*"take-asks"/,'the PHP runner refuses web requests');
 assert.ok(!none.output.has('scripts/growth-schedule.mts'),'no runner without a scheduled pack');
 for(const path of [...node.output.keys()].filter(p=>/^src\/app\/api\/.*route\.ts$/.test(p)&&/(online-store|payment-requests)/.test(p)))assert.match(node.text(path),/^import '@\/lib\/growth-integrations';/,path);
});
