import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

test('PHP accounting refuses unbalanced, one-sided, unknown-account and malformed entries, type changes and staff chart edits as Node does',async()=>{
 const e=(lines,extra={})=>({as:'staff',body:{action:'post',entry:{date:'2026-10-02',currency:'EUR',memo:'x',lines,...extra}}});
 const steps=[
  {as:'staff',body:{action:'save-account',code:'1000',account:{name:'Bank',type:'asset',active:true},revision:0}},
  {as:'owner',body:{action:'save-account',code:'10 00',account:{name:'Bank',type:'asset',active:true},revision:0}},
  {as:'owner',body:{action:'save-account',code:'1000',account:{name:'Bank',type:'cash',active:true},revision:0}},
  {as:'owner',body:{action:'save-account',code:'1000',account:{name:'Bank',type:'asset',active:'y'},revision:0}},
  {as:'owner',body:{action:'save-account',code:'1000',account:{name:'Bank',type:'asset',active:true},revision:0}},
  {as:'owner',body:{action:'save-account',code:'4000',account:{name:'Sales',type:'income',active:true},revision:0}},
  {as:'owner',body:{action:'save-account',code:'9000',account:{name:'Old',type:'expense',active:false},revision:0}},
  e([{account:'1000',debitMinor:100},{account:'4000',creditMinor:99}]),
  e([{account:'1000',debitMinor:100,creditMinor:100},{account:'4000',creditMinor:0}]),
  e([{account:'1000',debitMinor:100}]),
  e([{account:'1000',debitMinor:100},{account:'7777',creditMinor:100}]),
  e([{account:'1000',debitMinor:100},{account:'9000',creditMinor:100}]),
  e([{account:'1000',debitMinor:-100},{account:'4000',creditMinor:-100}]),
  e([{account:'1000',debitMinor:100},{account:'4000',creditMinor:100}],{date:'2 Oct'}),
  e([{account:'1000',debitMinor:100},{account:'4000',creditMinor:100}],{currency:'XXX'}),
  e([{account:'1000',debitMinor:100},{account:'4000',creditMinor:100,vat:1}]),
  e([{account:'1000',debitMinor:100},{account:'4000',creditMinor:100}]),
  {as:'owner',body:{action:'save-account',code:'1000',account:{name:'Bank',type:'expense',active:true},revision:1}},
  {as:'owner',body:{action:'save-account',code:'1000',account:{name:'Bank',type:'asset',active:true},revision:5}},
  {as:'staff',body:{action:'reverse',id:'$16.id',date:'2026-10-03',reason:'x'}},
  {as:'owner',body:{action:'reverse',id:'$16.id',date:'2026-10-03',reason:''}},
  {as:'owner',body:{action:'reverse',id:'missing',date:'2026-10-03',reason:'x'}},
  {as:'owner',body:{action:'lock',period:'2026-13'}},
  {as:'owner',body:{action:'save-mapping',mapping:{receivable:'1100',income:'4000',tax:'2200',cash:{}}}},
  {as:'owner',body:{action:'save-mapping',mapping:{receivable:'1000',income:'4000',tax:'4000',cash:{wire:'1000'}}}},
  {as:'staff',query:{query:'ledger',account:'1000',from:'2026-10-31',to:'2026-10-01'}},
  {as:'staff',query:{query:'trial-balance',asOf:'soon'}},
  {as:'anon',query:{query:'accounts'}},
 ];
 const {node,php}=await parity('accounting',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[403,400,400,400,200,200,200,400,400,400,400,400,400,400,400,400,200,409,409,403,400,404,400,400,400,400,400,401]);
 assert.equal(node[7].body.code,'unbalanced');
});
