import test from 'node:test';
import assert from 'node:assert/strict';
import {queuePack} from '../../helpers/queue-pack.mjs';
import {key} from '../../helpers/module-pack.mjs';

test('accessibility: a journey review creates standard checks; a finding resolves only after a retest',async t=>{
 const q=await queuePack(t,'accessibility-review'),staff=q.admin({owner:false});
 assert.equal((await q.ok(staff,{action:'start-journey',journey:'Book an appointment',dueDate:'2026-11-20'})).length,6);
 const focus=(await q.items(staff)).find(i=>i.data.criterion==='2.4.7 Focus visible');
 await q.move(staff,focus,'fixing');await q.move(staff,focus,'retest');
 await q.update(staff,focus,focus.title,{...focus.data,observation:'Focus ring missing on time buttons',retestEvidence:'Keyboard pass in Firefox and Chrome, 5 Nov'});
 assert.equal((await q.move(staff,focus,'resolved')).status,200);
 const s=(await q.query(staff,'summary')).body;assert.equal(s.journeys['Book an appointment'].resolved,1);assert.match(s.statement,/not a certificate/);
});
test('privacy requests: due in 30 days, identity first, owner completes with a record of each module',async t=>{
 const q=await queuePack(t,'privacy-requests'),staff=q.admin({owner:false}),owner=q.admin();
 const r=await q.ok(q.pub(),{action:'submit',data:{type:'erasure',name:'Ada',email:'ada@example.test'},requestKey:key()});
 const item=(await q.query(staff,'item',{id:r.id})).body.item;assert.equal(item.dueDate,'2026-12-03');assert.equal(item.title,'Privacy request: erasure');
 await q.move(staff,item,'verifying');await q.update(staff,item,item.title,{...item.data,identityCheck:'Replied from the email on file'});await q.move(staff,item,'in_progress');
 await q.update(staff,item,item.title,{...item.data,identityCheck:'Replied from the email on file',modulesChecked:'appointments: erased 2 bookings; messaging: content erased, opt-out kept',outcome:'Confirmed by email on 10 Nov'});
 assert.equal((await q.move(staff,item,'completed')).status,403,'completion is the owner’s');assert.equal((await q.move(owner,item,'completed')).status,200);
});
test('access reviews, training and change requests follow their cycles to owner sign-off',async t=>{
 const a=await queuePack(t,'access-review'),ao=a.admin();assert.equal((await a.ok(ao,{action:'start-cycle',due:'2026-12-01'})).length,7);
 const chk=(await a.items(ao))[0];await a.move(ao,chk,'reviewing');await a.update(ao,chk,chk.title,{...chk.data,findings:'3 accounts, all current',nextReview:'2027-03-01'});assert.equal((await a.move(ao,chk,'confirmed')).status,200);
 const tr=await queuePack(t,'training-plan'),to=tr.admin();assert.equal((await tr.ok(to,{action:'assign-module',person:'Ona',module:'appointments',role:'front-desk',tasks:['Book a customer','Move a booking'],due:'2026-11-20'})).length,2);
 const task=(await tr.items(to))[0];assert.equal(task.assignee,'Ona');await tr.update(to,task,task.title,{...task.data,demonstration:'Booked a test customer for Monday'});await tr.move(to,task,'practised');assert.equal((await tr.move(to,task,'signed_off')).status,200);
 const c=await queuePack(t,'change-requests'),co=c.admin();const cr=await c.create(co,'Booking button does nothing on iPhone',{kind:'fault',severity:'feature-broken',steps:'Tap Book on iOS Safari 17'});const ci={id:cr.id,revision:1};
 await c.move(co,ci,'triaged');await c.update(co,ci,'Booking button does nothing on iPhone',{kind:'fault',severity:'feature-broken',steps:'Tap Book on iOS Safari 17',scope:'Covered by warranty'});await c.move(co,ci,'agreed');await c.move(co,ci,'in_progress');await c.move(co,ci,'ready_for_check');
 await c.update(co,ci,'Booking button does nothing on iPhone',{kind:'fault',severity:'feature-broken',steps:'Tap Book on iOS Safari 17',scope:'Covered by warranty',verification:'Booked on iPhone 13, iOS 17.6'});assert.equal((await c.move(co,ci,'done')).status,200);
});
