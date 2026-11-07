/** Memberships: plans, members, manual membership terms, pause/resume, cancellation and a visits ledger.
 * No gateway or billing is required. Other packs may read the versioned view growth_member_entitlements_v1; they never write here. */
import type {DatabaseSync} from 'node:sqlite';
import {ScopedStore,appendOnly,bad,text,optionalText,whole,id as validId,iso,actor,isDate,isEmail,plain,onlyKeys,oneOf,newId,type Row} from '../../kernel/node/kernel.ts';
import {addDays} from '../../kernel/node/time.ts';

type Plan={title:string;kind:'unlimited'|'visits';visits?:number;durationDays:number;active:boolean;notes?:string};
function plan(v:unknown):Plan{
 const p=onlyKeys(plain(v,'invalid_plan'),['title','kind','visits','durationDays','active','notes'],'invalid_plan'),kind=oneOf(p.kind,['unlimited','visits'] as const,'invalid_plan','Plan kind');
 if(typeof p.active!=='boolean')bad('invalid_plan','Active must be true or false.');
 return {title:text(p.title,120,'invalid_plan','Title'),kind,...(kind==='visits'?{visits:whole(p.visits,1,10000,'invalid_plan','Visits')}:{}),durationDays:whole(p.durationDays,1,3660,'invalid_plan','Duration'),active:p.active as boolean,notes:optionalText(p.notes,1000,'invalid_plan')};
}
const days=(a:string,b:string)=>Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000);

export class MembershipsStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS membership_plans (tenant_id TEXT NOT NULL, id TEXT NOT NULL, plan_json TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS members (tenant_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT, email TEXT, phone TEXT, revision INTEGER NOT NULL, created_at TEXT NOT NULL, erased INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(tenant_id,id));
   CREATE UNIQUE INDEX IF NOT EXISTS members_email ON members(tenant_id,email) WHERE email IS NOT NULL;
   CREATE TABLE IF NOT EXISTS memberships (
    tenant_id TEXT NOT NULL, id TEXT NOT NULL, member_id TEXT NOT NULL, plan_id TEXT NOT NULL, plan_snapshot TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('active','paused','cancelled')), starts_on TEXT NOT NULL, ends_on TEXT NOT NULL, paused_on TEXT,
    revision INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, CHECK(ends_on>=starts_on), PRIMARY KEY(tenant_id,id));
   CREATE INDEX IF NOT EXISTS memberships_member ON memberships(tenant_id,member_id);
   CREATE TABLE IF NOT EXISTS membership_visits (tenant_id TEXT NOT NULL, id TEXT NOT NULL, membership_id TEXT NOT NULL, delta INTEGER NOT NULL, reason TEXT NOT NULL, reference TEXT, on_date TEXT NOT NULL, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS membership_events (tenant_id TEXT NOT NULL, membership_id TEXT NOT NULL, seq INTEGER NOT NULL, event TEXT NOT NULL, detail TEXT, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,membership_id,seq));
   DROP VIEW IF EXISTS growth_member_entitlements_v1;
   CREATE VIEW growth_member_entitlements_v1 AS SELECT m.tenant_id, m.id membership_id, m.member_id, lower(p.email) email, m.state, m.starts_on, m.ends_on,
     json_extract(m.plan_snapshot,'$.kind') plan_kind, json_extract(m.plan_snapshot,'$.title') plan_title,
     CASE WHEN json_extract(m.plan_snapshot,'$.kind')='visits' THEN json_extract(m.plan_snapshot,'$.visits')+coalesce((SELECT sum(v.delta) FROM membership_visits v WHERE v.tenant_id=m.tenant_id AND v.membership_id=m.id),0) END visits_left
    FROM memberships m JOIN members p ON p.tenant_id=m.tenant_id AND p.id=m.member_id WHERE p.erased=0;`);
  appendOnly(this.db,'membership_visits');appendOnly(this.db,'membership_events');
 }
 private event(id:string,event:string,by:string,at:string,detail?:string){const seq=Number(this.get<{n:number}>('SELECT coalesce(max(seq),0)+1 n FROM membership_events WHERE tenant_id=? AND membership_id=?',this.tenant,id)!.n);this.run('INSERT INTO membership_events(tenant_id,membership_id,seq,event,detail,at,by_actor) VALUES(?,?,?,?,?,?,?)',this.tenant,id,seq,event,detail??null,at,by);}
 savePlan(planId:string,input:unknown,expectedRevision:number,now:string){
  validId(planId);const p=plan(input),at=iso(now);
  return this.tx(()=>{const old=this.get('SELECT revision FROM membership_plans WHERE tenant_id=? AND id=?',this.tenant,planId);if((old?Number(old.revision):0)!==expectedRevision)bad('stale_revision','The plan changed; reload it.');
   if(old)this.run('UPDATE membership_plans SET plan_json=?,revision=revision+1,updated_at=? WHERE tenant_id=? AND id=?',JSON.stringify(p),at,this.tenant,planId);else this.run('INSERT INTO membership_plans(tenant_id,id,plan_json,revision,updated_at) VALUES(?,?,?,1,?)',this.tenant,planId,JSON.stringify(p),at);
   return {id:planId,revision:expectedRevision+1};});
 }
 plans(){return this.all('SELECT id,plan_json,revision FROM membership_plans WHERE tenant_id=? ORDER BY id',this.tenant).map(r=>({id:String(r.id),revision:Number(r.revision),...JSON.parse(String(r.plan_json)) as Plan}));}
 /** Add a member and start a membership in one step; staff record the payment outside this module. */
 enrol(input:{name:string;email?:string;phone?:string;planId:string;startsOn:string;requestKey:string},by:string,now:string){
  const who=actor(by),at=iso(now),v=onlyKeys(plain(input,'invalid_member'),['name','email','phone','planId','startsOn','requestKey'],'invalid_member');
  const name=text(v.name,120,'invalid_member','Name'),email=optionalText(v.email,254,'invalid_member');if(email&&!isEmail(email))bad('invalid_member','The email is invalid.');
  const phone=optionalText(v.phone,40,'invalid_member');if(!isDate(v.startsOn))bad('invalid_member','The start date is invalid.');
  return this.command('memberships:enrol',String(v.requestKey),{...v},now,()=>{
   const pr=this.get('SELECT plan_json FROM membership_plans WHERE tenant_id=? AND id=?',this.tenant,validId(v.planId));if(!pr)bad('not_found','Plan not found.');
   const p=JSON.parse(String(pr!.plan_json)) as Plan;if(!p.active)bad('invalid_state','The plan is not offered.');
   const member=email?this.get('SELECT id FROM members WHERE tenant_id=? AND email=? AND erased=0',this.tenant,email.toLowerCase()):undefined;
   const memberId=member?String(member.id):newId();if(!member)this.run('INSERT INTO members(tenant_id,id,name,email,phone,revision,created_at) VALUES(?,?,?,?,?,1,?)',this.tenant,memberId,name,email?.toLowerCase()??null,phone??null,at);
   const id=newId(),startsOn=String(v.startsOn),endsOn=addDays(startsOn,p.durationDays-1);
   this.run("INSERT INTO memberships(tenant_id,id,member_id,plan_id,plan_snapshot,state,starts_on,ends_on,revision,updated_at,updated_by) VALUES(?,?,?,?,?,'active',?,?,1,?,?)",this.tenant,id,memberId,String(v.planId),JSON.stringify(p),startsOn,endsOn,at,who);
   this.event(id,'enrolled',who,at,String(v.planId));return {membershipId:id,memberId,startsOn,endsOn};
  });
 }
 private row(id:string){const r=this.get('SELECT * FROM memberships WHERE tenant_id=? AND id=?',this.tenant,id);if(!r)bad('not_found','Membership not found.');return r!;}
 private rev(r:Row,expected:unknown){if(Number(r.revision)!==expected)bad('stale_revision','The membership changed; reload it.');}
 /** Status on a given local date: expiry is computed, never a stored flag that can drift. */
 status(r:Row,date:string){
  if(r.state==='cancelled')return 'cancelled';if(r.state==='paused')return 'paused';if(date<String(r.starts_on))return 'upcoming';if(date>String(r.ends_on))return 'expired';
  const p=JSON.parse(String(r.plan_snapshot)) as Plan;if(p.kind==='visits'&&this.visitsLeft(String(r.id),p)<=0)return 'used_up';return 'active';
 }
 private visitsLeft(id:string,p:Plan){return (p.visits??0)+Number(this.get<{n:number}>('SELECT coalesce(sum(delta),0) n FROM membership_visits WHERE tenant_id=? AND membership_id=?',this.tenant,id)!.n);}
 renew(id:string,extraDays:number,expectedRevision:number,by:string,now:string){
  const who=actor(by),at=iso(now),n=whole(extraDays,1,3660,'invalid_request','Days');
  return this.tx(()=>{const r=this.row(id);this.rev(r,expectedRevision);if(r.state==='cancelled')bad('invalid_state','A cancelled membership cannot be renewed; enrol again.');
   const from=String(r.ends_on)<at.slice(0,10)?addDays(at.slice(0,10),-1):String(r.ends_on),ends=addDays(from,n);
   this.run('UPDATE memberships SET ends_on=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?',ends,at,who,this.tenant,id);this.event(id,'renewed',who,at,ends);return {endsOn:ends,revision:expectedRevision+1};});
 }
 /** Pausing stops use; resuming extends the end date by the paused days. */
 pause(id:string,on:string,expectedRevision:number,by:string,now:string){
  const who=actor(by),at=iso(now);if(!isDate(on))bad('invalid_request','The date is invalid.');
  return this.tx(()=>{const r=this.row(id);this.rev(r,expectedRevision);if(r.state!=='active')bad('invalid_state','Only an active membership can be paused.');if(on<String(r.starts_on)||on>String(r.ends_on))bad('invalid_request','Pause within the membership term.');
   this.run("UPDATE memberships SET state='paused',paused_on=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",on,at,who,this.tenant,id);this.event(id,'paused',who,at,on);return {revision:expectedRevision+1};});
 }
 resume(id:string,on:string,expectedRevision:number,by:string,now:string){
  const who=actor(by),at=iso(now);if(!isDate(on))bad('invalid_request','The date is invalid.');
  return this.tx(()=>{const r=this.row(id);this.rev(r,expectedRevision);if(r.state!=='paused')bad('invalid_state','The membership is not paused.');if(on<String(r.paused_on))bad('invalid_request','Resume after the pause started.');
   const ends=addDays(String(r.ends_on),days(String(r.paused_on),on));
   this.run("UPDATE memberships SET state='active',paused_on=NULL,ends_on=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",ends,at,who,this.tenant,id);this.event(id,'resumed',who,at,on+'→'+ends);return {endsOn:ends,revision:expectedRevision+1};});
 }
 cancel(id:string,reason:string,expectedRevision:number,by:string,now:string){
  const who=actor(by),at=iso(now),why=text(reason,500,'invalid_request','A reason');
  return this.tx(()=>{const r=this.row(id);this.rev(r,expectedRevision);if(r.state==='cancelled')return {changed:false};
   this.run("UPDATE memberships SET state='cancelled',revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",at,who,this.tenant,id);this.event(id,'cancelled',who,at,why);return {changed:true,revision:expectedRevision+1};});
 }
 /** Use one visit. Eligibility is checked at the moment of use; a retried key uses one visit. */
 useVisit(input:{membershipId:string;onDate:string;reference?:string;requestKey:string},by:string,now:string){
  const who=actor(by),at=iso(now);if(!isDate(input?.onDate))bad('invalid_request','The date is invalid.');const ref=optionalText(input.reference,120);
  return this.command('memberships:visit',input.requestKey,{...input},now,()=>{
   const r=this.row(input.membershipId),state=this.status(r,input.onDate);if(state!=='active')bad('invalid_state','The membership is '+state.replace('_',' ')+'.');
   const p=JSON.parse(String(r.plan_snapshot)) as Plan;
   this.run('INSERT INTO membership_visits(tenant_id,id,membership_id,delta,reason,reference,on_date,at,by_actor) VALUES(?,?,?,?,?,?,?,?,?)',this.tenant,newId(),input.membershipId,p.kind==='visits'?-1:0,'visit',ref??null,input.onDate,at,who);
   return {visitsLeft:p.kind==='visits'?this.visitsLeft(input.membershipId,p):null};
  });
 }
 /** A correction adds visits back with a reason; history is never edited. */
 adjustVisits(membershipId:string,delta:number,reason:string,by:string,now:string){
  const who=actor(by),at=iso(now),d=whole(delta,-1000,1000,'invalid_request','Change');if(d===0)bad('invalid_request','The change cannot be zero.');const why=text(reason,500,'invalid_request','A reason');
  return this.tx(()=>{const r=this.row(membershipId),p=JSON.parse(String(r.plan_snapshot)) as Plan;if(p.kind!=='visits')bad('invalid_state','Only visit plans have a balance.');
   if(this.visitsLeft(membershipId,p)+d<0)bad('insufficient','The balance cannot go below zero.');
   this.run("INSERT INTO membership_visits(tenant_id,id,membership_id,delta,reason,reference,on_date,at,by_actor) VALUES(?,?,?,?,'correction',?,?,?,?)",this.tenant,newId(),membershipId,d,why,at.slice(0,10),at,who);return {visitsLeft:this.visitsLeft(membershipId,p)};});
 }
 list(onDate:string){
  if(!isDate(onDate))bad('invalid_request','Choose a date.');
  return this.all('SELECT m.*,p.name,p.email FROM memberships m JOIN members p ON p.tenant_id=m.tenant_id AND p.id=m.member_id WHERE m.tenant_id=? AND p.erased=0 ORDER BY m.ends_on LIMIT 1000',this.tenant).map(r=>{const p=JSON.parse(String(r.plan_snapshot)) as Plan;
   return {id:String(r.id),memberId:String(r.member_id),name:String(r.name),email:r.email?String(r.email):null,plan:p.title,status:this.status(r,onDate),startsOn:String(r.starts_on),endsOn:String(r.ends_on),visitsLeft:p.kind==='visits'?this.visitsLeft(String(r.id),p):null,revision:Number(r.revision)};});
 }
 history(id:string){this.row(id);return {events:this.all('SELECT seq,event,detail,at,by_actor FROM membership_events WHERE tenant_id=? AND membership_id=? ORDER BY seq',this.tenant,id).map(e=>({seq:Number(e.seq),event:String(e.event),detail:e.detail?String(e.detail):null,at:String(e.at),by:String(e.by_actor)})),visits:this.all('SELECT delta,reason,reference,on_date FROM membership_visits WHERE tenant_id=? AND membership_id=? ORDER BY at,rowid',this.tenant,id).map(v=>({delta:Number(v.delta),reason:String(v.reason),reference:v.reference?String(v.reference):null,onDate:String(v.on_date)}))};}
 exportFor(email:string){const e=text(email,254).toLowerCase();const m=this.get('SELECT * FROM members WHERE tenant_id=? AND email=? AND erased=0',this.tenant,e);if(!m)return {member:null,memberships:[]};
  return {member:{id:String(m.id),name:String(m.name),email:String(m.email),phone:m.phone?String(m.phone):null},memberships:this.all('SELECT id FROM memberships WHERE tenant_id=? AND member_id=?',this.tenant,String(m.id)).map(r=>({id:String(r.id),...this.history(String(r.id))}))};}
 /** Erasure removes the person's details; membership terms and visit counts stay for the business's records without identity. */
 eraseMember(email:string,by:string,now:string){
  actor(by);iso(now);const e=text(email,254).toLowerCase();
  return this.tx(()=>{const m=this.get('SELECT id FROM members WHERE tenant_id=? AND email=? AND erased=0',this.tenant,e);if(!m)return {erased:false};
   this.run("UPDATE members SET name='[erased]',email=NULL,phone=NULL,erased=1,revision=revision+1 WHERE tenant_id=? AND id=?",this.tenant,String(m.id));
   this.run("UPDATE memberships SET state='cancelled',revision=revision+1 WHERE tenant_id=? AND member_id=? AND state<>'cancelled'",this.tenant,String(m.id));return {erased:true};});
 }
}
