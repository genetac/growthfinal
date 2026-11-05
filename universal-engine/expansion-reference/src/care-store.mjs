/** Standalone SQLite care prototype for local review, not a production host or authorization layer. */
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';

function key(v,name='id') {if(typeof v!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/.test(v))throw new Error(`${name}: invalid identifier`);return v;}
function text(v,name,max=500){if(typeof v!=='string'||!v.trim()||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v))throw new Error(`${name}: invalid text`);return v.trim();}
function canonical(v){
 if(v===null||typeof v==='boolean'||typeof v==='string')return JSON.stringify(v);
 if(typeof v==='number'&&Number.isSafeInteger(v))return JSON.stringify(v);
 if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
 if(typeof v==='object'&&v&&Object.getPrototypeOf(v)===Object.prototype)return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
 throw new Error('command contains unsupported value');
}
function isoTime(v,name){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(v))throw new Error(`${name}: timestamp with timezone required`);const ms=Date.parse(v);if(!Number.isFinite(ms)||new Date(`${v.slice(0,10)}T00:00:00Z`).toISOString().slice(0,10)!==v.slice(0,10))throw new Error(`${name}: invalid time`);return ms;}
const parse=(row)=>row?{...row}:null;

export class CareStore {
 constructor(path=':memory:',{clock=()=>Date.now()}={}){
  this.clock=clock;this.db=new DatabaseSync(path);this.db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  this.db.exec(`
   CREATE TABLE IF NOT EXISTS installations(tenant TEXT NOT NULL,id TEXT NOT NULL,name TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),PRIMARY KEY(tenant,id));
   CREATE TABLE IF NOT EXISTS observations(id TEXT PRIMARY KEY,tenant TEXT NOT NULL,installation_id TEXT NOT NULL,check_id TEXT NOT NULL,source_id TEXT NOT NULL,reported TEXT NOT NULL CHECK(reported IN('pass','fail','unknown')),effective TEXT NOT NULL CHECK(effective IN('pass','fail','unknown','stale')),observed_ms INTEGER NOT NULL,received_ms INTEGER NOT NULL,fresh_until_ms INTEGER NOT NULL,summary TEXT NOT NULL,FOREIGN KEY(tenant,installation_id) REFERENCES installations(tenant,id));
   CREATE INDEX IF NOT EXISTS obs_lookup ON observations(tenant,installation_id,check_id,observed_ms DESC);
   CREATE TABLE IF NOT EXISTS findings(tenant TEXT NOT NULL,installation_id TEXT NOT NULL,check_id TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN('new','assigned','in_progress','verification_pending','closed','reopened')),assigned_to TEXT,latest_observation_id TEXT NOT NULL,verification_after_ms INTEGER,revision INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(tenant,installation_id,check_id),FOREIGN KEY(tenant,installation_id) REFERENCES installations(tenant,id),FOREIGN KEY(latest_observation_id) REFERENCES observations(id));
   CREATE TABLE IF NOT EXISTS commands(tenant TEXT NOT NULL,command_key TEXT NOT NULL,kind TEXT NOT NULL,payload_hash TEXT NOT NULL,response_json TEXT NOT NULL,PRIMARY KEY(tenant,command_key));
   CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,tenant TEXT NOT NULL,installation_id TEXT NOT NULL,event_type TEXT NOT NULL,payload_json TEXT NOT NULL,created_ms INTEGER NOT NULL,delivery_state TEXT NOT NULL CHECK(delivery_state IN('pending','in_flight','uncertain','confirmed','failed')),lease_token TEXT,lease_until_ms INTEGER,attempts INTEGER NOT NULL DEFAULT 0,FOREIGN KEY(tenant,installation_id) REFERENCES installations(tenant,id));
   CREATE INDEX IF NOT EXISTS events_lookup ON events(tenant,delivery_state,created_ms);
  `);
 }
 close(){this.db.close();}
 now(){const v=this.clock();if(!Number.isSafeInteger(v)||v<0)throw new Error('invalid clock');return v;}
 transaction(fn){this.db.exec('BEGIN IMMEDIATE');try{const value=fn();this.db.exec('COMMIT');return value;}catch(err){this.db.exec('ROLLBACK');throw err;}}
 command(tenant,commandKey,kind,input,fn){
  key(tenant,'tenant');key(commandKey,'commandKey');const body=canonical({kind,input});if(Buffer.byteLength(body)>20000)throw new Error('command too large');const hash=createHash('sha256').update(body).digest('hex');
  return this.transaction(()=>{const old=this.db.prepare('SELECT * FROM commands WHERE tenant=? AND command_key=?').get(tenant,commandKey);if(old){if(old.payload_hash!==hash)throw new Error('command key reused with different payload');return JSON.parse(old.response_json);}
   const result=fn();this.db.prepare('INSERT INTO commands VALUES (?,?,?,?,?)').run(tenant,commandKey,kind,hash,JSON.stringify(result));return result;});
 }
 emit(tenant,installation,type,payload,now){const id=randomUUID();this.db.prepare('INSERT INTO events(id,tenant,installation_id,event_type,payload_json,created_ms,delivery_state) VALUES(?,?,?,?,?,?,?)').run(id,tenant,installation,type,JSON.stringify(payload),now,'pending');return id;}
 mustInstallation(tenant,id){key(tenant,'tenant');key(id,'installationId');const r=this.db.prepare('SELECT * FROM installations WHERE tenant=? AND id=?').get(tenant,id);if(!r||!r.active)throw new Error('installation unavailable');return r;}
 finding(tenant,id,check){return parse(this.db.prepare('SELECT * FROM findings WHERE tenant=? AND installation_id=? AND check_id=?').get(tenant,id,check));}
 createInstallation(tenant,commandKey,{installationId,name}){
  key(installationId,'installationId');name=text(name,'name',120);
  return this.command(tenant,commandKey,'installation.create',{installationId,name},()=>{this.db.prepare('INSERT INTO installations(tenant,id,name) VALUES(?,?,?)').run(tenant,installationId,name);return {installationId,name};});
 }
 recordObservation(tenant,commandKey,{installationId,checkId,sourceId,result,observedAt,maxAgeSeconds,summary,actor}){
  key(installationId,'installationId');key(checkId,'checkId');key(sourceId,'sourceId');actor=text(actor,'actor',120);if(!['pass','fail','unknown'].includes(result))throw new Error('invalid observation result');const observedMs=isoTime(observedAt,'observedAt');
  if(!Number.isSafeInteger(maxAgeSeconds)||maxAgeSeconds<1||maxAgeSeconds>2592000)throw new Error('invalid freshness window');summary=text(summary,'summary',500);
  const input={installationId,checkId,sourceId,result,observedAt,maxAgeSeconds,summary,actor};
  return this.command(tenant,commandKey,'observation.record',input,()=>{
   this.mustInstallation(tenant,installationId);const now=this.now();if(observedMs>now)throw new Error('observation in future');
   const latest=this.db.prepare('SELECT observed_ms FROM observations WHERE tenant=? AND installation_id=? AND check_id=? ORDER BY observed_ms DESC LIMIT 1').get(tenant,installationId,checkId);
   if(latest&&observedMs<=latest.observed_ms)throw new Error('observation must be newer than the previous observation');
   const freshUntil=observedMs+maxAgeSeconds*1000,effective=now>freshUntil?'stale':result,id=randomUUID();
   this.db.prepare('INSERT INTO observations VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(id,tenant,installationId,checkId,sourceId,result,effective,observedMs,now,freshUntil,summary);
   let f=this.finding(tenant,installationId,checkId);
   if(effective!=='pass'){
    if(!f)this.db.prepare('INSERT INTO findings(tenant,installation_id,check_id,status,latest_observation_id) VALUES(?,?,?,?,?)').run(tenant,installationId,checkId,'new',id);
    else {const next=f.status==='closed'?'reopened':f.status==='verification_pending'?'in_progress':f.status;this.db.prepare('UPDATE findings SET status=?,latest_observation_id=?,verification_after_ms=NULL,revision=revision+1 WHERE tenant=? AND installation_id=? AND check_id=?').run(next,id,tenant,installationId,checkId);}
   }else if(f)this.db.prepare('UPDATE findings SET latest_observation_id=?,revision=revision+1 WHERE tenant=? AND installation_id=? AND check_id=?').run(id,tenant,installationId,checkId);
   this.emit(tenant,installationId,'care.observation-recorded',{checkId,sourceId,actor,result:effective,observationId:id},now);
   f=this.finding(tenant,installationId,checkId);return {observationId:id,effective,finding:f};
  });
 }
 assign(tenant,commandKey,{installationId,checkId,assignee,actor}){
  key(installationId,'installationId');key(checkId,'checkId');assignee=text(assignee,'assignee',120);actor=text(actor,'actor',120);
  return this.command(tenant,commandKey,'finding.assign',{installationId,checkId,assignee,actor},()=>{this.mustInstallation(tenant,installationId);const f=this.finding(tenant,installationId,checkId);if(!f||!['new','assigned','reopened'].includes(f.status))throw new Error('finding cannot be assigned');
   this.db.prepare('UPDATE findings SET status=?,assigned_to=?,revision=revision+1 WHERE tenant=? AND installation_id=? AND check_id=?').run('assigned',assignee,tenant,installationId,checkId);this.emit(tenant,installationId,'care.finding-assigned',{checkId,actor,assignee},this.now());return this.finding(tenant,installationId,checkId);});
 }
 startWork(tenant,commandKey,{installationId,checkId,actor}){
  key(installationId,'installationId');key(checkId,'checkId');actor=text(actor,'actor',120);
  return this.command(tenant,commandKey,'finding.start',{installationId,checkId,actor},()=>{this.mustInstallation(tenant,installationId);const f=this.finding(tenant,installationId,checkId);if(!f||f.status!=='assigned'||!f.assigned_to)throw new Error('finding must be assigned');
   this.db.prepare('UPDATE findings SET status=?,revision=revision+1 WHERE tenant=? AND installation_id=? AND check_id=?').run('in_progress',tenant,installationId,checkId);this.emit(tenant,installationId,'care.work-started',{checkId,actor},this.now());return this.finding(tenant,installationId,checkId);});
 }
 requestVerification(tenant,commandKey,{installationId,checkId,actor,remedy}){
  key(installationId,'installationId');key(checkId,'checkId');actor=text(actor,'actor',120);remedy=text(remedy,'remedy',500);
  return this.command(tenant,commandKey,'finding.verify-request',{installationId,checkId,actor,remedy},()=>{this.mustInstallation(tenant,installationId);const f=this.finding(tenant,installationId,checkId);if(!f||f.status!=='in_progress')throw new Error('work must be in progress');const now=this.now();
   this.db.prepare('UPDATE findings SET status=?,verification_after_ms=?,revision=revision+1 WHERE tenant=? AND installation_id=? AND check_id=?').run('verification_pending',now,tenant,installationId,checkId);this.emit(tenant,installationId,'care.verification-requested',{checkId,actor,remedy},now);return this.finding(tenant,installationId,checkId);});
 }
 verify(tenant,commandKey,{installationId,checkId,observationId,actor}){
  key(installationId,'installationId');key(checkId,'checkId');key(observationId,'observationId');actor=text(actor,'actor',120);
  return this.command(tenant,commandKey,'finding.verify',{installationId,checkId,observationId,actor},()=>{this.mustInstallation(tenant,installationId);const f=this.finding(tenant,installationId,checkId),now=this.now();if(!f||f.status!=='verification_pending'||f.latest_observation_id!==observationId)throw new Error('current finding and latest observation required');
   const o=this.db.prepare('SELECT * FROM observations WHERE tenant=? AND installation_id=? AND check_id=? AND id=?').get(tenant,installationId,checkId,observationId);
   if(!o||o.effective!=='pass'||o.observed_ms<=f.verification_after_ms||o.received_ms<f.verification_after_ms||o.fresh_until_ms<now)throw new Error('fresh post-remedy passing observation required');
   this.db.prepare('UPDATE findings SET status=?,revision=revision+1 WHERE tenant=? AND installation_id=? AND check_id=?').run('closed',tenant,installationId,checkId);this.emit(tenant,installationId,'care.finding-verified',{checkId,observationId,actor},now);return this.finding(tenant,installationId,checkId);});
 }
 getFinding(tenant,installationId,checkId){this.mustInstallation(tenant,installationId);key(checkId,'checkId');return this.finding(tenant,installationId,checkId);}
 getCheckStatus(tenant,installationId,checkId){
  this.mustInstallation(tenant,installationId);key(checkId,'checkId');const row=this.db.prepare('SELECT id,source_id,reported,effective,observed_ms,fresh_until_ms FROM observations WHERE tenant=? AND installation_id=? AND check_id=? ORDER BY observed_ms DESC LIMIT 1').get(tenant,installationId,checkId);
  if(!row)return {checkId,status:'unknown',reason:'no observation'};
  return {checkId,status:this.now()>row.fresh_until_ms?'stale':row.effective,observationId:row.id,sourceId:row.source_id,observedAtMs:row.observed_ms,freshUntilMs:row.fresh_until_ms};
 }
 listObservations(tenant,installationId,checkId){this.mustInstallation(tenant,installationId);key(checkId,'checkId');return this.db.prepare('SELECT id,check_id,source_id,reported,effective,observed_ms,received_ms,fresh_until_ms,summary FROM observations WHERE tenant=? AND installation_id=? AND check_id=? ORDER BY observed_ms').all(tenant,installationId,checkId).map(parse);}
 listEvents(tenant,installationId){this.mustInstallation(tenant,installationId);return this.db.prepare('SELECT id,event_type,payload_json,created_ms,delivery_state,attempts FROM events WHERE tenant=? AND installation_id=? ORDER BY created_ms,id').all(tenant,installationId).map(parse);}
 claimEvent(tenant,eventId,{leaseMs=30000}={}){
  key(tenant,'tenant');key(eventId,'eventId');if(!Number.isSafeInteger(leaseMs)||leaseMs<1||leaseMs>3600000)throw new Error('invalid lease');
  return this.transaction(()=>{const now=this.now(),lease=randomUUID();const changed=this.db.prepare("UPDATE events SET delivery_state='in_flight',lease_token=?,lease_until_ms=?,attempts=attempts+1 WHERE tenant=? AND id=? AND delivery_state='pending'").run(lease,now+leaseMs,tenant,eventId).changes;if(!changed)return null;return {eventId,leaseToken:lease,leaseUntilMs:now+leaseMs};});
 }
 markEventResult(tenant,eventId,leaseToken,result){
  key(tenant,'tenant');key(eventId,'eventId');key(leaseToken,'leaseToken');if(!['confirmed','failed','uncertain'].includes(result))throw new Error('invalid result');
  return this.transaction(()=>{const now=this.now();const changed=this.db.prepare("UPDATE events SET delivery_state=?,lease_token=NULL,lease_until_ms=NULL WHERE tenant=? AND id=? AND delivery_state='in_flight' AND lease_token=? AND lease_until_ms>=?").run(result,tenant,eventId,leaseToken,now).changes;if(!changed)throw new Error('invalid or expired lease');return {eventId,result};});
 }
 expireLeases(tenant){key(tenant,'tenant');return this.transaction(()=>({uncertain:this.db.prepare("UPDATE events SET delivery_state='uncertain',lease_token=NULL,lease_until_ms=NULL WHERE tenant=? AND delivery_state='in_flight' AND lease_until_ms<?").run(tenant,this.now()).changes}));}
}
