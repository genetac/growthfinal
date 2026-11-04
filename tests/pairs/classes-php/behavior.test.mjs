import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const k=n=>'class-key-'+String(n).padStart(10,'0');
const book=(n,name,extra={})=>({public:true,body:{action:'book',sessionId:'$5.sessions.0.id',name,email:name.toLowerCase()+'@example.test',key:k(n),...extra}});
const members=`CREATE TABLE fake_members(tenant_id TEXT,email TEXT,state TEXT,starts_on TEXT,ends_on TEXT,visits_left INTEGER);INSERT INTO fake_members VALUES('local','mia@example.test','active','2026-01-01','2026-12-31',NULL);
 CREATE VIEW growth_member_entitlements_v1 AS SELECT * FROM fake_members;`;
test('PHP classes schedule in local time, fill to capacity, waitlist and promote one per freed place, and gate members-only sessions like Node',async()=>{
 const steps=[
  {as:'owner',body:{action:'save-settings',zone:'Europe/Vilnius',published:true}},
  {as:'owner',body:{action:'save-type',id:'yoga',type:{title:'Morning yoga',durationMin:60,capacity:2,membersOnly:false,notice:'Name and email are used for this booking only.'},revision:0}},
  {as:'owner',body:{action:'save-type',id:'pilates',type:{title:'Members pilates',durationMin:45,capacity:5,instructor:'Rita',membersOnly:true,notice:'Members only.'},revision:0}},
  {as:'owner',body:{action:'schedule',typeId:'yoga',weekdays:['wed','fri'],time:'07:30',from:'2026-11-04',to:'2026-11-13'}},
  {as:'owner',body:{action:'schedule',typeId:'yoga',weekdays:['wed','fri'],time:'07:30',from:'2026-11-04',to:'2026-11-13'}},
  {public:true,query:{query:'timetable',from:'2026-11-04',days:'10'}},
  book(1,'Ada'),book(1,'Ada'),book(2,'Bo'),book(3,'Cy'),book(4,'Di'),book(5,'Ada'),
  {public:true,body:{action:'view',key:k(3)}},
  {public:true,body:{action:'cancel',key:k(1)}},
  {as:'staff',query:{query:'roster',sessionId:'$5.sessions.0.id'}},
  {as:'staff',body:{action:'set-capacity',sessionId:'$5.sessions.0.id',capacity:3,revision:1}},
  {as:'staff',body:{action:'set-capacity',sessionId:'$5.sessions.0.id',capacity:1,revision:2}},
  {as:'staff',body:{action:'mark',id:'$8.id',state:'attended'}},
  {as:'owner',body:{action:'schedule',typeId:'pilates',weekdays:['thu'],time:'18:00',from:'2026-11-05',to:'2026-11-05'}},
  {as:'staff',query:{query:'timetable',from:'2026-11-05',days:'1'}},
  {public:true,body:{action:'book',sessionId:'$19.sessions.0.id',name:'Mia',email:'mia@example.test',key:k(6)}},
  {exec:members},
  {as:'staff',body:{action:'book',sessionId:'$19.sessions.0.id',name:'Mia',email:'mia@example.test',key:k(7)}},
  {as:'staff',body:{action:'book',sessionId:'$19.sessions.0.id',name:'Nik',email:'nik@example.test',key:k(8)}},
  {as:'owner',body:{action:'cancel-session',sessionId:'$5.sessions.1.id',revision:1}},
  {as:'owner',query:{query:'export',email:'bo@example.test'}},
  {as:'owner',body:{action:'erase-person',email:'bo@example.test'}},
  {as:'staff',query:{query:'timetable',from:'2026-11-04',days:'10'}},
 ];
 const {node,php}=await parity('classes',steps,['SELECT state,position,name,email FROM class_enrolments ORDER BY created_at','SELECT type_json FROM class_types ORDER BY id']);
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[3].body.created,4,'Wed 4, Fri 6, Wed 11 and Fri 13 November');assert.equal(node[4].body.created,0,'re-running the schedule does not duplicate sessions');
 assert.equal(node[5].body.sessions[0].local.time,'07:30');assert.equal(node[7].body.replayed,true);
 assert.deepEqual([node[8].body.state,node[9].body.state,node[9].body.position,node[10].body.position],['booked','waitlisted',1,2]);assert.equal(node[11].body.code,'conflict');
 assert.equal(node[13].body.promoted.length,1,'one freed place promotes exactly one person');assert.equal(node[15].body.promoted.length,1);assert.equal(node[16].body.code,'invalid_state');
 // Revision 2026-11-04 (audit P0-3): members-only sessions are booked by staff after an identity check; public booking is refused.
 assert.equal(node[20].body.code,'unavailable','no public members-only booking on a typed email');assert.equal(node[22].body.state,'booked');assert.equal(node[23].body.code,'not_entitled');
 assert.equal(JSON.stringify(node[steps.length+1]),JSON.stringify(php[steps.length+1]),'class type JSON is byte-identical');
});
