/** Spend budgets: a monthly limit per scope, atomic reservation before a costly action, commit of the actual cost, release, owner overrides.
 * Parallel reservations cannot exceed the limit because each one is decided inside BEGIN IMMEDIATE. Shared kernel infrastructure for any pack. */
import type {DatabaseSync} from 'node:sqlite';
import {ScopedStore,appendOnly,bad,text,whole,iso,actor,currency,minor,newId,stamp,type Row} from './kernel.ts';

export class BudgetLedger extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS growth_budgets (tenant_id TEXT NOT NULL, scope TEXT NOT NULL, currency TEXT NOT NULL, monthly_limit_minor INTEGER NOT NULL, alert_bp INTEGER NOT NULL, paused INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,scope));
   CREATE TABLE IF NOT EXISTS growth_budget_reservations (tenant_id TEXT NOT NULL, id TEXT NOT NULL, scope TEXT NOT NULL, month TEXT NOT NULL, reserved_minor INTEGER NOT NULL CHECK(reserved_minor>=0), actual_minor INTEGER,
    state TEXT NOT NULL CHECK(state IN ('reserved','committed','released')), reference TEXT, expires_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE INDEX IF NOT EXISTS growth_budget_month ON growth_budget_reservations(tenant_id,scope,month,state);
   CREATE TABLE IF NOT EXISTS growth_budget_overrides (tenant_id TEXT NOT NULL, id TEXT NOT NULL, scope TEXT NOT NULL, month TEXT NOT NULL, extra_minor INTEGER NOT NULL, reason TEXT NOT NULL, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id));`);
  appendOnly(this.db,'growth_budget_overrides');
 }
 private scopeName(v:unknown){if(typeof v!=='string'||!/^[a-z][a-z0-9:_-]{1,80}$/.test(v))bad('invalid_budget','Use a scope like web-chat:ai.');return v as string;}
 setBudget(scope:string,input:{currency:string;monthlyLimitMinor:number;alertBasisPoints:number;paused:boolean},expectedRevision:number){
  const s=this.scopeName(scope),cur=currency(input?.currency),lim=minor(input.monthlyLimitMinor,'Monthly limit'),alert=whole(input.alertBasisPoints,0,10000,'invalid_budget','Alert threshold');if(typeof input.paused!=='boolean')bad('invalid_budget','Paused must be true or false.');
  return this.tx(()=>{const old=this.get('SELECT revision,currency FROM growth_budgets WHERE tenant_id=? AND scope=?',this.tenant,s);if((old?Number(old.revision):0)!==expectedRevision)bad('stale_revision','The budget changed; reload.');
   if(old&&old.currency!==cur&&this.get("SELECT 1 FROM growth_budget_reservations WHERE tenant_id=? AND scope=? LIMIT 1",this.tenant,s))bad('invalid_state','A budget with spending cannot change currency.');
   if(old)this.run('UPDATE growth_budgets SET currency=?,monthly_limit_minor=?,alert_bp=?,paused=?,revision=revision+1 WHERE tenant_id=? AND scope=?',cur,lim,alert,input.paused?1:0,this.tenant,s);
   else this.run('INSERT INTO growth_budgets(tenant_id,scope,currency,monthly_limit_minor,alert_bp,paused,revision) VALUES(?,?,?,?,?,?,1)',this.tenant,s,cur,lim,alert,input.paused?1:0);
   return {scope:s,revision:expectedRevision+1};});
 }
 private budget(scope:string){const r=this.get('SELECT * FROM growth_budgets WHERE tenant_id=? AND scope=?',this.tenant,scope);if(!r)bad('unavailable','No budget is set for '+scope+'; costly actions stay off.');return r!;}
 private expire(scope:string,at:string){this.run("UPDATE growth_budget_reservations SET state='released',actual_minor=0,updated_at=? WHERE tenant_id=? AND scope=? AND state='reserved' AND expires_at<=?",at,this.tenant,scope,at);}
 private used(scope:string,month:string){return Number(this.get<{n:number}>("SELECT coalesce(sum(CASE state WHEN 'reserved' THEN reserved_minor WHEN 'committed' THEN actual_minor ELSE 0 END),0) n FROM growth_budget_reservations WHERE tenant_id=? AND scope=? AND month=?",this.tenant,scope,month)!.n);}
 private allowance(scope:string,month:string,limit:number){return limit+Number(this.get<{n:number}>('SELECT coalesce(sum(extra_minor),0) n FROM growth_budget_overrides WHERE tenant_id=? AND scope=? AND month=?',this.tenant,scope,month)!.n);}
 /** Reserve before spending. Refused when paused or when the reservation would exceed this month's allowance. */
 reserve(scope:string,amountMinor:number,reference:string,now:string,holdMinutes=15){
  const s=this.scopeName(scope),amount=minor(amountMinor,'Amount',1),at=iso(now),month=at.slice(0,7),ref=text(reference,120,'invalid_budget','Reference'),hold=whole(holdMinutes,1,1440,'invalid_budget','Hold');
  return this.tx(()=>{const b=this.budget(s);if(Number(b.paused))bad('over_budget','Spending for '+s+' is paused.');this.expire(s,at);
   const used=this.used(s,month),allowed=this.allowance(s,month,Number(b.monthly_limit_minor));if(used+amount>allowed)bad('over_budget','This would exceed the monthly budget for '+s+'.');
   const id=newId();this.run("INSERT INTO growth_budget_reservations(tenant_id,id,scope,month,reserved_minor,state,reference,expires_at,created_at,updated_at) VALUES(?,?,?,?,?,'reserved',?,?,?,?)",this.tenant,id,s,month,amount,ref,new Date(stamp(now)+hold*60000).toISOString(),at,at);
   return {reservationId:id,remainingMinor:allowed-used-amount};});
 }
 /** Record the actual cost; an actual above the reservation is kept (never hidden) and counted. */
 commit(reservationId:string,actualMinor:number,now:string){
  const actual=minor(actualMinor,'Actual cost'),at=iso(now);
  return this.tx(()=>{const r=this.get('SELECT * FROM growth_budget_reservations WHERE tenant_id=? AND id=?',this.tenant,reservationId);if(!r)bad('not_found','Reservation not found.');if(r!.state==='committed')return {state:'committed',changed:false};if(r!.state!=='reserved')bad('invalid_state','The reservation was released.');
   this.run("UPDATE growth_budget_reservations SET state='committed',actual_minor=?,updated_at=? WHERE tenant_id=? AND id=?",actual,at,this.tenant,reservationId);return {state:'committed',changed:true,overReservation:actual>Number(r!.reserved_minor)};});
 }
 release(reservationId:string,now:string){const at=iso(now);return this.tx(()=>{const r=this.get('SELECT state FROM growth_budget_reservations WHERE tenant_id=? AND id=?',this.tenant,reservationId);if(!r)bad('not_found','Reservation not found.');if(r!.state!=='reserved')return {state:String(r!.state),changed:false};
  this.run("UPDATE growth_budget_reservations SET state='released',actual_minor=0,updated_at=? WHERE tenant_id=? AND id=?",at,this.tenant,reservationId);return {state:'released',changed:true};});}
 /** Owner-approved extra allowance for one month, with a reason; recorded permanently. */
 override(scope:string,extraMinor:number,reason:string,by:string,now:string){
  const s=this.scopeName(scope),extra=minor(extraMinor,'Extra',1),why=text(reason,300,'invalid_budget','A reason'),who=actor(by),at=iso(now);
  return this.tx(()=>{this.budget(s);this.run('INSERT INTO growth_budget_overrides(tenant_id,id,scope,month,extra_minor,reason,at,by_actor) VALUES(?,?,?,?,?,?,?,?)',this.tenant,newId(),s,at.slice(0,7),extra,why,at,who);return {scope:s,month:at.slice(0,7),extraMinor:extra};});
 }
 status(now:string){
  const at=iso(now),month=at.slice(0,7);
  return this.all('SELECT * FROM growth_budgets WHERE tenant_id=? ORDER BY scope',this.tenant).map((b:Row)=>{const s=String(b.scope);this.tx(()=>this.expire(s,at));const used=this.used(s,month),allowed=this.allowance(s,month,Number(b.monthly_limit_minor));
   return {scope:s,currency:String(b.currency),month,limitMinor:Number(b.monthly_limit_minor),allowanceMinor:allowed,usedMinor:used,remainingMinor:Math.max(0,allowed-used),alert:allowed>0&&used*10000>=allowed*Number(b.alert_bp),paused:!!Number(b.paused),revision:Number(b.revision)};});
 }
 history(scope:string){const s=this.scopeName(scope);return {reservations:this.all('SELECT id,month,reserved_minor,actual_minor,state,reference,created_at FROM growth_budget_reservations WHERE tenant_id=? AND scope=? ORDER BY created_at DESC LIMIT 500',this.tenant,s).map(r=>({id:String(r.id),month:String(r.month),reservedMinor:Number(r.reserved_minor),actualMinor:r.actual_minor===null?null:Number(r.actual_minor),state:String(r.state),reference:r.reference?String(r.reference):null,at:String(r.created_at)})),
  overrides:this.all('SELECT month,extra_minor,reason,at,by_actor FROM growth_budget_overrides WHERE tenant_id=? AND scope=? ORDER BY at DESC',this.tenant,s).map(o=>({month:String(o.month),extraMinor:Number(o.extra_minor),reason:String(o.reason),at:String(o.at),by:String(o.by_actor)}))};}
}
