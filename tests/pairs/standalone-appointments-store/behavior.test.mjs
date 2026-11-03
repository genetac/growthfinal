import test from 'node:test';
import assert from 'node:assert/strict';
import {SqliteAppointments,zonedInstant} from '../../../client-runtime-adapters/standalone/appointments-node.ts';
import {fixture,configure,now,settings,chair,cut,customer,token,monday} from './helpers.mjs';

test('a published service offers local slots and books, replays and self-cancels without CRM or payment',t=>{
 const {store}=fixture(t);configure(store);
 const catalogue=store.publicCatalogue();
 assert.deepEqual(catalogue.services,[{id:'cut',title:'Haircut',durationMin:30,resources:[{id:'chair-1',name:'Chair 1'}]}]);
 const free=store.slots('cut',monday,1,now);
 assert.equal(free.length,11);assert.equal(free[0].start,'2026-11-09T07:00:00.000Z');assert.deepEqual(free[0].local,{date:monday,time:'09:00',offsetMin:120});assert.equal(free.at(-1).local.time,'11:30');
 const booked=store.book({serviceId:'cut',resourceId:'chair-1',start:free[0].start,requestKey:token(),customer},now);
 assert.equal(booked.created,true);assert.equal(booked.state,'confirmed');
 assert.deepEqual(store.slots('cut',monday,1,now).slice(0,2).map(s=>s.local.time),['09:30','09:45'],'the booked half hour and its overlapping start disappear');
 assert.deepEqual(store.book({serviceId:'cut',resourceId:'chair-1',start:free[0].start,requestKey:token(),customer},now),{id:booked.id,created:false,state:'confirmed'},'a retry returns the original booking');
 const mine=store.findByToken(token());assert.equal(mine.id,booked.id);assert.equal(mine.customer.name,'Ada');assert.equal(mine.service.title,'Haircut');
 assert.equal(store.cancelByToken(token(),now).changed,true);assert.equal(store.getBooking(booked.id).state,'cancelled');
 assert.equal(store.slots('cut',monday,1,now).length,11,'cancelling releases the time');
 assert.equal(store.book({serviceId:'cut',resourceId:'chair-1',start:free[0].start,requestKey:token(),customer},now).state,'cancelled','a late retry reports the current state rather than rebooking');
});

test('closed dates, unconfigured days and the notice period are honoured',t=>{
 const {store}=fixture(t);configure(store);
 assert.deepEqual(store.slots('cut','2026-11-10',1,now),[],'closed date');
 assert.deepEqual(store.slots('cut','2026-11-11',1,now),[],'no Wednesday hours');
 assert.deepEqual(store.slots('cut','2026-11-03',1,now),[],'Tuesday hours have already passed at 12:00 local');
 assert.equal(store.slots('cut',monday,1,'2026-11-09T06:30:00.000Z')[0].local.time,'09:30','08:30 local plus one hour notice');
});

test('staff reschedule moves the booking and releases the old time; staff list and access export are scoped',t=>{
 const {store}=fixture(t);configure(store);
 const {id}=store.book({serviceId:'cut',resourceId:'chair-1',start:'2026-11-09T07:00:00.000Z',requestKey:token(),customer},now);
 const moved=store.reschedule(id,'chair-1','2026-11-09T08:00:00.000Z',1,'staff',now);
 assert.deepEqual(moved,{revision:2,start:'2026-11-09T08:00:00.000Z'});
 const times=store.slots('cut',monday,1,now).map(s=>s.local.time);
 assert.ok(times.includes('09:00')&&!times.includes('10:00')&&!times.includes('09:45'));
 const listed=store.list('2026-11-09T00:00:00.000Z','2026-11-10T00:00:00.000Z');
 assert.equal(listed.length,1);assert.equal(listed[0].local.time,'10:00');
 assert.deepEqual(store.exportFor('ada@example.test').map(b=>b.id),[id],'email match is case-insensitive');
 assert.deepEqual(new SqliteAppointments(store['db'],'business-b').exportFor('ada@example.test'),[]);
});

test('erasure removes customer details, releases the slot and leaves a tombstone for replays',t=>{
 const {store}=fixture(t);configure(store);
 const {id}=store.book({serviceId:'cut',resourceId:'chair-1',start:'2026-11-09T07:00:00.000Z',requestKey:token(),customer},now);
 assert.deepEqual(store.erase(id,'owner',now),{erased:true});assert.deepEqual(store.erase(id,'owner',now),{erased:false});
 assert.equal(store.getBooking(id),null);assert.equal(store.findByToken(token()),null);assert.deepEqual(store.exportFor('ada@example.test'),[]);
 assert.equal(store.slots('cut',monday,1,now)[0].local.time,'09:00');
 assert.throws(()=>store.book({serviceId:'cut',resourceId:'chair-1',start:'2026-11-09T07:00:00.000Z',requestKey:token(),customer},now),{code:'erased_request'});
 const raw=store['db'].prepare('SELECT customer_json,request_hash FROM appointment_bookings WHERE id=?').get(id);
 assert.deepEqual({...raw},{customer_json:null,request_hash:null});
});

test('daylight-saving gaps and repeated hours produce real-time slots without duplicates',t=>{
 // Vilnius: 28 March 2027 03:00 → 04:00 (gap); 25 October 2026 04:00 → 03:00 (repeat).
 assert.equal(new Date(zonedInstant('Europe/Vilnius','2027-03-28','03:30')).toISOString(),'2027-03-28T01:30:00.000Z','a skipped time moves forward');
 assert.equal(new Date(zonedInstant('Europe/Vilnius','2026-10-25','03:30')).toISOString(),'2026-10-25T00:30:00.000Z','a repeated time takes the earlier instant');
 assert.equal(new Date(zonedInstant('America/New_York','2026-11-01','01:30')).toISOString(),'2026-11-01T05:30:00.000Z');
 const {store}=fixture(t),early='2026-10-01T00:00:00.000Z';
 store.saveSettings({...settings,slotStepMin:30,minNoticeMin:0,horizonDays:365},0,'owner',early);
 store.saveResource('chair-1',{...chair,weekly:{sun:[['02:00','05:00']]},closedDates:[]},0,'owner',early);
 store.saveService('cut',cut,0,'owner',early);
 const spring=store.slots('cut','2027-03-28',1,early);
 assert.deepEqual(spring.map(s=>s.local.time),['02:00','02:30','04:00','04:30'],'two real hours on the short night');
 const autumn=store.slots('cut','2026-10-25',1,early);
 assert.equal(autumn.length,8,'four real hours on the long night');
 assert.deepEqual(autumn.map(s=>s.local.time),['02:00','02:30','03:00','03:30','03:00','03:30','04:00','04:30']);
 assert.equal(new Set(autumn.map(s=>s.start)).size,8,'each repeated local time is a distinct instant');
 const second=autumn[4];
 store.book({serviceId:'cut',resourceId:'chair-1',start:second.start,requestKey:token(),customer},early);
 const after=store.slots('cut','2026-10-25',1,early);
 assert.equal(after.length,7);assert.ok(after.some(s=>s.local.time==='03:00'&&s.local.offsetMin===180),'the first 03:00 stays free');
});
