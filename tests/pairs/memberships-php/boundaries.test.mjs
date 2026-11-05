import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

test('PHP memberships refuse bad plans, enrolments, pauses, renewals, corrections and staff plan edits as Node does',async()=>{
 const plan={title:'Monthly',kind:'unlimited',durationDays:30,active:true};
 const steps=[
  {as:'staff',body:{action:'save-plan',id:'m',plan,revision:0}},
  {as:'owner',body:{action:'save-plan',id:'m',plan:{...plan,kind:'forever'},revision:0}},
  {as:'owner',body:{action:'save-plan',id:'m',plan:{...plan,kind:'visits'},revision:0}},
  {as:'owner',body:{action:'save-plan',id:'m',plan:{...plan,durationDays:0},revision:0}},
  {as:'owner',body:{action:'save-plan',id:'m',plan:{...plan,price:10},revision:0}},
  {as:'owner',body:{action:'save-plan',id:'m',plan,revision:0}},
  {as:'owner',body:{action:'save-plan',id:'old',plan:{...plan,active:false},revision:0}},
  {as:'staff',body:{action:'enrol',name:'',planId:'m',startsOn:'2026-11-01',requestKey:'enrol-x-00000000000001'}},
  {as:'staff',body:{action:'enrol',name:'Bo',email:'bo@',planId:'m',startsOn:'2026-11-01',requestKey:'enrol-x-00000000000002'}},
  {as:'staff',body:{action:'enrol',name:'Bo',planId:'m',startsOn:'1 Nov',requestKey:'enrol-x-00000000000003'}},
  {as:'staff',body:{action:'enrol',name:'Bo',planId:'missing',startsOn:'2026-11-01',requestKey:'enrol-x-00000000000004'}},
  {as:'staff',body:{action:'enrol',name:'Bo',planId:'old',startsOn:'2026-11-01',requestKey:'enrol-x-00000000000005'}},
  {as:'staff',body:{action:'enrol',name:'Bo',planId:'m',startsOn:'2026-11-01',requestKey:'short'}},
  {as:'staff',body:{action:'enrol',name:'Bo',planId:'m',startsOn:'2026-11-01',requestKey:'enrol-x-00000000000006'}},
  {as:'staff',body:{action:'enrol',name:'Bo B',planId:'m',startsOn:'2026-11-01',requestKey:'enrol-x-00000000000006'}},
  {as:'staff',body:{action:'pause',id:'$13.membershipId',on:'2026-12-31',revision:1}},
  {as:'staff',body:{action:'pause',id:'$13.membershipId',on:'2026-11-05',revision:9}},
  {as:'staff',body:{action:'resume',id:'$13.membershipId',on:'2026-11-05',revision:1}},
  {as:'staff',body:{action:'renew',id:'$13.membershipId',days:0,revision:1}},
  {as:'owner',body:{action:'adjust-visits',membershipId:'$13.membershipId',delta:1,reason:'x'}},
  {as:'owner',body:{action:'adjust-visits',membershipId:'$13.membershipId',delta:0,reason:'x'}},
  {as:'staff',body:{action:'adjust-visits',membershipId:'$13.membershipId',delta:1,reason:'x'}},
  {as:'staff',body:{action:'use-visit',membershipId:'$13.membershipId',onDate:'2026-10-31',requestKey:'visit-x-00000000000001'}},
  {as:'staff',body:{action:'use-visit',membershipId:'missing',onDate:'2026-11-03',requestKey:'visit-x-00000000000002'}},
  {as:'staff',body:{action:'cancel',id:'$13.membershipId',reason:'',revision:1}},
  {as:'staff',body:{action:'cancel',id:'$13.membershipId',reason:'x',revision:1}},
  {as:'staff',body:{action:'renew',id:'$13.membershipId',days:5,revision:2}},
  {as:'staff',query:{query:'export',email:'bo@example.test'}},
  {as:'staff',query:{query:'list',date:'soon'}},
  {as:'staff',query:{query:'history',id:'missing'}},
 ];
 const {node,php}=await parity('memberships',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[403,400,400,400,400,200,200,400,400,400,404,409,400,200,409,400,409,409,400,409,400,403,409,404,400,200,409,403,400,404]);
});
