import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const budget={currency:'EUR',monthlyLimitMinor:1000,alertBasisPoints:8000,paused:false};
test('the PHP budget ledger reserves, commits, releases, expires, alerts and accepts owner overrides exactly as Node',async()=>{
 const steps=[
  {as:'owner',query:{query:'ui'}},
  {as:'owner',body:{action:'set-budget',scope:'web-chat:ai',budget,revision:0}},
  {call:'reserve',args:['web-chat:ai',600,'chat-1','2026-11-03T10:02:00.000Z']},
  {call:'reserve',args:['web-chat:ai',300,'chat-2','2026-11-03T10:03:00.000Z',5]},
  {call:'reserve',args:['web-chat:ai',200,'chat-3','2026-11-03T10:04:00.000Z']},
  {call:'commit',args:['$2.reservationId',700,'2026-11-03T10:05:00.000Z']},
  {call:'commit',args:['$2.reservationId',700,'2026-11-03T10:05:30.000Z']},
  {as:'staff',query:{query:'status'}},
  {call:'reserve',args:['web-chat:ai',300,'chat-4','2026-11-03T10:20:00.000Z']},
  {call:'release',args:['$8.reservationId','2026-11-03T10:21:00.000Z']},
  {call:'release',args:['$8.reservationId','2026-11-03T10:22:00.000Z']},
  {call:'commit',args:['$8.reservationId',10,'2026-11-03T10:23:00.000Z']},
  {as:'owner',body:{action:'override',scope:'web-chat:ai',extraMinor:500,reason:'Launch week'}},
  {call:'reserve',args:['web-chat:ai',500,'chat-5','2026-11-03T10:30:00.000Z']},
  {as:'owner',body:{action:'set-budget',scope:'web-chat:ai',budget:{...budget,paused:true},revision:1}},
  {call:'reserve',args:['web-chat:ai',1,'chat-6','2026-11-03T10:31:00.000Z']},
  {as:'owner',query:{query:'status'}},
  {as:'staff',query:{query:'history',scope:'web-chat:ai'}},
  {call:'reserve',args:['web-chat:ai',100,'chat-7','2026-12-01T09:00:00.000Z']},
 ];
 const {node,php}=await parity('ai-budgets',steps,['SELECT scope,month,reserved_minor,actual_minor,state,reference FROM growth_budget_reservations ORDER BY created_at','UPDATE growth_budget_overrides SET extra_minor=1']);
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[4].body.code,'over_budget','a reservation over the limit is refused');assert.equal(node[6].body.changed,false);
 assert.equal(node[7].body.budgets[0].alert,true);assert.equal(node[7].body.budgets[0].usedMinor,1000,'committed actual above the reservation is counted');
 assert.equal(node[8].body.reservationId!==undefined,true,'the expired 5-minute hold freed its reservation');
 assert.equal(node[11].body.code,'invalid_state');assert.equal(node[13].status,200,'the override adds allowance');assert.equal(node[15].body.code,'over_budget','paused');
 assert.match(String(php[php.length-1].sqlError),/append_only/);
});
