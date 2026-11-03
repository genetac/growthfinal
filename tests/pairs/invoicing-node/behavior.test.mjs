import test from 'node:test';
import assert from 'node:assert/strict';
import {InvoicingStore} from '../../../client-runtime-adapters/modules/invoicing/store.ts';
import {api} from '../../../client-runtime-adapters/modules/invoicing/api.ts';
import {packFixture,key} from '../../helpers/module-pack.mjs';
import {seller,draft} from './helpers.mjs';
const make=(db,t)=>new InvoicingStore(db,t);

test('a draft is issued with the next gap-free number, frozen, paid in parts and closed',async t=>{
 const f=packFixture(t,make,api),owner=f.admin(),staff=f.admin({owner:false});
 await f.ok(owner,{action:'save-settings',seller,revision:0});
 const d=await f.ok(staff,{action:'save-draft',invoice:draft});assert.deepEqual(d.totals,{netMinor:12333,taxMinor:2590,totalMinor:14923});
 await f.ok(staff,{action:'save-draft',id:d.id,invoice:{...draft,notes:'Thank you'},revision:1});
 const issued=await f.ok(owner,{action:'issue',id:d.id,revision:2});assert.equal(issued.number,'SS-2026-0001');
 const second=await f.ok(staff,{action:'save-draft',invoice:draft});assert.equal((await f.ok(owner,{action:'issue',id:second.id,revision:1})).number,'SS-2026-0002');
 const doc=(await f.query(staff,'document',{id:d.id})).body;
 assert.equal(doc.document.seller.legalName,'Sample Studio UAB');assert.equal(doc.document.dueDate,'2026-11-17');assert.equal(doc.document.notes,'Thank you');assert.equal(doc.document.lines[1].taxMinor,70);
 await f.ok(owner,{action:'save-settings',seller:{...seller,legalName:'Renamed UAB'},revision:1});
 assert.equal((await f.query(staff,'document',{id:d.id})).body.document.seller.legalName,'Sample Studio UAB','an issued snapshot keeps the seller details it was issued with');
 const k=key();const p1=await f.ok(staff,{action:'record-payment',invoiceId:d.id,amountMinor:10000,method:'bank',receivedOn:'2026-11-05',requestKey:k});assert.deepEqual(p1,{state:'partly_paid',outstandingMinor:4923});
 assert.equal((await f.ok(staff,{action:'record-payment',invoiceId:d.id,amountMinor:10000,method:'bank',receivedOn:'2026-11-05',requestKey:k})).replayed,true);
 assert.deepEqual(await f.ok(staff,{action:'record-payment',invoiceId:d.id,amountMinor:4923,method:'cash',receivedOn:'2026-11-06',requestKey:key()}),{state:'paid',outstandingMinor:0});
 const j=(await f.query(owner,'journal',{from:'2026-11-01',to:'2026-11-30'})).body;
 assert.deepEqual(j.documents.map(x=>[x.number,x.totalMinor]),[['SS-2026-0001',14923],['SS-2026-0002',14923]]);assert.equal(j.payments.reduce((a,p)=>a+p.totalMinor,0),14923);
});

test('a credit note is its own numbered document that reduces the open balance; void keeps the number',async t=>{
 const f=packFixture(t,make,api),owner=f.admin();await f.ok(owner,{action:'save-settings',seller,revision:0});
 const a=await f.ok(owner,{action:'save-draft',invoice:draft});await f.ok(owner,{action:'issue',id:a.id,revision:1});
 const cn=await f.ok(owner,{action:'credit',invoiceId:a.id,reason:'Report not delivered',lines:[{description:'Report',quantity:1,unitMinor:333,taxBasisPoints:2100}],requestKey:key()});
 assert.equal(cn.number,'SS-CN-2026-0001');const original=(await f.query(owner,'document',{id:a.id})).body;assert.equal(original.outstandingMinor,14923-403);assert.equal(original.creditedMinor,403);
 const credit=(await f.query(owner,'document',{id:cn.creditId})).body;assert.equal(credit.document.totalMinor,-403);assert.equal(credit.document.creditOf,'SS-2026-0001');
 await f.ok(owner,{action:'credit',invoiceId:a.id,reason:'Cancelled',lines:[{description:'Consultation',quantity:2,unitMinor:6000,taxBasisPoints:2100}],requestKey:key()});
 assert.equal((await f.query(owner,'document',{id:a.id})).body.state,'credited');
 const b=await f.ok(owner,{action:'save-draft',invoice:draft});await f.ok(owner,{action:'issue',id:b.id,revision:1});
 assert.deepEqual(await f.ok(owner,{action:'void',id:b.id,reason:'Duplicate',revision:2}),{state:'void',reason:'Duplicate'});
 const c=await f.ok(owner,{action:'save-draft',invoice:draft});assert.equal((await f.ok(owner,{action:'issue',id:c.id,revision:1})).number,'SS-2026-0003','voided numbers are not reused');
 const drafts=await f.ok(owner,{action:'save-draft',invoice:draft});const erased=await f.ok(owner,{action:'erase-customer',email:'ada@example.test'});
 assert.equal(erased.deletedDrafts,1);assert.equal(erased.retainedIssued,5);assert.match(erased.retentionReason,/accountant/);
 assert.equal((await f.query(owner,'document',{id:drafts.id})).status,404);
});
