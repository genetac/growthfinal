import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {SiteAnalyticsStore} from './store.ts';

export const store=()=>moduleStore('site-analytics',(db,tenant)=>new SiteAnalyticsStore(db,tenant));
type B=Record<string,unknown>;
export const api:ModuleApi<SiteAnalyticsStore>={
 module:'site-analytics',permission:'content',publicLimit:600,
 queries:{
  report:{run:({store,now},p)=>store.report(p.get('from')||now.slice(0,8)+'01',p.get('to')||now.slice(0,10))},
  pages:{run:({store,now},p)=>({pages:store.topPages(p.get('from')||now.slice(0,8)+'01',p.get('to')||now.slice(0,10))})},
  snippet:{owner:true,run:({store},p)=>store.snippet(String(p.get('origin')||''))},
 },
 commands:{configure:{owner:true,fields:['settings'],run:({store,now},b:B)=>store.configure(b.settings,now)}},
 publicCommands:{track:{fields:['event','path','consent','eventId','source','medium','campaign'],run:({store,now},b:B)=>{const {action:_a,...rest}=b;return store.track(rest,now);}}},
 ui:{title:'Site analytics',intro:'First-party counts from your own site: only allow-listed events, only after analytics consent, with no IP address, device fingerprint or cookie stored. Days without collection are unknown, and visitors who decline are never counted, so totals are a lower bound.',
  views:[{query:'report',title:'Daily totals',params:[{name:'from',label:'From',kind:'date'},{name:'to',label:'To',kind:'date'}],columns:[{key:'day',label:'Day'},{key:'covered',label:'Collected'},{key:'events',label:'Events'},{key:'goals',label:'Goals'}]},
   {query:'pages',title:'Top pages',params:[{name:'from',label:'From',kind:'date'},{name:'to',label:'To',kind:'date'}],columns:[{key:'path',label:'Page'},{key:'events',label:'Events'}]}],
  forms:[{command:'configure',owner:true,title:'Settings (owner)',fields:[{name:'settings.events',label:'Allowed events',kind:'list',required:true,hint:'pageview, booking_started, booking_done'},{name:'settings.goals',label:'Goals (JSON)',kind:'json',hint:'{"Bookings":"booking_done"}'},{name:'settings.collecting',label:'Collecting',kind:'checkbox'}]}]},
};
