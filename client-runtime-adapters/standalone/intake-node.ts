/** Standalone intake persistence; the caller owns authentication, notices and host operations. */
import {createHash,randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';

export type IntakeField={key:string;label:string;kind:'text'|'email'|'textarea'|'select'|'checkbox';required:boolean;maxLength?:number;options?:string[]};
export type IntakeFormInput={title:string;notice:string;fields:IntakeField[];published:boolean};
export type IntakeSubmissionState='new'|'in_progress'|'closed';
type Row=Record<string,unknown>;
type Answer=string|boolean;

export class IntakeError extends Error {
 code:string;
 constructor(code:string,message:string){super(message);this.name='IntakeError';this.code=code;}
}
const bad=(code:string,message:string):never=>{throw new IntakeError(code,message);};
const key=(v:unknown)=>typeof v==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(v);
const bounded=(v:unknown,n:number)=>typeof v==='string'&&v.trim().length>0&&v.length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
const stamp=(v:string)=>{if(typeof v!=='string'||!Number.isFinite(Date.parse(v)))bad('invalid_time','A valid timestamp is required.');return v;};
const actor=(v:string)=>{if(!bounded(v,120))bad('invalid_actor','A valid staff identity is required.');return v.trim();};
const sha=(v:string)=>createHash('sha256').update(v).digest('hex');

function formDefinition(input:IntakeFormInput):IntakeFormInput {
 if(!input||typeof input!=='object'||!bounded(input.title,120)||typeof input.notice!=='string'||input.notice.length>2000||!Array.isArray(input.fields)||input.fields.length<1||input.fields.length>20||typeof input.published!=='boolean')bad('invalid_form','Provide a title and 1–20 valid fields.');
 if(input.published&&!input.notice.trim())bad('notice_required','A published form needs a privacy notice.');
 const seen=new Set<string>();
 const fields=input.fields.map((f):IntakeField=>{
  if(!f||!key(f.key)||seen.has(f.key)||!bounded(f.label,120)||typeof f.required!=='boolean'||!['text','email','textarea','select','checkbox'].includes(f.kind))bad('invalid_field','The form contains an invalid or duplicate field.');
  seen.add(f.key);
  if(f.maxLength!==undefined&&(!Number.isSafeInteger(f.maxLength)||f.maxLength<1||f.maxLength>4000||['select','checkbox'].includes(f.kind)))bad('invalid_field','The field length is invalid.');
  if(f.kind==='select'){
   if(!Array.isArray(f.options)||f.options.length<1||f.options.length>50||f.options.some(x=>!bounded(x,120))||new Set(f.options.map(x=>x.trim())).size!==f.options.length)bad('invalid_field','Choose unique, bounded options.');
  }else if(f.options!==undefined)bad('invalid_field','Only selection fields have options.');
  return {key:f.key,label:f.label.trim(),kind:f.kind,required:f.required,...(f.maxLength!==undefined?{maxLength:f.maxLength}:{}),...(f.options?{options:f.options.map(x=>x.trim())}:{})};
 });
 return {title:input.title.trim(),notice:input.notice.trim(),fields,published:input.published};
}

function rawAnswers(value:unknown):Record<string,Answer> {
 if(!value||typeof value!=='object'||Array.isArray(value))bad('invalid_answers','Answers must be a field map.');
 const entries=Object.entries(value as Record<string,unknown>);
 if(entries.length>20||entries.some(([k,v])=>!key(k)||(typeof v!=='string'&&typeof v!=='boolean')||(typeof v==='string'&&v.length>4000)))bad('invalid_answers','Answers contain an invalid field.');
 return Object.fromEntries(entries.sort(([a],[b])=>a<b?-1:a>b?1:0)) as Record<string,Answer>;
}
function validateAnswers(fields:IntakeField[],raw:Record<string,Answer>):Record<string,Answer> {
 const known=new Set(fields.map(f=>f.key));
 if(Object.keys(raw).some(k=>!known.has(k)))bad('invalid_answers','Answers contain an unknown field.');
 const out:Record<string,Answer>={};
 for(const f of fields){
  const value=Object.hasOwn(raw,f.key)?raw[f.key]:undefined;
  if(f.kind==='checkbox'){
   if(value!==undefined&&typeof value!=='boolean')bad('invalid_answers','A checkbox answer must be true or false.');
   if(f.required&&value!==true)bad('required_field','A required checkbox was not confirmed.');
   if(value!==undefined)out[f.key]=value;
   continue;
  }
  if(value===undefined||value===''){if(f.required)bad('required_field','A required field is missing.');continue;}
  if(typeof value!=='string'||!bounded(value,f.maxLength??(f.kind==='textarea'?4000:254)))bad('invalid_answers','An answer is invalid or too long.');
  const cleaned=(value as string).trim();
  if(f.kind==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned))bad('invalid_answers','An email address is invalid.');
  if(f.kind==='select'&&!f.options!.includes(cleaned))bad('invalid_answers','The selected option is invalid.');
  out[f.key]=cleaned;
 }
 return out;
}

/** A connection is supplied by the client runtime; no CRM, loyalty or provider is required. */
export class SqliteIntake {
 private depth=0;
 private db:DatabaseSync;
 private tenant:string;
 constructor(db:DatabaseSync,tenant:string){if(!bounded(tenant,120))bad('invalid_tenant','A business scope is required.');this.db=db;this.tenant=tenant;}
 migrate():void {
  this.db.exec(`CREATE TABLE IF NOT EXISTS intake_forms (
    tenant_id TEXT NOT NULL, form_id TEXT NOT NULL, revision INTEGER NOT NULL, definition_json TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, PRIMARY KEY(tenant_id,form_id));
   CREATE TABLE IF NOT EXISTS intake_submissions (
    id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, form_id TEXT NOT NULL, request_key TEXT NOT NULL, request_hash TEXT,
    form_revision INTEGER NOT NULL, form_snapshot TEXT NOT NULL, answers_json TEXT, notice_snapshot TEXT NOT NULL, state TEXT NOT NULL,
    revision INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
    UNIQUE(tenant_id,form_id,request_key), FOREIGN KEY(tenant_id,form_id) REFERENCES intake_forms(tenant_id,form_id));
   CREATE INDEX IF NOT EXISTS intake_inbox ON intake_submissions(tenant_id,state,created_at,id);
   CREATE INDEX IF NOT EXISTS intake_inbox_page ON intake_submissions(tenant_id,created_at DESC,id DESC);
   CREATE TABLE IF NOT EXISTS intake_rate_windows (
    tenant_id TEXT NOT NULL, minute INTEGER NOT NULL, attempts INTEGER NOT NULL,
    PRIMARY KEY(tenant_id,minute));`);
 }
 private tx<T>(fn:()=>T):T {
  if(this.depth)return fn();this.db.exec('BEGIN IMMEDIATE');this.depth++;
  try{const result=fn();this.db.exec('COMMIT');return result;}
  catch(e){this.db.exec('ROLLBACK');throw e;}
  finally{this.depth--;}
 }
 private form(id:string):Row|undefined{return this.db.prepare('SELECT * FROM intake_forms WHERE tenant_id=? AND form_id=?').get(this.tenant,id) as Row|undefined;}
 private submission(id:string):Row|undefined{return this.db.prepare('SELECT * FROM intake_submissions WHERE tenant_id=? AND id=?').get(this.tenant,id) as Row|undefined;}
 saveForm(id:string,input:IntakeFormInput,expectedRevision:number,by:string,now:string){
  if(!key(id)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)bad('invalid_form','The form ID or revision is invalid.');
  const definition=formDefinition(input),who=actor(by),at=stamp(now);
  return this.tx(()=>{
   const old=this.form(id);
   if((old?Number(old.revision):0)!==expectedRevision)bad('stale_revision','The form changed; reload it before saving.');
   if(old)this.db.prepare('UPDATE intake_forms SET revision=revision+1,definition_json=?,updated_at=?,updated_by=? WHERE tenant_id=? AND form_id=?').run(JSON.stringify(definition),at,who,this.tenant,id);
   else this.db.prepare('INSERT INTO intake_forms(tenant_id,form_id,revision,definition_json,created_at,updated_at,updated_by) VALUES(?,?,1,?,?,?,?)').run(this.tenant,id,JSON.stringify(definition),at,at,who);
   return {id,revision:expectedRevision+1};
  });
 }
 getForm(id:string,includeDraft=false){
  const row=this.form(id);if(!row)return null;
  const definition=JSON.parse(String(row.definition_json)) as IntakeFormInput;
  if(!includeDraft&&!definition.published)return null;
  return {id,revision:Number(row.revision),...definition};
 }
 listForms(){
  const rows=this.db.prepare('SELECT form_id,revision,definition_json FROM intake_forms WHERE tenant_id=? ORDER BY form_id LIMIT 200').all(this.tenant) as Row[];
  return rows.map(r=>{const form=JSON.parse(String(r.definition_json)) as IntakeFormInput;return {id:String(r.form_id),revision:Number(r.revision),title:form.title,published:form.published};});
 }
 /** Durable business-wide cap. It does not trust client-supplied IP headers. */
 consumePublicLimit(now:string,maximum=60){
  const millis=Date.parse(stamp(now));
  if(!Number.isSafeInteger(maximum)||maximum<1||maximum>10000)bad('invalid_limit','The request limit is invalid.');
  const minute=Math.floor(millis/60000);
  return this.tx(()=>{
   this.db.prepare('DELETE FROM intake_rate_windows WHERE tenant_id=? AND minute<?').run(this.tenant,minute-2);
   const result=this.db.prepare('INSERT INTO intake_rate_windows(tenant_id,minute,attempts) VALUES(?,?,1) ON CONFLICT(tenant_id,minute) DO UPDATE SET attempts=attempts+1 WHERE attempts<?').run(this.tenant,minute,maximum);
   return {limited:Number(result.changes)===0,retryAfterSec:Math.max(1,Math.ceil(((minute+1)*60000-millis)/1000))};
  });
 }
 submit(formId:string,requestKey:string,answers:unknown,now:string){
  if(!key(formId)||typeof requestKey!=='string'||!/^[A-Za-z0-9_-]{8,128}$/.test(requestKey))bad('invalid_request','A valid form and submission token are required.');
  // Callers generate unpredictable tokens; retain only their hash for replay and tombstones.
  const raw=rawAnswers(answers),requestHash=sha(JSON.stringify(raw)),tokenHash=sha('intake-token-v1:'+requestKey),at=stamp(now);
  return this.tx(()=>{
   const old=this.db.prepare('SELECT id,request_hash FROM intake_submissions WHERE tenant_id=? AND form_id=? AND request_key=?').get(this.tenant,formId,tokenHash) as Row|undefined;
   if(old){if(old.request_hash===null)bad('erased_request','This submission was erased; start a new request.');if(old.request_hash!==requestHash)bad('request_conflict','This submission token was used for different answers.');return {id:String(old.id),created:false};}
   const row=this.form(formId);if(!row)bad('form_unavailable','The form is unavailable.');
   const definition=JSON.parse(String(row!.definition_json)) as IntakeFormInput;if(!definition.published)bad('form_unavailable','The form is unavailable.');
   const saved=validateAnswers(definition.fields,raw),id=randomUUID();
   this.db.prepare("INSERT INTO intake_submissions(id,tenant_id,form_id,request_key,request_hash,form_revision,form_snapshot,answers_json,notice_snapshot,state,revision,created_at,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,'new',1,?,?,?)").run(id,this.tenant,formId,tokenHash,requestHash,Number(row!.revision),JSON.stringify(definition),JSON.stringify(saved),definition.notice,at,at,'public');
   return {id,created:true};
  });
 }
 private present(r:Row){
  return {id:String(r.id),formId:String(r.form_id),formRevision:Number(r.form_revision),form:JSON.parse(String(r.form_snapshot)) as IntakeFormInput,answers:JSON.parse(String(r.answers_json)) as Record<string,Answer>,notice:String(r.notice_snapshot),state:String(r.state) as IntakeSubmissionState,revision:Number(r.revision),createdAt:String(r.created_at),updatedAt:String(r.updated_at)};
 }
 getSubmission(id:string){const r=this.submission(id);return !r||r.state==='erased'?null:this.present(r);}
 list(before?:string|null,limit=50){
  if(!Number.isSafeInteger(limit)||limit<1||limit>200)bad('invalid_request','The inbox page size is invalid.');
  const anchor=before?this.submission(before):undefined;if(before&&!anchor)bad('invalid_request','The inbox cursor is invalid.');
  const rows=(anchor?this.db.prepare("SELECT * FROM intake_submissions WHERE tenant_id=? AND state <> 'erased' AND (created_at<? OR (created_at=? AND id<?)) ORDER BY created_at DESC,id DESC LIMIT ?").all(this.tenant,String(anchor.created_at),String(anchor.created_at),String(anchor.id),limit):this.db.prepare("SELECT * FROM intake_submissions WHERE tenant_id=? AND state <> 'erased' ORDER BY created_at DESC,id DESC LIMIT ?").all(this.tenant,limit)) as Row[];
  return rows.map(r=>this.present(r));
 }
 move(id:string,state:IntakeSubmissionState,expectedRevision:number,by:string,now:string){
  if(!['new','in_progress','closed'].includes(state)||!Number.isSafeInteger(expectedRevision)||expectedRevision<1)bad('invalid_request','A valid state and revision are required.');
  const who=actor(by),at=stamp(now);
  return this.tx(()=>{
   const row=this.submission(id);if(!row||row.state==='erased')bad('not_found','Submission not found.');
   if(Number(row!.revision)!==expectedRevision)bad('stale_revision','The submission changed; reload it before saving.');
   if(row!.state===state)return {revision:expectedRevision,changed:false};
   this.db.prepare('UPDATE intake_submissions SET state=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?').run(state,at,who,this.tenant,id);
   return {revision:expectedRevision+1,changed:true};
  });
 }
 erase(id:string,by:string,now:string){
  const who=actor(by),at=stamp(now);
  return this.tx(()=>{
   const row=this.submission(id);if(!row)bad('not_found','Submission not found.');
   if(row!.state==='erased')return {erased:false};
   this.db.prepare("UPDATE intake_submissions SET answers_json=NULL,request_hash=NULL,state='erased',revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?").run(at,who,this.tenant,id);
   return {erased:true};
  });
 }
}
