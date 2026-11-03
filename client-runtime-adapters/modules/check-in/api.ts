import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {CheckInStore} from './store.ts';

export const store=()=>moduleStore('check-in',(db,tenant)=>new CheckInStore(db,tenant));
type B=Record<string,unknown>;
const day=(now:string,p:URLSearchParams)=>p.get('date')||now.slice(0,10);
export const api:ModuleApi<CheckInStore>={
 module:'check-in',permission:'orders',
 queries:{
  today:{run:({store,now},p)=>({checkins:store.list(day(now,p),p.get('location')||undefined,p.get('zone')||'UTC'),counts:store.counts(day(now,p),p.get('zone')||'UTC')})},
  export:{owner:true,run:({store},p)=>({checkins:store.exportFor(String(p.get('email')||''))})},
 },
 commands:{
  'check-in':{fields:['name','email','location','member','override','windowMinutes'],run:({store,actor,now},b:B)=>{const {action:_a,...rest}=b;return store.checkIn(rest as never,actor,now);}},
  'erase-person':{owner:true,fields:['email'],run:({store,actor,now},b:B)=>store.eraseFor(String(b.email),actor,now)},
 },
 ui:{title:'Front-desk check-in',intro:'Record each arrival. A repeat within the window is not counted twice. Member check-ins are verified against memberships when that module is installed; otherwise they are recorded as manual. An override always needs a reason.',
  views:[{query:'today',title:'Arrivals',params:[{name:'date',label:'Date',kind:'date'},{name:'location',label:'Location',kind:'text'},{name:'zone',label:'Time zone',kind:'text',hint:'Europe/Vilnius'}],columns:[{key:'at',label:'Time'},{key:'name',label:'Name'},{key:'kind',label:'Kind'},{key:'entitlement',label:'Entitlement'},{key:'override',label:'Override'},{key:'location',label:'Location'},{key:'by',label:'By'}]}],
  forms:[{command:'check-in',title:'Check someone in',fields:[{name:'location',label:'Location',kind:'text',required:true,hint:'Front desk'},{name:'name',label:'Name',kind:'text'},{name:'email',label:'Email',kind:'email'},{name:'member',label:'Member',kind:'checkbox'},{name:'override',label:'Override reason (if not entitled)',kind:'text'}],submit:'Check in',done:'Checked in'},
   {command:'erase-person',owner:true,title:'Erase a person (owner)',fields:[{name:'email',label:'Email',kind:'email',required:true}],submit:'Erase'}]},
};
