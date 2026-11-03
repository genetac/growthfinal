import test from 'node:test';
import assert from 'node:assert/strict';
import {StaffPlanningStore} from '../../../client-runtime-adapters/modules/staff-planning/store.ts';
import {api} from '../../../client-runtime-adapters/modules/staff-planning/api.ts';
import {packFixture,key} from '../../helpers/module-pack.mjs';
const make=(db,t)=>new StaffPlanningStore(db,t);

test('the owner plans and publishes; staff see published shifts, clock time and only approved hours are exported',async t=>{
 let clock='2026-11-09T06:58:00.000Z';const f=packFixture(t,make,api,{clock:()=>clock}),owner=f.admin(),staff=f.admin({owner:false});
 await f.ok(owner,{action:'set-zone',zone:'Europe/Vilnius'});
 for(const [id,name] of [['ona','Ona'],['jonas','Jonas']])await f.ok(owner,{action:'save-person',id,person:{name,role:'barista',active:true},revision:0});
 const morning=await f.ok(owner,{action:'add-shift',staffId:'ona',date:'2026-11-09',start:'09:00',end:'17:00',role:'barista'});assert.equal(morning.start,'2026-11-09T07:00:00.000Z');
 const night=await f.ok(owner,{action:'add-shift',staffId:'jonas',date:'2026-11-09',start:'22:00',end:'06:00'});assert.equal(night.hours,8,'an overnight shift ends the next day');
 assert.deepEqual((await f.query(staff,'rota',{from:'2026-11-09'})).body.shifts,[],'drafts are not visible to staff');
 assert.equal((await f.ok(owner,{action:'publish',from:'2026-11-09',to:'2026-11-15'})).published,2);
 assert.deepEqual((await f.query(staff,'rota',{from:'2026-11-09'})).body.shifts.map(s=>[s.name,s.start,s.end]),[['Ona','09:00','17:00'],['Jonas','22:00','06:00']]);
 await f.ok(staff,{action:'clock-in',staffId:'ona',requestKey:key()});
 clock='2026-11-09T15:05:00.000Z';const out=await f.ok(staff,{action:'clock-out',staffId:'ona',breakMin:30});assert.equal(out.minutes,457);
 const manual=await f.ok(staff,{action:'add-time',staffId:'jonas',date:'2026-11-09',start:'22:00',end:'06:00',breakMin:0,note:'Forgot to clock in'});
 let sheet=(await f.query(owner,'timesheet',{from:'2026-11-09',to:'2026-11-09'})).body.entries;assert.equal(sheet.length,2);
 assert.deepEqual((await f.query(owner,'approved-hours',{from:'2026-11-09',to:'2026-11-10'})).body,{approved:[],pending:2});
 await f.ok(owner,{action:'decide',id:sheet.find(e=>e.staffId==='ona').id,decision:'approved',revision:2});
 await f.ok(owner,{action:'decide',id:manual.id,decision:'rejected',revision:1});
 assert.deepEqual((await f.query(owner,'approved-hours',{from:'2026-11-09',to:'2026-11-10'})).body,{approved:[{staffId:'ona',name:'Ona',minutes:457,entries:1,hours:7.6}],pending:0});
});
