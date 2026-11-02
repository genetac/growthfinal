/** Source added to generated Node clients. The pipeline uses the existing
 * per-client engagement database and never sends messages or changes consent. */
export const nodePipelineStore = String.raw`import {createHash,randomUUID} from 'node:crypto';
const stages=['new','qualified','proposal','won','lost'] as const;
export class PipelineError extends Error { status:number; constructor(message:string,status=400){super(message);this.status=status;} }
type Engine={tenant:string;db:any;tx:<T>(fn:()=>T)=>T};
type Row=Record<string,any>;
const stage=(s:unknown)=>typeof s==='string'&&(stages as readonly string[]).includes(s);
const present=(r:Row)=>({id:r.id,contactId:r.contact_id,contactName:r.contact_name||'',title:r.title,stage:r.stage,valueMinor:r.value_minor,currency:r.currency,revision:r.revision,createdAt:r.created_at,updatedAt:r.updated_at});
export class CrmPipeline {
 private db:any; private tenant:string; private engine:Engine;
 constructor(engine:Engine){
  this.engine=engine;this.db=engine.db;this.tenant=engine.tenant;
  this.db.exec("CREATE TABLE IF NOT EXISTS crm_opportunities (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, contact_id TEXT REFERENCES eng_contacts(id), title TEXT NOT NULL, stage TEXT NOT NULL CHECK(stage IN ('new','qualified','proposal','won','lost')), value_minor INTEGER NOT NULL CHECK(value_minor >= 0), currency TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, request_key TEXT NOT NULL, request_hash TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, UNIQUE(tenant_id,request_key));"+
   "CREATE INDEX IF NOT EXISTS crm_opportunities_list ON crm_opportunities(tenant_id,stage,updated_at);"+
   "CREATE TABLE IF NOT EXISTS crm_opportunity_events (id INTEGER PRIMARY KEY AUTOINCREMENT,tenant_id TEXT NOT NULL,opportunity_id TEXT NOT NULL,kind TEXT NOT NULL,stage TEXT NOT NULL,revision INTEGER NOT NULL,actor TEXT NOT NULL,at TEXT NOT NULL);"+
   "CREATE TRIGGER IF NOT EXISTS crm_event_no_update BEFORE UPDATE ON crm_opportunity_events BEGIN SELECT RAISE(ABORT,'append-only'); END;"+
   "CREATE TRIGGER IF NOT EXISTS crm_event_no_delete BEFORE DELETE ON crm_opportunity_events BEGIN SELECT RAISE(ABORT,'append-only'); END;"+
   "CREATE TRIGGER IF NOT EXISTS crm_opportunity_changed AFTER UPDATE ON crm_opportunities BEGIN INSERT INTO crm_opportunity_events(tenant_id,opportunity_id,kind,stage,revision,actor,at) VALUES(NEW.tenant_id,NEW.id,'changed',NEW.stage,NEW.revision,NEW.updated_by,NEW.updated_at); END;"+
   "CREATE TRIGGER IF NOT EXISTS crm_contact_erased AFTER UPDATE OF pseudonymized_at ON eng_contacts WHEN NEW.pseudonymized_at IS NOT NULL AND OLD.pseudonymized_at IS NULL BEGIN UPDATE crm_opportunities SET contact_id=NULL,title='[erased]',request_key='erased-'||id||'-'||lower(hex(randomblob(16))),request_hash=lower(hex(randomblob(32))),revision=revision+1,updated_at=NEW.pseudonymized_at,updated_by='privacy-erasure' WHERE tenant_id=NEW.tenant_id AND contact_id=NEW.id; END;"+
   "CREATE TRIGGER IF NOT EXISTS crm_contact_merged AFTER UPDATE OF merged_into ON eng_contacts WHEN NEW.merged_into IS NOT NULL AND OLD.merged_into IS NULL BEGIN UPDATE crm_opportunities SET contact_id=NEW.merged_into,revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_by='contact-merge' WHERE tenant_id=NEW.tenant_id AND contact_id=NEW.id; END;");
 }
 list(){return (this.db.prepare("SELECT d.*,c.name AS contact_name FROM crm_opportunities d JOIN eng_contacts c ON c.id=d.contact_id AND c.tenant_id=d.tenant_id WHERE d.tenant_id=? AND c.pseudonymized_at IS NULL AND c.merged_into IS NULL ORDER BY d.updated_at DESC,d.id LIMIT 200").all(this.tenant) as Row[]).map(present);}
 exportContact(contactId:string){
  const opportunities=this.db.prepare('SELECT id,title,stage,value_minor,currency,revision,created_at,updated_at FROM crm_opportunities WHERE tenant_id=? AND contact_id=? ORDER BY created_at,id').all(this.tenant,contactId) as Row[];
  const events=this.db.prepare('SELECT e.opportunity_id,e.kind,e.stage,e.revision,e.actor,e.at FROM crm_opportunity_events e JOIN crm_opportunities d ON d.id=e.opportunity_id AND d.tenant_id=e.tenant_id WHERE e.tenant_id=? AND d.contact_id=? ORDER BY e.id').all(this.tenant,contactId) as Row[];
  return {opportunities:opportunities.map(present),events:events.map(e=>({opportunityId:e.opportunity_id,kind:e.kind,stage:e.stage,revision:e.revision,actor:e.actor,at:e.at}))};
 }
 create(input:{contactId:string;title:string;valueMinor:number;currency:string;requestKey:string},actor:string,now:string){
  const title=typeof input.title==='string'?input.title.trim():'';
  if(!title||title.length>120||/[\u0000-\u001f\u007f]/.test(title)||!Number.isSafeInteger(input.valueMinor)||input.valueMinor<0||input.valueMinor>1000000000||typeof input.currency!=='string'||!/^[A-Z]{3}$/.test(input.currency)||typeof input.requestKey!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(input.requestKey)||typeof input.contactId!=='string'||!input.contactId)throw new PipelineError('Provide a customer, title, valid amount, currency and request key.');
  const fingerprint=createHash('sha256').update(JSON.stringify([input.contactId,title,input.valueMinor,input.currency])).digest('hex');
  return this.engine.tx(()=>{
   const old=this.db.prepare('SELECT * FROM crm_opportunities WHERE tenant_id=? AND request_key=?').get(this.tenant,input.requestKey) as Row|undefined;
   if(old){if(old.request_hash!==fingerprint)throw new PipelineError('That request key was already used for different details.',409);return {id:old.id,created:false};}
   const contact=this.db.prepare('SELECT id FROM eng_contacts WHERE id=? AND tenant_id=? AND merged_into IS NULL AND pseudonymized_at IS NULL').get(input.contactId,this.tenant);
   if(!contact)throw new PipelineError('Customer not found.',404);
   const id=randomUUID();this.db.prepare("INSERT INTO crm_opportunities(id,tenant_id,contact_id,title,stage,value_minor,currency,request_key,request_hash,created_at,updated_at,updated_by) VALUES(?,?,?,?,'new',?,?,?,?,?,?,?)").run(id,this.tenant,input.contactId,title,input.valueMinor,input.currency,input.requestKey,fingerprint,now,now,actor);
   this.db.prepare("INSERT INTO crm_opportunity_events(tenant_id,opportunity_id,kind,stage,revision,actor,at) VALUES(?,?,'created','new',1,?,?)").run(this.tenant,id,actor,now);
   return {id,created:true};
  });
 }
 move(id:string,to:string,expectedRevision:number,actor:string,now:string){
  if(!stage(to)||!Number.isSafeInteger(expectedRevision)||expectedRevision<1)throw new PipelineError('Provide a valid stage and revision.');
  return this.engine.tx(()=>{
   const row=this.db.prepare("SELECT d.* FROM crm_opportunities d JOIN eng_contacts c ON c.id=d.contact_id AND c.tenant_id=d.tenant_id WHERE d.id=? AND d.tenant_id=? AND c.pseudonymized_at IS NULL AND c.merged_into IS NULL").get(id,this.tenant) as Row|undefined;
   if(!row)throw new PipelineError('Opportunity not found.',404);
   if(Number(row.revision)!==expectedRevision)throw new PipelineError('This opportunity changed; reload it before saving.',409);
   if(row.stage===to)return {id,revision:expectedRevision,changed:false};
   this.db.prepare('UPDATE crm_opportunities SET stage=?,revision=revision+1,updated_at=?,updated_by=? WHERE id=? AND tenant_id=? AND revision=?').run(to,now,actor,id,this.tenant,expectedRevision);
   return {id,revision:expectedRevision+1,changed:true};
  });
 }
}
`;

export const nodePipelineRoute=String.raw`import {can,cmsActor} from '@/lib/auth';
import {runtime} from '@/lib/engagement-runtime';
import {CrmPipeline,PipelineError} from '@/lib/growth-crm-pipeline';
export const dynamic='force-dynamic';
export async function GET(){
 if(!(await can('customers')))return Response.json({error:'unauthorized'},{status:401});
 const {engine}=await runtime();return Response.json({opportunities:new CrmPipeline(engine).list()},{headers:{'Cache-Control':'no-store'}});
}
export async function POST(req:Request){
 if(!(await can('customers')))return Response.json({error:'unauthorized'},{status:401});
 const raw=await req.text();if(raw.length>4096)return Response.json({error:'Request too large.'},{status:413});let b:any;try{b=JSON.parse(raw);}catch{return Response.json({error:'Invalid request.'},{status:400});}
 if(!b||typeof b!=='object'||Array.isArray(b))return Response.json({error:'Invalid request.'},{status:400});
 const allowed=b.action==='create'?['action','contactId','title','valueMinor','currency','requestKey']:b.action==='move'?['action','id','stage','revision']:[];
 if(!allowed.length||Object.keys(b).some(k=>!allowed.includes(k)))return Response.json({error:'Invalid action or fields.'},{status:400});
 const {engine}=await runtime(),actor=await cmsActor(),now=new Date().toISOString();
 try{const store=new CrmPipeline(engine);const result=b.action==='create'?store.create(b,actor,now):store.move(String(b.id||''),b.stage,b.revision,actor,now);return Response.json(result,{headers:{'Cache-Control':'no-store'}});}
 catch(e){if(e instanceof PipelineError)return Response.json({error:e.message},{status:e.status});throw e;}
}
`;

export const pipelinePage=String.raw`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Sales pipeline</title><style>
body{font:16px/1.5 system-ui;background:#f4f7f3;color:#192d2a;margin:0}main{max-width:1000px;margin:auto;padding:24px 16px}section{background:white;border:1px solid #dbe5df;border-radius:12px;padding:18px;margin:16px 0}form,.row{display:flex;flex-wrap:wrap;align-items:end;gap:12px}label{display:grid;gap:4px}input,select,button{font:inherit;padding:8px;border:1px solid #a9bdb3;border-radius:7px}button{background:#125946;color:white;cursor:pointer}.item{padding:12px 0;border-top:1px solid #dbe5df;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}small{color:#526961}.error{color:#9b2525}
</style></head><body><main><a href="/customer-directory.html">← Customers</a><h1>Sales pipeline</h1><p>Track opportunities for your customers. Moving a stage does not send a message or create a contract.</p><p id="status" role="status" aria-live="polite"></p><section><h2>Add opportunity</h2><form id="add"><label>Customer ID<input name="contactId" maxlength="80" required></label><label>Opportunity<input name="title" maxlength="120" required></label><label>Estimated value<input name="value" type="number" min="0" max="10000000" step="any" value="0" required></label><label>Currency<input name="currency" value="EUR" pattern="[A-Z]{3}" maxlength="3" required></label><button>Add</button></form></section><section><h2>Opportunities</h2><p><button id="refresh">Refresh</button></p><div id="rows"></div></section></main><script>
(()=>{'use strict';const $=id=>document.getElementById(id),status=$('status'),labels={new:'New',qualified:'Qualified',proposal:'Proposal',won:'Won',lost:'Lost'};let requestKey=crypto.randomUUID();function headers(json){const h={};try{const t=localStorage.getItem('alma_admin_token');if(t)h['x-admin-token']=t;}catch{}if(json)h['Content-Type']='application/json';return h;}
async function api(body){const r=await fetch('/api/admin/crm/pipeline',{method:body?'POST':'GET',credentials:'same-origin',headers:headers(!!body),body:body?JSON.stringify(body):undefined});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'Request failed. Sign in to the client admin first.');return j;}
function message(s,bad){status.textContent=s;status.className=bad?'error':'';}
function digits(currency){return new Intl.NumberFormat('en',{style:'currency',currency}).resolvedOptions().maximumFractionDigits;}
function minor(value,currency){const n=digits(currency),m=/^(\d+)(?:\.(\d+))?$/.exec(value);if(!m||(m[2]||'').length>n)throw Error('Enter an amount with the correct decimal places for the currency.');const result=Number(m[1])*10**n+Number((m[2]||'').padEnd(n,'0')||'0');if(!Number.isSafeInteger(result)||result>1000000000)throw Error('Amount is too large.');return result;}
async function load(){try{const d=await api(),box=$('rows');box.replaceChildren();if(!d.opportunities.length){box.textContent='No opportunities yet.';return;}for(const o of d.opportunities){const row=document.createElement('div'),left=document.createElement('div'),title=document.createElement('strong'),details=document.createElement('small'),select=document.createElement('select'),button=document.createElement('button');row.className='item';title.textContent=o.title+' · '+o.contactName;details.textContent=' · '+new Intl.NumberFormat(undefined,{style:'currency',currency:o.currency}).format(o.valueMinor/10**digits(o.currency));left.append(title,details);for(const [key,label] of Object.entries(labels)){const option=document.createElement('option');option.value=key;option.textContent=label;select.append(option);}select.value=o.stage;select.setAttribute('aria-label','Stage for '+o.title);button.textContent='Save stage';button.onclick=async()=>{try{await api({action:'move',id:o.id,stage:select.value,revision:o.revision});await load();message('Stage saved.');}catch(e){message(e.message,true);}};const controls=document.createElement('div');controls.className='row';controls.append(select,button);row.append(left,controls);box.append(row);}}catch(e){message(e.message,true);}}
$('refresh').onclick=load;$('add').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);try{const currency=String(f.get('currency')),valueMinor=minor(String(f.get('value')),currency);await api({action:'create',contactId:f.get('contactId'),title:f.get('title'),valueMinor,currency,requestKey});requestKey=crypto.randomUUID();e.target.reset();await load();message('Opportunity added.');}catch(err){message(err.message,true);}};load();})();</script></body></html>`;
