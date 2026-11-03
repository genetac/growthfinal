import test from 'node:test';
import assert from 'node:assert/strict';
import {MembershipsStore} from '../../../client-runtime-adapters/modules/memberships/store.ts';
import {api as mApi} from '../../../client-runtime-adapters/modules/memberships/api.ts';
import {CheckInStore} from '../../../client-runtime-adapters/modules/check-in/store.ts';
import {api as cApi} from '../../../client-runtime-adapters/modules/check-in/api.ts';
import {packFixture,key} from '../../helpers/module-pack.mjs';

test('a visit pass is enrolled, paused, resumed, used and corrected with a full trail',async t=>{
 let clock='2026-11-03T10:00:00.000Z';const f=packFixture(t,(db,x)=>new MembershipsStore(db,x),mApi,{clock:()=>clock}),owner=f.admin(),staff=f.admin({owner:false});
 await f.ok(owner,{action:'save-plan',id:'ten',plan:{title:'10 visits',kind:'visits',visits:10,durationDays:90,active:true},revision:0});
 const k=key(),m=await f.ok(staff,{action:'enrol',name:'Ada',email:'Ada@Example.test',planId:'ten',startsOn:'2026-11-03',requestKey:k});
 assert.equal(m.endsOn,'2027-01-31');assert.equal((await f.ok(staff,{action:'enrol',name:'Ada',email:'Ada@Example.test',planId:'ten',startsOn:'2026-11-03',requestKey:k})).replayed,true);
 const vk=key();assert.equal((await f.ok(staff,{action:'use-visit',membershipId:m.membershipId,onDate:'2026-11-03',requestKey:vk})).visitsLeft,9);
 assert.equal((await f.ok(staff,{action:'use-visit',membershipId:m.membershipId,onDate:'2026-11-03',requestKey:vk})).replayed,true,'a double tap uses one visit');
 await f.ok(staff,{action:'pause',id:m.membershipId,on:'2026-12-01',revision:1});
 assert.equal((await f.call(staff,{action:'use-visit',membershipId:m.membershipId,onDate:'2026-12-02',requestKey:key()})).body.code,'invalid_state');
 assert.equal((await f.ok(staff,{action:'resume',id:m.membershipId,on:'2026-12-15',revision:2})).endsOn,'2027-02-14','resuming extends by the paused days');
 assert.equal((await f.ok(owner,{action:'adjust-visits',membershipId:m.membershipId,delta:1,reason:'Class cancelled by us'})).visitsLeft,10);
 const h=(await f.query(staff,'history',{id:m.membershipId})).body;assert.deepEqual(h.events.map(e=>e.event),['enrolled','paused','resumed']);assert.deepEqual(h.visits.map(v=>v.delta),[-1,1]);
 const list=(await f.query(staff,'list',{date:'2027-02-15'})).body.memberships;assert.equal(list[0].status,'expired','expiry is computed from the dates');
});

test('check-in verifies members through the memberships view, ignores double scans and records overrides',async t=>{
 let clock='2026-11-03T08:00:00.000Z';const mf=packFixture(t,(db,x)=>new MembershipsStore(db,x),mApi,{clock:()=>clock});
 const cStore=new CheckInStore(mf.db,'local');cStore.migrate();
 const {adminHandlers}=await import('../../../client-runtime-adapters/kernel/node/http.ts');
 const staff=adminHandlers(cApi,{store:()=>cStore,requireClientModule:()=>null,can:async()=>true,isAdmin:async()=>false,cmsActor:async()=>'desk',clock:()=>clock});
 const call=async b=>{const r=await staff.POST(new Request('https://c.test/x',{method:'POST',headers:{'content-type':'application/json',origin:'https://c.test'},body:JSON.stringify(b)}));return {status:r.status,body:await r.json()};};
 const owner=mf.admin();await mf.ok(owner,{action:'save-plan',id:'month',plan:{title:'Monthly',kind:'unlimited',durationDays:30,active:true},revision:0});
 await mf.ok(owner,{action:'enrol',name:'Ada',email:'ada@example.test',planId:'month',startsOn:'2026-11-01',requestKey:key()});
 const first=await call({action:'check-in',email:'ADA@example.test',location:'Front desk',member:true});assert.equal(first.body.entitlement,'valid');
 clock='2026-11-03T08:10:00.000Z';const again=await call({action:'check-in',email:'ada@example.test',location:'Front desk',member:true});assert.deepEqual([again.body.duplicate,again.body.id],[true,first.body.id]);
 assert.equal((await call({action:'check-in',name:'Walk-in guest',location:'Front desk'})).body.entitlement,'not_checked');
 clock='2026-12-15T08:00:00.000Z';
 assert.equal((await call({action:'check-in',email:'ada@example.test',location:'Front desk',member:true})).body.code,'not_entitled');
 assert.equal((await call({action:'check-in',email:'ada@example.test',location:'Front desk',member:true,override:'Renewal paid in cash today'})).body.entitlement,'override');
 const day=cStore.list('2026-12-15',undefined,'Europe/Vilnius');assert.equal(day.length,1);assert.equal(day[0].override,'Renewal paid in cash today');
});
