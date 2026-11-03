import test from 'node:test';
import assert from 'node:assert/strict';
import {InvoicingStore} from '../../../client-runtime-adapters/modules/invoicing/store.ts';
import {api} from '../../../client-runtime-adapters/modules/invoicing/api.ts';
import {packFixture,key,now,race} from '../../helpers/module-pack.mjs';
import {seller,draft} from './helpers.mjs';
const make=(db,t)=>new InvoicingStore(db,t);

test('issued invoices cannot be edited, overpaid, double-voided or changed around the store',async t=>{
 const f=packFixture(t,make,api),owner=f.admin(),staff=f.admin({owner:false});
 const d=await f.ok(staff,{action:'save-draft',invoice:draft});
 assert.equal((await f.call(owner,{action:'issue',id:d.id,revision:1})).body.code,'invalid_state','no seller details yet');
 assert.equal((await f.call(staff,{action:'save-settings',seller,revision:0})).status,403);await f.ok(owner,{action:'save-settings',seller,revision:0});
 assert.equal((await f.call(staff,{action:'issue',id:d.id,revision:1})).status,403,'issuing is an owner action');
 await f.ok(owner,{action:'issue',id:d.id,revision:1});
 assert.equal((await f.call(staff,{action:'save-draft',id:d.id,invoice:draft,revision:2})).body.code,'invalid_state');
 assert.equal((await f.call(staff,{action:'record-payment',invoiceId:d.id,amountMinor:999999,method:'bank',receivedOn:'2026-11-05',requestKey:key()})).body.code,'invalid_payment');
 assert.equal((await f.call(staff,{action:'record-payment',invoiceId:d.id,amountMinor:10,method:'crypto',receivedOn:'2026-11-05',requestKey:key()})).status,400);
 await f.ok(staff,{action:'record-payment',invoiceId:d.id,amountMinor:100,method:'cash',receivedOn:'2026-11-05',requestKey:key()});
 assert.equal((await f.call(owner,{action:'void',id:d.id,reason:'x',revision:3})).body.code,'invalid_state','a paid invoice needs a credit note');
 assert.equal((await f.call(owner,{action:'credit',invoiceId:d.id,reason:'all',requestKey:key()})).body.code,'invalid_credit','cannot credit the paid part');
 for(const sql of ["UPDATE invoices SET total_minor=1","UPDATE invoices SET number='SS-2026-0099'","UPDATE invoices SET snapshot_json='{}'","UPDATE invoices SET state='draft'","DELETE FROM invoices","UPDATE invoice_payments SET amount_minor=1","DELETE FROM invoice_payments"])assert.throws(()=>f.db.exec(sql),/issued_immutable|append_only/,sql);
 assert.throws(()=>f.db.exec("UPDATE invoices SET paid_minor=999999"),/CHECK/);
 for(const bad of [{...draft,currency:'EURO'},{...draft,lines:[]},{...draft,customer:{name:''}},{...draft,customer:{name:'A',email:'bad'}},{...draft,lines:[{description:'x',quantity:1,unitMinor:1.5,taxBasisPoints:0}]},{...draft,dueDate:'2026-02-30'},{...draft,extra:1}])
  assert.equal((await f.call(staff,{action:'save-draft',invoice:bad})).status,400,JSON.stringify(bad).slice(0,60));
 const other=f.other('business-b');assert.deepEqual(other.list(),[]);assert.throws(()=>other.document(d.id),{code:'not_found'});
 assert.equal((await f.query(staff,'journal',{from:'2026-11-01',to:'2026-11-30'})).status,403);
});

test('concurrent issues get distinct consecutive numbers with no gaps',async t=>{
 const url=new URL('../../../client-runtime-adapters/modules/invoicing/store.ts',import.meta.url).href;const ids=[];
 const {results,store}=await race(t,url,'InvoicingStore',s=>{s.saveSettings(seller,0,'owner',now);for(let i=0;i<5;i++)ids.push(s.saveDraft(null,draft,0,'owner',now).id);},
  ()=>ids.map(id=>({method:'issue',args:[id,1,'owner',now]})));
 assert.ok(results.every(r=>r.number),JSON.stringify(results));const numbers=store.list({state:'issued'}).map(i=>i.number).sort();
 assert.deepEqual(numbers,['SS-2026-0001','SS-2026-0002','SS-2026-0003','SS-2026-0004','SS-2026-0005']);
});
