/** Growth module kernel: validation, tenant-scoped transactions, a durable command ledger, exact money and append-only tables.
 * Every module pack builds on this instead of copying it. The caller owns authentication and host operations. */
import {createHash,randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';

export type Row=Record<string,unknown>;
export class ModuleError extends Error {
 code:string;
 constructor(code:string,message:string){super(message);this.name='ModuleError';this.code=code;}
}
export const bad=(code:string,message:string):never=>{throw new ModuleError(code,message);};
export const isKey=(v:unknown)=>typeof v==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(v);
export const isBounded=(v:unknown,n:number)=>typeof v==='string'&&v.trim().length>0&&v.length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
export const isWhole=(v:unknown,min:number,max:number)=>Number.isSafeInteger(v)&&(v as number)>=min&&(v as number)<=max;
export const isDate=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
export const isEmail=(v:unknown)=>isBounded(v,254)&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v).trim());
export const sha=(v:string)=>createHash('sha256').update(v).digest('hex');
export const newId=()=>randomUUID();
export function text(v:unknown,n:number,code='invalid_request',label='A value'):string{if(!isBounded(v,n))bad(code,label+' is missing or too long.');return String(v).trim();}
export function optionalText(v:unknown,n:number,code='invalid_request',label='A value'):string|undefined{if(v===undefined||v===null||v==='')return undefined;return text(v,n,code,label);}
export function whole(v:unknown,min:number,max:number,code='invalid_request',label='A number'):number{if(!isWhole(v,min,max))bad(code,`${label} must be a whole number from ${min} to ${max}.`);return v as number;}
export function id(v:unknown,code='invalid_request'):string{if(!isKey(v))bad(code,'An ID must be lowercase letters, digits, - or _.');return v as string;}
export function stamp(v:unknown):number{if(typeof v!=='string'||!Number.isFinite(Date.parse(v)))bad('invalid_time','A valid timestamp is required.');return Date.parse(v as string);}
export function iso(v:unknown):string{return new Date(stamp(v)).toISOString();}
export function actor(v:unknown):string{if(!isBounded(v,120))bad('invalid_actor','A valid staff identity is required.');return String(v).trim();}
export function oneOf<T extends string>(v:unknown,values:readonly T[],code='invalid_request',label='A value'):T{if(!values.includes(v as T))bad(code,label+' is not allowed.');return v as T;}
export function plain(v:unknown,code='invalid_request'):Record<string,unknown>{if(!v||typeof v!=='object'||Array.isArray(v))bad(code,'An object is required.');return v as Record<string,unknown>;}
export function onlyKeys(v:Record<string,unknown>,allowed:string[],code='invalid_request'){if(Object.keys(v).some(k=>!allowed.includes(k)))bad(code,'Unexpected fields were supplied.');return v;}
export const requestKey=(v:unknown)=>{if(typeof v!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(v))bad('invalid_request','A 16–128 character request key is required.');return v as string;};

/** ISO 4217 minor-unit exponents that differ from two; unknown codes are refused rather than guessed. */
const exponents:Record<string,number>={BHD:3,IQD:3,JOD:3,KWD:3,LYD:3,OMR:3,TND:3,CLP:0,ISK:0,JPY:0,KRW:0,PYG:0,UGX:0,VND:0,XAF:0,XOF:0,XPF:0};
const twoDigit=new Set('EUR USD GBP CHF SEK NOK DKK PLN CZK HUF RON BGN CAD AUD NZD SGD HKD CNY INR BRL MXN ZAR TRY ILS AED SAR UAH GEL RSD MDL BAM MKD ALL'.split(' '));
export function currency(v:unknown):string{if(typeof v!=='string'||!/^[A-Z]{3}$/.test(v)||!(v in exponents||twoDigit.has(v)))bad('invalid_currency','Use a supported ISO 4217 currency code.');return v as string;}
export const exponentOf=(code:string)=>exponents[currency(code)]??2;
export function minor(v:unknown,label='An amount',min=0):number{return whole(v,min,1e13,'invalid_amount',label);}
/** Basis points of a minor amount, half away from zero. Exact for safe integers. */
export function share(amountMinor:number,basisPoints:number):number{const n=BigInt(amountMinor)*BigInt(basisPoints),d=10000n,q=n/d,r=n%d;return Number(r*2n>=d?q+1n:r*2n<=-d?q-1n:q);}
/** Display only; stored values remain integers. */
export function formatMinor(amount:number,code:string):string{const e=exponentOf(code),sign=amount<0?'-':'',a=Math.abs(amount),s=String(a).padStart(e+1,'0');return sign+(e?s.slice(0,-e)+'.'+s.slice(-e):s)+' '+code;}

export type LineInput={description:string;quantity:number;unitMinor:number;taxBasisPoints:number};
export function lines(v:unknown,max=200):LineInput[]{
 if(!Array.isArray(v)||v.length<1||v.length>max)bad('invalid_lines',`Provide 1–${max} lines.`);
 return (v as unknown[]).map(x=>{const l=onlyKeys(plain(x,'invalid_lines'),['description','quantity','unitMinor','taxBasisPoints'],'invalid_lines');return {description:text(l.description,300,'invalid_lines','A line description'),quantity:whole(l.quantity,1,1_000_000,'invalid_lines','A quantity'),unitMinor:minor(l.unitMinor,'A unit price'),taxBasisPoints:whole(l.taxBasisPoints,0,10000,'invalid_lines','A tax rate')};});
}
/** Per-line rounding of tax; totals are reproducible from the stored lines. */
/** Every line amount and every running total must stay a safe integer, so no minor unit is ever lost to floating point. */
const safe=(...values:number[])=>{for(const v of values)if(!Number.isSafeInteger(v))bad('invalid_amount','The total is too large.');};
export function totals(items:LineInput[]){
 let net=0,tax=0;const out=items.map(l=>{const lineNet=l.quantity*l.unitMinor;safe(lineNet);const lineTax=share(lineNet,l.taxBasisPoints);safe(lineTax,lineNet+lineTax);net+=lineNet;tax+=lineTax;safe(net,tax,net+tax);return {...l,netMinor:lineNet,taxMinor:lineTax,totalMinor:lineNet+lineTax};});
 return {lines:out,netMinor:net,taxMinor:tax,totalMinor:net+tax};
}

/** Consumer prices that already include tax: the customer pays exactly the shown price; the included tax is derived per line. */
export function inclusiveTotals(items:LineInput[]){
 let gross=0,tax=0;const out=items.map(l=>{const lineGross=l.quantity*l.unitMinor;if(!Number.isSafeInteger(lineGross))bad('invalid_amount','The total is too large.');
  const n=BigInt(lineGross)*10000n,d=BigInt(10000+l.taxBasisPoints),q=n/d,net=Number((n%d)*2n>=d?q+1n:q),lineTax=lineGross-net;gross+=lineGross;tax+=lineTax;safe(gross,tax,gross-tax);return {...l,netMinor:net,taxMinor:lineTax,totalMinor:lineGross};});
 return {lines:out,netMinor:gross-tax,taxMinor:tax,totalMinor:gross,taxIncluded:true};
}

/** UE bridge outbox (contracts/ue-bridge-v1.json). In CONNECTED mode an event is written here in the same transaction as the
 * change it reports, and delivered later by deliverUeOutbox (bridge.ts); the local database stays authoritative. */
export const ueOutboxSchema=`CREATE TABLE IF NOT EXISTS growth_ue_outbox (tenant_id TEXT NOT NULL, event_id TEXT NOT NULL, event_type TEXT NOT NULL, schema_version INTEGER NOT NULL,
  business_id TEXT NOT NULL, installation_id TEXT NOT NULL, envelope_json TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','leased','acknowledged','retry','dead')),
  attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at TEXT NOT NULL, lease_owner TEXT, lease_expires_at TEXT, last_error TEXT, created_at TEXT NOT NULL, delivered_at TEXT,
  PRIMARY KEY(tenant_id,event_id));
 CREATE INDEX IF NOT EXISTS growth_ue_outbox_due ON growth_ue_outbox(tenant_id,status,next_attempt_at);`;
export type UeSettings={mode:'LOCAL'|'CONNECTED';problem?:string;url:string;token:string;business:string;installation:string};
const ueId=(v:unknown)=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/.test(v);
/** Operating mode from the server environment. LOCAL is the default; UE_MANAGED is refused until a migration exists.
 * A problem never stops local work: events are still queued in CONNECTED mode and delivery reports the problem. */
export function ueSettings(env:Record<string,string|undefined>=process.env):UeSettings{
 const raw=(env.GROWTH_UE_MODE||'LOCAL').trim().toUpperCase(),url=env.GROWTH_UE_URL||'',token=env.GROWTH_UE_TOKEN||'',business=env.GROWTH_UE_BUSINESS||'',installation=env.GROWTH_UE_INSTALLATION||'';
 const base={url,token,business,installation};
 if(raw==='LOCAL')return {mode:'LOCAL',...base};
 if(raw==='UE_MANAGED')return {mode:'LOCAL',problem:'UE_MANAGED needs an accepted migration and is not available yet; the local database stays authoritative.',...base};
 if(raw!=='CONNECTED')return {mode:'LOCAL',problem:'Unknown GROWTH_UE_MODE; use LOCAL or CONNECTED.',...base};
 let okUrl=false;try{const u=new URL(url);okUrl=u.protocol==='https:'||(u.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(u.hostname));}catch{}
 const problem=!okUrl?'GROWTH_UE_URL must be an https address.':!/^[A-Za-z0-9._-]{20,400}$/.test(token)?'GROWTH_UE_TOKEN is missing or invalid.':!ueId(business)?'GROWTH_UE_BUSINESS is missing or invalid.':!ueId(installation)?'GROWTH_UE_INSTALLATION is missing or invalid.':undefined;
 return {mode:'CONNECTED',...(problem?{problem}:{}),...base};
}

const kernelSchema=`CREATE TABLE IF NOT EXISTS growth_commands (
  tenant_id TEXT NOT NULL, scope TEXT NOT NULL, key_hash TEXT NOT NULL, payload_hash TEXT, result_json TEXT, created_at TEXT NOT NULL,
  PRIMARY KEY(tenant_id,scope,key_hash));
 CREATE TABLE IF NOT EXISTS growth_rate_windows (
  tenant_id TEXT NOT NULL, scope TEXT NOT NULL, minute INTEGER NOT NULL, attempts INTEGER NOT NULL, PRIMARY KEY(tenant_id,scope,minute));
 CREATE TABLE IF NOT EXISTS growth_sequences (
  tenant_id TEXT NOT NULL, name TEXT NOT NULL, next_value INTEGER NOT NULL, PRIMARY KEY(tenant_id,name));
 ${ueOutboxSchema}`;

/** Rejects UPDATE and DELETE on a table, so history cannot be rewritten through the store or around it. */
export function appendOnly(db:DatabaseSync,table:string){
 if(!/^[a-z_]+$/.test(table))bad('invalid_table','Invalid table.');
 db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_no_update BEFORE UPDATE ON ${table} BEGIN SELECT RAISE(ABORT,'append_only'); END;
  CREATE TRIGGER IF NOT EXISTS ${table}_no_delete BEFORE DELETE ON ${table} BEGIN SELECT RAISE(ABORT,'append_only'); END;`);
}

/** Shared stock-hold ledger between the online store and inventory (audit P1-11). Neither pack writes the other's tables:
 * when inventory is the stock authority, the store records a hold per order line here, inventory counts unapplied holds
 * as unavailable, and inventory turns sold holds into sell movements exactly once (applied=1). */
export const stockHoldsSchema=`CREATE TABLE IF NOT EXISTS growth_stock_holds (tenant_id TEXT NOT NULL, source TEXT NOT NULL, reference TEXT NOT NULL, sku TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK(quantity>0), state TEXT NOT NULL CHECK(state IN ('held','sold','released')), applied INTEGER NOT NULL DEFAULT 0 CHECK(applied IN (0,1)),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,source,reference,sku));`;

/** Shared payment-ask ledger between the online store and payment requests: a "payment-link" order asks for payment here,
 * payment requests turns each ask into one payment (and a checkout when a gateway is configured), and the store reads
 * the result through growth_payment_status_v1. States: asked → taken; withdrawn when the order is cancelled; closed
 * once a withdrawn ask's unpaid payment was cancelled. */
export const paymentAsksSchema=`CREATE TABLE IF NOT EXISTS growth_payment_asks (tenant_id TEXT NOT NULL, source TEXT NOT NULL, reference TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK(amount_minor>0), currency TEXT NOT NULL, description TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('asked','taken','withdrawn','closed')), payment_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  PRIMARY KEY(tenant_id,source,reference));`;

/** Which modules the client has enabled. A generated kit registers its module guard here, so an optional integration
 * follows the client's selection rather than a database view that a disabled module left behind. Without a kit
 * (tests, standalone use) only the view decides. */
let integrationCheck:((module:string)=>boolean)|null=null;
export function setIntegrationCheck(check:((module:string)=>boolean)|null){integrationCheck=check;}
/** Sets up an enabled partner pack that has not created its tables and views yet (kits register the selected packs'
 * stores, whose first use migrates them), so a fresh installation does not depend on someone opening each module first. */
let integrationInit:((module:string)=>void)|null=null;
export function setIntegrationInit(init:((module:string)=>void)|null){integrationInit=init;}

/** Base for module stores: one business scope, nested-safe BEGIN IMMEDIATE transactions and shared kernel tables. */
export class ScopedStore {
 protected db:DatabaseSync;
 protected tenant:string;
 private depth=0;
 constructor(db:DatabaseSync,tenant:string){if(!isBounded(tenant,120))bad('invalid_tenant','A business scope is required.');this.db=db;this.tenant=tenant;}
 protected migrateKernel(){this.db.exec(kernelSchema);}
 /** Map database trigger messages to module errors after rollback. */
 protected translate(error:unknown):unknown{
  if(error instanceof Error&&/append_only/.test(error.message))return new ModuleError('append_only','History cannot be changed.');
  return error;
 }
 protected tx<T>(fn:()=>T):T {
  if(this.depth)return fn();this.db.exec('BEGIN IMMEDIATE');this.depth++;
  try{const result=fn();this.db.exec('COMMIT');return result;}
  catch(e){this.db.exec('ROLLBACK');throw this.translate(e);}
  finally{this.depth--;}
 }
 protected get<T=Row>(sql:string,...params:unknown[]):T|undefined{return this.db.prepare(sql).get(...(params as never[])) as T|undefined;}
 protected all<T=Row>(sql:string,...params:unknown[]):T[]{return this.db.prepare(sql).all(...(params as never[])) as T[];}
 protected run(sql:string,...params:unknown[]){return this.db.prepare(sql).run(...(params as never[]));}
 /** An optional read of another pack's versioned view: the module must be enabled for this client and its view present. */
 protected integration(module:string,view:string):boolean{
  if(integrationCheck&&!integrationCheck(module))return false;
  const exists=()=>!!this.get("SELECT 1 FROM sqlite_master WHERE type='view' AND name=?",view);
  let present=exists();
  if(!present&&integrationCheck&&integrationInit){try{integrationInit(module);}catch{/* reported below as not set up */}present=exists();}
  // In a kit an enabled partner whose view still does not exist must not be mistaken for an absent one (fail safely).
  if(!present&&integrationCheck)bad('unavailable',`The ${module} module is enabled but not set up yet. Open it once, then try again.`);
  return present;
 }
 /** Queues a UE bridge event in the caller's transaction when the installation is CONNECTED; returns its ID, or null in LOCAL mode. */
 protected ueEmit(eventType:string,moduleId:string,entity:{type:string;id:string},payload:Record<string,unknown>,now:string):string|null{
  const s=ueSettings();if(s.mode!=='CONNECTED')return null;
  const eventId=newId(),at=iso(now),envelope={eventId,eventType,schemaVersion:1,businessId:s.business,installationId:s.installation,source:{application:'growthfinal',moduleId,runtime:'node'},entity,occurredAt:at,correlationId:eventId,classification:'internal',payload};
  this.run("INSERT INTO growth_ue_outbox(tenant_id,event_id,event_type,schema_version,business_id,installation_id,envelope_json,status,attempts,next_attempt_at,created_at) VALUES(?,?,?,?,?,?,?,'pending',0,?,?)",this.tenant,eventId,eventType,1,s.business,s.installation,JSON.stringify(envelope),at,at);
  return eventId;
 }
 /** Same key + same payload returns the first result; same key + different payload is a conflict; an erased key stays refused. */
 protected command<T>(scope:string,key:string,payload:unknown,now:string,fn:()=>T):T & {replayed?:boolean} {
  const keyHash=sha('growth-command-v1:'+scope+':'+requestKey(key)),payloadHash=sha(JSON.stringify(payload));
  return this.tx(()=>{
   const old=this.get('SELECT payload_hash,result_json FROM growth_commands WHERE tenant_id=? AND scope=? AND key_hash=?',this.tenant,scope,keyHash);
   if(old){if(old.payload_hash===null)bad('erased_request','This request was erased; start a new one.');if(old.payload_hash!==payloadHash)bad('request_conflict','This request key was used for different details.');return {...JSON.parse(String(old.result_json)),replayed:true};}
   const result=fn();
   this.run('INSERT INTO growth_commands(tenant_id,scope,key_hash,payload_hash,result_json,created_at) VALUES(?,?,?,?,?,?)',this.tenant,scope,keyHash,payloadHash,JSON.stringify(result),iso(now));
   return result as T & {replayed?:boolean};
  });
 }
 /** Forget a command's payload (privacy) while keeping the key refused. */
 protected tombstone(scope:string,key:string){this.run('UPDATE growth_commands SET payload_hash=NULL,result_json=NULL WHERE tenant_id=? AND scope=? AND key_hash=?',this.tenant,scope,sha('growth-command-v1:'+scope+':'+requestKey(key)));}
 /** Gap-free per-business sequence, allocated inside the caller's transaction. */
 protected nextNumber(name:string,start=1):number {
  return this.tx(()=>{
   this.run('INSERT INTO growth_sequences(tenant_id,name,next_value) VALUES(?,?,?) ON CONFLICT(tenant_id,name) DO NOTHING',this.tenant,name,start);
   const row=this.get('SELECT next_value FROM growth_sequences WHERE tenant_id=? AND name=?',this.tenant,name)!;
   this.run('UPDATE growth_sequences SET next_value=next_value+1 WHERE tenant_id=? AND name=?',this.tenant,name);
   return Number(row.next_value);
  });
 }
 /** Durable per-business, per-scope minute cap. It does not trust client-supplied IP headers. */
 consumeLimit(scope:string,now:string,maximum=30){
  const millis=stamp(now);whole(maximum,1,10000,'invalid_limit','The limit');const minute=Math.floor(millis/60000);
  return this.tx(()=>{
   this.run('DELETE FROM growth_rate_windows WHERE tenant_id=? AND scope=? AND minute<?',this.tenant,scope,minute-2);
   const r=this.run('INSERT INTO growth_rate_windows(tenant_id,scope,minute,attempts) VALUES(?,?,?,1) ON CONFLICT(tenant_id,scope,minute) DO UPDATE SET attempts=attempts+1 WHERE attempts<?',this.tenant,scope,minute,maximum);
   return {limited:Number(r.changes)===0,retryAfterSec:Math.max(1,Math.ceil(((minute+1)*60000-millis)/1000))};
  });
 }
}
