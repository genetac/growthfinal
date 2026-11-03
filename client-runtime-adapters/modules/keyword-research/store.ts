/** Keyword research: phrases with locale and intent, and append-only observations that always carry their method and source.
 * An estimate is never shown as a measurement, and a metric with no observation is unknown, not zero. */
import type {DatabaseSync} from 'node:sqlite';
import {ScopedStore,appendOnly,bad,text,optionalText,whole,id as validId,iso,actor,isDate,oneOf,newId,plain,onlyKeys,type Row} from '../../kernel/node/kernel.ts';

const intents=['informational','commercial','transactional','navigational','local'] as const;
const metrics=['monthly-volume','difficulty','cpc-minor','position','impressions','clicks'] as const;
const methods=['measured','estimated','manual'] as const;
export class KeywordResearchStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS kw_keywords (tenant_id TEXT NOT NULL, id TEXT NOT NULL, phrase TEXT NOT NULL, locale TEXT NOT NULL, intent TEXT NOT NULL, cluster TEXT, priority INTEGER NOT NULL, target_page TEXT, revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,phrase,locale));
   CREATE TABLE IF NOT EXISTS kw_observations (tenant_id TEXT NOT NULL, id TEXT NOT NULL, keyword_id TEXT NOT NULL, metric TEXT NOT NULL, value INTEGER NOT NULL, method TEXT NOT NULL, source TEXT NOT NULL, region TEXT, observed_on TEXT NOT NULL, recorded_at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE INDEX IF NOT EXISTS kw_observations_latest ON kw_observations(tenant_id,keyword_id,metric,observed_on);`);
  appendOnly(this.db,'kw_observations');
 }
 saveKeyword(keywordId:string,input:unknown,expectedRevision:number){
  validId(keywordId);const k=onlyKeys(plain(input,'invalid_keyword'),['phrase','locale','intent','cluster','priority','targetPage'],'invalid_keyword');
  const v={phrase:text(k.phrase,200,'invalid_keyword','Phrase').toLowerCase(),locale:text(k.locale,10,'invalid_keyword','Locale'),intent:oneOf(k.intent,intents,'invalid_keyword','Intent'),cluster:optionalText(k.cluster,80,'invalid_keyword')??null,priority:whole(k.priority??1,0,3,'invalid_keyword','Priority'),target:optionalText(k.targetPage,300,'invalid_keyword')??null};
  return this.tx(()=>{const old=this.get('SELECT revision FROM kw_keywords WHERE tenant_id=? AND id=?',this.tenant,keywordId);if((old?Number(old.revision):0)!==expectedRevision)bad('stale_revision','The keyword changed; reload.');
   if(this.get('SELECT 1 FROM kw_keywords WHERE tenant_id=? AND phrase=? AND locale=? AND id<>?',this.tenant,v.phrase,v.locale,keywordId))bad('conflict','This phrase is already tracked for that locale.');
   if(old)this.run('UPDATE kw_keywords SET phrase=?,locale=?,intent=?,cluster=?,priority=?,target_page=?,revision=revision+1 WHERE tenant_id=? AND id=?',v.phrase,v.locale,v.intent,v.cluster,v.priority,v.target,this.tenant,keywordId);
   else this.run('INSERT INTO kw_keywords(tenant_id,id,phrase,locale,intent,cluster,priority,target_page,revision) VALUES(?,?,?,?,?,?,?,?,1)',this.tenant,keywordId,v.phrase,v.locale,v.intent,v.cluster,v.priority,v.target);
   return {id:keywordId,revision:expectedRevision+1};});
 }
 /** Record what a tool, a search console export or a person observed. The method is mandatory and kept with the value. */
 observe(input:{keywordId:string;metric:string;value:number;method:string;source:string;region?:string;observedOn:string},by:string,now:string){
  const who=actor(by),at=iso(now),metric=oneOf(input?.metric,metrics,'invalid_observation','Metric'),method=oneOf(input.method,methods,'invalid_observation','Method'),source=text(input.source,200,'invalid_observation','Source');
  const value=whole(input.value,0,1e12,'invalid_observation','Value');if(!isDate(input.observedOn))bad('invalid_observation','The observation date is invalid.');
  if(input.observedOn>at.slice(0,10))bad('invalid_observation','An observation cannot be in the future.');
  return this.tx(()=>{if(!this.get('SELECT 1 FROM kw_keywords WHERE tenant_id=? AND id=?',this.tenant,validId(input.keywordId)))bad('not_found','Keyword not found.');
   const id=newId();this.run('INSERT INTO kw_observations(tenant_id,id,keyword_id,metric,value,method,source,region,observed_on,recorded_at,by_actor) VALUES(?,?,?,?,?,?,?,?,?,?,?)',this.tenant,id,input.keywordId,metric,value,method,source,optionalText(input.region,60)??null,input.observedOn,at,who);return {id};});
 }
 /** Latest value per metric with its method; measured values are preferred over newer estimates for the "measured" column. */
 report(){
  return this.all('SELECT * FROM kw_keywords WHERE tenant_id=? ORDER BY priority DESC,cluster,phrase',this.tenant).map((k:Row)=>{
   const latest=(metric:string,methodFilter?:string)=>{const r=this.get(`SELECT value,method,source,observed_on FROM kw_observations WHERE tenant_id=? AND keyword_id=? AND metric=? ${methodFilter?'AND method=?':''} ORDER BY observed_on DESC,rowid DESC LIMIT 1`,this.tenant,String(k.id),metric,...(methodFilter?[methodFilter]:[]));return r?{value:Number(r.value),method:String(r.method),source:String(r.source),observedOn:String(r.observed_on)}:null;};
   const out:Record<string,unknown>={id:String(k.id),phrase:String(k.phrase),locale:String(k.locale),intent:String(k.intent),cluster:k.cluster?String(k.cluster):null,priority:Number(k.priority),targetPage:k.target_page?String(k.target_page):null,revision:Number(k.revision)};
   for(const m of metrics){const any=latest(m),measured=latest(m,'measured');out[m]=any?{...any,label:any.method==='measured'?'measured':any.method==='estimated'?'estimate':'manual note'}:{value:null,label:'unknown'};out[m+':measured']=measured?.value??null;}
   return out;});
 }
 clusters(){const out:Record<string,{keywords:number;intents:Record<string,number>}>={};for(const k of this.report()){const c=String(k.cluster??'(none)'),o=out[c]??={keywords:0,intents:{}};o.keywords++;o.intents[String(k.intent)]=(o.intents[String(k.intent)]??0)+1;}return out;}
 history(keywordId:string){validId(keywordId);return this.all('SELECT metric,value,method,source,region,observed_on,by_actor FROM kw_observations WHERE tenant_id=? AND keyword_id=? ORDER BY observed_on DESC,rowid DESC LIMIT 500',this.tenant,keywordId).map(r=>({metric:String(r.metric),value:Number(r.value),method:String(r.method),source:String(r.source),region:r.region?String(r.region):null,observedOn:String(r.observed_on),by:String(r.by_actor)}));}
}
