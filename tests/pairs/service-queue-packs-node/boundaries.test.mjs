import test from 'node:test';
import assert from 'node:assert/strict';
import {queuePack} from '../../helpers/queue-pack.mjs';
import {key} from '../../helpers/module-pack.mjs';

test('each service pack refuses its unsafe step',async t=>{
 const a=await queuePack(t,'accessibility-review'),ao=a.admin();
 const f=await a.create(ao,'Contrast',{journey:'Checkout',criterion:'1.4.3 Contrast (minimum)',severity:'blocker',method:'contrast-tool',observation:'2.1:1 on buttons'});const fi={id:f.id,revision:1};
 assert.match((await a.move(ao,fi,'accepted_risk')).body.error,/blocker cannot be accepted/);await a.move(ao,fi,'fixing');await a.move(ao,fi,'retest');assert.match((await a.move(ao,fi,'resolved')).body.error,/re-tested/);
 const p=await queuePack(t,'privacy-requests'),ps=p.admin({owner:false}),po=p.admin();
 const r=await p.ok(p.pub(),{action:'submit',data:{type:'access',name:'Bo',email:'bo@example.test'},requestKey:key()});const ri=(await p.query(ps,'item',{id:r.id})).body.item;
 await p.move(ps,ri,'verifying');assert.match((await p.move(ps,ri,'in_progress')).body.error,/identity/);assert.match((await p.move(po,ri,'refused')).body.error,/legal reason/);
 assert.equal((await p.call(p.pub(),{action:'submit',data:{type:'access',name:'X',email:'x@example.test',identityCheck:'forged'},requestKey:key()})).status,400,'the public cannot fill staff fields');
 const ac=await queuePack(t,'access-review'),aco=ac.admin();await ac.ok(aco,{action:'start-cycle',due:'2026-12-01'});const ck=(await ac.items(aco))[0];
 await ac.move(aco,ck,'reviewing');assert.match((await ac.move(aco,ck,'confirmed')).body.error,/next review/);await ac.move(aco,ck,'changes_needed');assert.match((await ac.move(aco,ck,'reviewing')).body.error,/changes made/);
 assert.equal((await ac.call(ac.admin({owner:false}),{action:'start-cycle',due:'2026-12-01'})).status,403);
 const tr=await queuePack(t,'training-plan'),to=tr.admin();const tt=await tr.create(to,'Cancel a booking',{module:'appointments',role:'staff'});
 assert.match((await tr.move(to,{id:tt.id,revision:1},'practised')).body.error,/Assign/);
 const c=await queuePack(t,'change-requests'),co=c.admin(),cs=c.admin({owner:false});const cr=await c.create(cs,'New page',{kind:'change',severity:'not-applicable',steps:'Add a team page'});const ci={id:cr.id,revision:1};
 await c.move(cs,ci,'triaged');assert.equal((await c.move(cs,ci,'agreed')).status,403);assert.match((await c.move(co,ci,'agreed')).body.error,/agreed scope/);
});
