/** Check-in: guest and member attendance, duplicate-scan protection, staff overrides with a reason and a manual fallback.
 * Membership verification is optional: when the memberships pack is installed its read-only view is consulted; nothing is written there. */
import type {DatabaseSync} from 'node:sqlite';
import {zonedInstant,addDays,validZone} from '../../kernel/node/time.ts';
import {ScopedStore,bad,text,optionalText,whole,iso,actor,isEmail,stamp,newId,type Row} from '../../kernel/node/kernel.ts';

type Entitlement={membership_id:string;state:string;starts_on:string;ends_on:string;plan_title:string;visits_left:number|null};
export class CheckInStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS checkins (tenant_id TEXT NOT NULL, id TEXT NOT NULL, location TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('guest','member')),
    name TEXT, email TEXT, entitlement TEXT NOT NULL, membership_id TEXT, override_reason TEXT, at TEXT NOT NULL, at_ms INTEGER NOT NULL, by_actor TEXT NOT NULL, erased INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(tenant_id,id));
   CREATE INDEX IF NOT EXISTS checkins_recent ON checkins(tenant_id,email,at_ms);
   CREATE TRIGGER IF NOT EXISTS checkins_no_rewrite BEFORE UPDATE ON checkins WHEN NOT (NEW.erased=1 AND OLD.erased=0 AND NEW.name='[erased]' AND NEW.email IS NULL AND NEW.at=OLD.at AND NEW.kind=OLD.kind AND NEW.entitlement=OLD.entitlement) BEGIN SELECT RAISE(ABORT,'append_only'); END;
   CREATE TRIGGER IF NOT EXISTS checkins_no_delete BEFORE DELETE ON checkins BEGIN SELECT RAISE(ABORT,'append_only'); END;`);
 }
 /** Membership read model, when the memberships pack is installed in the same client database. */
 private entitlement(email:string,date:string):{available:boolean;row?:Entitlement}{
  const view=this.get("SELECT 1 FROM sqlite_master WHERE type='view' AND name='growth_member_entitlements_v1'");if(!view)return {available:false};
  const rows=this.all<Entitlement>('SELECT * FROM growth_member_entitlements_v1 WHERE tenant_id=? AND email=? ORDER BY ends_on DESC',this.tenant,email);
  const ok=rows.find(r=>r.state==='active'&&r.starts_on<=date&&r.ends_on>=date&&(r.visits_left===null||r.visits_left>0));
  return {available:true,row:ok??rows[0]};
 }
 /** Record arrival. A repeat for the same person within the window returns the first check-in instead of counting twice. */
 checkIn(input:{name?:string;email?:string;location:string;member?:boolean;override?:string;windowMinutes?:number},by:string,now:string){
  const who=actor(by),at=iso(now),ms=stamp(now),location=text(input?.location,80,'invalid_request','Location');
  const email=optionalText(input.email,254,'invalid_request')?.toLowerCase(),name=optionalText(input.name,120,'invalid_request');if(email&&!isEmail(email))bad('invalid_request','The email is invalid.');
  if(!email&&!name)bad('invalid_request','Record a name or email.');const windowMs=whole(input.windowMinutes??30,0,24*60,'invalid_request','Window')*60000;
  const override=optionalText(input.override,300,'invalid_request','Override reason');
  return this.tx(()=>{
   if(email&&windowMs){const prior=this.get('SELECT id,at,entitlement FROM checkins WHERE tenant_id=? AND email=? AND location=? AND at_ms>? AND erased=0 ORDER BY at_ms DESC LIMIT 1',this.tenant,email,location,ms-windowMs);
    if(prior)return {id:String(prior.id),duplicate:true,entitlement:String(prior.entitlement),at:String(prior.at)};}
   let entitlement='not_checked',membershipId:string|null=null;
   if(input.member){
    if(!email)bad('invalid_request','A member check-in needs the member email.');
    const e=this.entitlement(email!,at.slice(0,10));
    if(!e.available)entitlement='manual';
    else if(e.row&&e.row.state==='active'&&e.row.starts_on<=at.slice(0,10)&&e.row.ends_on>=at.slice(0,10)&&(e.row.visits_left===null||e.row.visits_left>0)){entitlement='valid';membershipId=e.row.membership_id;}
    else{if(!override)bad('not_entitled',e.row?'The membership is not valid today ('+(e.row.state!=='active'?e.row.state:e.row.ends_on<at.slice(0,10)?'expired':e.row.visits_left===0?'no visits left':'not started')+'). A staff override needs a reason.':'No membership was found. A staff override needs a reason.');entitlement='override';}
   }
   const id=newId();
   this.run('INSERT INTO checkins(tenant_id,id,location,kind,name,email,entitlement,membership_id,override_reason,at,at_ms,by_actor) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',this.tenant,id,location,input.member?'member':'guest',name??null,email??null,entitlement,membershipId,override??null,at,ms,who);
   return {id,duplicate:false,entitlement,membershipId};
  });
 }
 /** Check-ins on one local day in the business time zone. */
 list(date:string,location?:string,zone='UTC'){
  const z=validZone(zone),from=zonedInstant(z,date,'00:00'),to=zonedInstant(z,addDays(date,1),'00:00');
  const rows=location?this.all('SELECT * FROM checkins WHERE tenant_id=? AND at_ms>=? AND at_ms<? AND location=? ORDER BY at_ms',this.tenant,from,to,location):this.all('SELECT * FROM checkins WHERE tenant_id=? AND at_ms>=? AND at_ms<? ORDER BY at_ms',this.tenant,from,to);
  return rows.map((r:Row)=>({id:String(r.id),at:String(r.at),location:String(r.location),kind:String(r.kind),name:r.name?String(r.name):null,email:r.email?String(r.email):null,entitlement:String(r.entitlement),override:r.override_reason?String(r.override_reason):null,by:String(r.by_actor)}));
 }
 counts(date:string,zone='UTC'){const out:Record<string,number>={};for(const r of this.list(date,undefined,zone))out[r.entitlement]=(out[r.entitlement]??0)+1;return out;}
 exportFor(email:string){const e=text(email,254).toLowerCase();return this.all('SELECT at,location,kind,entitlement FROM checkins WHERE tenant_id=? AND email=? ORDER BY at_ms',this.tenant,e).map(r=>({at:String(r.at),location:String(r.location),kind:String(r.kind),entitlement:String(r.entitlement)}));}
 eraseFor(email:string,by:string,now:string){actor(by);iso(now);const e=text(email,254).toLowerCase();return this.tx(()=>({erased:Number(this.run("UPDATE checkins SET name='[erased]',email=NULL,erased=1 WHERE tenant_id=? AND email=? AND erased=0",this.tenant,e).changes)}));}
}
