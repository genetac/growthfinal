import test from 'node:test';
import assert from 'node:assert/strict';
import {StaffPlanningStore} from '../../../client-runtime-adapters/modules/staff-planning/store.ts';
import {api} from '../../../client-runtime-adapters/modules/staff-planning/api.ts';
import {packFixture,key} from '../../helpers/module-pack.mjs';
const make=(db,t)=>new StaffPlanningStore(db,t);

test('overlapping shifts and time, inactive staff, long breaks, staff approvals and double clock-ins are refused',async t=>{
 const f=packFixture(t,make,api,{clock:()=>'2026-11-09T08:00:00.000Z'}),owner=f.admin(),staff=f.admin({owner:false});
 assert.equal((await f.call(owner,{action:'add-shift',staffId:'ona',date:'2026-11-09',start:'09:00',end:'17:00'})).status,404,'no time zone yet');
 await f.ok(owner,{action:'set-zone',zone:'Europe/Vilnius'});await f.ok(owner,{action:'save-person',id:'ona',person:{name:'Ona',role:'barista',active:true},revision:0});
 await f.ok(owner,{action:'save-person',id:'gone',person:{name:'Gone',role:'barista',active:false},revision:0});
 await f.ok(owner,{action:'add-shift',staffId:'ona',date:'2026-11-09',start:'09:00',end:'17:00'});
 assert.equal((await f.call(owner,{action:'add-shift',staffId:'ona',date:'2026-11-09',start:'16:00',end:'20:00'})).body.code,'taken');
 assert.equal((await f.call(owner,{action:'add-shift',staffId:'gone',date:'2026-11-09',start:'09:00',end:'17:00'})).body.code,'invalid_state');
 assert.equal((await f.call(staff,{action:'add-shift',staffId:'ona',date:'2026-11-10',start:'09:00',end:'17:00'})).status,403);
 assert.equal((await f.call(owner,{action:'add-shift',staffId:'ona',date:'2026-11-10',start:'25:00',end:'17:00'})).status,400);
 await f.ok(staff,{action:'clock-in',staffId:'ona',requestKey:key()});assert.equal((await f.call(staff,{action:'clock-in',staffId:'ona',requestKey:key()})).body.code,'conflict');
 assert.equal((await f.call(staff,{action:'add-time',staffId:'ona',date:'2026-11-09',start:'09:30',end:'11:00',breakMin:0,note:'dup'})).body.code,'taken','time cannot overlap an open record');
 assert.equal((await f.call(staff,{action:'add-time',staffId:'ona',date:'2026-11-08',start:'09:00',end:'10:00',breakMin:60,note:'x'})).status,400,'break longer than the time');
 assert.equal((await f.call(staff,{action:'add-time',staffId:'ona',date:'2026-11-08',start:'09:00',end:'10:00',breakMin:0,note:''})).status,400,'manual entries need a reason');
 const entry=await f.ok(staff,{action:'add-time',staffId:'ona',date:'2026-11-08',start:'09:00',end:'10:00',breakMin:0,note:'Sunday cover'});
 assert.equal((await f.call(staff,{action:'decide',id:entry.id,decision:'approved',revision:1})).status,403,'staff cannot approve time');
 assert.equal((await f.query(staff,'approved-hours',{from:'2026-11-01',to:'2026-11-30'})).status,403);
 assert.throws(()=>f.db.prepare("INSERT INTO staff_shifts(tenant_id,id,staff_id,start_ms,end_ms,state,revision) VALUES('local','x','ona',?,?,'draft',1)").run(Date.parse('2026-11-09T08:00:00Z'),Date.parse('2026-11-09T09:00:00Z')),/staff_overlap/,'the database refuses overlaps written around the store');
 const other=f.other('b');other.setZone('UTC');assert.deepEqual(other.rota('2026-11-09',7),[]);
});
