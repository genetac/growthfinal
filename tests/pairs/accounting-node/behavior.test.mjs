import test from 'node:test';
import assert from 'node:assert/strict';
import {AccountingStore} from '../../../client-runtime-adapters/modules/accounting/store.ts';
import {api} from '../../../client-runtime-adapters/modules/accounting/api.ts';
import {InvoicingStore} from '../../../client-runtime-adapters/modules/invoicing/store.ts';
import {packFixture,key,now} from '../../helpers/module-pack.mjs';
import {chart} from './helpers.mjs';
const make=(db,t)=>new AccountingStore(db,t);

test('balanced entries post once per source, reverse instead of editing, and the trial balance always balances',async t=>{
 const f=packFixture(t,make,api),owner=f.admin(),staff=f.admin({owner:false});
 for(const [code,name,type] of chart)await f.ok(owner,{action:'save-account',code,account:{name,type,active:true},revision:0});
 const e={date:'2026-11-03',currency:'EUR',memo:'Office supplies',sourceRef:'receipt:R-1',lines:[{account:'6000',debitMinor:1210},{account:'2710',creditMinor:1210}]};
 const a=await f.ok(staff,{action:'post',entry:e});assert.equal(a.number,1);
 assert.deepEqual(await f.ok(staff,{action:'post',entry:e}),{id:a.id,number:1,replayed:true});
 const rev=await f.ok(owner,{action:'reverse',id:a.id,date:'2026-11-04',reason:'Duplicate receipt'});assert.equal(rev.number,2);
 const tb=(await f.query(staff,'trial-balance',{asOf:'2026-11-30'})).body;assert.equal(tb.balanced,true);assert.ok(tb.accounts.every(x=>x.balanceMinor===0),'a reversal nets to zero');
 const j=(await f.query(staff,'journal',{from:'2026-11-01',to:'2026-11-30'})).body.entries;assert.equal(j[1].reverses,a.id);assert.deepEqual(j[1].lines.map(l=>[l.account,l.debitMinor,l.creditMinor]),[['6000',0,1210],['2710',1210,0]]);
 assert.deepEqual(await f.ok(owner,{action:'lock',period:'2026-10'}),{locked:'2026-10',changed:true});
});

test('issued invoices, credit notes and payments import once through the invoicing view',async t=>{
 const f=packFixture(t,make,api),owner=f.admin();
 for(const [code,name,type] of chart)await f.ok(owner,{action:'save-account',code,account:{name,type,active:true},revision:0});
 const inv=new InvoicingStore(f.db,'local');inv.migrate();inv.saveSettings({legalName:'S',address:'A',currency:'EUR',prefix:'S',termsDays:14},0,'owner',now);
 const d=inv.saveDraft(null,{customer:{name:'C'},currency:'EUR',lines:[{description:'Work',quantity:1,unitMinor:10000,taxBasisPoints:2100}]},0,'owner',now);inv.issue(d.id,1,'owner',now);
 inv.recordPayment({invoiceId:d.id,amountMinor:5000,method:'bank',receivedOn:'2026-11-05',requestKey:key()},'owner',now);
 inv.credit({invoiceId:d.id,reason:'Discount',lines:[{description:'Discount',quantity:1,unitMinor:1000,taxBasisPoints:2100}],requestKey:key()},'owner',now);
 await f.ok(owner,{action:'save-mapping',mapping:{receivable:'2410',income:'5000',tax:'4492',cash:{bank:'2710'}}});
 assert.deepEqual(await f.ok(owner,{action:'import-invoicing',from:'2026-11-01',to:'2026-11-30'}),{posted:3,skipped:0,lockedPeriod:[]});
 assert.deepEqual(await f.ok(owner,{action:'import-invoicing',from:'2026-11-01',to:'2026-11-30'}),{posted:0,skipped:3,lockedPeriod:[]},'a second import posts nothing');
 const tb=(await f.query(owner,'trial-balance',{asOf:'2026-11-30'})).body,bal=Object.fromEntries(tb.accounts.map(a=>[a.account,a.balanceMinor]));
 assert.equal(tb.balanced,true);assert.deepEqual([bal['2410'],bal['5000'],bal['4492'],bal['2710']],[12100-1210-5000,-(10000-1000),-(2100-210),5000]);
});
