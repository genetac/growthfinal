/** Staff planning: staff list, shifts in the business time zone, time records, owner approval and an approved-hours export.
 * One person cannot hold overlapping shifts or overlapping time records; the database enforces it. Payroll is optional and not included. */
import type {DatabaseSync} from 'node:sqlite';
import {ScopedStore,ModuleError,bad,text,optionalText,whole,id as validId,iso,actor,stamp,isDate,oneOf,newId,type Row} from '../../kernel/node/kernel.ts';
import {zonedInstant,localParts,validZone,addDays} from '../../kernel/node/time.ts';

export class StaffPlanningStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  const overlap=(table:string,startCol:string,endCol:string,live:string)=>`CREATE TRIGGER IF NOT EXISTS ${table}_no_overlap_insert BEFORE INSERT ON ${table} WHEN NEW.state IN (${live}) AND EXISTS (SELECT 1 FROM ${table} o WHERE o.tenant_id=NEW.tenant_id AND o.staff_id=NEW.staff_id AND o.state IN (${live}) AND o.${startCol}<coalesce(NEW.${endCol},9e15) AND coalesce(o.${endCol},9e15)>NEW.${startCol}) BEGIN SELECT RAISE(ABORT,'staff_overlap'); END;
   CREATE TRIGGER IF NOT EXISTS ${table}_no_overlap_update BEFORE UPDATE ON ${table} WHEN NEW.state IN (${live}) AND EXISTS (SELECT 1 FROM ${table} o WHERE o.id<>NEW.id AND o.tenant_id=NEW.tenant_id AND o.staff_id=NEW.staff_id AND o.state IN (${live}) AND o.${startCol}<coalesce(NEW.${endCol},9e15) AND coalesce(o.${endCol},9e15)>NEW.${startCol}) BEGIN SELECT RAISE(ABORT,'staff_overlap'); END;`;
  this.db.exec(`CREATE TABLE IF NOT EXISTS staff_settings (tenant_id TEXT PRIMARY KEY, zone TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS staff_people (tenant_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, active INTEGER NOT NULL, revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS staff_shifts (tenant_id TEXT NOT NULL, id TEXT NOT NULL, staff_id TEXT NOT NULL, start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL, role TEXT, location TEXT,
    state TEXT NOT NULL CHECK(state IN ('draft','published','cancelled')), revision INTEGER NOT NULL, CHECK(end_ms>start_ms AND end_ms-start_ms<=86400000), PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS staff_time (tenant_id TEXT NOT NULL, id TEXT NOT NULL, staff_id TEXT NOT NULL, start_ms INTEGER NOT NULL, end_ms INTEGER, break_min INTEGER NOT NULL DEFAULT 0, note TEXT,
    state TEXT NOT NULL CHECK(state IN ('open','submitted','approved','rejected')), decided_by TEXT, revision INTEGER NOT NULL, CHECK(end_ms IS NULL OR end_ms>start_ms), PRIMARY KEY(tenant_id,id));
   ${overlap('staff_shifts','start_ms','end_ms',"'draft','published'")}
   ${overlap('staff_time','start_ms','end_ms',"'open','submitted','approved'")}`);
 }
 protected translate(e:unknown){if(e instanceof Error&&/staff_overlap/.test(e.message))return new ModuleError('taken','This overlaps another shift or time record for the same person.');return super.translate(e);}
 setZone(zone:string){const z=validZone(zone);this.run('INSERT INTO staff_settings(tenant_id,zone) VALUES(?,?) ON CONFLICT(tenant_id) DO UPDATE SET zone=excluded.zone',this.tenant,z);return {zone:z};}
 private zone(){const r=this.get('SELECT zone FROM staff_settings WHERE tenant_id=?',this.tenant);if(!r)bad('unavailable','Set the business time zone first.');return String(r!.zone);}
 savePerson(personId:string,input:{name:string;role:string;active:boolean},expectedRevision:number){
  validId(personId);const name=text(input?.name,120,'invalid_staff','Name'),role=text(input.role,60,'invalid_staff','Role');if(typeof input.active!=='boolean')bad('invalid_staff','Active must be true or false.');
  return this.tx(()=>{const old=this.get('SELECT revision FROM staff_people WHERE tenant_id=? AND id=?',this.tenant,personId);if((old?Number(old.revision):0)!==expectedRevision)bad('stale_revision','This person changed; reload.');
   if(old)this.run('UPDATE staff_people SET name=?,role=?,active=?,revision=revision+1 WHERE tenant_id=? AND id=?',name,role,input.active?1:0,this.tenant,personId);else this.run('INSERT INTO staff_people(tenant_id,id,name,role,active,revision) VALUES(?,?,?,?,?,1)',this.tenant,personId,name,role,input.active?1:0);return {id:personId,revision:expectedRevision+1};});
 }
 private person(staffId:string){const r=this.get('SELECT * FROM staff_people WHERE tenant_id=? AND id=?',this.tenant,staffId);if(!r)bad('not_found','Staff member not found.');if(!Number(r!.active))bad('invalid_state','This staff member is inactive.');return r!;}
 /** A shift is entered in local time; the end may be after midnight. */
 addShift(input:{staffId:string;date:string;start:string;end:string;role?:string;location?:string},now:string){
  iso(now);const zone=this.zone();this.person(validId(input?.staffId));if(!isDate(input.date))bad('invalid_shift','Choose a date.');
  const a=zonedInstant(zone,input.date,input.start);let b=zonedInstant(zone,input.date,input.end);if(b<=a)b=zonedInstant(zone,addDays(input.date,1),input.end);
  const id=newId();return this.tx(()=>{this.run("INSERT INTO staff_shifts(tenant_id,id,staff_id,start_ms,end_ms,role,location,state,revision) VALUES(?,?,?,?,?,?,?,'draft',1)",this.tenant,id,input.staffId,a,b,optionalText(input.role,60)??null,optionalText(input.location,80)??null);return {id,start:new Date(a).toISOString(),end:new Date(b).toISOString(),hours:(b-a)/3600000};});
 }
 /** Publish all drafts in a date range so staff can see them. */
 publish(from:string,to:string){
  const zone=this.zone();if(!isDate(from)||!isDate(to)||to<from)bad('invalid_request','Choose a date range.');
  return this.tx(()=>({published:Number(this.run("UPDATE staff_shifts SET state='published',revision=revision+1 WHERE tenant_id=? AND state='draft' AND start_ms>=? AND start_ms<?",this.tenant,zonedInstant(zone,from,'00:00'),zonedInstant(zone,addDays(to,1),'00:00')).changes)}));
 }
 cancelShift(id:string,expectedRevision:number){return this.tx(()=>{const r=this.get('SELECT revision FROM staff_shifts WHERE tenant_id=? AND id=?',this.tenant,id);if(!r)bad('not_found','Shift not found.');if(Number(r!.revision)!==expectedRevision)bad('stale_revision','The shift changed; reload.');
  this.run("UPDATE staff_shifts SET state='cancelled',revision=revision+1 WHERE tenant_id=? AND id=?",this.tenant,id);return {revision:expectedRevision+1};});}
 rota(from:string,days:number,publishedOnly=false){
  const zone=this.zone(),n=whole(days,1,62,'invalid_request','Days');if(!isDate(from))bad('invalid_request','Choose a date.');
  return this.all(`SELECT s.*,p.name FROM staff_shifts s JOIN staff_people p ON p.tenant_id=s.tenant_id AND p.id=s.staff_id WHERE s.tenant_id=? AND s.state IN (${publishedOnly?"'published'":"'draft','published'"}) AND s.start_ms>=? AND s.start_ms<? ORDER BY s.start_ms`,this.tenant,zonedInstant(zone,from,'00:00'),zonedInstant(zone,addDays(from,n),'00:00'))
   .map(r=>({id:String(r.id),staffId:String(r.staff_id),name:String(r.name),date:localParts(zone,Number(r.start_ms)).date,start:localParts(zone,Number(r.start_ms)).time,end:localParts(zone,Number(r.end_ms)).time,hours:(Number(r.end_ms)-Number(r.start_ms))/3600000,role:r.role?String(r.role):null,location:r.location?String(r.location):null,state:String(r.state),revision:Number(r.revision)}));
 }
 clockIn(staffId:string,now:string,requestKeyValue:string){
  const at=stamp(now);this.person(validId(staffId));
  return this.command('staff:clock-in',requestKeyValue,{staffId},now,()=>{if(this.get("SELECT 1 FROM staff_time WHERE tenant_id=? AND staff_id=? AND state='open'",this.tenant,staffId))bad('conflict','Already clocked in.');const id=newId();
   this.run("INSERT INTO staff_time(tenant_id,id,staff_id,start_ms,state,revision) VALUES(?,?,?,?,'open',1)",this.tenant,id,staffId,at);return {id,start:new Date(at).toISOString()};});
 }
 clockOut(staffId:string,breakMin:number,note:string|undefined,now:string){
  const at=stamp(now),br=whole(breakMin,0,600,'invalid_request','Break');
  return this.tx(()=>{const r=this.get("SELECT * FROM staff_time WHERE tenant_id=? AND staff_id=? AND state='open'",this.tenant,validId(staffId));if(!r)bad('invalid_state','Not clocked in.');
   if(br*60000>=at-Number(r!.start_ms))bad('invalid_request','The break is longer than the time worked.');
   this.run("UPDATE staff_time SET end_ms=?,break_min=?,note=?,state='submitted',revision=revision+1 WHERE tenant_id=? AND id=?",at,br,optionalText(note,500)??null,this.tenant,String(r!.id));return {id:String(r!.id),minutes:Math.round((at-Number(r!.start_ms))/60000)-br};});
 }
 /** A missed clocking is entered afterwards and goes straight to approval. */
 addTime(input:{staffId:string;date:string;start:string;end:string;breakMin:number;note:string},now:string){
  iso(now);const zone=this.zone();this.person(validId(input?.staffId));const note=text(input.note,500,'invalid_request','A reason for the manual entry');
  const a=zonedInstant(zone,input.date,input.start);let b=zonedInstant(zone,input.date,input.end);if(b<=a)b=zonedInstant(zone,addDays(input.date,1),input.end);const br=whole(input.breakMin,0,600,'invalid_request','Break');
  if(br*60000>=b-a)bad('invalid_request','The break is longer than the time worked.');
  const id=newId();return this.tx(()=>{this.run("INSERT INTO staff_time(tenant_id,id,staff_id,start_ms,end_ms,break_min,note,state,revision) VALUES(?,?,?,?,?,?,?,'submitted',1)",this.tenant,id,input.staffId,a,b,br,note);return {id};});
 }
 decide(timeId:string,decision:'approved'|'rejected',expectedRevision:number,by:string){
  const who=actor(by);oneOf(decision,['approved','rejected'] as const);
  return this.tx(()=>{const r=this.get('SELECT t.*,p.name FROM staff_time t JOIN staff_people p ON p.tenant_id=t.tenant_id AND p.id=t.staff_id WHERE t.tenant_id=? AND t.id=?',this.tenant,timeId);if(!r)bad('not_found','Time record not found.');
   if(Number(r!.revision)!==expectedRevision)bad('stale_revision','The record changed; reload.');if(r!.state!=='submitted')bad('invalid_state','Only submitted time can be decided.');
   this.run('UPDATE staff_time SET state=?,decided_by=?,revision=revision+1 WHERE tenant_id=? AND id=?',decision,who,this.tenant,timeId);return {state:decision};});
 }
 timesheet(from:string,to:string,state?:string){
  const zone=this.zone();if(!isDate(from)||!isDate(to)||to<from)bad('invalid_request','Choose a date range.');if(state)oneOf(state,['open','submitted','approved','rejected'] as const);
  return this.all(`SELECT t.*,p.name FROM staff_time t JOIN staff_people p ON p.tenant_id=t.tenant_id AND p.id=t.staff_id WHERE t.tenant_id=? AND t.start_ms>=? AND t.start_ms<? ${state?'AND t.state=?':''} ORDER BY t.start_ms`,this.tenant,zonedInstant(zone,from,'00:00'),zonedInstant(zone,addDays(to,1),'00:00'),...(state?[state]:[]))
   .map((r:Row)=>({id:String(r.id),staffId:String(r.staff_id),name:String(r.name),date:localParts(zone,Number(r.start_ms)).date,start:localParts(zone,Number(r.start_ms)).time,end:r.end_ms===null?null:localParts(zone,Number(r.end_ms)).time,breakMin:Number(r.break_min),minutes:r.end_ms===null?null:Math.round((Number(r.end_ms)-Number(r.start_ms))/60000)-Number(r.break_min),state:String(r.state),note:r.note?String(r.note):null,decidedBy:r.decided_by?String(r.decided_by):null,revision:Number(r.revision)}));
 }
 /** Approved minutes per person for payroll or the accountant. Open or unapproved time is listed separately, never silently included. */
 approvedHours(from:string,to:string){
  const rows=this.timesheet(from,to),out:Record<string,{name:string;minutes:number;entries:number}>={};
  for(const r of rows.filter(r=>r.state==='approved')){const o=out[r.staffId]??={name:r.name,minutes:0,entries:0};o.minutes+=r.minutes!;o.entries++;}
  return {approved:Object.entries(out).map(([staffId,v])=>({staffId,...v,hours:Math.round(v.minutes/6)/10})),pending:rows.filter(r=>r.state==='open'||r.state==='submitted').length};
 }
}
