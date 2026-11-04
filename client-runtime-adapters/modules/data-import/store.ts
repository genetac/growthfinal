/** Data import and sync staging: CSV from an old system is mapped onto a declared dataset, dry-run with quarantine and reasons,
 * committed by the owner with a field-authority policy, reconciled by counts, and the last commit can be rolled back.
 * Clean records are exposed as versioned read-model views; other modules import from them through their own actions. */
import type {DatabaseSync} from 'node:sqlite';
import {ScopedStore,appendOnly,bad,text,whole,iso,actor,isEmail,sha,plain,oneOf,newId,type Row} from '../../kernel/node/kernel.ts';

type Field={key:string;required?:boolean;kind:'text'|'email'|'phone'|'integer'|'money';max?:number};
export const datasets:Record<string,{key:string[];fields:Field[]}>={
 contacts:{key:['externalId','email'],fields:[{key:'externalId',kind:'text',max:120},{key:'name',kind:'text',required:true,max:200},{key:'email',kind:'email'},{key:'phone',kind:'phone'},{key:'notes',kind:'text',max:2000}]},
 products:{key:['sku'],fields:[{key:'sku',kind:'text',required:true,max:64},{key:'name',kind:'text',required:true,max:200},{key:'priceMinor',kind:'money',required:true},{key:'taxBasisPoints',kind:'integer'},{key:'stock',kind:'integer'}]},
};
/** RFC 4180 CSV: quoted fields, doubled quotes, CRLF or LF. */
export function parseCsv(input:string){
 const rows:string[][]=[];let row:string[]=[],cell='',q=false;
 for(let i=0;i<input.length;i++){const c=input[i];
  if(q){if(c==='"'){if(input[i+1]==='"'){cell+='"';i++;}else q=false;}else cell+=c;continue;}
  if(c==='"'&&cell==='')q=true;else if(c===','){row.push(cell);cell='';}else if(c==='\n'||c==='\r'){if(c==='\r'&&input[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';}else cell+=c;}
 if(q)bad('invalid_csv','A quoted field is not closed.');if(cell!==''||row.length){row.push(cell);rows.push(row);}
 return rows.filter(r=>r.some(c=>c.trim()!==''));
}
function convert(f:Field,raw:string):{value?:unknown;error?:string}{
 const v=raw.trim();if(v==='')return f.required?{error:f.key+' is required'}:{};
 if(f.kind==='email')return isEmail(v)?{value:v.toLowerCase()}:{error:f.key+' is not an email'};
 if(f.kind==='phone'){const p=v.replace(/[\s()-]/g,'');return /^\+?\d{6,15}$/.test(p)?{value:p}:{error:f.key+' is not a phone number'};}
 if(f.kind==='integer')return /^-?\d{1,12}$/.test(v)?{value:Number(v)}:{error:f.key+' is not a whole number'};
 if(f.kind==='money'){const m=v.replace(',','.');if(!/^\d{1,10}(\.\d{1,2})?$/.test(m))return {error:f.key+' is not an amount like 12.50'};const [w,d='']=m.split('.');return {value:Number(w+d.padEnd(2,'0'))};}
 return v.length<=(f.max??500)?{value:v}:{error:f.key+' is too long'};
}

export class DataImportStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS import_jobs (tenant_id TEXT NOT NULL, id TEXT NOT NULL, dataset TEXT NOT NULL, source TEXT NOT NULL, file_sha TEXT NOT NULL, mapping_json TEXT NOT NULL, policy TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('checked','committed','rolled_back','discarded')), summary_json TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL, committed_at TEXT, commit_seq INTEGER, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS import_rows (tenant_id TEXT NOT NULL, job_id TEXT NOT NULL, line INTEGER NOT NULL, record_key TEXT, data_json TEXT, errors_json TEXT, PRIMARY KEY(tenant_id,job_id,line));
   CREATE TABLE IF NOT EXISTS import_records (tenant_id TEXT NOT NULL, dataset TEXT NOT NULL, record_key TEXT NOT NULL, data_json TEXT NOT NULL, source_job TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,dataset,record_key));
   CREATE TABLE IF NOT EXISTS import_changes (tenant_id TEXT NOT NULL, job_id TEXT NOT NULL, dataset TEXT NOT NULL, record_key TEXT NOT NULL, before_json TEXT, after_json TEXT NOT NULL, at TEXT NOT NULL);
   DROP VIEW IF EXISTS growth_import_contacts_v1; CREATE VIEW growth_import_contacts_v1 AS SELECT tenant_id,record_key,json_extract(data_json,'$.name') name,json_extract(data_json,'$.email') email,json_extract(data_json,'$.phone') phone,json_extract(data_json,'$.externalId') external_id,json_extract(data_json,'$.notes') notes,source_job,updated_at FROM import_records WHERE dataset='contacts';
   DROP VIEW IF EXISTS growth_import_products_v1; CREATE VIEW growth_import_products_v1 AS SELECT tenant_id,record_key,json_extract(data_json,'$.sku') sku,json_extract(data_json,'$.name') name,json_extract(data_json,'$.priceMinor') price_minor,json_extract(data_json,'$.taxBasisPoints') tax_basis_points,json_extract(data_json,'$.stock') stock,source_job,updated_at FROM import_records WHERE dataset='products';`);
  appendOnly(this.db,'import_changes');
 }
 private keyOf(dataset:string,data:Record<string,unknown>){for(const k of datasets[dataset].key)if(data[k]!==undefined&&data[k]!=='')return k+':'+String(data[k]).toLowerCase();return null;}
 /** Dry run: parse, map, validate, find duplicates in the file and changes against what was already imported. Nothing is written to records. */
 check(input:{dataset:string;source:string;csv:string;mapping:Record<string,string>;policy:string},by:string,now:string){
  const who=actor(by),at=iso(now),dataset=oneOf(input?.dataset,Object.keys(datasets) as [string,...string[]],'invalid_import','Dataset'),def=datasets[dataset];
  if(typeof input.csv!=='string'||input.csv.length>2_000_000)bad('invalid_import','Upload a CSV of up to 2 MB.');
  const policy=oneOf(input.policy,['source-wins','fill-empty-only'] as const,'invalid_import','Field policy'),source=text(input.source,120,'invalid_import','Source system');
  const rows=parseCsv(input.csv.replace(/^﻿/,''));if(rows.length<2)bad('invalid_import','The file needs a header row and at least one data row.');if(rows.length>20001)bad('invalid_import','Import at most 20,000 rows at a time.');
  const header=rows[0].map(h=>h.trim()),mapping=plain(input.mapping,'invalid_import') as Record<string,string>;
  for(const [field,col] of Object.entries(mapping)){if(!def.fields.some(f=>f.key===field))bad('invalid_import','Unknown field '+field+'.');if(!header.includes(col))bad('invalid_import','The file has no column '+col+'.');}
  for(const f of def.fields.filter(f=>f.required))if(!mapping[f.key])bad('invalid_import','Map the required field '+f.key+'.');
  const id=newId(),seen=new Set<string>(),s={rows:rows.length-1,accepted:0,quarantined:0,duplicatesInFile:0,new:0,changed:0,unchanged:0};
  return this.tx(()=>{
   rows.slice(1).forEach((r,i)=>{const data:Record<string,unknown>={},errors:string[]=[];
    for(const f of def.fields){const col=mapping[f.key];if(!col)continue;const out=convert(f,r[header.indexOf(col)]??'');if(out.error)errors.push(out.error);else if(out.value!==undefined)data[f.key]=out.value;}
    const key=errors.length?null:this.keyOf(dataset,data);if(!errors.length&&!key)errors.push('no '+def.key.join(' or ')+' to identify the record');
    if(key&&seen.has(key)){errors.push('duplicate of an earlier row in this file');s.duplicatesInFile++;}if(key)seen.add(key);
    if(errors.length)s.quarantined++;else{s.accepted++;const old=this.get('SELECT data_json FROM import_records WHERE tenant_id=? AND dataset=? AND record_key=?',this.tenant,dataset,key);if(!old)s.new++;else if(JSON.stringify(this.merge(JSON.parse(String(old.data_json)),data,policy))===String(old.data_json))s.unchanged++;else s.changed++;}
    this.run('INSERT INTO import_rows(tenant_id,job_id,line,record_key,data_json,errors_json) VALUES(?,?,?,?,?,?)',this.tenant,id,i+2,errors.length?null:key,JSON.stringify(data),errors.length?JSON.stringify(errors):null);});
   const existing=this.all('SELECT record_key FROM import_records WHERE tenant_id=? AND dataset=?',this.tenant,dataset).map(r=>String(r.record_key)),missing=existing.filter(k=>!seen.has(k));
   const summary={...s,missingFromSource:missing.length,missingSample:missing.slice(0,20)};
   this.run("INSERT INTO import_jobs(tenant_id,id,dataset,source,file_sha,mapping_json,policy,state,summary_json,created_at,created_by) VALUES(?,?,?,?,?,?,?,'checked',?,?,?)",this.tenant,id,dataset,source,sha(input.csv),JSON.stringify(mapping),policy,JSON.stringify(summary),at,who);
   return {jobId:id,...summary};});
 }
 private merge(old:Record<string,unknown>,fresh:Record<string,unknown>,policy:string){const out={...old};for(const [k,v] of Object.entries(fresh))if(policy==='source-wins'||old[k]===undefined||old[k]==='')out[k]=v;return Object.fromEntries(Object.keys(out).sort().map(k=>[k,out[k]]));}
 /** Owner commit of the accepted rows; every change keeps its before-image so the commit can be rolled back. Missing records are reported, never deleted. */
 commit(jobId:string,by:string,now:string){
  actor(by);const at=iso(now);
  return this.tx(()=>{const j=this.get('SELECT * FROM import_jobs WHERE tenant_id=? AND id=?',this.tenant,String(jobId));if(!j)bad('not_found','Import not found.');if(j!.state!=='checked')bad('invalid_state','This import is '+String(j!.state)+'.');
   const dataset=String(j!.dataset),policy=String(j!.policy);let created=0,updated=0,unchanged=0;
   for(const r of this.all('SELECT record_key,data_json FROM import_rows WHERE tenant_id=? AND job_id=? AND errors_json IS NULL ORDER BY line',this.tenant,jobId)){
    const key=String(r.record_key),old=this.get('SELECT data_json FROM import_records WHERE tenant_id=? AND dataset=? AND record_key=?',this.tenant,dataset,key),before=old?JSON.parse(String(old.data_json)):{},after=this.merge(before,JSON.parse(String(r.data_json)),policy),json=JSON.stringify(after);
    if(old&&json===String(old.data_json)){unchanged++;continue;}
    this.run('INSERT INTO import_records(tenant_id,dataset,record_key,data_json,source_job,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(tenant_id,dataset,record_key) DO UPDATE SET data_json=excluded.data_json,source_job=excluded.source_job,updated_at=excluded.updated_at',this.tenant,dataset,key,json,jobId,at);
    this.run('INSERT INTO import_changes(tenant_id,job_id,dataset,record_key,before_json,after_json,at) VALUES(?,?,?,?,?,?,?)',this.tenant,jobId,dataset,key,old?String(old.data_json):null,json,at);old?updated++:created++;}
   this.run("UPDATE import_jobs SET state='committed',committed_at=?,commit_seq=? WHERE tenant_id=? AND id=?",at,this.nextNumber('import:commit'),this.tenant,jobId);
   const total=Number(this.get<{n:number}>('SELECT count(*) n FROM import_records WHERE tenant_id=? AND dataset=?',this.tenant,dataset)!.n);
   return {created,updated,unchanged,recordsNow:total};});
 }
 /** Undo the latest committed import of a dataset by restoring each before-image; refused if a later import touched the same data. */
 rollback(jobId:string,by:string,now:string){
  actor(by);const at=iso(now);
  return this.tx(()=>{const j=this.get('SELECT * FROM import_jobs WHERE tenant_id=? AND id=?',this.tenant,jobId);if(!j)bad('not_found','Import not found.');if(j!.state!=='committed')bad('invalid_state','Only a committed import can be rolled back.');
   const later=this.get("SELECT id FROM import_jobs WHERE tenant_id=? AND dataset=? AND state='committed' AND commit_seq>? LIMIT 1",this.tenant,String(j!.dataset),Number(j!.commit_seq));if(later)bad('conflict','A later import changed this data; roll that back first.');
   let restored=0,removed=0;
   for(const c of this.all('SELECT record_key,before_json FROM import_changes WHERE tenant_id=? AND job_id=?',this.tenant,jobId)){
    if(c.before_json===null){this.run('DELETE FROM import_records WHERE tenant_id=? AND dataset=? AND record_key=?',this.tenant,String(j!.dataset),String(c.record_key));removed++;}
    else{this.run('UPDATE import_records SET data_json=?,updated_at=? WHERE tenant_id=? AND dataset=? AND record_key=?',String(c.before_json),at,this.tenant,String(j!.dataset),String(c.record_key));restored++;}}
   this.run("UPDATE import_jobs SET state='rolled_back' WHERE tenant_id=? AND id=?",this.tenant,jobId);return {restored,removed};});
 }
 discard(jobId:string){return this.tx(()=>{const j=this.get('SELECT state FROM import_jobs WHERE tenant_id=? AND id=?',this.tenant,jobId);if(!j)bad('not_found','Import not found.');if(j!.state!=='checked')bad('invalid_state','Only an import that was checked but not committed can be discarded.');
  this.run('DELETE FROM import_rows WHERE tenant_id=? AND job_id=?',this.tenant,jobId);this.run("UPDATE import_jobs SET state='discarded' WHERE tenant_id=? AND id=?",this.tenant,jobId);return {state:'discarded'};});}
 jobs(){return this.all('SELECT * FROM import_jobs WHERE tenant_id=? ORDER BY created_at DESC,rowid DESC LIMIT 200',this.tenant).map((j:Row)=>({id:String(j.id),dataset:String(j.dataset),source:String(j.source),state:String(j.state),policy:String(j.policy),...JSON.parse(String(j.summary_json)),createdAt:String(j.created_at)}));}
 quarantine(jobId:string){return this.all('SELECT line,data_json,errors_json FROM import_rows WHERE tenant_id=? AND job_id=? AND errors_json IS NOT NULL ORDER BY line LIMIT 1000',this.tenant,jobId).map(r=>({line:Number(r.line),data:JSON.parse(String(r.data_json)),errors:JSON.parse(String(r.errors_json)) as string[]}));}
 records(dataset:string,limit=500){oneOf(dataset,Object.keys(datasets) as [string,...string[]]);whole(limit,1,5000);return this.all('SELECT record_key,data_json,source_job,updated_at FROM import_records WHERE tenant_id=? AND dataset=? ORDER BY record_key LIMIT ?',this.tenant,dataset,limit).map(r=>({key:String(r.record_key),...JSON.parse(String(r.data_json)),sourceJob:String(r.source_job),updatedAt:String(r.updated_at)}));}
}
