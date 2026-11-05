import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const seller={legalName:'Alma Studio UAB',address:'Gedimino pr. 1, Vilnius',taxId:'LT100',currency:'EUR',prefix:'INV',termsDays:14,footer:'Thank you.'};
const invoice={customer:{name:'Ada Kaunas',email:'Ada@Example.test',address:'Kaunas'},currency:'EUR',lines:[{description:'Design',quantity:2,unitMinor:15000,taxBasisPoints:2100},{description:'Print',quantity:3,unitMinor:333,taxBasisPoints:900}],notes:'Order 7'};
const k=n=>'inv-pay-'+String(n).padStart(12,'0');
test('PHP invoicing issues byte-identical gap-free documents, records payments once, credits and voids, and feeds the journal view like Node',async()=>{
 const steps=[
  {as:'staff',body:{action:'save-draft',invoice}},
  {as:'owner',body:{action:'issue',id:'$0.id',revision:1}},
  {as:'owner',body:{action:'save-settings',seller,revision:0}},
  {as:'staff',body:{action:'save-draft',id:'$0.id',invoice:{...invoice,dueDate:'2026-11-30'},revision:1}},
  {as:'owner',body:{action:'issue',id:'$0.id',revision:2}},
  {as:'staff',body:{action:'save-draft',id:'$0.id',invoice,revision:3}},
  {as:'staff',body:{action:'record-payment',invoiceId:'$0.id',amountMinor:20000,method:'bank',reference:'TX-1',receivedOn:'2026-11-05',requestKey:k(1)}},
  {as:'staff',body:{action:'record-payment',invoiceId:'$0.id',amountMinor:20000,method:'bank',reference:'TX-1',receivedOn:'2026-11-05',requestKey:k(1)}},
  {as:'staff',body:{action:'record-payment',invoiceId:'$0.id',amountMinor:99999,method:'cash',receivedOn:'2026-11-05',requestKey:k(2)}},
  {as:'owner',body:{action:'credit',invoiceId:'$0.id',reason:'Whole invoice',requestKey:k(3)}},
  {as:'owner',body:{action:'credit',invoiceId:'$0.id',lines:[{description:'Print',quantity:3,unitMinor:333,taxBasisPoints:900}],reason:'Print not delivered',requestKey:k(4)}},
  {as:'staff',body:{action:'record-payment',invoiceId:'$0.id',amountMinor:'$10.originalState',method:'bank',receivedOn:'2026-11-06',requestKey:k(5)}},
  {as:'staff',query:{query:'document',id:'$0.id'}},
  {as:'staff',body:{action:'save-draft',invoice:{...invoice,customer:{name:'Bo'},issueDate:'2026-11-01',dueDate:'2026-11-02'}}},
  {as:'owner',body:{action:'issue',id:'$13.id',revision:1}},
  {as:'staff',now:'2026-11-20T10:00:00.000Z',query:{query:'list',overdue:'1'}},
  {as:'owner',body:{action:'void',id:'$13.id',reason:' Duplicate ',revision:2}},
  {as:'staff',body:{action:'save-draft',invoice:{...invoice,customer:{name:'Cy',email:'ada@example.test'}}}},
  {as:'owner',body:{action:'void',id:'$17.id',reason:'Not needed',revision:1}},
  {as:'owner',query:{query:'journal',from:'2026-11-01',to:'2026-11-30'}},
  {as:'owner',query:{query:'export',email:'ADA@example.test'}},
  {as:'owner',body:{action:'erase-customer',email:'ada@example.test'}},
  {as:'staff',unordered:true,query:{query:'list'}},
 ];
 const sql=['SELECT number,kind,state,snapshot_json FROM invoices ORDER BY number','SELECT source_ref LIKE \'payment:%\' p,kind,on_date,number,currency,net_minor,tax_minor,total_minor,method FROM growth_invoicing_journal_v1 ORDER BY on_date,number,kind',"UPDATE invoices SET total_minor=1 WHERE state<>'draft'","DELETE FROM invoice_payments"];
 const {node,php}=await parity('invoicing',steps,sql);
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[1].body.code,'invalid_state','seller details come first');assert.equal(node[4].body.number,'INV-2026-0001');assert.equal(node[5].body.code,'invalid_state','an issued invoice cannot be edited');
 assert.equal(node[7].body.replayed,true);assert.equal(node[8].body.code,'invalid_payment');assert.equal(node[9].body.code,'invalid_credit','a paid part cannot be credited');
 assert.equal(node[10].body.number,'INV-CN-2026-0001');assert.equal(node[12].body.state,'partly_paid');
 assert.equal(node[15].body.invoices.length,1);assert.deepEqual(node[16].body,{state:'void',reason:' Duplicate '});assert.deepEqual(node[18].body,{deleted:true});
 assert.deepEqual([node[21].body.deletedDrafts,node[21].body.retainedIssued],[0,2],'issued documents are retained');
 const v=steps.length;assert.equal(JSON.stringify(node[v].sql),JSON.stringify(php[v].sql),'issued snapshots are byte-identical');
 assert.match(String(php[v+2].sqlError),/issued_immutable/);assert.match(String(php[v+3].sqlError),/append_only/);
});
