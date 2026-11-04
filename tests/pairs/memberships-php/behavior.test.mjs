import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

test('PHP memberships enrol once per key, compute status by date, pause and resume, use and correct visits, and expose the shared view like Node',async()=>{
 const steps=[
  {as:'owner',body:{action:'save-plan',id:'monthly',plan:{title:'Monthly',kind:'unlimited',durationDays:30,active:true},revision:0}},
  {as:'owner',body:{action:'save-plan',id:'ten',plan:{title:'10 visits',kind:'visits',visits:3,durationDays:90,active:true,notes:'Trial pack'},revision:0}},
  {as:'staff',body:{action:'enrol',name:'Ada',email:'Ada@Example.test',planId:'monthly',startsOn:'2026-11-01',requestKey:'enrol-ada-000000000001'}},
  {as:'staff',body:{action:'enrol',name:'Ada',email:'Ada@Example.test',planId:'monthly',startsOn:'2026-11-01',requestKey:'enrol-ada-000000000001'}},
  {as:'staff',body:{action:'enrol',name:'Ada',email:'ada@example.test',planId:'ten',startsOn:'2026-11-01',requestKey:'enrol-ada-000000000002'}},
  {as:'staff',body:{action:'use-visit',membershipId:'$4.membershipId',onDate:'2026-11-03',requestKey:'visit-ada-00000000001'}},
  {as:'staff',body:{action:'use-visit',membershipId:'$4.membershipId',onDate:'2026-11-03',requestKey:'visit-ada-00000000001'}},
  {as:'staff',body:{action:'use-visit',membershipId:'$4.membershipId',onDate:'2026-11-04',reference:'Class 7',requestKey:'visit-ada-00000000002'}},
  {as:'staff',body:{action:'use-visit',membershipId:'$4.membershipId',onDate:'2026-11-05',requestKey:'visit-ada-00000000003'}},
  {as:'staff',body:{action:'use-visit',membershipId:'$4.membershipId',onDate:'2026-11-06',requestKey:'visit-ada-00000000004'}},
  {as:'owner',body:{action:'adjust-visits',membershipId:'$4.membershipId',delta:1,reason:'Class cancelled by us'}},
  {as:'staff',body:{action:'pause',id:'$2.membershipId',on:'2026-11-10',revision:1}},
  {as:'staff',body:{action:'use-visit',membershipId:'$2.membershipId',onDate:'2026-11-11',requestKey:'visit-ada-00000000005'}},
  {as:'staff',body:{action:'resume',id:'$2.membershipId',on:'2026-11-17',revision:2}},
  {as:'staff',body:{action:'renew',id:'$2.membershipId',days:30,revision:3}},
  {as:'staff',query:{query:'list',date:'2026-11-12'}},
  {as:'staff',query:{query:'list',date:'2027-03-01'}},
  {as:'staff',query:{query:'plans'}},
  {as:'staff',query:{query:'history',id:'$2.membershipId'}},
  {as:'owner',query:{query:'export',email:'ADA@example.test'}},
  {as:'staff',body:{action:'cancel',id:'$4.membershipId',reason:'Moved away',revision:1}},
  {as:'staff',body:{action:'cancel',id:'$4.membershipId',reason:'Again',revision:2}},
  {as:'owner',body:{action:'erase-member',email:'ada@example.test'}},
  {as:'owner',query:{query:'export',email:'ada@example.test'}},
 ];
 const {node,php}=await parity('memberships',steps,['SELECT membership_id IS NOT NULL m,email,state,starts_on,ends_on,plan_kind,plan_title,visits_left FROM growth_member_entitlements_v1 ORDER BY ends_on','SELECT plan_json FROM membership_plans ORDER BY id','UPDATE membership_visits SET delta=5','DELETE FROM membership_events']);
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[3].body.replayed,true);assert.equal(node[4].body.memberId,node[2].body.memberId,'the same email is the same member');
 assert.equal(node[6].body.replayed,true);assert.equal(node[8].body.visitsLeft,0);assert.match(node[9].body.error,/used up/);assert.equal(node[10].body.visitsLeft,1);
 assert.match(node[12].body.error,/paused/);assert.equal(node[13].body.endsOn,'2026-12-07','resuming adds the paused days');assert.equal(node[14].body.endsOn,'2027-01-06');
 assert.deepEqual(node[16].body.memberships.map(m=>m.status),['expired','expired'],'expiry is computed from the date, never stored');
 assert.equal(node[steps.length+1].sql[1].plan_json,php[steps.length+1].sql[1].plan_json,'the plan JSON is byte-identical');
 assert.equal(node[21].body.changed,false);assert.equal(node[22].body.erased,true);assert.equal(node[23].body.member,null);
 assert.match(String(php[steps.length+2].sqlError),/append_only/);assert.match(String(php[steps.length+3].sqlError),/append_only/);
});
