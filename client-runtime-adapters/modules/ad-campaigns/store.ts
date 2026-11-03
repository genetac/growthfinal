/** Advertising plans: campaigns with an owner-approved monthly budget; "live" only once the campaign ID from the ad platform is recorded.
 * Spend is entered from the platform's report or invoice. Nothing is launched from here, and cost per result needs measured conversions. */
import type {DatabaseSync} from 'node:sqlite';
import {ScopedStore,appendOnly,bad,text,optionalText,whole,id as validId,iso,actor,isDate,currency,minor,oneOf,newId,plain,onlyKeys,type Row} from '../../kernel/node/kernel.ts';

const platforms=['google-ads','meta-ads','microsoft-ads','tiktok-ads','other'] as const;
const flow:Record<string,string[]>={draft:['approved'],approved:['live','draft'],live:['paused','ended'],paused:['live','ended'],ended:[]};
export class AdCampaignsStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS ad_campaigns (tenant_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, platform TEXT NOT NULL, objective TEXT NOT NULL, audience TEXT, landing_page TEXT, currency TEXT NOT NULL,
    monthly_budget_minor INTEGER NOT NULL, starts_on TEXT, ends_on TEXT, state TEXT NOT NULL, provider_campaign_id TEXT, approved_by TEXT, revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS ad_spend (tenant_id TEXT NOT NULL, id TEXT NOT NULL, campaign_id TEXT NOT NULL, on_date TEXT NOT NULL, spend_minor INTEGER NOT NULL, impressions INTEGER, clicks INTEGER, conversions INTEGER, source TEXT NOT NULL, recorded_at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,campaign_id,on_date,source));
   CREATE TABLE IF NOT EXISTS ad_events (tenant_id TEXT NOT NULL, id TEXT NOT NULL, campaign_id TEXT NOT NULL, event TEXT NOT NULL, detail TEXT, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id));`);
  appendOnly(this.db,'ad_spend');appendOnly(this.db,'ad_events');
 }
 private event(id:string,event:string,by:string,at:string,detail?:string){this.run('INSERT INTO ad_events(tenant_id,id,campaign_id,event,detail,at,by_actor) VALUES(?,?,?,?,?,?,?)',this.tenant,newId(),id,event,detail??null,at,by);}
 private row(id:string){const r=this.get('SELECT * FROM ad_campaigns WHERE tenant_id=? AND id=?',this.tenant,id);if(!r)bad('not_found','Campaign not found.');return r!;}
 saveDraft(campaignId:string,input:unknown,expectedRevision:number,by:string,now:string){
  validId(campaignId);const who=actor(by),at=iso(now),c=onlyKeys(plain(input,'invalid_campaign'),['name','platform','objective','audience','landingPage','currency','monthlyBudgetMinor','startsOn','endsOn'],'invalid_campaign');
  for(const k of ['startsOn','endsOn'])if(c[k]!==undefined&&c[k]!==''&&!isDate(c[k]))bad('invalid_campaign',k+' must be a date.');if(c.startsOn&&c.endsOn&&String(c.endsOn)<String(c.startsOn))bad('invalid_campaign','The end is before the start.');
  const v=[text(c.name,120,'invalid_campaign','Name'),oneOf(c.platform,platforms,'invalid_campaign','Platform'),text(c.objective,200,'invalid_campaign','Objective'),optionalText(c.audience,1000)??null,optionalText(c.landingPage,300)??null,currency(c.currency),minor(c.monthlyBudgetMinor,'Monthly budget',1),c.startsOn||null,c.endsOn||null];
  return this.tx(()=>{const old=this.get('SELECT revision,state FROM ad_campaigns WHERE tenant_id=? AND id=?',this.tenant,campaignId);if((old?Number(old.revision):0)!==expectedRevision)bad('stale_revision','The campaign changed; reload.');
   if(old&&old.state!=='draft')bad('invalid_state','Move the campaign back to draft before changing it; approval must then be given again.');
   if(old)this.run('UPDATE ad_campaigns SET name=?,platform=?,objective=?,audience=?,landing_page=?,currency=?,monthly_budget_minor=?,starts_on=?,ends_on=?,revision=revision+1 WHERE tenant_id=? AND id=?',...v,this.tenant,campaignId);
   else this.run("INSERT INTO ad_campaigns(tenant_id,id,name,platform,objective,audience,landing_page,currency,monthly_budget_minor,starts_on,ends_on,state,revision) VALUES(?,?,?,?,?,?,?,?,?,?,?,'draft',1)",this.tenant,campaignId,...v);
   this.event(campaignId,old?'edited':'drafted',who,at);return {id:campaignId,revision:expectedRevision+1};});
 }
 /** Owner approval of the budget; going live needs the platform's campaign ID so spend can be matched. */
 move(campaignId:string,state:string,expectedRevision:number,by:string,now:string,owner:boolean,providerCampaignId?:string){
  const who=actor(by),at=iso(now);
  return this.tx(()=>{const r=this.row(campaignId);if(Number(r.revision)!==expectedRevision)bad('stale_revision','The campaign changed; reload.');
   if(!(flow[String(r.state)]??[]).includes(state))bad('invalid_state',`A campaign cannot move from ${String(r.state)} to ${state}.`);
   if(['approved','live'].includes(state)&&!owner)bad('forbidden','Only the owner approves budgets and live campaigns.');
   let pid=r.provider_campaign_id?String(r.provider_campaign_id):null;if(state==='live'){pid=text(providerCampaignId??pid,80,'invalid_state','The ad platform campaign ID');}
   this.run('UPDATE ad_campaigns SET state=?,provider_campaign_id=?,approved_by=CASE WHEN ?=\'approved\' THEN ? WHEN ?=\'draft\' THEN NULL ELSE approved_by END,revision=revision+1 WHERE tenant_id=? AND id=?',state,pid,state,who,state,this.tenant,campaignId);
   this.event(campaignId,state,who,at,state==='approved'?'budget '+r.monthly_budget_minor+' '+r.currency:pid??undefined);return {state,revision:expectedRevision+1};});
 }
 /** Daily spend from the platform report; conversions are optional and blank means unknown. A report line is recorded once. */
 recordSpend(input:{campaignId:string;onDate:string;spendMinor:number;impressions?:number;clicks?:number;conversions?:number|null;source:string},by:string,now:string){
  const who=actor(by),at=iso(now);if(!isDate(input?.onDate))bad('invalid_spend','The date is invalid.');const spend=minor(input.spendMinor,'Spend'),source=text(input.source,200,'invalid_spend','Source');
  const opt=(v:unknown,l:string)=>v===undefined||v===null||v===''?null:whole(v,0,1e12,'invalid_spend',l);
  return this.tx(()=>{const r=this.row(validId(input.campaignId));if(!['live','paused','ended'].includes(String(r.state)))bad('invalid_state','Spend can only be recorded for a campaign that ran.');
   if(this.get('SELECT 1 FROM ad_spend WHERE tenant_id=? AND campaign_id=? AND on_date=? AND source=?',this.tenant,input.campaignId,input.onDate,source))bad('conflict','That report line was already recorded.');
   this.run('INSERT INTO ad_spend(tenant_id,id,campaign_id,on_date,spend_minor,impressions,clicks,conversions,source,recorded_at,by_actor) VALUES(?,?,?,?,?,?,?,?,?,?,?)',this.tenant,newId(),input.campaignId,input.onDate,spend,opt(input.impressions,'Impressions'),opt(input.clicks,'Clicks'),opt(input.conversions,'Conversions'),source,at,who);
   return this.monthStatus(input.campaignId,input.onDate.slice(0,7));});
 }
 private monthStatus(id:string,month:string){const r=this.row(id),s=this.get<{spend:number;conv:number;known:number;rows:number}>("SELECT coalesce(sum(spend_minor),0) spend,coalesce(sum(conversions),0) conv,count(conversions) known,count(*) rows FROM ad_spend WHERE tenant_id=? AND campaign_id=? AND substr(on_date,1,7)=?",this.tenant,id,month)!;
  const allConversionsKnown=Number(s.rows)>0&&Number(s.known)===Number(s.rows);
  return {month,spendMinor:Number(s.spend),budgetMinor:Number(r.monthly_budget_minor),currency:String(r.currency),overBudget:Number(s.spend)>Number(r.monthly_budget_minor),conversions:allConversionsKnown?Number(s.conv):null,costPerConversionMinor:allConversionsKnown&&Number(s.conv)>0?Math.round(Number(s.spend)/Number(s.conv)):null};}
 list(month:string){if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))bad('invalid_request','Use a YYYY-MM month.');return this.all('SELECT * FROM ad_campaigns WHERE tenant_id=? ORDER BY state,name',this.tenant).map((r:Row)=>({id:String(r.id),name:String(r.name),platform:String(r.platform),state:String(r.state),providerCampaignId:r.provider_campaign_id?String(r.provider_campaign_id):null,revision:Number(r.revision),...this.monthStatus(String(r.id),month)}));}
 history(id:string){this.row(id);return this.all('SELECT event,detail,at,by_actor FROM ad_events WHERE tenant_id=? AND campaign_id=? ORDER BY at,rowid',this.tenant,id).map(e=>({event:String(e.event),detail:e.detail?String(e.detail):null,at:String(e.at),by:String(e.by_actor)}));}
}
