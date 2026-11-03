/** Accounting: an accountant-approved chart, balanced double-entry journal, reversals instead of edits, period locks, trial balance and ledgers.
 * Importing issued invoices and payments is optional and reads the invoicing pack's versioned view when installed. No external provider is required. */
import type {DatabaseSync} from 'node:sqlite';
import {ScopedStore,appendOnly,bad,text,optionalText,whole,iso,actor,isDate,currency,minor,plain,onlyKeys,oneOf,newId,type Row} from '../../kernel/node/kernel.ts';

const types=['asset','liability','equity','income','expense'] as const;
type Line={account:string;debitMinor:number;creditMinor:number;memo?:string};
type Entry={date:string;currency:string;memo:string;sourceRef?:string;lines:Line[]};
function entry(v:unknown):Entry{
 const e=onlyKeys(plain(v,'invalid_entry'),['date','currency','memo','sourceRef','lines'],'invalid_entry');
 if(!isDate(e.date))bad('invalid_entry','The entry date is invalid.');
 if(!Array.isArray(e.lines)||e.lines.length<2||e.lines.length>200)bad('invalid_entry','An entry needs 2–200 lines.');
 const lines=(e.lines as unknown[]).map(x=>{const l=onlyKeys(plain(x,'invalid_entry'),['account','debitMinor','creditMinor','memo'],'invalid_entry');const d=minor(l.debitMinor??0,'Debit'),c=minor(l.creditMinor??0,'Credit');
  if((d>0)===(c>0))bad('invalid_entry','Each line is either a debit or a credit.');return {account:text(l.account,20,'invalid_entry','Account'),debitMinor:d,creditMinor:c,memo:optionalText(l.memo,200,'invalid_entry')};});
 const dr=lines.reduce((a,l)=>a+l.debitMinor,0),cr=lines.reduce((a,l)=>a+l.creditMinor,0);if(dr!==cr)bad('unbalanced','Debits ('+dr+') and credits ('+cr+') must be equal.');
 return {date:String(e.date),currency:currency(e.currency),memo:text(e.memo,300,'invalid_entry','Memo'),sourceRef:optionalText(e.sourceRef,120,'invalid_entry'),lines};
}
export type ImportMapping={receivable:string;income:string;tax:string;cash:Record<string,string>};

export class AccountingStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS ledger_accounts (tenant_id TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, active INTEGER NOT NULL, revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,code));
   CREATE TABLE IF NOT EXISTS ledger_entries (tenant_id TEXT NOT NULL, id TEXT NOT NULL, number INTEGER NOT NULL, on_date TEXT NOT NULL, currency TEXT NOT NULL, memo TEXT NOT NULL, source_ref TEXT, reverses TEXT, posted_at TEXT NOT NULL, posted_by TEXT NOT NULL,
    PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,number), UNIQUE(tenant_id,source_ref), UNIQUE(tenant_id,reverses));
   CREATE TABLE IF NOT EXISTS ledger_lines (tenant_id TEXT NOT NULL, entry_id TEXT NOT NULL, line INTEGER NOT NULL, account TEXT NOT NULL, debit_minor INTEGER NOT NULL CHECK(debit_minor>=0), credit_minor INTEGER NOT NULL CHECK(credit_minor>=0), memo TEXT, PRIMARY KEY(tenant_id,entry_id,line));
   CREATE INDEX IF NOT EXISTS ledger_lines_account ON ledger_lines(tenant_id,account);
   CREATE TABLE IF NOT EXISTS ledger_locks (tenant_id TEXT NOT NULL, period TEXT NOT NULL, locked_at TEXT NOT NULL, locked_by TEXT NOT NULL, PRIMARY KEY(tenant_id,period));
   CREATE TABLE IF NOT EXISTS ledger_mapping (tenant_id TEXT PRIMARY KEY, mapping_json TEXT NOT NULL);`);
  appendOnly(this.db,'ledger_entries');appendOnly(this.db,'ledger_lines');appendOnly(this.db,'ledger_locks');
 }
 saveAccount(code:string,input:{name:string;type:string;active:boolean},expectedRevision:number){
  if(typeof code!=='string'||!/^[0-9A-Za-z.-]{1,20}$/.test(code))bad('invalid_account','Use a short account code.');const name=text(input?.name,120,'invalid_account','Name'),type=oneOf(input.type,types,'invalid_account','Type');if(typeof input.active!=='boolean')bad('invalid_account','Active must be true or false.');
  return this.tx(()=>{const old=this.get('SELECT revision,type FROM ledger_accounts WHERE tenant_id=? AND code=?',this.tenant,code);if((old?Number(old.revision):0)!==expectedRevision)bad('stale_revision','The account changed; reload.');
   if(old&&old.type!==type&&this.get('SELECT 1 FROM ledger_lines WHERE tenant_id=? AND account=? LIMIT 1',this.tenant,code))bad('invalid_state','An account with postings cannot change type; create a new account.');
   if(old)this.run('UPDATE ledger_accounts SET name=?,type=?,active=?,revision=revision+1 WHERE tenant_id=? AND code=?',name,type,input.active?1:0,this.tenant,code);else this.run('INSERT INTO ledger_accounts(tenant_id,code,name,type,active,revision) VALUES(?,?,?,?,?,1)',this.tenant,code,name,type,input.active?1:0);return {code,revision:expectedRevision+1};});
 }
 accounts(){return this.all('SELECT code,name,type,active,revision FROM ledger_accounts WHERE tenant_id=? ORDER BY code',this.tenant).map(r=>({code:String(r.code),name:String(r.name),type:String(r.type),active:!!Number(r.active),revision:Number(r.revision)}));}
 private locked(date:string){return !!this.get('SELECT 1 FROM ledger_locks WHERE tenant_id=? AND period=?',this.tenant,date.slice(0,7));}
 private insert(e:Entry,who:string,at:string,reverses?:string){
  if(this.locked(e.date))bad('invalid_state','The period '+e.date.slice(0,7)+' is locked; post in an open period.');
  for(const l of e.lines){const a=this.get('SELECT active FROM ledger_accounts WHERE tenant_id=? AND code=?',this.tenant,l.account);if(!a)bad('invalid_entry','Unknown account '+l.account+'.');if(!Number(a!.active))bad('invalid_entry','Account '+l.account+' is inactive.');}
  const id=newId(),number=this.nextNumber('ledger:entry');
  this.run('INSERT INTO ledger_entries(tenant_id,id,number,on_date,currency,memo,source_ref,reverses,posted_at,posted_by) VALUES(?,?,?,?,?,?,?,?,?,?)',this.tenant,id,number,e.date,e.currency,e.memo,e.sourceRef??null,reverses??null,at,who);
  e.lines.forEach((l,i)=>this.run('INSERT INTO ledger_lines(tenant_id,entry_id,line,account,debit_minor,credit_minor,memo) VALUES(?,?,?,?,?,?,?)',this.tenant,id,i+1,l.account,l.debitMinor,l.creditMinor,l.memo??null));
  return {id,number};
 }
 /** Post a balanced entry. A source reference posts at most once; the same reference with different lines is a conflict. */
 post(input:unknown,by:string,now:string){
  const e=entry(input),who=actor(by),at=iso(now);
  return this.tx(()=>{
   if(e.sourceRef){const prior=this.get('SELECT id,number FROM ledger_entries WHERE tenant_id=? AND source_ref=?',this.tenant,e.sourceRef);
    if(prior){const same=JSON.stringify(this.entryLines(String(prior.id)))===JSON.stringify(e.lines.map((l,i)=>({line:i+1,account:l.account,debitMinor:l.debitMinor,creditMinor:l.creditMinor})));if(!same)bad('request_conflict','This source was already posted with different amounts.');return {id:String(prior.id),number:Number(prior.number),replayed:true};}}
   return this.insert(e,who,at);
  });
 }
 private entryLines(id:string){return this.all('SELECT line,account,debit_minor,credit_minor FROM ledger_lines WHERE tenant_id=? AND entry_id=? ORDER BY line',this.tenant,id).map(l=>({line:Number(l.line),account:String(l.account),debitMinor:Number(l.debit_minor),creditMinor:Number(l.credit_minor)}));}
 /** A correction reverses the original entry in full on a date in an open period; the original stays. */
 reverse(entryId:string,date:string,reason:string,by:string,now:string){
  const who=actor(by),at=iso(now),why=text(reason,300,'invalid_request','A reason');if(!isDate(date))bad('invalid_request','The date is invalid.');
  return this.tx(()=>{const o=this.get('SELECT * FROM ledger_entries WHERE tenant_id=? AND id=?',this.tenant,entryId);if(!o)bad('not_found','Entry not found.');if(o!.reverses)bad('invalid_state','A reversal cannot itself be reversed; post a new entry.');
   if(this.get('SELECT 1 FROM ledger_entries WHERE tenant_id=? AND reverses=?',this.tenant,entryId))bad('conflict','This entry was already reversed.');
   const lines=this.entryLines(entryId).map(l=>({account:l.account,debitMinor:l.creditMinor,creditMinor:l.debitMinor}));
   return this.insert({date,currency:String(o!.currency),memo:'Reversal of #'+o!.number+': '+why,lines},who,at,entryId);});
 }
 lock(period:string,by:string,now:string){
  if(typeof period!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(period))bad('invalid_request','Use a YYYY-MM period.');const who=actor(by),at=iso(now);
  return this.tx(()=>{if(this.get('SELECT 1 FROM ledger_locks WHERE tenant_id=? AND period=?',this.tenant,period))return {locked:period,changed:false};this.run('INSERT INTO ledger_locks(tenant_id,period,locked_at,locked_by) VALUES(?,?,?,?)',this.tenant,period,at,who);return {locked:period,changed:true};});
 }
 locks(){return this.all('SELECT period,locked_at,locked_by FROM ledger_locks WHERE tenant_id=? ORDER BY period',this.tenant).map(r=>({period:String(r.period),lockedAt:String(r.locked_at),by:String(r.locked_by)}));}
 /** Balances per account and currency up to a date; debits and credits always total equal. */
 trialBalance(asOf:string){
  if(!isDate(asOf))bad('invalid_request','Choose a date.');
  const rows=this.all('SELECT a.code,a.name,a.type,e.currency,sum(l.debit_minor) dr,sum(l.credit_minor) cr FROM ledger_lines l JOIN ledger_entries e ON e.tenant_id=l.tenant_id AND e.id=l.entry_id JOIN ledger_accounts a ON a.tenant_id=l.tenant_id AND a.code=l.account WHERE l.tenant_id=? AND e.on_date<=? GROUP BY a.code,e.currency ORDER BY a.code,e.currency',this.tenant,asOf)
   .map(r=>({account:String(r.code),name:String(r.name),type:String(r.type),currency:String(r.currency),debitMinor:Number(r.dr),creditMinor:Number(r.cr),balanceMinor:Number(r.dr)-Number(r.cr)}));
  const totals:Record<string,{debitMinor:number;creditMinor:number}>={};for(const r of rows){const t=totals[r.currency]??={debitMinor:0,creditMinor:0};t.debitMinor+=r.debitMinor;t.creditMinor+=r.creditMinor;}
  return {accounts:rows,totals,balanced:Object.values(totals).every(t=>t.debitMinor===t.creditMinor)};
 }
 ledger(account:string,from:string,to:string){
  if(!isDate(from)||!isDate(to)||to<from)bad('invalid_request','Choose a date range.');
  return this.all('SELECT e.number,e.on_date,e.memo,e.currency,e.source_ref,l.debit_minor,l.credit_minor FROM ledger_lines l JOIN ledger_entries e ON e.tenant_id=l.tenant_id AND e.id=l.entry_id WHERE l.tenant_id=? AND l.account=? AND e.on_date>=? AND e.on_date<=? ORDER BY e.on_date,e.number,l.line',this.tenant,text(account,20),from,to)
   .map(r=>({number:Number(r.number),date:String(r.on_date),memo:String(r.memo),currency:String(r.currency),source:r.source_ref?String(r.source_ref):null,debitMinor:Number(r.debit_minor),creditMinor:Number(r.credit_minor)}));
 }
 journal(from:string,to:string){
  if(!isDate(from)||!isDate(to)||to<from)bad('invalid_request','Choose a date range.');
  return this.all('SELECT * FROM ledger_entries WHERE tenant_id=? AND on_date>=? AND on_date<=? ORDER BY number',this.tenant,from,to).map((e:Row)=>({id:String(e.id),number:Number(e.number),date:String(e.on_date),currency:String(e.currency),memo:String(e.memo),source:e.source_ref?String(e.source_ref):null,reverses:e.reverses?String(e.reverses):null,lines:this.entryLines(String(e.id))}));
 }
 saveMapping(input:unknown){
  const m=onlyKeys(plain(input,'invalid_mapping'),['receivable','income','tax','cash'],'invalid_mapping'),cash=plain(m.cash,'invalid_mapping');
  const mapping:ImportMapping={receivable:text(m.receivable,20,'invalid_mapping'),income:text(m.income,20,'invalid_mapping'),tax:text(m.tax,20,'invalid_mapping'),cash:Object.fromEntries(Object.entries(cash).map(([k,v])=>[oneOf(k,['bank','cash','card','gateway','other'] as const,'invalid_mapping','Method'),text(v,20,'invalid_mapping')]))};
  for(const code of [mapping.receivable,mapping.income,mapping.tax,...Object.values(mapping.cash)])if(!this.get('SELECT 1 FROM ledger_accounts WHERE tenant_id=? AND code=?',this.tenant,code))bad('invalid_mapping','Unknown account '+code+'.');
  this.run('INSERT INTO ledger_mapping(tenant_id,mapping_json) VALUES(?,?) ON CONFLICT(tenant_id) DO UPDATE SET mapping_json=excluded.mapping_json',this.tenant,JSON.stringify(mapping));return {mapping};
 }
 /** Post issued invoices, credit notes and payments from the invoicing view, each once by its source reference. */
 importInvoicing(from:string,to:string,by:string,now:string){
  if(!isDate(from)||!isDate(to)||to<from)bad('invalid_request','Choose a date range.');
  if(!this.get("SELECT 1 FROM sqlite_master WHERE type='view' AND name='growth_invoicing_journal_v1'"))bad('unavailable','The invoicing module is not installed.');
  const mr=this.get('SELECT mapping_json FROM ledger_mapping WHERE tenant_id=?',this.tenant);if(!mr)bad('invalid_state','Save the account mapping first.');const m=JSON.parse(String(mr!.mapping_json)) as ImportMapping;
  const rows=this.all('SELECT * FROM growth_invoicing_journal_v1 WHERE tenant_id=? AND on_date>=? AND on_date<=? ORDER BY on_date,source_ref',this.tenant,from,to);
  let posted=0,skipped=0,locked:string[]=[];
  for(const r of rows){
   const total=Number(r.total_minor),abs=Math.abs(total),net=Math.abs(Number(r.net_minor??0)),tax=Math.abs(Number(r.tax_minor??0)),credit=r.kind==='credit';
   let lines:Line[];
   if(r.kind==='payment'){const cash=m.cash[String(r.method)];if(!cash){skipped++;continue;}lines=[{account:cash,debitMinor:abs,creditMinor:0},{account:m.receivable,debitMinor:0,creditMinor:abs}];}
   else{lines=[{account:m.receivable,debitMinor:credit?0:abs,creditMinor:credit?abs:0},{account:m.income,debitMinor:credit?net:0,creditMinor:credit?0:net},...(tax?[{account:m.tax,debitMinor:credit?tax:0,creditMinor:credit?0:tax}]:[])];}
   try{const out=this.post({date:String(r.on_date),currency:String(r.currency),memo:(r.kind==='payment'?'Payment ':credit?'Credit note ':'Invoice ')+String(r.number),sourceRef:String(r.source_ref),lines},by,now) as {replayed?:boolean};if(out.replayed)skipped++;else posted++;}
   catch(e){if(e instanceof Error&&/locked/.test(e.message)){locked.push(String(r.source_ref));continue;}throw e;}
  }
  return {posted,skipped,lockedPeriod:locked};
 }
}
export {whole};
