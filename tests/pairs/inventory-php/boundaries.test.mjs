import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const k=n=>'inv-bad-'+String(n).padStart(12,'0');
test('PHP inventory refuses bad items, movements, transfers, counts and holds, staff catalog edits and reused keys as Node does',async()=>{
 const item={sku:'A',name:'A',unit:'pc',reorderLevel:0,active:true};
 const steps=[
  {as:'staff',body:{action:'save-item',id:'a',item,revision:0}},
  {as:'owner',body:{action:'save-item',id:'A!',item,revision:0}},
  {as:'owner',body:{action:'save-item',id:'a',item:{...item,reorderLevel:-1},revision:0}},
  {as:'owner',body:{action:'save-item',id:'a',item:{...item,active:1},revision:0}},
  {as:'owner',body:{action:'save-item',id:'a',item,revision:0}},
  {as:'owner',body:{action:'save-item',id:'b',item,revision:0}},
  {as:'owner',body:{action:'save-location',id:'shop',name:'',revision:0}},
  {as:'owner',body:{action:'save-location',id:'shop',name:'Shop',revision:0}},
  {as:'owner',body:{action:'save-location',id:'shop',name:'Shop',revision:0}},
  {as:'staff',body:{action:'record',itemId:'a',locationId:'shop',kind:'steal',quantity:1,requestKey:k(1)}},
  {as:'staff',body:{action:'record',itemId:'a',locationId:'shop',kind:'receive',quantity:0,requestKey:k(2)}},
  {as:'staff',body:{action:'record',itemId:'a',locationId:'shop',kind:'adjust',quantity:0,reason:'lost',requestKey:k(3)}},
  {as:'staff',body:{action:'record',itemId:'a',locationId:'shop',kind:'adjust',quantity:2,reason:'magic',requestKey:k(4)}},
  {as:'staff',body:{action:'record',itemId:'a',locationId:'shop',kind:'sell',quantity:1,requestKey:k(5)}},
  {as:'staff',body:{action:'record',itemId:'missing',locationId:'shop',kind:'receive',quantity:1,requestKey:k(6)}},
  {as:'staff',body:{action:'record',itemId:'a',locationId:'missing',kind:'receive',quantity:1,requestKey:k(7)}},
  {as:'staff',body:{action:'record',itemId:'a',locationId:'shop',kind:'receive',quantity:3,requestKey:k(8)}},
  {as:'staff',body:{action:'record',itemId:'a',locationId:'shop',kind:'receive',quantity:4,requestKey:k(8)}},
  {as:'staff',body:{action:'record',itemId:'a',locationId:'shop',kind:'receive',quantity:1}},
  {as:'staff',body:{action:'transfer',itemId:'a',from:'shop',to:'shop',quantity:1,requestKey:k(9)}},
  {as:'staff',body:{action:'transfer',itemId:'a',from:'shop',to:'missing',quantity:1,requestKey:k(10)}},
  {as:'staff',body:{action:'count',itemId:'a',locationId:'shop',counted:-1,requestKey:k(11)}},
  {as:'staff',body:{action:'reserve',itemId:'a',locationId:'shop',quantity:4,minutes:10,requestKey:k(12)}},
  {as:'staff',body:{action:'reserve',itemId:'a',locationId:'shop',quantity:1,minutes:0,requestKey:k(13)}},
  {as:'staff',body:{action:'reserve',itemId:'a',locationId:'shop',quantity:2,minutes:10,requestKey:k(14)}},
  {as:'staff',body:{action:'count',itemId:'a',locationId:'shop',counted:1,requestKey:k(15)}},
  {as:'staff',body:{action:'consume',id:'missing'}},
  {as:'staff',query:{query:'reservations',state:'lost'}},
  {as:'staff',query:{query:'movements',itemId:'A!'}},
  {as:'staff',query:{query:'reconcile'}},
  {as:'anon',query:{query:'stock'}},
 ];
 const {node,php}=await parity('inventory',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[403,400,400,400,200,409,400,200,409,400,400,400,400,409,404,404,200,409,400,400,404,400,409,400,200,409,404,400,400,403,401]);
});
