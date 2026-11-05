import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const seller={legalName:'Alma',address:'Vilnius',currency:'EUR',prefix:'INV',termsDays:14};
const invoice={customer:{name:'Ada'},currency:'EUR',lines:[{description:'Work',quantity:1,unitMinor:1000,taxBasisPoints:0}]};
const k=n=>'inv-bad-'+String(n).padStart(12,'0');
test('PHP invoicing refuses bad sellers, drafts, payments, credits and voids, and staff issuing, as Node does',async()=>{
 const steps=[
  {as:'staff',body:{action:'save-settings',seller,revision:0}},
  {as:'owner',body:{action:'save-settings',seller:{...seller,prefix:'inv'},revision:0}},
  {as:'owner',body:{action:'save-settings',seller:{...seller,currency:'EURO'},revision:0}},
  {as:'owner',body:{action:'save-settings',seller:{...seller,termsDays:366},revision:0}},
  {as:'owner',body:{action:'save-settings',seller:{...seller,email:'x@'},revision:0}},
  {as:'owner',body:{action:'save-settings',seller,revision:0}},
  {as:'staff',body:{action:'save-draft',invoice:{...invoice,customer:{name:''}}}},
  {as:'staff',body:{action:'save-draft',invoice:{...invoice,issueDate:'1 Nov'}}},
  {as:'staff',body:{action:'save-draft',invoice:{...invoice,lines:[{description:'x',quantity:1,unitMinor:1.5,taxBasisPoints:0}]}}},
  {as:'staff',body:{action:'save-draft',invoice:{...invoice,customer:{name:'Ada',vat:'1'}}}},
  {as:'staff',body:{action:'save-draft',invoice:{...invoice,issueDate:'2026-11-10',dueDate:'2026-11-01'}}},
  {as:'owner',body:{action:'issue',id:'$10.id',revision:1}},
  {as:'staff',body:{action:'save-draft',invoice}},
  {as:'staff',body:{action:'issue',id:'$12.id',revision:1}},
  {as:'owner',body:{action:'issue',id:'$12.id',revision:9}},
  {as:'staff',body:{action:'record-payment',invoiceId:'$12.id',amountMinor:100,method:'bank',receivedOn:'2026-11-05',requestKey:k(1)}},
  {as:'owner',body:{action:'issue',id:'$12.id',revision:1}},
  {as:'staff',body:{action:'record-payment',invoiceId:'$12.id',amountMinor:0,method:'bank',receivedOn:'2026-11-05',requestKey:k(2)}},
  {as:'staff',body:{action:'record-payment',invoiceId:'$12.id',amountMinor:100,method:'crypto',receivedOn:'2026-11-05',requestKey:k(3)}},
  {as:'staff',body:{action:'record-payment',invoiceId:'$12.id',amountMinor:100,method:'bank',receivedOn:'yesterday',requestKey:k(4)}},
  {as:'staff',body:{action:'record-payment',invoiceId:'$12.id',amountMinor:100,method:'bank',receivedOn:'2026-11-05'}},
  {as:'staff',body:{action:'record-payment',invoiceId:'missing',amountMinor:100,method:'bank',receivedOn:'2026-11-05',requestKey:k(5)}},
  {as:'owner',body:{action:'credit',invoiceId:'$12.id',lines:[{description:'Work',quantity:2,unitMinor:1000,taxBasisPoints:0}],reason:'Too much',requestKey:k(6)}},
  {as:'owner',body:{action:'credit',invoiceId:'$12.id',reason:'',requestKey:k(7)}},
  {as:'owner',body:{action:'credit',invoiceId:'$12.id',lines:[],reason:'Empty',requestKey:k(8)}},
  {as:'staff',body:{action:'credit',invoiceId:'$12.id',reason:'x',requestKey:k(9)}},
  {as:'owner',body:{action:'void',id:'$12.id',reason:'',revision:2}},
  {as:'owner',body:{action:'void',id:'$12.id',reason:'x',revision:1}},
  {as:'staff',body:{action:'record-payment',invoiceId:'$12.id',amountMinor:100,method:'bank',receivedOn:'2026-11-05',requestKey:k(10)}},
  {as:'owner',body:{action:'void',id:'$12.id',reason:'x',revision:3}},
  {as:'staff',query:{query:'list',state:'unknown'}},
  {as:'owner',query:{query:'journal',from:'2026-11-30',to:'2026-11-01'}},
  {as:'staff',query:{query:'journal',from:'2026-11-01',to:'2026-11-30'}},
  {as:'staff',query:{query:'document',id:'missing'}},
 ];
 const {node,php}=await parity('invoicing',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[403,400,400,400,400,200,400,400,400,400,200,400,200,403,409,409,200,400,400,400,400,404,400,400,400,403,400,409,200,409,400,400,403,404]);
});
