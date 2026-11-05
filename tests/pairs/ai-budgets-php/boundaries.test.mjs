import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const budget={currency:'EUR',monthlyLimitMinor:1000,alertBasisPoints:8000,paused:false};
test('the PHP budget ledger refuses what the Node ledger refuses: no budget, bad scopes and amounts, staff edits, stale revisions and currency changes',async()=>{
 const steps=[
  {call:'reserve',args:['web-chat:ai',1,'x','2026-11-03T10:00:00.000Z']},
  {as:'staff',body:{action:'set-budget',scope:'web-chat:ai',budget,revision:0}},
  {as:'owner',body:{action:'set-budget',scope:'Web Chat',budget,revision:0}},
  {as:'owner',body:{action:'set-budget',scope:'web-chat:ai',budget:{...budget,currency:'XXX'},revision:0}},
  {as:'owner',body:{action:'set-budget',scope:'web-chat:ai',budget:{...budget,monthlyLimitMinor:-5},revision:0}},
  {as:'owner',body:{action:'set-budget',scope:'web-chat:ai',budget:{...budget,alertBasisPoints:10001},revision:0}},
  {as:'owner',body:{action:'set-budget',scope:'web-chat:ai',budget:{...budget,paused:'no'},revision:0}},
  {as:'owner',body:{action:'set-budget',scope:'web-chat:ai',revision:0}},
  {as:'owner',body:{action:'set-budget',scope:'web-chat:ai',budget,revision:3}},
  {as:'owner',body:{action:'set-budget',scope:'web-chat:ai',budget,revision:0}},
  {call:'reserve',args:['web-chat:ai',0,'x','2026-11-03T10:10:00.000Z']},
  {call:'reserve',args:['web-chat:ai',10,'','2026-11-03T10:10:00.000Z']},
  {call:'reserve',args:['web-chat:ai',10,'x','2026-11-03T10:10:00.000Z',0]},
  {call:'reserve',args:['web-chat:ai',10,'x','2026-11-03T10:10:00.000Z']},
  {as:'owner',body:{action:'set-budget',scope:'web-chat:ai',budget:{...budget,currency:'USD'},revision:1}},
  {call:'commit',args:['missing',1,'2026-11-03T10:11:00.000Z']},
  {call:'commit',args:['$13.reservationId',-1,'2026-11-03T10:11:00.000Z']},
  {call:'release',args:['missing','2026-11-03T10:11:00.000Z']},
  {as:'staff',body:{action:'override',scope:'web-chat:ai',extraMinor:5,reason:'x'}},
  {as:'owner',body:{action:'override',scope:'web-chat:ai',extraMinor:0,reason:'x'}},
  {as:'owner',body:{action:'override',scope:'web-chat:ai',extraMinor:5,reason:''}},
  {as:'owner',body:{action:'override',scope:'other:ai',extraMinor:5,reason:'x'}},
  {as:'staff',query:{query:'history',scope:'BAD'}},
  {as:'anon',query:{query:'status'}},
  {as:'staff',tenant:'other',query:{query:'status'}},
 ];
 const {node,php}=await parity('ai-budgets',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[404,403,400,400,400,400,400,400,409,200,400,400,400,200,409,404,400,404,403,400,400,404,400,401,200]);
});
