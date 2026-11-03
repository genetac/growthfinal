import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {MembershipsStore} from '../../../client-runtime-adapters/modules/memberships/store.ts';
import {api as mApi} from '../../../client-runtime-adapters/modules/memberships/api.ts';
import {CheckInStore} from '../../../client-runtime-adapters/modules/check-in/store.ts';
import {packFixture,key,now} from '../../helpers/module-pack.mjs';

test('memberships refuse invalid plans, used-up passes, negative corrections, history edits and foreign businesses',async t=>{
 const f=packFixture(t,(db,x)=>new MembershipsStore(db,x),mApi),owner=f.admin(),staff=f.admin({owner:false});
 assert.equal((await f.call(staff,{action:'save-plan',id:'p',plan:{},revision:0})).status,403);
 for(const plan of [{title:'x',kind:'visits',durationDays:30,active:true},{title:'x',kind:'forever',durationDays:30,active:true},{title:'x',kind:'unlimited',durationDays:0,active:true}])assert.equal((await f.call(owner,{action:'save-plan',id:'p',plan,revision:0})).status,400);
 await f.ok(owner,{action:'save-plan',id:'two',plan:{title:'2 visits',kind:'visits',visits:2,durationDays:30,active:true},revision:0});
 await f.ok(owner,{action:'save-plan',id:'old',plan:{title:'Old',kind:'unlimited',durationDays:30,active:false},revision:0});
 assert.equal((await f.call(staff,{action:'enrol',name:'A',planId:'old',startsOn:'2026-11-03',requestKey:key()})).body.code,'invalid_state');
 const m=await f.ok(staff,{action:'enrol',name:'Bo',email:'bo@example.test',planId:'two',startsOn:'2026-11-03',requestKey:key()});
 for(let i=0;i<2;i++)await f.ok(staff,{action:'use-visit',membershipId:m.membershipId,onDate:'2026-11-03',requestKey:key()});
 assert.match((await f.call(staff,{action:'use-visit',membershipId:m.membershipId,onDate:'2026-11-03',requestKey:key()})).body.error,/used up/);
 assert.equal((await f.call(staff,{action:'use-visit',membershipId:m.membershipId,onDate:'2026-11-01',requestKey:key()})).body.code,'invalid_state','before the start');
 assert.equal((await f.call(owner,{action:'adjust-visits',membershipId:m.membershipId,delta:-1,reason:'x'})).body.code,'insufficient');
 assert.throws(()=>f.db.exec('UPDATE membership_visits SET delta=5'),/append_only/);assert.throws(()=>f.db.exec('DELETE FROM membership_events'),/append_only/);
 assert.equal((await f.call(staff,{action:'pause',id:m.membershipId,on:'2027-01-01',revision:1})).status,400,'pause within the term');
 const other=f.other('b');assert.deepEqual(other.list('2026-11-03'),[]);assert.throws(()=>other.history(m.membershipId),{code:'not_found'});
 assert.deepEqual(await f.ok(owner,{action:'erase-member',email:'BO@example.test'}),{erased:true});
 assert.deepEqual(f.store.list('2026-11-03'),[],'an erased member disappears from lists and the view');
 assert.equal(f.db.prepare("SELECT count(*) n FROM growth_member_entitlements_v1").get().n,0);
});

test('check-in without memberships records members as manual and refuses empty or malformed arrivals',()=>{
 const db=new DatabaseSync(':memory:'),c=new CheckInStore(db,'local');c.migrate();
 assert.equal(c.checkIn({email:'a@example.test',location:'Desk',member:true},'desk',now).entitlement,'manual');
 assert.throws(()=>c.checkIn({location:'Desk'},'desk',now),{code:'invalid_request'});
 assert.throws(()=>c.checkIn({email:'nope',location:'Desk'},'desk',now),{code:'invalid_request'});
 assert.throws(()=>c.checkIn({name:'A',location:'Desk',member:true},'desk',now),{code:'invalid_request'},'a member check-in needs an email');
 assert.throws(()=>db.exec("UPDATE checkins SET entitlement='valid'"),/append_only/);assert.throws(()=>db.exec('DELETE FROM checkins'),/append_only/);
 assert.deepEqual(c.eraseFor('A@example.test','owner',now),{erased:1});assert.deepEqual(c.exportFor('a@example.test'),[]);
 const other=new CheckInStore(db,'b');other.migrate();assert.deepEqual(other.list('2026-11-03'),[]);
});
