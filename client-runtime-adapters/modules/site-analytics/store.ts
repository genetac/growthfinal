/** First-party analytics: allow-listed events from the client's own site, recorded only with analytics consent, without IP address,
 * user agent or cookies. Collection periods are recorded, so a day without collection is unknown, never zero. */
import type {DatabaseSync} from 'node:sqlite';
import {ScopedStore,bad,text,optionalText,whole,iso,isDate,oneOf,sha,plain,onlyKeys,type Row} from '../../kernel/node/kernel.ts';
import {addDays} from '../../kernel/node/time.ts';

type Settings={events:string[];goals:Record<string,string>;collecting:boolean};
const clean=(v:unknown,max:number)=>{const s=optionalText(v,max);return s?s.toLowerCase().replace(/[^a-z0-9._-]/g,'').slice(0,max)||null:null;};
export class SiteAnalyticsStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS analytics_settings (tenant_id TEXT PRIMARY KEY, settings_json TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS analytics_periods (tenant_id TEXT NOT NULL, started_on TEXT NOT NULL, stopped_on TEXT, PRIMARY KEY(tenant_id,started_on));
   CREATE TABLE IF NOT EXISTS analytics_daily (tenant_id TEXT NOT NULL, day TEXT NOT NULL, event TEXT NOT NULL, path TEXT NOT NULL, source TEXT NOT NULL, medium TEXT NOT NULL, campaign TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(tenant_id,day,event,path,source,medium,campaign));
   CREATE TABLE IF NOT EXISTS analytics_seen (tenant_id TEXT NOT NULL, event_hash TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY(tenant_id,event_hash));`);
 }
 /** Turning collection on or off records a period boundary on that day. */
 configure(input:unknown,now:string){
  const s=onlyKeys(plain(input,'invalid_settings'),['events','goals','collecting'],'invalid_settings');if(typeof s.collecting!=='boolean')bad('invalid_settings','Collecting must be true or false.');
  if(!Array.isArray(s.events)||!s.events.length||s.events.length>50)bad('invalid_settings','List 1–50 event names.');
  const events=[...new Set((s.events as unknown[]).map(e=>{const n=clean(e,40);if(!n)bad('invalid_settings','Event names use letters, digits, dot, dash and underscore.');return n!;}))];
  const goals=Object.fromEntries(Object.entries(plain(s.goals??{},'invalid_settings')).map(([g,e])=>{const n=clean(e,40);if(!n||!events.includes(n))bad('invalid_settings','Each goal must name an allowed event.');return [text(g,60,'invalid_settings','Goal'),n!];}));
  const day=iso(now).slice(0,10);
  return this.tx(()=>{const prev=this.get('SELECT settings_json FROM analytics_settings WHERE tenant_id=?',this.tenant),was=prev?(JSON.parse(String(prev.settings_json)) as Settings).collecting:false;
   this.run('INSERT INTO analytics_settings(tenant_id,settings_json) VALUES(?,?) ON CONFLICT(tenant_id) DO UPDATE SET settings_json=excluded.settings_json',this.tenant,JSON.stringify({events,goals,collecting:s.collecting}));
   if(!was&&s.collecting)this.run('INSERT INTO analytics_periods(tenant_id,started_on) VALUES(?,?) ON CONFLICT DO NOTHING',this.tenant,day);
   if(was&&!s.collecting)this.run('UPDATE analytics_periods SET stopped_on=? WHERE tenant_id=? AND stopped_on IS NULL',day,this.tenant);
   return {events,goals,collecting:s.collecting};});
 }
 private settings():Settings{const r=this.get('SELECT settings_json FROM analytics_settings WHERE tenant_id=?',this.tenant);return r?JSON.parse(String(r.settings_json)):{events:[],goals:{},collecting:false};}
 /** Record one event. Without consent or outside the allow-list nothing is stored; a repeated event ID counts once. */
 track(input:unknown,now:string){
  const e=onlyKeys(plain(input,'invalid_event'),['event','path','consent','eventId','source','medium','campaign'],'invalid_event'),s=this.settings();
  if(!s.collecting)return {recorded:false,reason:'not-collecting'};
  if(e.consent!==true)return {recorded:false,reason:'no-consent'};
  const event=clean(e.event,40);if(!event||!s.events.includes(event))return {recorded:false,reason:'not-allowed'};
  const rawPath=String(e.path??'/');if(rawPath.length>300||!rawPath.startsWith('/'))bad('invalid_event','Send the page path only.');
  const path=rawPath.split(/[?#]/)[0];const id=text(e.eventId,64,'invalid_event','Event ID'),day=iso(now).slice(0,10),hash=sha('analytics-event-v1:'+id);
  return this.tx(()=>{if(this.get('SELECT 1 FROM analytics_seen WHERE tenant_id=? AND event_hash=?',this.tenant,hash))return {recorded:false,reason:'duplicate'};
   this.run('INSERT INTO analytics_seen(tenant_id,event_hash,day) VALUES(?,?,?)',this.tenant,hash,day);
   this.run('INSERT INTO analytics_daily(tenant_id,day,event,path,source,medium,campaign,count) VALUES(?,?,?,?,?,?,?,1) ON CONFLICT DO UPDATE SET count=count+1',this.tenant,day,event,path,clean(e.source,60)??'(direct)',clean(e.medium,60)??'(none)',clean(e.campaign,80)??'(none)');
   this.run('DELETE FROM analytics_seen WHERE tenant_id=? AND day<?',this.tenant,addDays(day,-2));return {recorded:true};});
 }
 private covered(day:string){return !!this.get('SELECT 1 FROM analytics_periods WHERE tenant_id=? AND started_on<=? AND (stopped_on IS NULL OR stopped_on>?)',this.tenant,day,day);}
 /** Daily totals and goals; days outside a collection period are reported as unknown (null). */
 report(from:string,to:string){
  if(!isDate(from)||!isDate(to)||to<from||(Date.parse(to)-Date.parse(from))>366*86400000)bad('invalid_request','Choose a range of up to a year.');
  const s=this.settings(),days:{day:string;covered:boolean;events:Record<string,number|null>;goals:Record<string,number|null>}[]=[];
  for(let d=from;d<=to;d=addDays(d,1)){const covered=this.covered(d),counts:Record<string,number>={};
   for(const r of this.all('SELECT event,sum(count) n FROM analytics_daily WHERE tenant_id=? AND day=? GROUP BY event',this.tenant,d))counts[String(r.event)]=Number(r.n);
   days.push({day:d,covered,events:Object.fromEntries(s.events.map(e=>[e,covered?counts[e]??0:null])),goals:Object.fromEntries(Object.entries(s.goals).map(([g,e])=>[g,covered?counts[e]??0:null]))});}
  const sources=this.all('SELECT source,medium,campaign,sum(count) n FROM analytics_daily WHERE tenant_id=? AND day>=? AND day<=? GROUP BY source,medium,campaign ORDER BY n DESC LIMIT 50',this.tenant,from,to).map((r:Row)=>({source:String(r.source),medium:String(r.medium),campaign:String(r.campaign),events:Number(r.n)}));
  const unknownDays=days.filter(d=>!d.covered).length;
  return {days,sources,unknownDays,note:unknownDays?unknownDays+' day(s) had no collection; their numbers are unknown, not zero. Visitors without consent are never counted.':'Visitors without consent are never counted, so totals are a lower bound.'};
 }
 topPages(from:string,to:string,limit=20){whole(limit,1,200,'invalid_request','Limit');if(!isDate(from)||!isDate(to))bad('invalid_request','Choose dates.');return this.all("SELECT path,sum(count) n FROM analytics_daily WHERE tenant_id=? AND day>=? AND day<=? GROUP BY path ORDER BY n DESC LIMIT ?",this.tenant,from,to,limit).map(r=>({path:String(r.path),events:Number(r.n)}));}
 snippet(origin:string){const o=text(origin,200,'invalid_request','Origin');return {snippet:`<script>(()=>{const send=(event)=>{if(!window.growthAnalyticsConsent)return;fetch(${JSON.stringify(o)}+'/api/site-analytics',{method:'POST',headers:{'content-type':'application/json'},keepalive:true,body:JSON.stringify({action:'track',event,path:location.pathname,consent:true,eventId:crypto.randomUUID(),...Object.fromEntries(['source','medium','campaign'].map(k=>[k,new URLSearchParams(location.search).get('utm_'+k)||undefined]))})});};window.growthTrack=send;send('pageview');})();</script>`,note:'Set window.growthAnalyticsConsent=true only after the visitor accepts analytics in your consent banner.'};}
}
