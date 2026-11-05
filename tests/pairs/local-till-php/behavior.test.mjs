import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const coffee={description:'Flat white',quantity:2,unitMinor:350,taxBasisPoints:2100},cake={description:'Cake',quantity:1,unitMinor:420,taxBasisPoints:900};
test('PHP till rings up tax-inclusive sales with gap-free receipts, voids the latest, refunds no more than sold and records the cash variance',async()=>{
 const steps=[
  {as:'staff',body:{action:'open',register:'Front',currency:'EUR',floatMinor:5000}},
  {as:'staff',body:{action:'sale',sessionId:'$0.sessionId',lines:[coffee,cake],method:'cash',tenderedMinor:2000,requestKey:'till-sale-00000000001'}},
  {as:'staff',body:{action:'sale',sessionId:'$0.sessionId',lines:[coffee,cake],method:'cash',tenderedMinor:2000,requestKey:'till-sale-00000000001'}},
  {as:'staff',body:{action:'sale',sessionId:'$0.sessionId',lines:[cake],method:'card-terminal',requestKey:'till-sale-00000000002'}},
  {as:'owner',body:{action:'void',id:'$1.receiptId',reason:'Wrong order'}},
  {as:'owner',body:{action:'void',id:'$3.receiptId',reason:'Customer left'}},
  {as:'staff',body:{action:'sale',sessionId:'$0.sessionId',lines:[{...coffee,quantity:3}],method:'cash',tenderedMinor:1050,requestKey:'till-sale-00000000003'}},
  {as:'staff',body:{action:'refund',sessionId:'$0.sessionId',saleId:'$1.receiptId',lines:[{description:'Flat white',quantity:1}],method:'cash',reason:'Spilled',requestKey:'till-refund-0000000001'}},
  {as:'staff',body:{action:'refund',sessionId:'$0.sessionId',saleId:'$1.receiptId',lines:[{description:'Flat white',quantity:2}],method:'cash',reason:'Again',requestKey:'till-refund-0000000002'}},
  {as:'staff',body:{action:'refund',sessionId:'$0.sessionId',saleId:'$3.receiptId',lines:[{description:'Cake',quantity:1}],method:'card-terminal',reason:'x',requestKey:'till-refund-0000000003'}},
  {as:'staff',query:{query:'receipts',sessionId:'$0.sessionId'}},
  {as:'staff',body:{action:'close',sessionId:'$0.sessionId',countedMinor:7000}},
  {as:'staff',body:{action:'close',sessionId:'$0.sessionId',countedMinor:7000,note:'One coin short'}},
  {as:'staff',body:{action:'sale',sessionId:'$0.sessionId',lines:[cake],method:'other',requestKey:'till-sale-00000000004'}},
  {as:'staff',query:{query:'report',sessionId:'$0.sessionId'}},
  {as:'staff',body:{action:'open',register:'Front',currency:'EUR',floatMinor:5000}},
  {as:'staff',query:{query:'sessions'}},
 ];
 const {node,php}=await parity('local-till',steps,['SELECT number,kind,method,total_minor,tendered_minor,change_minor,reason,lines_json FROM till_receipts ORDER BY number','UPDATE till_receipts SET total_minor=0','DELETE FROM till_receipts']);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual([node[1].body.totalMinor,node[1].body.changeMinor,node[1].body.number],[1120,880,1]);assert.equal(node[2].body.replayed,true);
 assert.equal(node[4].body.code,'invalid_state','only the latest receipt can be voided');assert.equal(node[5].status,200);
 assert.equal(node[8].body.code,'invalid_refund','never more than sold');assert.equal(node[9].body.code,'invalid_state','a voided sale cannot be refunded');
 assert.equal(node[11].body.code,'invalid_request','a variance needs an explanation');assert.equal(node[12].body.varianceMinor,180,'5000 float + 1120 + 1050 - 350 cash = 6820 expected');assert.equal(node[13].body.code,'invalid_state');
 const rep=node[14].body;assert.deepEqual([rep.firstNumber,rep.lastNumber,rep.receipts,rep.netTakingsMinor],[1,5,5,1820]);assert.match(rep.fiscalNotice,/Not a certified fiscal register/);
 assert.deepEqual(node[steps.length].sql.map(r=>r.number),[1,2,3,4,5],'receipt numbers are gap-free');assert.equal(node[steps.length].sql[0].lines_json,php[steps.length].sql[0].lines_json,'stored lines are byte-identical');
 assert.match(String(php[steps.length+1].sqlError),/append_only/);assert.match(String(php[steps.length+2].sqlError),/append_only/);
});
