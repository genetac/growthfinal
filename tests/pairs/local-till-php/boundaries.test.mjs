import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const line={description:'Tea',quantity:1,unitMinor:300,taxBasisPoints:2100};
test('PHP till refuses what the Node till refuses: bad floats, lines, methods, short cash, staff voids, unknown sessions and sales',async()=>{
 const steps=[
  {as:'staff',body:{action:'open',register:'',currency:'EUR',floatMinor:0}},
  {as:'staff',body:{action:'open',register:'Front',currency:'eur',floatMinor:0}},
  {as:'staff',body:{action:'open',register:'Front',currency:'EUR',floatMinor:-1}},
  {as:'staff',body:{action:'open',register:'Front',currency:'EUR',floatMinor:0}},
  {as:'staff',body:{action:'sale',sessionId:'$3.sessionId',lines:[],method:'cash',tenderedMinor:500,requestKey:'till-bad-0000000000001'}},
  {as:'staff',body:{action:'sale',sessionId:'$3.sessionId',lines:[{...line,quantity:0}],method:'cash',tenderedMinor:500,requestKey:'till-bad-0000000000002'}},
  {as:'staff',body:{action:'sale',sessionId:'$3.sessionId',lines:[line],method:'crypto',requestKey:'till-bad-0000000000003'}},
  {as:'staff',body:{action:'sale',sessionId:'$3.sessionId',lines:[line],method:'cash',tenderedMinor:299,requestKey:'till-bad-0000000000004'}},
  {as:'staff',body:{action:'sale',sessionId:'$3.sessionId',lines:[line],method:'cash',requestKey:'till-bad-0000000000005'}},
  {as:'staff',body:{action:'sale',sessionId:'$3.sessionId',lines:[line],method:'cash',tenderedMinor:300}},
  {as:'staff',body:{action:'sale',sessionId:'missing',lines:[line],method:'other',requestKey:'till-bad-0000000000006'}},
  {as:'staff',body:{action:'sale',sessionId:'$3.sessionId',lines:[line],method:'other',requestKey:'till-ok-00000000000001'}},
  {as:'staff',body:{action:'sale',sessionId:'$3.sessionId',lines:[{...line,quantity:2}],method:'other',requestKey:'till-ok-00000000000001'}},
  {as:'staff',body:{action:'void',id:'$11.receiptId',reason:'x'}},
  {as:'owner',body:{action:'void',id:'$11.receiptId',reason:''}},
  {as:'owner',body:{action:'void',id:'missing',reason:'x'}},
  {as:'staff',body:{action:'refund',sessionId:'$3.sessionId',saleId:'$11.receiptId',lines:[{description:'Coffee',quantity:1}],method:'other',reason:'x',requestKey:'till-rf-00000000000001'}},
  {as:'staff',body:{action:'refund',sessionId:'$3.sessionId',saleId:'$11.receiptId',lines:[],method:'other',reason:'x',requestKey:'till-rf-00000000000002'}},
  {as:'staff',body:{action:'refund',sessionId:'$3.sessionId',saleId:'$11.receiptId',lines:[{description:'Tea',quantity:0}],method:'other',reason:'x',requestKey:'till-rf-00000000000003'}},
  {as:'staff',body:{action:'refund',sessionId:'$3.sessionId',saleId:'missing',lines:[{description:'Tea',quantity:1}],method:'other',reason:'x',requestKey:'till-rf-00000000000004'}},
  {as:'staff',body:{action:'refund',sessionId:'$3.sessionId',saleId:'$11.receiptId',lines:[{description:'Tea',quantity:1}],method:'other',reason:'',requestKey:'till-rf-00000000000005'}},
  {as:'staff',body:{action:'close',sessionId:'$3.sessionId',countedMinor:-5}},
  {as:'staff',body:{action:'close',sessionId:'missing',countedMinor:0}},
  {as:'staff',query:{query:'report',sessionId:'missing'}},
  {as:'staff',query:{query:'receipts',sessionId:'missing'}},
  {as:'anon',query:{query:'sessions'}},
 ];
 const {node,php}=await parity('local-till',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[400,400,400,200,400,400,400,400,400,400,404,200,409,403,400,404,400,400,400,404,400,400,404,404,404,401]);
});
