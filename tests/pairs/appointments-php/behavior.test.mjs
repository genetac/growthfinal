// Standalone appointments on PHP: the PHP twin (client-runtime-adapters/standalone/php/Appointments.php) answers the same
// request scripts as the generated Node routes: configuration, the public catalogue, free slots with buffers and DST,
// booking with replay, conflicts, customer view and cancel by private key, staff reschedule, export and erasure.
import test from 'node:test';
import assert from 'node:assert/strict';
import {standaloneParity,firstDifference} from '../../helpers/standalone-parity.mjs';
import {settings,setup} from './helpers.mjs';

const ahead=n=>new Date(Date.now()+n*86_400_000).toISOString().slice(0,10);
const key=n=>'booking-token-'+String(n).padStart(12,'0');
const customer={name:' Ada ',email:'Ada@Example.test',phone:'+370 600 00000',note:''};

test('PHP appointments match Node for configuration, catalogue, slots, booking, replay and conflicts',async()=>{
 const day=ahead(5);
 const steps=[...setup,
  {route:'catalogue',as:'anon'},
  {route:'catalogue',as:'anon',query:{service:'consult',from:day,days:'1'}},
  {route:'book',as:'anon',body:{serviceId:'consult',resourceId:'room-a',start:'$4.slots.0.start',requestKey:key(1),customer}},
  {route:'book',as:'anon',body:{serviceId:'consult',resourceId:'room-a',start:'$4.slots.0.start',requestKey:key(1),customer}},
  {route:'book',as:'anon',body:{serviceId:'consult',resourceId:'room-a',start:'$4.slots.0.start',requestKey:key(1),customer:{...customer,name:'Bo'}}},
  {route:'book',as:'anon',body:{serviceId:'consult',resourceId:'room-a',start:'$4.slots.1.start',requestKey:key(2),customer}},
  {route:'book',as:'anon',body:{serviceId:'consult',resourceId:'room-a',start:'$4.slots.0.end',requestKey:key(3),customer}},
  {route:'book',as:'anon',body:{serviceId:'consult',resourceId:'room-a',start:day+'T07:10:00.000Z',requestKey:key(4),customer}},
  {route:'catalogue',as:'anon',query:{service:'consult',from:day,days:'1'}},
  {route:'book',as:'anon',body:{action:'view',requestKey:key(1)}},
  {route:'adminGet',as:'staff',query:{from:day+'T00:00:00.000Z',to:ahead(6)+'T00:00:00.000Z'}},
  {route:'adminGet',as:'staff',query:{booking:'$5.id'}},
 ];
 const {node,php}=await standaloneParity('appointments',steps,['SELECT service_id,resource_id,state,revision,customer_json,service_snapshot FROM appointment_bookings']);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.slice(0,3).map(r=>r.body.revision),[1,1,1]);
 assert.equal(node[3].body.catalogue.services[0].resources[0].name,'Room A');
 assert.equal(Object.keys(node[4].body.slots).length,8,'09:00 to 11:00 and 13:00 to 14:00 local, every 30 minutes');
 assert.deepEqual([node[5].body.created,node[6].body.created,node[7].body.code],[true,false,'request_conflict']);
 assert.deepEqual([node[8].body.code,node[9].body.code,node[10].body.code],['slot_taken','slot_taken','not_a_slot'],'the 30-minute buffer blocks the next start');
 assert.equal(Object.keys(node[11].body.slots).length,5,'the booking blocks 09:00–10:30 including its buffer');
 assert.equal(node[12].body.booking.customer.name,'Ada');
 assert.equal(Object.keys(node[13].body.bookings).length,1);assert.equal(node[14].body.booking.state,'confirmed');
 assert.deepEqual(JSON.parse(node[15].sql[0].customer_json),{name:'Ada',email:'Ada@Example.test',phone:'+370 600 00000'});
});

test('PHP appointments match Node for cancel by key, staff reschedule across DST, export and erasure',async()=>{
 const day=ahead(6);
 const steps=[...setup,
  {route:'catalogue',as:'anon',query:{service:'consult',from:day,days:'1'}},
  {route:'book',as:'anon',body:{serviceId:'consult',resourceId:'room-a',start:'$3.slots.0.start',requestKey:key(1),customer}},
  {route:'adminPost',as:'staff',body:{action:'reschedule',id:'$4.id',resourceId:'room-a',start:'2027-03-28T07:00:00.000Z',revision:1}},
  {route:'adminPost',as:'staff',body:{action:'reschedule',id:'$4.id',resourceId:'room-a',start:'2027-03-28T06:00:00.000Z',revision:1}},
  {route:'adminPost',as:'staff',body:{action:'reschedule',id:'$4.id',resourceId:'room-a',start:'2027-03-28T06:00:00.000Z',revision:2}},
  {route:'adminGet',as:'staff',query:{booking:'$4.id'}},
  {route:'book',as:'anon',body:{action:'cancel',requestKey:key(1)}},
  {route:'book',as:'anon',body:{action:'cancel',requestKey:key(1)}},
  {route:'adminPost',as:'staff',body:{action:'reschedule',id:'$4.id',resourceId:'room-a',start:'2027-03-28T07:00:00.000Z',revision:4}},
  {route:'adminPost',as:'staff',body:{action:'export',email:'ada@example.test'}},
  {route:'adminPost',as:'owner',body:{action:'export',email:'ADA@example.test'}},
  {route:'adminPost',as:'owner',body:{action:'erase',id:'$4.id'}},
  {route:'adminPost',as:'owner',body:{action:'erase',id:'$4.id'}},
  {route:'book',as:'anon',body:{serviceId:'consult',resourceId:'room-a',start:'$3.slots.0.start',requestKey:key(1),customer}},
  {route:'book',as:'anon',body:{action:'view',requestKey:key(1)}},
  {route:'adminGet',as:'staff',query:{booking:'$4.id'}},
 ];
 const {node,php}=await standaloneParity('appointments',steps,['SELECT state,revision,customer_json,request_hash,start_ms FROM appointment_bookings']);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.slice(5,8).map(r=>r.status),[200,409,200],'on the morning after the spring change Vilnius is UTC+3: 07:00Z is 10:00 and 06:00Z is 09:00; a stale revision is refused');
 assert.deepEqual(node[8].body.booking.local,{date:'2027-03-28',time:'09:00',offsetMin:180});
 assert.deepEqual([node[9].body.changed,node[10].body.changed,node[11].body.code],[true,false,'not_confirmed']);
 assert.equal(node[12].status,403,'export is an owner action');assert.equal(Object.keys(node[13].body.bookings).length,1);
 assert.deepEqual([node[14].body.erased,node[15].body.erased,node[16].body.code,node[17].status,node[18].status],[true,false,'erased_request',404,404]);
 assert.deepEqual(node[19].sql.map(r=>[r.state,r.customer_json,r.request_hash]),[['erased',null,null]]);
});
