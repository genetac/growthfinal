/** Standalone appointment booking; the caller owns authentication, notices and host operations. No CRM, payment, calendar or reminder is required. */
import {createHash,randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';

export type Weekday='mon'|'tue'|'wed'|'thu'|'fri'|'sat'|'sun';
export type AppointmentSettingsInput={timeZone:string;slotStepMin:number;minNoticeMin:number;horizonDays:number;notice:string;published:boolean};
export type AppointmentResourceInput={name:string;active:boolean;weekly:Partial<Record<Weekday,[string,string][]>>;closedDates:string[]};
export type AppointmentServiceInput={title:string;durationMin:number;bufferBeforeMin:number;bufferAfterMin:number;resourceIds:string[];published:boolean};
export type AppointmentCustomer={name:string;email:string;phone?:string;note?:string};
export type AppointmentState='confirmed'|'cancelled'|'erased';
type Row=Record<string,unknown>;

export class AppointmentError extends Error {
 code:string;
 constructor(code:string,message:string){super(message);this.name='AppointmentError';this.code=code;}
}
const bad=(code:string,message:string):never=>{throw new AppointmentError(code,message);};
const key=(v:unknown)=>typeof v==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(v);
const bounded=(v:unknown,n:number)=>typeof v==='string'&&v.trim().length>0&&v.length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
const whole=(v:unknown,min:number,max:number)=>Number.isSafeInteger(v)&&(v as number)>=min&&(v as number)<=max;
const stamp=(v:string)=>{if(typeof v!=='string'||!Number.isFinite(Date.parse(v)))bad('invalid_time','A valid timestamp is required.');return Date.parse(v);};
const actor=(v:string)=>{if(!bounded(v,120))bad('invalid_actor','A valid staff identity is required.');return v.trim();};
const sha=(v:string)=>createHash('sha256').update(v).digest('hex');
const days:Weekday[]=['sun','mon','tue','wed','thu','fri','sat'];
const MIN=60_000,DAY=86_400_000;

const formatters=new Map<string,Intl.DateTimeFormat>();
/** Wall-clock offset of a zone at an instant, in milliseconds. */
function offsetAt(zone:string,instant:number):number {
 let format=formatters.get(zone);
 if(!format){format=new Intl.DateTimeFormat('en-US',{timeZone:zone,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});if(formatters.size<64)formatters.set(zone,format);}
 const parts=format.formatToParts(new Date(instant));
 const n=(t:string)=>Number(parts.find(p=>p.type===t)!.value);
 return Date.UTC(n('year'),n('month')-1,n('day'),n('hour'),n('minute'),n('second'))-Math.floor(instant/1000)*1000;
}
/** Local date/time to an instant, like Temporal's "compatible": a skipped time moves forward, a repeated time takes the earlier instant. */
export function zonedInstant(zone:string,date:string,time:string):number {
 const [y,m,d]=date.split('-').map(Number),[hh,mm]=time.split(':').map(Number),wall=Date.UTC(y,m-1,d,hh,mm);
 const matches=[...new Set([offsetAt(zone,wall-DAY),offsetAt(zone,wall),offsetAt(zone,wall+DAY)])].map(o=>wall-o).filter(i=>i+offsetAt(zone,i)===wall).sort((a,b)=>a-b);
 return matches.length?matches[0]:wall-offsetAt(zone,wall-DAY);
}
export function localParts(zone:string,instant:number){
 const wall=instant+offsetAt(zone,instant),iso=new Date(wall).toISOString();
 return {date:iso.slice(0,10),time:iso.slice(11,16),offsetMin:Math.round((wall-instant)/MIN)};
}
const validZone=(zone:unknown)=>{if(typeof zone!=='string'||zone.length>64)return false;try{new Intl.DateTimeFormat('en-US',{timeZone:zone});return true;}catch{return false;}};
const validDate=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const clock=(v:unknown)=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v)?Number(v.slice(0,2))*60+Number(v.slice(3)):-1;

function settingsDefinition(input:AppointmentSettingsInput):AppointmentSettingsInput {
 if(!input||typeof input!=='object'||!validZone(input.timeZone)||!whole(input.slotStepMin,5,120)||input.slotStepMin%5!==0||!whole(input.minNoticeMin,0,10_080)||!whole(input.horizonDays,1,365)||typeof input.notice!=='string'||input.notice.length>2000||typeof input.published!=='boolean')bad('invalid_settings','Provide a valid time zone, slot step, notice period and horizon.');
 if(input.published&&!input.notice.trim())bad('notice_required','Published booking needs a privacy notice.');
 return {timeZone:input.timeZone,slotStepMin:input.slotStepMin,minNoticeMin:input.minNoticeMin,horizonDays:input.horizonDays,notice:input.notice.trim(),published:input.published};
}
function resourceDefinition(input:AppointmentResourceInput):AppointmentResourceInput {
 if(!input||typeof input!=='object'||!bounded(input.name,120)||typeof input.active!=='boolean'||!input.weekly||typeof input.weekly!=='object'||Array.isArray(input.weekly)||!Array.isArray(input.closedDates)||input.closedDates.length>366||input.closedDates.some(d=>!validDate(d)))bad('invalid_resource','Provide a name, weekly hours and valid closed dates.');
 const weekly:Partial<Record<Weekday,[string,string][]>>={};
 for(const [day,ranges] of Object.entries(input.weekly)){
  if(!days.includes(day as Weekday)||!Array.isArray(ranges)||ranges.length>4)bad('invalid_resource','Weekly hours contain an invalid day.');
  const sorted=(ranges as unknown[]).map(r=>{if(!Array.isArray(r)||r.length!==2)bad('invalid_resource','Each range needs a start and end.');const [a,b]=r as [string,string];const s=clock(a),e=clock(b);if(s<0||e<0||s>=e)bad('invalid_resource','A range must start before it ends on the same day.');return [a,b,s,e] as const;}).sort((x,y)=>x[2]-y[2]);
  for(let i=1;i<sorted.length;i++)if(sorted[i][2]<sorted[i-1][3])bad('invalid_resource','Ranges on one day must not overlap.');
  if(sorted.length)weekly[day as Weekday]=sorted.map(([a,b])=>[a,b]);
 }
 return {name:input.name.trim(),active:input.active,weekly,closedDates:[...new Set(input.closedDates)].sort()};
}
function serviceDefinition(input:AppointmentServiceInput):AppointmentServiceInput {
 if(!input||typeof input!=='object'||!bounded(input.title,120)||!whole(input.durationMin,5,480)||input.durationMin%5!==0||!whole(input.bufferBeforeMin,0,120)||!whole(input.bufferAfterMin,0,120)||!Array.isArray(input.resourceIds)||input.resourceIds.length<1||input.resourceIds.length>20||input.resourceIds.some(r=>!key(r))||new Set(input.resourceIds).size!==input.resourceIds.length||typeof input.published!=='boolean')bad('invalid_service','Provide a title, a 5–480 minute duration, buffers and 1–20 resources.');
 return {title:input.title.trim(),durationMin:input.durationMin,bufferBeforeMin:input.bufferBeforeMin,bufferAfterMin:input.bufferAfterMin,resourceIds:[...input.resourceIds],published:input.published};
}
function customerDefinition(value:unknown):AppointmentCustomer {
 if(!value||typeof value!=='object'||Array.isArray(value))bad('invalid_customer','Customer details are required.');
 const c=value as Record<string,unknown>;
 if(Object.keys(c).some(k=>!['name','email','phone','note'].includes(k))||!bounded(c.name,120)||!bounded(c.email,254)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(c.email).trim())||(c.phone!==undefined&&c.phone!==''&&(!bounded(c.phone,40)||!/^[+0-9 ()-]+$/.test(String(c.phone))))||(c.note!==undefined&&c.note!==''&&!bounded(c.note,1000)))bad('invalid_customer','Customer details are invalid.');
 return {name:String(c.name).trim(),email:String(c.email).trim(),...(c.phone?{phone:String(c.phone).trim()}:{}),...(c.note?{note:String(c.note).trim()}:{})};
}

/** A connection is supplied by the client runtime. Booking is serialised by BEGIN IMMEDIATE and an overlap trigger. */
export class SqliteAppointments {
 private depth=0;
 private db:DatabaseSync;
 private tenant:string;
 constructor(db:DatabaseSync,tenant:string){if(!bounded(tenant,120))bad('invalid_tenant','A business scope is required.');this.db=db;this.tenant=tenant;}
 migrate():void {
  this.db.exec(`CREATE TABLE IF NOT EXISTS appointment_settings (
    tenant_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, definition_json TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS appointment_resources (
    tenant_id TEXT NOT NULL, resource_id TEXT NOT NULL, revision INTEGER NOT NULL, definition_json TEXT NOT NULL,
    updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, PRIMARY KEY(tenant_id,resource_id));
   CREATE TABLE IF NOT EXISTS appointment_services (
    tenant_id TEXT NOT NULL, service_id TEXT NOT NULL, revision INTEGER NOT NULL, definition_json TEXT NOT NULL,
    updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, PRIMARY KEY(tenant_id,service_id));
   CREATE TABLE IF NOT EXISTS appointment_bookings (
    id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, service_id TEXT NOT NULL, resource_id TEXT NOT NULL,
    start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL, block_start_ms INTEGER NOT NULL, block_end_ms INTEGER NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('confirmed','cancelled','erased')), request_key TEXT NOT NULL, request_hash TEXT,
    service_snapshot TEXT NOT NULL, customer_json TEXT, notice_snapshot TEXT NOT NULL, revision INTEGER NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
    CHECK(start_ms<end_ms AND block_start_ms<=start_ms AND block_end_ms>=end_ms), UNIQUE(tenant_id,request_key));
   CREATE INDEX IF NOT EXISTS appointment_calendar ON appointment_bookings(tenant_id,resource_id,state,block_start_ms);
   CREATE INDEX IF NOT EXISTS appointment_day ON appointment_bookings(tenant_id,start_ms,id);
   CREATE TRIGGER IF NOT EXISTS appointment_no_overlap_insert BEFORE INSERT ON appointment_bookings
    WHEN NEW.state='confirmed' AND EXISTS (SELECT 1 FROM appointment_bookings b WHERE b.tenant_id=NEW.tenant_id AND b.resource_id=NEW.resource_id AND b.state='confirmed' AND b.block_start_ms<NEW.block_end_ms AND b.block_end_ms>NEW.block_start_ms)
    BEGIN SELECT RAISE(ABORT,'appointment_overlap'); END;
   CREATE TRIGGER IF NOT EXISTS appointment_no_overlap_update BEFORE UPDATE OF state,resource_id,block_start_ms,block_end_ms ON appointment_bookings
    WHEN NEW.state='confirmed' AND EXISTS (SELECT 1 FROM appointment_bookings b WHERE b.id<>NEW.id AND b.tenant_id=NEW.tenant_id AND b.resource_id=NEW.resource_id AND b.state='confirmed' AND b.block_start_ms<NEW.block_end_ms AND b.block_end_ms>NEW.block_start_ms)
    BEGIN SELECT RAISE(ABORT,'appointment_overlap'); END;
   CREATE TABLE IF NOT EXISTS appointment_rate_windows (
    tenant_id TEXT NOT NULL, minute INTEGER NOT NULL, attempts INTEGER NOT NULL, PRIMARY KEY(tenant_id,minute));`);
 }
 private tx<T>(fn:()=>T):T {
  if(this.depth)return fn();this.db.exec('BEGIN IMMEDIATE');this.depth++;
  try{const result=fn();this.db.exec('COMMIT');return result;}
  catch(e){this.db.exec('ROLLBACK');if(e instanceof Error&&/appointment_overlap/.test(e.message))bad('slot_taken','That time is no longer available.');throw e;}
  finally{this.depth--;}
 }
 private read(table:'appointment_resources'|'appointment_services',column:'resource_id'|'service_id',id:string):Row|undefined{return this.db.prepare(`SELECT * FROM ${table} WHERE tenant_id=? AND ${column}=?`).get(this.tenant,id) as Row|undefined;}
 private settingsRow():Row|undefined{return this.db.prepare('SELECT * FROM appointment_settings WHERE tenant_id=?').get(this.tenant) as Row|undefined;}
 private booking(id:string):Row|undefined{return this.db.prepare('SELECT * FROM appointment_bookings WHERE tenant_id=? AND id=?').get(this.tenant,id) as Row|undefined;}
 private save(kind:'settings'|'resource'|'service',id:string,definition:unknown,expectedRevision:number,by:string,now:string){
  if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0)bad('invalid_request','The revision is invalid.');
  const who=actor(by);stamp(now);
  return this.tx(()=>{
   const [table,column]=kind==='resource'?['appointment_resources','resource_id'] as const:['appointment_services','service_id'] as const;
   const old=kind==='settings'?this.settingsRow():this.read(table,column,id);
   if((old?Number(old.revision):0)!==expectedRevision)bad('stale_revision','This changed; reload it before saving.');
   const json=JSON.stringify(definition);
   if(kind==='settings'){
    if(old)this.db.prepare('UPDATE appointment_settings SET revision=revision+1,definition_json=?,updated_at=?,updated_by=? WHERE tenant_id=?').run(json,now,who,this.tenant);
    else this.db.prepare('INSERT INTO appointment_settings(tenant_id,revision,definition_json,updated_at,updated_by) VALUES(?,1,?,?,?)').run(this.tenant,json,now,who);
   }else if(old)this.db.prepare(`UPDATE ${table} SET revision=revision+1,definition_json=?,updated_at=?,updated_by=? WHERE tenant_id=? AND ${column}=?`).run(json,now,who,this.tenant,id);
   else this.db.prepare(`INSERT INTO ${table}(tenant_id,${column},revision,definition_json,updated_at,updated_by) VALUES(?,?,1,?,?,?)`).run(this.tenant,id,json,now,who);
   return {id,revision:expectedRevision+1};
  });
 }
 saveSettings(input:AppointmentSettingsInput,expectedRevision:number,by:string,now:string){return this.save('settings','settings',settingsDefinition(input),expectedRevision,by,now);}
 saveResource(id:string,input:AppointmentResourceInput,expectedRevision:number,by:string,now:string){if(!key(id))bad('invalid_resource','The resource ID is invalid.');return this.save('resource',id,resourceDefinition(input),expectedRevision,by,now);}
 saveService(id:string,input:AppointmentServiceInput,expectedRevision:number,by:string,now:string){
  if(!key(id))bad('invalid_service','The service ID is invalid.');
  const definition=serviceDefinition(input);
  if(definition.resourceIds.some(r=>!this.read('appointment_resources','resource_id',r)))bad('invalid_service','Every service resource must exist first.');
  return this.save('service',id,definition,expectedRevision,by,now);
 }
 getSettings(){const r=this.settingsRow();return r?{revision:Number(r.revision),...JSON.parse(String(r.definition_json)) as AppointmentSettingsInput}:null;}
 getResource(id:string){const r=this.read('appointment_resources','resource_id',id);return r?{id,revision:Number(r.revision),...JSON.parse(String(r.definition_json)) as AppointmentResourceInput}:null;}
 getService(id:string,includeDraft=false){
  const r=this.read('appointment_services','service_id',id);if(!r)return null;
  const definition=JSON.parse(String(r.definition_json)) as AppointmentServiceInput;
  return !includeDraft&&!definition.published?null:{id,revision:Number(r.revision),...definition};
 }
 /** The public catalogue exposes only titles, durations and resource names. */
 publicCatalogue(){
  const settings=this.getSettings();if(!settings?.published)return null;
  const services=(this.db.prepare('SELECT service_id FROM appointment_services WHERE tenant_id=? ORDER BY service_id LIMIT 200').all(this.tenant) as Row[]).map(r=>this.getService(String(r.service_id))).filter(Boolean) as NonNullable<ReturnType<SqliteAppointments['getService']>>[];
  return {timeZone:settings.timeZone,notice:settings.notice,horizonDays:settings.horizonDays,services:services.map(s=>({id:s.id,title:s.title,durationMin:s.durationMin,resources:s.resourceIds.map(r=>this.getResource(r)).filter(r=>r?.active).map(r=>({id:r!.id,name:r!.name}))}))};
 }
 listConfiguration(){
  const map=(table:string,column:string)=>(this.db.prepare(`SELECT ${column} id,revision,definition_json FROM ${table} WHERE tenant_id=? ORDER BY ${column} LIMIT 200`).all(this.tenant) as Row[]).map(r=>({id:String(r.id),revision:Number(r.revision),...JSON.parse(String(r.definition_json))}));
  return {settings:this.getSettings(),resources:map('appointment_resources','resource_id'),services:map('appointment_services','service_id')};
 }
 private bookable(serviceId:string,resourceId:string,includeDraft=false){
  const settings=this.getSettings();if(!settings||(!includeDraft&&!settings.published))bad('booking_unavailable','Booking is unavailable.');
  const service=this.getService(serviceId,includeDraft);if(!service||!service.resourceIds.includes(resourceId))bad('booking_unavailable','That service is unavailable.');
  const resource=this.getResource(resourceId);if(!resource?.active)bad('booking_unavailable','That resource is unavailable.');
  return {settings:settings!,service:service!,resource:resource!};
 }
 /** Candidate starts for one local date, before removing booked times. */
 private candidates(settings:AppointmentSettingsInput,service:AppointmentServiceInput,resource:AppointmentResourceInput,date:string):number[] {
  if(resource.closedDates.includes(date))return [];
  const weekday=days[new Date(date+'T12:00:00Z').getUTCDay()],out:number[]=[];
  for(const [from,to] of resource.weekly[weekday]??[]){
   const open=zonedInstant(settings.timeZone,date,from),close=zonedInstant(settings.timeZone,date,to);
   for(let start=open;start+service.durationMin*MIN<=close;start+=settings.slotStepMin*MIN)out.push(start);
  }
  return out;
 }
 private taken(resourceId:string,blockStart:number,blockEnd:number,except=''):boolean {
  return !!this.db.prepare("SELECT 1 FROM appointment_bookings WHERE tenant_id=? AND resource_id=? AND state='confirmed' AND id<>? AND block_start_ms<? AND block_end_ms>? LIMIT 1").get(this.tenant,resourceId,except,blockEnd,blockStart);
 }
 private window(settings:AppointmentSettingsInput,service:AppointmentServiceInput,start:number){
  return {start,end:start+service.durationMin*MIN,blockStart:start-service.bufferBeforeMin*MIN,blockEnd:start+(service.durationMin+service.bufferAfterMin)*MIN};
 }
 /** Free slots for up to 14 local days, honouring notice period and horizon. Whole days are returned until about `limit` slots, so a public request stays bounded; callers page with a later start date. */
 slots(serviceId:string,fromDate:string,dayCount:number,now:string,resourceId?:string,limit=2000){
  if(!key(serviceId)||!validDate(fromDate)||!whole(dayCount,1,14)||(resourceId!==undefined&&!key(resourceId))||!whole(limit,1,20_000))bad('invalid_request','Choose a service, start date and 1–14 days.');
  const at=stamp(now),service=this.getService(serviceId);if(!service)bad('booking_unavailable','That service is unavailable.');
  // One read per resource for the whole range (local days can start up to 14 h either side of UTC, buffers add at most 2 h).
  const base=Date.parse(fromDate+'T00:00:00Z'),rangeStart=base-DAY,rangeEnd=base+(dayCount+1)*DAY,resources=[];
  for(const rid of service!.resourceIds.filter(r=>resourceId===undefined||r===resourceId)){
   let ctx;try{ctx=this.bookable(serviceId,rid);}catch{continue;}
   const busy=(this.db.prepare("SELECT block_start_ms s,block_end_ms e FROM appointment_bookings WHERE tenant_id=? AND resource_id=? AND state='confirmed' AND block_end_ms>? AND block_start_ms<?").all(this.tenant,rid,rangeStart,rangeEnd) as Row[]).map(r=>[Number(r.s),Number(r.e)] as const);
   resources.push({rid,ctx,busy,earliest:at+ctx.settings.minNoticeMin*MIN,latest:at+ctx.settings.horizonDays*DAY});
  }
  const out:{resourceId:string;start:string;end:string;local:{date:string;time:string;offsetMin:number}}[]=[];
  for(let i=0;i<dayCount&&out.length<limit;i++){
   const date=new Date(base+i*DAY).toISOString().slice(0,10);
   for(const {rid,ctx,busy,earliest,latest} of resources)for(const start of this.candidates(ctx.settings,ctx.service,ctx.resource,date)){
    const w=this.window(ctx.settings,ctx.service,start);
    if(start<earliest||start>latest||busy.some(([s,e])=>s<w.blockEnd&&e>w.blockStart))continue;
    out.push({resourceId:rid,start:new Date(start).toISOString(),end:new Date(w.end).toISOString(),local:localParts(ctx.settings.timeZone,start)});
   }
  }
  return out.sort((a,b)=>a.start<b.start?-1:a.start>b.start?1:a.resourceId<b.resourceId?-1:1);
 }
 private checkStart(ctx:ReturnType<SqliteAppointments['bookable']>,start:number,at:number,staff:boolean){
  if(!staff&&(start<at+ctx.settings.minNoticeMin*MIN||start>at+ctx.settings.horizonDays*DAY))bad('outside_window','That time is outside the booking window.');
  const date=localParts(ctx.settings.timeZone,start).date;
  if(!this.candidates(ctx.settings,ctx.service,ctx.resource,date).includes(start))bad('not_a_slot','That time is not an available slot.');
 }
 /** Public booking. The caller-generated token is the customer's manage key; only its hash is stored. */
 book(input:{serviceId:string;resourceId:string;start:string;requestKey:string;customer:unknown},now:string){
  if(!input||typeof input!=='object'||!key(input.serviceId)||!key(input.resourceId)||typeof input.start!=='string'||typeof input.requestKey!=='string'||!/^[A-Za-z0-9_-]{22,128}$/.test(input.requestKey))bad('invalid_request','A service, resource, start and booking token are required.');
  const at=stamp(now),start=stamp(input.start),customer=customerDefinition(input.customer);
  const tokenHash=sha('appointment-token-v1:'+input.requestKey),requestHash=sha(JSON.stringify([input.serviceId,input.resourceId,start,customer]));
  return this.tx(()=>{
   const old=this.db.prepare('SELECT id,request_hash,state FROM appointment_bookings WHERE tenant_id=? AND request_key=?').get(this.tenant,tokenHash) as Row|undefined;
   if(old){if(old.request_hash===null)bad('erased_request','This booking was erased; start a new booking.');if(old.request_hash!==requestHash)bad('request_conflict','This booking token was used for a different booking.');return {id:String(old.id),created:false,state:String(old.state) as AppointmentState};}
   const ctx=this.bookable(input.serviceId,input.resourceId);this.checkStart(ctx,start,at,false);
   const w=this.window(ctx.settings,ctx.service,start);if(this.taken(input.resourceId,w.blockStart,w.blockEnd))bad('slot_taken','That time is no longer available.');
   const id=randomUUID(),iso=new Date(at).toISOString(),snapshot={title:ctx.service.title,durationMin:ctx.service.durationMin,bufferBeforeMin:ctx.service.bufferBeforeMin,bufferAfterMin:ctx.service.bufferAfterMin,resourceName:ctx.resource.name,timeZone:ctx.settings.timeZone};
   this.db.prepare("INSERT INTO appointment_bookings(id,tenant_id,service_id,resource_id,start_ms,end_ms,block_start_ms,block_end_ms,state,request_key,request_hash,service_snapshot,customer_json,notice_snapshot,revision,created_at,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,'confirmed',?,?,?,?,?,1,?,?,'public')").run(id,this.tenant,input.serviceId,input.resourceId,w.start,w.end,w.blockStart,w.blockEnd,tokenHash,requestHash,JSON.stringify(snapshot),JSON.stringify(customer),ctx.settings.notice,iso,iso);
   return {id,created:true,state:'confirmed' as AppointmentState};
  });
 }
 private present(r:Row,includeCustomer=true){
  const snapshot=JSON.parse(String(r.service_snapshot)) as Record<string,unknown>,zone=String(snapshot.timeZone);
  return {id:String(r.id),serviceId:String(r.service_id),resourceId:String(r.resource_id),start:new Date(Number(r.start_ms)).toISOString(),end:new Date(Number(r.end_ms)).toISOString(),local:localParts(zone,Number(r.start_ms)),service:snapshot,state:String(r.state) as AppointmentState,revision:Number(r.revision),...(includeCustomer&&r.customer_json?{customer:JSON.parse(String(r.customer_json)) as AppointmentCustomer}:{}),createdAt:String(r.created_at),updatedAt:String(r.updated_at)};
 }
 /** Customer self-service view by token; only that booking is revealed. */
 findByToken(requestKey:string){
  if(typeof requestKey!=='string'||!/^[A-Za-z0-9_-]{22,128}$/.test(requestKey))bad('invalid_request','A valid booking token is required.');
  const r=this.db.prepare("SELECT * FROM appointment_bookings WHERE tenant_id=? AND request_key=? AND state<>'erased'").get(this.tenant,sha('appointment-token-v1:'+requestKey)) as Row|undefined;
  return r?this.present(r):null;
 }
 cancelByToken(requestKey:string,now:string){
  const found=this.findByToken(requestKey);if(!found)bad('not_found','Booking not found.');
  return this.cancel(found!.id,found!.revision,'customer',now,true);
 }
 getBooking(id:string){const r=this.booking(id);return !r||r.state==='erased'?null:this.present(r);}
 /** Staff calendar for up to 62 days; erased bookings are omitted. */
 list(from:string,to:string,resourceId?:string){
  const a=stamp(from),b=stamp(to);if(b<=a||b-a>62*DAY||(resourceId!==undefined&&!key(resourceId)))bad('invalid_request','Choose a range of up to 62 days.');
  const rows=(resourceId?this.db.prepare("SELECT * FROM appointment_bookings WHERE tenant_id=? AND state<>'erased' AND resource_id=? AND start_ms>=? AND start_ms<? ORDER BY start_ms,id LIMIT 1000").all(this.tenant,resourceId,a,b):this.db.prepare("SELECT * FROM appointment_bookings WHERE tenant_id=? AND state<>'erased' AND start_ms>=? AND start_ms<? ORDER BY start_ms,id LIMIT 1000").all(this.tenant,a,b)) as Row[];
  return rows.map(r=>this.present(r));
 }
 cancel(id:string,expectedRevision:number,by:string,now:string,customer=false){
  if(!Number.isSafeInteger(expectedRevision)||expectedRevision<1)bad('invalid_request','A valid revision is required.');
  const who=customer?'customer':actor(by),at=new Date(stamp(now)).toISOString();
  return this.tx(()=>{
   const r=this.booking(id);if(!r||r.state==='erased')bad('not_found','Booking not found.');
   if(Number(r!.revision)!==expectedRevision)bad('stale_revision','The booking changed; reload it before saving.');
   if(r!.state==='cancelled')return {revision:expectedRevision,changed:false};
   this.db.prepare("UPDATE appointment_bookings SET state='cancelled',revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?").run(at,who,this.tenant,id);
   return {revision:expectedRevision+1,changed:true};
  });
 }
 /** Staff move to another configured slot (draft services allowed); the old time is released in the same transaction. */
 reschedule(id:string,resourceId:string,start:string,expectedRevision:number,by:string,now:string){
  if(!key(resourceId)||!Number.isSafeInteger(expectedRevision)||expectedRevision<1)bad('invalid_request','A resource, start and revision are required.');
  const who=actor(by),at=stamp(now),begin=stamp(start);
  return this.tx(()=>{
   const r=this.booking(id);if(!r||r.state==='erased')bad('not_found','Booking not found.');
   if(Number(r!.revision)!==expectedRevision)bad('stale_revision','The booking changed; reload it before saving.');
   if(r!.state!=='confirmed')bad('not_confirmed','Only a confirmed booking can be moved.');
   const ctx=this.bookable(String(r!.service_id),resourceId,true);this.checkStart(ctx,begin,at,true);
   const w=this.window(ctx.settings,ctx.service,begin);if(this.taken(resourceId,w.blockStart,w.blockEnd,id))bad('slot_taken','That time is no longer available.');
   const snapshot={...JSON.parse(String(r!.service_snapshot)),resourceName:ctx.resource.name};
   this.db.prepare('UPDATE appointment_bookings SET resource_id=?,start_ms=?,end_ms=?,block_start_ms=?,block_end_ms=?,service_snapshot=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?').run(resourceId,w.start,w.end,w.blockStart,w.blockEnd,JSON.stringify(snapshot),new Date(at).toISOString(),who,this.tenant,id);
   return {revision:expectedRevision+1,start:new Date(w.start).toISOString()};
  });
 }
 /** Access request: bookings whose customer email matches, within this business only. */
 exportFor(email:string){
  if(!bounded(email,254))bad('invalid_request','An email address is required.');
  const target=email.trim().toLowerCase();
  return (this.db.prepare("SELECT * FROM appointment_bookings WHERE tenant_id=? AND customer_json IS NOT NULL ORDER BY start_ms,id").all(this.tenant) as Row[]).filter(r=>String((JSON.parse(String(r.customer_json)) as AppointmentCustomer).email).toLowerCase()===target).map(r=>this.present(r));
 }
 /** Erasure removes customer details and the replay hash, and releases the time. */
 erase(id:string,by:string,now:string){
  const who=actor(by),at=new Date(stamp(now)).toISOString();
  return this.tx(()=>{
   const r=this.booking(id);if(!r)bad('not_found','Booking not found.');
   if(r!.state==='erased')return {erased:false};
   this.db.prepare("UPDATE appointment_bookings SET customer_json=NULL,request_hash=NULL,state='erased',revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?").run(at,who,this.tenant,id);
   return {erased:true};
  });
 }
 /** Durable business-wide cap. It does not trust client-supplied IP headers. */
 consumePublicLimit(now:string,maximum=30){
  const millis=stamp(now);
  if(!whole(maximum,1,10_000))bad('invalid_limit','The request limit is invalid.');
  const minute=Math.floor(millis/MIN);
  return this.tx(()=>{
   this.db.prepare('DELETE FROM appointment_rate_windows WHERE tenant_id=? AND minute<?').run(this.tenant,minute-2);
   const result=this.db.prepare('INSERT INTO appointment_rate_windows(tenant_id,minute,attempts) VALUES(?,?,1) ON CONFLICT(tenant_id,minute) DO UPDATE SET attempts=attempts+1 WHERE attempts<?').run(this.tenant,minute,maximum);
   return {limited:Number(result.changes)===0,retryAfterSec:Math.max(1,Math.ceil(((minute+1)*MIN-millis)/1000))};
  });
 }
}
