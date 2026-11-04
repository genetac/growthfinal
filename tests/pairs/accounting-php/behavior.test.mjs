import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const acct=(code,name,type)=>({as:'owner',body:{action:'save-account',code,account:{name,type,active:true},revision:0}});
// A stand-in for the invoicing pack's versioned journal view.
const view=`CREATE TABLE fake_journal(tenant_id TEXT,on_date TEXT,source_ref TEXT,kind TEXT,number TEXT,currency TEXT,total_minor INTEGER,net_minor INTEGER,tax_minor INTEGER,method TEXT);
 INSERT INTO fake_journal VALUES('local','2026-10-05','inv-1','invoice','2026-001','EUR',12100,10000,2100,NULL),('local','2026-10-08','pay-1','payment','2026-001','EUR',12100,NULL,NULL,'bank'),
 ('local','2026-10-09','cn-1','credit','CN-001','EUR',-1210,-1000,-210,NULL),('local','2026-10-10','pay-2','payment','2026-002','EUR',500,NULL,NULL,'crypto'),('local','2026-09-30','inv-0','invoice','2026-000','EUR',5000,5000,0,NULL);
 CREATE VIEW growth_invoicing_journal_v1 AS SELECT * FROM fake_journal;`;
test('PHP accounting posts balanced entries once per source, reverses instead of editing, locks periods and imports invoicing like Node',async()=>{
 const sale={date:'2026-10-02',currency:'EUR',memo:'Cash sales',sourceRef:'till-2026-10-02',lines:[{account:'1000',debitMinor:24200},{account:'4000',creditMinor:20000},{account:'2200',creditMinor:4200,memo:'VAT 21%'}]};
 const steps=[
  acct('1000','Bank','asset'),acct('1100','Receivables','asset'),acct('2200','VAT payable','liability'),acct('4000','Sales','income'),acct('6000','Rent','expense'),
  {as:'staff',body:{action:'post',entry:sale}},
  {as:'staff',body:{action:'post',entry:sale}},
  {as:'staff',body:{action:'post',entry:{...sale,lines:[{account:'1000',debitMinor:100},{account:'4000',creditMinor:100}]}}},
  {as:'staff',body:{action:'post',entry:{date:'2026-10-03',currency:'EUR',memo:'Rent',lines:[{account:'6000',debitMinor:80000},{account:'1000',creditMinor:80000}]}}},
  {as:'owner',body:{action:'reverse',id:'$8.id',date:'2026-10-04',reason:'Paid twice by mistake'}},
  {as:'owner',body:{action:'reverse',id:'$8.id',date:'2026-10-04',reason:'Again'}},
  {as:'owner',body:{action:'reverse',id:'$9.id',date:'2026-10-04',reason:'Reverse the reversal'}},
  {as:'staff',query:{query:'trial-balance',asOf:'2026-10-31'}},
  {as:'staff',query:{query:'ledger',account:'1000',from:'2026-10-01',to:'2026-10-31'}},
  {as:'owner',body:{action:'lock',period:'2026-09'}},
  {as:'owner',body:{action:'lock',period:'2026-09'}},
  {as:'staff',body:{action:'post',entry:{date:'2026-09-30',currency:'EUR',memo:'Late',lines:[{account:'6000',debitMinor:1},{account:'1000',creditMinor:1}]}}},
  {as:'owner',body:{action:'import-invoicing',from:'2026-09-01',to:'2026-10-31'}},
  {exec:view},
  {as:'owner',body:{action:'import-invoicing',from:'2026-09-01',to:'2026-10-31'}},
  {as:'owner',body:{action:'save-mapping',mapping:{receivable:'1100',income:'4000',tax:'2200',cash:{bank:'1000'}}}},
  {as:'owner',body:{action:'import-invoicing',from:'2026-09-01',to:'2026-10-31'}},
  {as:'owner',body:{action:'import-invoicing',from:'2026-09-01',to:'2026-10-31'}},
  {as:'staff',query:{query:'journal',from:'2026-10-01',to:'2026-10-31'}},
  {as:'staff',query:{query:'trial-balance',asOf:'2026-10-31'}},
  {as:'staff',query:{query:'accounts'}},
 ];
 const {node,php}=await parity('accounting',steps,['UPDATE ledger_lines SET debit_minor=0','DELETE FROM ledger_entries','DELETE FROM ledger_locks']);
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[6].body.replayed,true);assert.equal(node[7].body.code,'request_conflict');assert.equal(node[10].body.code,'conflict');assert.equal(node[11].body.code,'invalid_state');
 assert.equal(node[12].body.balanced,true);assert.equal(node[16].body.code,'invalid_state','a locked period takes no postings');
 assert.equal(node[17].body.code,'unavailable');assert.equal(node[19].body.code,'invalid_state','the mapping comes first');
 assert.deepEqual(node[21].body,{posted:3,skipped:1,lockedPeriod:['inv-0']});assert.deepEqual(node[22].body,{posted:0,skipped:4,lockedPeriod:['inv-0']});
 assert.equal(node[24].body.balanced,true);const ar=node[24].body.accounts.find(a=>a.account==='1100');assert.equal(ar.balanceMinor,-1210,'the credit note leaves the customer in credit');
 for(let i=1;i<=3;i++)assert.match(String(php[steps.length+i-1].sqlError),/append_only/);
});
