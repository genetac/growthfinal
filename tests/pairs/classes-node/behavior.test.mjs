import test from 'node:test';
import assert from 'node:assert/strict';
import {ClassesStore} from '../../../client-runtime-adapters/modules/classes/store.ts';
import {api} from '../../../client-runtime-adapters/modules/classes/api.ts';
import {MembershipsStore} from '../../../client-runtime-adapters/modules/memberships/store.ts';
import {packFixture,key} from '../../helpers/module-pack.mjs';
const make=(db,t)=>new ClassesStore(db,t);
async function setup(f,type={}){
 const owner=f.admin();await f.ok(owner,{action:'save-settings',zone:'Europe/Vilnius',published:true});
 await f.ok(owner,{action:'save-type',id:'yoga',type:{title:'Yoga',durationMin:60,capacity:2,membersOnly:false,notice:'Used for your booking only.',...type},revision:0});
 await f.ok(owner,{action:'schedule',typeId:'yoga',weekdays:['mon','wed'],time:'18:30',from:'2026-11-09',to:'2026-11-15'});
 return owner;
}
test('weekly sessions in local time; full classes waitlist and a cancellation promotes exactly one',async t=>{
 const f=packFixture(t,make,api),owner=await setup(f),pub=f.pub();
 const tt=(await f.query(pub,'timetable',{from:'2026-11-09'})).body.sessions;
 assert.deepEqual(tt.map(s=>[s.local.date,s.local.time]),[['2026-11-09','18:30'],['2026-11-11','18:30']]);assert.equal(tt[0].start,'2026-11-09T16:30:00.000Z');assert.ok(!('revision' in tt[0]));
 assert.equal((await f.ok(owner,{action:'schedule',typeId:'yoga',weekdays:['mon'],time:'18:30',from:'2026-11-09',to:'2026-11-09'})).created,0,'scheduling twice does not duplicate');
 const s=tt[0].id,keys=[key(),key(),key(),key()];
 const r=[];for(const [i,k] of keys.entries())r.push(await f.ok(pub,{action:'book',sessionId:s,name:'P'+i,email:`p${i}@example.test`,key:k}));
 assert.deepEqual(r.map(x=>[x.state,x.position]),[['booked',null],['booked',null],['waitlisted',1],['waitlisted',2]]);
 assert.equal((await f.ok(pub,{action:'book',sessionId:s,name:'P0',email:'p0@example.test',key:keys[0]})).replayed,true);
 const cancelled=await f.ok(pub,{action:'cancel',key:keys[0]});assert.deepEqual(cancelled.promoted,[r[2].id]);
 assert.deepEqual((await f.ok(pub,{action:'view',key:keys[2]})).state,'booked');assert.equal((await f.ok(pub,{action:'view',key:keys[3]})).position,2);
 assert.deepEqual((await f.ok(pub,{action:'cancel',key:keys[0]})).changed,false,'a repeated cancel does not promote again');
 const cap=await f.ok(owner,{action:'set-capacity',sessionId:s,capacity:3,revision:1});assert.deepEqual(cap.promoted,[r[3].id]);
 const roster=(await f.query(owner,'roster',{sessionId:s})).body.roster;assert.deepEqual(roster.filter(x=>x.state==='booked').length,3);
 await f.ok(owner,{action:'mark',id:r[1].id,state:'attended'});
 const sc=await f.ok(owner,{action:'cancel-session',sessionId:tt[1].id,revision:1});assert.equal(sc.cancelled,0);
});
test('members-only classes check the memberships view when installed',async t=>{
 const f=packFixture(t,make,api),owner=await setup(f,{membersOnly:true}),pub=f.pub();
 const s=(await f.query(pub,'timetable',{from:'2026-11-09'})).body.sessions[0].id;
 const m=new MembershipsStore(f.db,'local');m.migrate();m.savePlan('m',{title:'Monthly',kind:'unlimited',durationDays:30,active:true},0,'2026-11-03T10:00:00.000Z');
 m.enrol({name:'Ada',email:'ada@example.test',planId:'m',startsOn:'2026-11-01',requestKey:key()},'owner','2026-11-03T10:00:00.000Z');
 // Revision 2026-11-04 (audit P0-3): a typed email is not proof of membership, so public booking of a members-only session is refused;
 // staff book it after checking the person, and the membership is still checked.
 assert.equal((await f.call(pub,{action:'book',sessionId:s,name:'Someone else',email:'ada@example.test',key:key()})).body.code,'unavailable');
 const staff=f.admin({owner:false});
 assert.equal((await f.ok(staff,{action:'book',sessionId:s,name:'Ada',email:'ADA@example.test',key:key()})).state,'booked');
 assert.equal((await f.call(staff,{action:'book',sessionId:s,name:'Bo',email:'bo@example.test',key:key()})).body.code,'not_entitled');
 void owner;
});
