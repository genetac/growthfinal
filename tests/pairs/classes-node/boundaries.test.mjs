import test from 'node:test';
import assert from 'node:assert/strict';
import {ClassesStore} from '../../../client-runtime-adapters/modules/classes/store.ts';
import {api} from '../../../client-runtime-adapters/modules/classes/api.ts';
import {packFixture,key,now,race} from '../../helpers/module-pack.mjs';
const make=(db,t)=>new ClassesStore(db,t);

test('closed bookings, past sessions, double bookings, capacity cuts and members-only without memberships are refused',async t=>{
 let clock=now;const f=packFixture(t,make,api,{clock:()=>clock}),owner=f.admin(),pub=f.pub();
 assert.equal((await f.call(pub,{action:'book',sessionId:'x',name:'A',email:'a@b.cd',key:key()})).status,404,'not configured');
 await f.ok(owner,{action:'save-settings',zone:'Europe/Vilnius',published:false});
 await f.ok(owner,{action:'save-type',id:'spin',type:{title:'Spin',durationMin:45,capacity:1,membersOnly:false,notice:'n'},revision:0});
 await f.ok(owner,{action:'save-type',id:'vip',type:{title:'VIP',durationMin:45,capacity:5,membersOnly:true,notice:'n'},revision:0});
 await f.ok(owner,{action:'schedule',typeId:'spin',weekdays:['tue'],time:'07:00',from:'2026-11-10',to:'2026-11-10'});
 await f.ok(owner,{action:'schedule',typeId:'vip',weekdays:['tue'],time:'09:00',from:'2026-11-10',to:'2026-11-10'});
 const [spin,vip]=(await f.query(owner,'timetable',{from:'2026-11-10',days:'1'})).body.sessions;
 assert.equal((await f.call(pub,{action:'book',sessionId:spin.id,name:'A',email:'a@example.test',key:key()})).status,404,'bookings closed');
 await f.ok(owner,{action:'save-settings',zone:'Europe/Vilnius',published:true});
 assert.equal((await f.call(pub,{action:'book',sessionId:vip.id,name:'A',email:'a@example.test',key:key()})).status,404,'members-only needs the memberships module');
 const a=await f.ok(pub,{action:'book',sessionId:spin.id,name:'A',email:'a@example.test',key:key()});
 assert.equal((await f.call(pub,{action:'book',sessionId:spin.id,name:'A again',email:'A@example.test',key:key()})).body.code,'conflict');
 await f.ok(pub,{action:'book',sessionId:spin.id,name:'B',email:'b@example.test',key:key()});
 assert.equal((await f.call(owner,{action:'set-capacity',sessionId:spin.id,capacity:0,revision:1})).body.code,'invalid_state','never removes booked people');
 for(const bad of [{name:'',email:'a@b.cd'},{name:'A',email:'x'},{name:'A',email:'a@b.cd',key:'short'},{name:'A',email:'a@b.cd',key:key(),extra:1}])assert.equal((await f.call(pub,{action:'book',sessionId:spin.id,...bad})).status,400,JSON.stringify(bad));
 assert.equal((await f.call(pub,{action:'schedule',typeId:'spin',weekdays:['mon'],time:'08:00',from:'2026-11-01',to:'2026-11-02'})).status,400,'staff commands are not public');
 assert.equal((await f.call(f.admin({owner:false}),{action:'cancel-session',sessionId:spin.id,revision:1})).status,403);
 assert.throws(()=>f.db.prepare("INSERT INTO class_enrolments(tenant_id,id,session_id,state,link_hash,created_at,updated_at) VALUES('local','z',?,'booked','h','','')").run(spin.id),/class_full/,'the database enforces capacity');
 clock='2026-11-10T06:00:00.000Z';
 assert.equal((await f.call(pub,{action:'book',sessionId:spin.id,name:'C',email:'c@example.test',key:key()})).status,404,'a started session cannot be booked');
 void a;
});

test('several processes racing for the last place book one and waitlist the rest in order',async t=>{
 const url=new URL('../../../client-runtime-adapters/modules/classes/store.ts',import.meta.url).href;let sessionId;
 const {results,store}=await race(t,url,'ClassesStore',s=>{s.saveSettings('UTC',true,now);s.saveType('hiit',{title:'HIIT',durationMin:30,capacity:1,membersOnly:false,notice:'n'},0);s.schedule({typeId:'hiit',weekdays:['fri'],time:'07:00',from:'2026-11-13',to:'2026-11-13'},now);sessionId=s.timetable('2026-11-13',1,now)[0].id;},
  ()=>[1,2,3,4].map(i=>({method:'book',args:[{sessionId,name:'P'+i,email:`p${i}@example.test`,key:'race-booking-key-'+i+'-000000'},now]})));
 assert.equal(results.filter(r=>r.state==='booked').length,1,JSON.stringify(results));
 assert.deepEqual(results.filter(r=>r.state==='waitlisted').map(r=>r.position).sort(),[1,2,3]);
 assert.equal(store.timetable('2026-11-13',1,now)[0].booked,1);
});
