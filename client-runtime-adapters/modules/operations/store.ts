/** Operations: consistent online backups of the client's module database (VACUUM INTO) with SHA-256 manifests and retention,
 * a restore drill on a copy, and health signals for monitoring. Restoring over the live file is a documented manual step, never automatic. */
import type {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,existsSync,unlinkSync,statSync,copyFileSync,rmSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {ScopedStore,appendOnly,bad,whole,iso,actor,newId,type Row} from '../../kernel/node/kernel.ts';

type Paths={dbFile:string;backupDir:string};
const fileSha=(p:string)=>createHash('sha256').update(readFileSync(p)).digest('hex');
export class OperationsStore extends ScopedStore {
 private paths:Paths;
 constructor(db:DatabaseSync,tenant:string,paths:Paths){super(db,tenant);this.paths=paths;}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS ops_backups (tenant_id TEXT NOT NULL, id TEXT NOT NULL, file TEXT NOT NULL, bytes INTEGER NOT NULL, sha256 TEXT NOT NULL, tables_json TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL, removed_at TEXT, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS ops_drills (tenant_id TEXT NOT NULL, id TEXT NOT NULL, backup_id TEXT NOT NULL, ok INTEGER NOT NULL, detail_json TEXT NOT NULL, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS ops_settings (tenant_id TEXT PRIMARY KEY, keep INTEGER NOT NULL, max_age_hours INTEGER NOT NULL);`);
  appendOnly(this.db,'ops_drills');
 }
 private tableCounts(db:DatabaseSync){const out:Record<string,number>={};for(const t of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as Row[]){out[String(t.name)]=Number((db.prepare(`SELECT count(*) n FROM "${String(t.name).replace(/"/g,'""')}"`).get() as Row).n);}return out;}
 settings(){const r=this.get('SELECT keep,max_age_hours FROM ops_settings WHERE tenant_id=?',this.tenant);return {keep:r?Number(r.keep):14,maxAgeHours:r?Number(r.max_age_hours):26};}
 configure(keep:number,maxAgeHours:number){const k=whole(keep,1,365,'invalid_settings','Backups to keep'),h=whole(maxAgeHours,1,24*14,'invalid_settings','Maximum age');this.run('INSERT INTO ops_settings(tenant_id,keep,max_age_hours) VALUES(?,?,?) ON CONFLICT(tenant_id) DO UPDATE SET keep=excluded.keep,max_age_hours=excluded.max_age_hours',this.tenant,k,h);return {keep:k,maxAgeHours:h};}
 /** A consistent copy taken while the app runs; the manifest records size, hash and row counts. Old copies beyond the retention count are deleted. */
 backup(by:string,now:string){
  const who=actor(by),at=iso(now);mkdirSync(this.paths.backupDir,{recursive:true,mode:0o700});
  const file=path.join(this.paths.backupDir,'engagement-'+at.replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z')+'-'+newId().slice(0,8)+'.db');
  if(path.resolve(file)===path.resolve(this.paths.dbFile))bad('invalid_state','The backup path must differ from the live database.');
  const counts=this.tableCounts(this.db);this.db.exec(`VACUUM INTO '${file.replace(/'/g,"''")}'`);
  const id=newId(),bytes=statSync(file).size,hash=fileSha(file);
  this.run('INSERT INTO ops_backups(tenant_id,id,file,bytes,sha256,tables_json,created_at,created_by) VALUES(?,?,?,?,?,?,?,?)',this.tenant,id,path.basename(file),bytes,hash,JSON.stringify(counts),at,who);
  const keep=this.settings().keep,old=this.all('SELECT id,file FROM ops_backups WHERE tenant_id=? AND removed_at IS NULL ORDER BY created_at DESC,rowid DESC LIMIT -1 OFFSET ?',this.tenant,keep);
  for(const o of old){const p=path.join(this.paths.backupDir,String(o.file));if(existsSync(p))unlinkSync(p);this.run('UPDATE ops_backups SET removed_at=? WHERE tenant_id=? AND id=?',at,this.tenant,String(o.id));}
  return {id,file:path.basename(file),bytes,sha256:hash,tables:Object.keys(counts).length,removed:old.length};
 }
 /** Restore drill: copy the backup aside, check its hash, run integrity_check and compare row counts with the manifest. The live file is untouched. */
 async drill(backupId:string,by:string,now:string){
  const who=actor(by),at=iso(now),r=this.get('SELECT * FROM ops_backups WHERE tenant_id=? AND id=?',this.tenant,backupId);if(!r)bad('not_found','Backup not found.');
  const src=path.join(this.paths.backupDir,String(r!.file)),detail:Record<string,unknown>={file:String(r!.file)};let ok=false;
  if(r!.removed_at||!existsSync(src))detail.problem='The backup file is missing.';
  else if(fileSha(src)!==String(r!.sha256))detail.problem='The backup file does not match its recorded hash.';
  else{const dir=mkdtempSync(path.join(tmpdir(),'growth-drill-')),copy=path.join(dir,'restore.db');copyFileSync(src,copy);
   const builtin=(process as unknown as {getBuiltinModule:(id:string)=>typeof import('node:sqlite')}).getBuiltinModule('node:sqlite');const db=new builtin.DatabaseSync(copy,{readOnly:true});
   try{const integrity=String((db.prepare('PRAGMA integrity_check').get() as Row).integrity_check),counts=this.tableCounts(db),expected=JSON.parse(String(r!.tables_json)) as Record<string,number>;
    const differences=Object.keys({...expected,...counts}).filter(t=>t!=='ops_backups'&&t!=='ops_drills'&&expected[t]!==counts[t]);
    detail.integrity=integrity;detail.differences=differences;ok=integrity==='ok'&&!differences.length;}
   finally{db.close();rmSync(dir,{recursive:true,force:true});}}
  this.run('INSERT INTO ops_drills(tenant_id,id,backup_id,ok,detail_json,at,by_actor) VALUES(?,?,?,?,?,?,?)',this.tenant,newId(),backupId,ok?1:0,JSON.stringify(detail),at,who);
  return {ok,...detail};
 }
 backups(){return this.all('SELECT * FROM ops_backups WHERE tenant_id=? ORDER BY created_at DESC,rowid DESC LIMIT 200',this.tenant).map(r=>({id:String(r.id),file:String(r.file),bytes:Number(r.bytes),sha256:String(r.sha256),createdAt:String(r.created_at),removed:!!r.removed_at,lastDrill:(()=>{const d=this.get('SELECT ok,at FROM ops_drills WHERE tenant_id=? AND backup_id=? ORDER BY at DESC LIMIT 1',this.tenant,String(r.id));return d?{ok:!!Number(d.ok),at:String(d.at)}:null;})()}));}
 /** Health for monitoring: database integrity, backup freshness, drill status and items needing a person in installed modules. */
 health(now:string){
  const at=Date.parse(iso(now)),checks:{name:string;status:'ok'|'warn'|'fail';detail:string}[]=[];
  const quick=String((this.db.prepare('PRAGMA quick_check').get() as Row).quick_check);checks.push({name:'database',status:quick==='ok'?'ok':'fail',detail:quick});
  const last=this.get('SELECT created_at FROM ops_backups WHERE tenant_id=? AND removed_at IS NULL ORDER BY created_at DESC LIMIT 1',this.tenant),max=this.settings().maxAgeHours;
  checks.push(last?{name:'backup',status:(at-Date.parse(String(last.created_at)))/3600000<=max?'ok':'fail',detail:'last '+String(last.created_at)}:{name:'backup',status:'fail',detail:'no backup yet'});
  const drill=this.get('SELECT ok,at FROM ops_drills WHERE tenant_id=? ORDER BY at DESC LIMIT 1',this.tenant);checks.push(drill?{name:'restore-drill',status:Number(drill.ok)&&(at-Date.parse(String(drill.at)))<=31*86400000?'ok':'warn',detail:(Number(drill.ok)?'passed ':'failed ')+String(drill.at)}:{name:'restore-drill',status:'warn',detail:'never run'});
  const tables=new Set(this.all("SELECT name FROM sqlite_master WHERE type='table'").map(r=>String(r.name)));
  const attention:[string,string,string][]=[['msg_outbox',"state='uncertain'",'messages with unknown outcome'],['payment_intents',"state='uncertain' OR problem IS NOT NULL",'payments needing review'],['invoices',"state IN ('issued','partly_paid') AND due_date<'"+new Date(at).toISOString().slice(0,10)+"'",'overdue invoices'],['work_items',"erased=0 AND assignee IS NULL AND state NOT IN ('closed','resolved','done','completed','cancelled','rejected','reimbursed','signed_off','confirmed','verified','handed_off','published','archived','dropped','accepted_risk','refused','declined','opted_out')",'unassigned work items']];
  for(const [table,where,label] of attention)if(tables.has(table)){const n=Number((this.db.prepare(`SELECT count(*) n FROM ${table} WHERE tenant_id=? AND (${where})`).get(this.tenant) as Row).n);if(n)checks.push({name:table,status:'warn',detail:n+' '+label});}
  const status=checks.some(c=>c.status==='fail')?'fail':checks.some(c=>c.status==='warn')?'warn':'ok';return {status,checks,at:new Date(at).toISOString()};
 }
}
