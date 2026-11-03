import test from 'node:test';
import assert from 'node:assert/strict';
import {AccountingStore} from '../../../client-runtime-adapters/modules/accounting/store.ts';
import {api} from '../../../client-runtime-adapters/modules/accounting/api.ts';
import {packFixture} from '../../helpers/module-pack.mjs';
import {chart} from './helpers.mjs';
const make=(db,t)=>new AccountingStore(db,t);

test('unbalanced, mixed, locked, unknown, changed-source and edited postings are refused',async t=>{
 const f=packFixture(t,make,api),owner=f.admin(),staff=f.admin({owner:false});
 for(const [code,name,type] of chart)await f.ok(owner,{action:'save-account',code,account:{name,type,active:true},revision:0});
 await f.ok(owner,{action:'save-account',code:'9999',account:{name:'Old',type:'expense',active:false},revision:0});
 const base={date:'2026-11-03',currency:'EUR',memo:'x'};
 for(const lines of [[{account:'6000',debitMinor:100},{account:'2710',creditMinor:99}],[{account:'6000',debitMinor:100}],[{account:'6000',debitMinor:100,creditMinor:100},{account:'2710',creditMinor:0}],[{account:'6000',debitMinor:-5},{account:'2710',creditMinor:-5}],[{account:'7777',debitMinor:1},{account:'2710',creditMinor:1}],[{account:'9999',debitMinor:1},{account:'2710',creditMinor:1}]])
  assert.equal((await f.call(staff,{action:'post',entry:{...base,lines}})).status,400,JSON.stringify(lines));
 assert.equal((await f.call(staff,{action:'post',entry:{...base,currency:'XXX',lines:[{account:'6000',debitMinor:1},{account:'2710',creditMinor:1}]}})).status,400);
 const ok={...base,sourceRef:'r-1',lines:[{account:'6000',debitMinor:100},{account:'2710',creditMinor:100}]},a=await f.ok(staff,{action:'post',entry:ok});
 assert.equal((await f.call(staff,{action:'post',entry:{...ok,lines:[{account:'6000',debitMinor:200},{account:'2710',creditMinor:200}]}})).status,409,'a source cannot be posted twice with different amounts');
 await f.ok(owner,{action:'lock',period:'2026-11'});
 assert.match((await f.call(staff,{action:'post',entry:{...ok,sourceRef:'r-2'}})).body.error,/locked/);
 assert.match((await f.call(owner,{action:'reverse',id:a.id,date:'2026-11-20',reason:'x'})).body.error,/locked/,'a reversal must also go in an open period');
 const rev=await f.ok(owner,{action:'reverse',id:a.id,date:'2026-12-01',reason:'Wrong account'});
 assert.equal((await f.call(owner,{action:'reverse',id:a.id,date:'2026-12-01',reason:'again'})).status,409);assert.equal((await f.call(owner,{action:'reverse',id:rev.id,date:'2026-12-01',reason:'x'})).body.code,'invalid_state');
 assert.equal((await f.call(owner,{action:'save-account',code:'6000',account:{name:'Office',type:'asset',active:true},revision:1})).body.code,'invalid_state','an account with postings keeps its type');
 for(const sql of ['UPDATE ledger_lines SET debit_minor=1','DELETE FROM ledger_entries','DELETE FROM ledger_locks'])assert.throws(()=>f.db.exec(sql),/append_only/,sql);
 assert.equal((await f.call(staff,{action:'lock',period:'2026-12'})).status,403);assert.equal((await f.call(owner,{action:'lock',period:'2026-13'})).status,400);
 assert.equal((await f.call(owner,{action:'import-invoicing',from:'2026-11-01',to:'2026-11-30'})).status,404,'invoicing is not installed');
 const other=f.other('b');assert.deepEqual(other.trialBalance('2026-12-31').accounts,[]);
});
