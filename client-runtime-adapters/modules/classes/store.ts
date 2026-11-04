/** Classes: class types, dated sessions in the business time zone, capacity, a waitlist that promotes exactly one person per freed place, attendance.
 * Paid membership is optional: members-only sessions consult the memberships read-only view when installed. */
import type {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {ScopedStore,ModuleError,bad,text,optionalText,whole,id as validId,iso,actor,isDate,isEmail,stamp,plain,onlyKeys,oneOf,newId,sha,requestKey,type Row} from '../../kernel/node/kernel.ts';
import {zonedInstant,localParts,validZone,addDays,weekdayOf,clockMinutes} from '../../kernel/node/time.ts';

type ClassType={title:string;durationMin:number;capacity:number;instructor?:string;membersOnly:boolean;notice:string};
const linkHash=(k:string)=>sha('class-booking-v1:'+k);
export class ClassesStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS class_settings (tenant_id TEXT PRIMARY KEY, zone TEXT NOT NULL, published INTEGER NOT NULL, updated_at TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS class_types (tenant_id TEXT NOT NULL, id TEXT NOT NULL, type_json TEXT NOT NULL, revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS class_sessions (tenant_id TEXT NOT NULL, id TEXT NOT NULL, type_id TEXT NOT NULL, start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL, capacity INTEGER NOT NULL CHECK(capacity>=0),
    instructor TEXT, state TEXT NOT NULL CHECK(state IN ('scheduled','cancelled')), revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,type_id,start_ms));
   CREATE INDEX IF NOT EXISTS class_sessions_time ON class_sessions(tenant_id,start_ms);
   CREATE TABLE IF NOT EXISTS class_enrolments (tenant_id TEXT NOT NULL, id TEXT NOT NULL, session_id TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('booked','waitlisted','cancelled','attended','no_show')),
    position INTEGER, name TEXT, email TEXT, link_hash TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,link_hash));
   CREATE INDEX IF NOT EXISTS class_enrolments_session ON class_enrolments(tenant_id,session_id,state,position);
   CREATE UNIQUE INDEX IF NOT EXISTS class_enrolments_once ON class_enrolments(tenant_id,session_id,email) WHERE state IN ('booked','waitlisted') AND email IS NOT NULL;
   CREATE TRIGGER IF NOT EXISTS class_capacity_insert BEFORE INSERT ON class_enrolments WHEN NEW.state='booked' AND (SELECT count(*) FROM class_enrolments e WHERE e.tenant_id=NEW.tenant_id AND e.session_id=NEW.session_id AND e.state IN ('booked','attended','no_show'))>=(SELECT capacity FROM class_sessions s WHERE s.tenant_id=NEW.tenant_id AND s.id=NEW.session_id)
    BEGIN SELECT RAISE(ABORT,'class_full'); END;
   CREATE TRIGGER IF NOT EXISTS class_capacity_update BEFORE UPDATE OF state ON class_enrolments WHEN NEW.state='booked' AND OLD.state<>'booked' AND (SELECT count(*) FROM class_enrolments e WHERE e.tenant_id=NEW.tenant_id AND e.session_id=NEW.session_id AND e.state IN ('booked','attended','no_show'))>=(SELECT capacity FROM class_sessions s WHERE s.tenant_id=NEW.tenant_id AND s.id=NEW.session_id)
    BEGIN SELECT RAISE(ABORT,'class_full'); END;`);
 }
 protected translate(e:unknown){if(e instanceof Error&&/class_full/.test(e.message))return new ModuleError('taken','The class is full.');return super.translate(e);}
 saveSettings(zone:string,published:boolean,now:string){const z=validZone(zone);if(typeof published!=='boolean')bad('invalid_settings','Published must be true or false.');this.run('INSERT INTO class_settings(tenant_id,zone,published,updated_at) VALUES(?,?,?,?) ON CONFLICT(tenant_id) DO UPDATE SET zone=excluded.zone,published=excluded.published,updated_at=excluded.updated_at',this.tenant,z,published?1:0,iso(now));return {zone:z,published};}
 private settings(){const r=this.get('SELECT zone,published FROM class_settings WHERE tenant_id=?',this.tenant);if(!r)bad('unavailable','Classes are not configured.');return {zone:String(r!.zone),published:!!Number(r!.published)};}
 saveType(typeId:string,input:unknown,expectedRevision:number){
  validId(typeId);const t=onlyKeys(plain(input,'invalid_class'),['title','durationMin','capacity','instructor','membersOnly','notice'],'invalid_class');
  if(typeof t.membersOnly!=='boolean')bad('invalid_class','Members-only must be true or false.');
  const type:ClassType={title:text(t.title,120,'invalid_class','Title'),durationMin:whole(t.durationMin,5,600,'invalid_class','Duration'),capacity:whole(t.capacity,1,1000,'invalid_class','Capacity'),instructor:optionalText(t.instructor,120,'invalid_class'),membersOnly:t.membersOnly as boolean,notice:text(t.notice,2000,'invalid_class','A privacy notice')};
  return this.tx(()=>{const old=this.get('SELECT revision FROM class_types WHERE tenant_id=? AND id=?',this.tenant,typeId);if((old?Number(old.revision):0)!==expectedRevision)bad('stale_revision','The class type changed; reload it.');
   if(old)this.run('UPDATE class_types SET type_json=?,revision=revision+1 WHERE tenant_id=? AND id=?',JSON.stringify(type),this.tenant,typeId);else this.run('INSERT INTO class_types(tenant_id,id,type_json,revision) VALUES(?,?,?,1)',this.tenant,typeId,JSON.stringify(type));return {id:typeId,revision:expectedRevision+1};});
 }
 private type(typeId:string):ClassType{const r=this.get('SELECT type_json FROM class_types WHERE tenant_id=? AND id=?',this.tenant,typeId);if(!r)bad('not_found','Class type not found.');return JSON.parse(String(r!.type_json));}
 /** Create weekly sessions for a date range; existing sessions at the same time are kept, not duplicated. */
 schedule(input:{typeId:string;weekdays:string[];time:string;from:string;to:string;capacity?:number;instructor?:string},now:string){
  iso(now);const s=this.settings(),t=this.type(validId(input?.typeId));
  if(!Array.isArray(input.weekdays)||!input.weekdays.length||input.weekdays.some(d=>!['mon','tue','wed','thu','fri','sat','sun'].includes(d)))bad('invalid_schedule','Choose weekdays.');
  if(clockMinutes(input.time)<0||!isDate(input.from)||!isDate(input.to)||input.to<input.from||(Date.parse(input.to)-Date.parse(input.from))>366*86400000)bad('invalid_schedule','Choose a time and a date range of up to a year.');
  const capacity=input.capacity===undefined?t.capacity:whole(input.capacity,1,1000,'invalid_schedule','Capacity'),instructor=optionalText(input.instructor,120)??t.instructor??null;
  return this.tx(()=>{let created=0;
   for(let d=input.from;d<=input.to;d=addDays(d,1)){if(!input.weekdays.includes(weekdayOf(d)))continue;const start=zonedInstant(s.zone,d,input.time);
    created+=Number(this.run("INSERT INTO class_sessions(tenant_id,id,type_id,start_ms,end_ms,capacity,instructor,state,revision) VALUES(?,?,?,?,?,?,?,'scheduled',1) ON CONFLICT DO NOTHING",this.tenant,newId(),input.typeId,start,start+t.durationMin*60000,capacity,instructor).changes);}
   return {created};});
 }
 private session(id:string){const r=this.get('SELECT * FROM class_sessions WHERE tenant_id=? AND id=?',this.tenant,id);if(!r)bad('not_found','Session not found.');return r!;}
 private counts(id:string){const r=this.get<{b:number;w:number}>("SELECT sum(state IN ('booked','attended','no_show')) b,sum(state='waitlisted') w FROM class_enrolments WHERE tenant_id=? AND session_id=?",this.tenant,id)!;return {booked:Number(r.b??0),waitlisted:Number(r.w??0)};}
 timetable(from:string,days:number,now:string){
  const s=this.settings(),n=whole(days,1,62,'invalid_request','Days');if(!isDate(from))bad('invalid_request','Choose a start date.');
  const a=zonedInstant(s.zone,from,'00:00'),b=zonedInstant(s.zone,addDays(from,n),'00:00'),at=stamp(now);
  return this.all('SELECT * FROM class_sessions WHERE tenant_id=? AND start_ms>=? AND start_ms<? ORDER BY start_ms',this.tenant,a,b).map(r=>{const t=this.type(String(r.type_id)),c=this.counts(String(r.id));
   return {id:String(r.id),typeId:String(r.type_id),title:t.title,instructor:r.instructor?String(r.instructor):null,start:new Date(Number(r.start_ms)).toISOString(),local:localParts(s.zone,Number(r.start_ms)),capacity:Number(r.capacity),booked:c.booked,waitlisted:c.waitlisted,placesLeft:Math.max(0,Number(r.capacity)-c.booked),state:String(r.state),membersOnly:t.membersOnly,past:Number(r.start_ms)<=at,revision:Number(r.revision)};});
 }
 private memberValid(email:string,date:string){
  if(!this.get("SELECT 1 FROM sqlite_master WHERE type='view' AND name='growth_member_entitlements_v1'"))return null;
  return !!this.get("SELECT 1 FROM growth_member_entitlements_v1 WHERE tenant_id=? AND email=? AND state='active' AND starts_on<=? AND ends_on>=? AND (visits_left IS NULL OR visits_left>0)",this.tenant,email,date,date);
 }
 /** Book a place, or join the waitlist when full. The caller's key is the private manage link; only its hash is stored. */
 /** verifiedBy: the staff member who checked the person's identity. A members-only session is never booked on a typed email alone:
  * until member sign-in is connected, public booking of such a session is refused and staff book it after checking identity. */
 book(input:{sessionId:string;name:string;email:string;key:string},now:string,verifiedBy?:string){
  const v=onlyKeys(plain(input,'invalid_booking'),['sessionId','name','email','key'],'invalid_booking'),key=requestKey(v.key),name=text(v.name,120,'invalid_booking','Name'),email=text(v.email,254,'invalid_booking','Email').toLowerCase();
  if(!isEmail(email))bad('invalid_booking','The email is invalid.');const at=iso(now);
  return this.tx(()=>{
   const prior=this.get('SELECT id,state,position FROM class_enrolments WHERE tenant_id=? AND link_hash=?',this.tenant,linkHash(key));if(prior)return {id:String(prior.id),state:String(prior.state),position:prior.position===null?null:Number(prior.position),replayed:true};
   const s=this.settings();if(!s.published)bad('unavailable','Bookings are not open.');
   const r=this.session(String(v.sessionId));if(r.state!=='scheduled'||Number(r.start_ms)<=stamp(now))bad('unavailable','This session cannot be booked.');
   const t=this.type(String(r.type_id));
   if(t.membersOnly&&!verifiedBy)bad('unavailable','Members-only classes are booked by the team after checking your membership, until member sign-in is available.');
   if(t.membersOnly){const ok=this.memberValid(email,localParts(s.zone,Number(r.start_ms)).date);if(ok===false)bad('not_entitled','This class is for members with a valid membership on that day.');if(ok===null)bad('unavailable','Members-only classes need the memberships module.');}
   if(this.get("SELECT 1 FROM class_enrolments WHERE tenant_id=? AND session_id=? AND email=? AND state IN ('booked','waitlisted')",this.tenant,String(r.id),email))bad('conflict','You already have a place or waitlist spot for this session.');
   const c=this.counts(String(r.id)),full=c.booked>=Number(r.capacity),id=newId();
   const position=full?Number(this.get<{n:number}>("SELECT coalesce(max(position),0)+1 n FROM class_enrolments WHERE tenant_id=? AND session_id=? AND state='waitlisted'",this.tenant,String(r.id))!.n):null;
   this.run('INSERT INTO class_enrolments(tenant_id,id,session_id,state,position,name,email,link_hash,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',this.tenant,id,String(r.id),full?'waitlisted':'booked',position,name,email,linkHash(key),at,at);
   return {id,state:full?'waitlisted':'booked',position};
  });
 }
 /** Promote the first waitlisted person into each free place, in one transaction with the change that freed it. */
 private promote(sessionId:string,at:string){
  const r=this.session(sessionId);let promoted:string[]=[];
  for(;;){const c=this.counts(sessionId);if(c.booked>=Number(r.capacity))break;const next=this.get("SELECT id FROM class_enrolments WHERE tenant_id=? AND session_id=? AND state='waitlisted' ORDER BY position LIMIT 1",this.tenant,sessionId);if(!next)break;
   this.run("UPDATE class_enrolments SET state='booked',position=NULL,updated_at=? WHERE tenant_id=? AND id=?",at,this.tenant,String(next.id));promoted.push(String(next.id));}
  return promoted;
 }
 private cancelEnrolment(e:Row,at:string){
  if(!['booked','waitlisted'].includes(String(e.state)))return {state:String(e.state),changed:false,promoted:[] as string[]};
  this.run("UPDATE class_enrolments SET state='cancelled',position=NULL,updated_at=? WHERE tenant_id=? AND id=?",at,this.tenant,String(e.id));
  return {state:'cancelled',changed:true,promoted:e.state==='booked'?this.promote(String(e.session_id),at):[]};
 }
 cancelByKey(key:string,now:string){const at=iso(now);return this.tx(()=>{const e=this.get('SELECT * FROM class_enrolments WHERE tenant_id=? AND link_hash=?',this.tenant,linkHash(requestKey(key)));if(!e)bad('not_found','Booking not found.');
  if(Number(this.session(String(e!.session_id)).start_ms)<=stamp(now))bad('invalid_state','The session has started; ask the team.');return this.cancelEnrolment(e!,at);});}
 view(key:string){const e=this.get('SELECT e.*,s.start_ms,s.type_id FROM class_enrolments e JOIN class_sessions s ON s.tenant_id=e.tenant_id AND s.id=e.session_id WHERE e.tenant_id=? AND e.link_hash=?',this.tenant,linkHash(requestKey(key)));if(!e)bad('not_found','Booking not found.');
  const s=this.settings();return {state:String(e!.state),position:e!.position===null?null:Number(e!.position),title:this.type(String(e!.type_id)).title,local:localParts(s.zone,Number(e!.start_ms))};}
 staffCancel(enrolmentId:string,by:string,now:string){actor(by);const at=iso(now);return this.tx(()=>{const e=this.get('SELECT * FROM class_enrolments WHERE tenant_id=? AND id=?',this.tenant,enrolmentId);if(!e)bad('not_found','Booking not found.');return this.cancelEnrolment(e!,at);});}
 mark(enrolmentId:string,state:'attended'|'no_show',by:string,now:string){
  actor(by);const at=iso(now);oneOf(state,['attended','no_show'] as const);
  return this.tx(()=>{const e=this.get('SELECT * FROM class_enrolments WHERE tenant_id=? AND id=?',this.tenant,enrolmentId);if(!e)bad('not_found','Booking not found.');
   if(!['booked','attended','no_show'].includes(String(e!.state)))bad('invalid_state','Only booked places can be marked.');this.run('UPDATE class_enrolments SET state=?,updated_at=? WHERE tenant_id=? AND id=?',state,at,this.tenant,enrolmentId);return {state};});
 }
 /** Changing capacity never removes booked people; raising it promotes from the waitlist. */
 setCapacity(sessionId:string,capacity:number,expectedRevision:number,now:string){
  const n=whole(capacity,0,1000,'invalid_request','Capacity'),at=iso(now);
  return this.tx(()=>{const r=this.session(sessionId);if(Number(r.revision)!==expectedRevision)bad('stale_revision','The session changed; reload it.');
   if(n<this.counts(sessionId).booked)bad('invalid_state','Capacity cannot go below the number already booked.');
   this.run('UPDATE class_sessions SET capacity=?,revision=revision+1 WHERE tenant_id=? AND id=?',n,this.tenant,sessionId);return {revision:expectedRevision+1,promoted:this.promote(sessionId,at)};});
 }
 cancelSession(sessionId:string,expectedRevision:number,now:string){
  const at=iso(now);return this.tx(()=>{const r=this.session(sessionId);if(Number(r.revision)!==expectedRevision)bad('stale_revision','The session changed; reload it.');
   this.run("UPDATE class_sessions SET state='cancelled',revision=revision+1 WHERE tenant_id=? AND id=?",this.tenant,sessionId);
   const affected=this.all("SELECT name,email FROM class_enrolments WHERE tenant_id=? AND session_id=? AND state IN ('booked','waitlisted')",this.tenant,sessionId);
   this.run("UPDATE class_enrolments SET state='cancelled',position=NULL,updated_at=? WHERE tenant_id=? AND session_id=? AND state IN ('booked','waitlisted')",at,this.tenant,sessionId);
   return {cancelled:affected.length,toInform:affected.map(a=>({name:String(a.name),email:String(a.email)}))};});
 }
 roster(sessionId:string){this.session(sessionId);return this.all("SELECT id,state,position,name,email FROM class_enrolments WHERE tenant_id=? AND session_id=? ORDER BY CASE state WHEN 'booked' THEN 0 WHEN 'attended' THEN 0 WHEN 'no_show' THEN 0 WHEN 'waitlisted' THEN 1 ELSE 2 END,position,created_at",this.tenant,sessionId).map(r=>({id:String(r.id),state:String(r.state),position:r.position===null?null:Number(r.position),name:r.name?String(r.name):null,email:r.email?String(r.email):null}));}
 exportFor(email:string){const e=text(email,254).toLowerCase();return this.all('SELECT e.state,e.created_at,s.start_ms,s.type_id FROM class_enrolments e JOIN class_sessions s ON s.tenant_id=e.tenant_id AND s.id=e.session_id WHERE e.tenant_id=? AND e.email=? ORDER BY s.start_ms',this.tenant,e).map(r=>({state:String(r.state),start:new Date(Number(r.start_ms)).toISOString(),class:this.type(String(r.type_id)).title}));}
 eraseFor(email:string,now:string){iso(now);const e=text(email,254).toLowerCase();return this.tx(()=>{
  for(const r of this.all("SELECT * FROM class_enrolments WHERE tenant_id=? AND email=? AND state IN ('booked','waitlisted')",this.tenant,e))this.cancelEnrolment(r,iso(now));
  return {erased:Number(this.run("UPDATE class_enrolments SET name='[erased]',email=NULL WHERE tenant_id=? AND email=?",this.tenant,e).changes)};});}
 static newKey(){return randomBytes(18).toString('base64url');}
}
