import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {MembershipsStore} from './store.ts';

export const store=()=>moduleStore('memberships',(db,tenant)=>new MembershipsStore(db,tenant));
type B=Record<string,unknown>;
const today=(now:string,p:URLSearchParams)=>p.get('date')||now.slice(0,10);
export const api:ModuleApi<MembershipsStore>={
 module:'memberships',permission:'customers',
 queries:{
  list:{run:({store,now},p)=>({memberships:store.list(today(now,p))})},
  plans:{run:({store})=>({plans:store.plans()})},
  history:{run:({store},p)=>store.history(String(p.get('id')||''))},
  export:{owner:true,run:({store},p)=>store.exportFor(String(p.get('email')||''))},
 },
 commands:{
  'save-plan':{owner:true,fields:['id','plan','revision'],run:({store,now},b:B)=>store.savePlan(String(b.id),b.plan,b.revision as number,now)},
  enrol:{fields:['name','email','phone','planId','startsOn','requestKey'],run:({store,actor,now},b:B)=>{const {action:_a,...rest}=b;return store.enrol(rest as never,actor,now);}},
  renew:{fields:['id','days','revision'],run:({store,actor,now},b:B)=>store.renew(String(b.id),b.days as number,b.revision as number,actor,now)},
  pause:{fields:['id','on','revision'],run:({store,actor,now},b:B)=>store.pause(String(b.id),String(b.on),b.revision as number,actor,now)},
  resume:{fields:['id','on','revision'],run:({store,actor,now},b:B)=>store.resume(String(b.id),String(b.on),b.revision as number,actor,now)},
  cancel:{fields:['id','reason','revision'],run:({store,actor,now},b:B)=>store.cancel(String(b.id),String(b.reason),b.revision as number,actor,now)},
  'use-visit':{fields:['membershipId','onDate','reference','requestKey'],run:({store,actor,now},b:B)=>store.useVisit(b as never,actor,now)},
  'adjust-visits':{owner:true,fields:['membershipId','delta','reason'],run:({store,actor,now},b:B)=>store.adjustVisits(String(b.membershipId),b.delta as number,String(b.reason),actor,now)},
  'erase-member':{owner:true,fields:['email'],run:({store,actor,now},b:B)=>store.eraseMember(String(b.email),actor,now)},
 },
 ui:{title:'Memberships',intro:'Plans and memberships are managed by staff; payment is recorded wherever you take it. Expiry is computed from the dates, pausing extends the end date, and visit plans keep a ledger that is corrected, never edited.',
  views:[{query:'list',title:'Members',params:[{name:'date',label:'Status on',kind:'date'}],columns:[{key:'name',label:'Member'},{key:'plan',label:'Plan'},{key:'status',label:'Status'},{key:'startsOn',label:'From'},{key:'endsOn',label:'Until'},{key:'visitsLeft',label:'Visits left'}],
   rowActions:[{command:'use-visit',label:'Use visit',fields:[{name:'onDate',label:'Date',kind:'date',required:true},{name:'requestKey',label:'',kind:'key'}],map:{membershipId:'id'}},
    {command:'renew',label:'Renew',fields:[{name:'days',label:'Extra days',kind:'number',required:true}],map:{id:'id',revision:'revision'}},
    {command:'pause',label:'Pause',fields:[{name:'on',label:'From',kind:'date',required:true}],map:{id:'id',revision:'revision'}},
    {command:'resume',label:'Resume',fields:[{name:'on',label:'On',kind:'date',required:true}],map:{id:'id',revision:'revision'}},
    {command:'cancel',label:'Cancel',fields:[{name:'reason',label:'Reason',kind:'text',required:true}],map:{id:'id',revision:'revision'}}]},
   {query:'plans',title:'Plans',columns:[{key:'id',label:'ID'},{key:'title',label:'Plan'},{key:'kind',label:'Kind'},{key:'visits',label:'Visits'},{key:'durationDays',label:'Days'},{key:'active',label:'Offered'}]}],
  forms:[{command:'enrol',title:'Enrol a member',fields:[{name:'name',label:'Name',kind:'text',required:true},{name:'email',label:'Email',kind:'email'},{name:'phone',label:'Phone',kind:'text'},{name:'planId',label:'Plan ID',kind:'text',required:true},{name:'startsOn',label:'Starts on',kind:'date',required:true},{name:'requestKey',label:'',kind:'key'}],submit:'Enrol',done:'Member enrolled'},
   {command:'save-plan',owner:true,title:'Plan (owner)',fields:[{name:'id',label:'Plan ID',kind:'text',required:true},{name:'plan.title',label:'Title',kind:'text',required:true},{name:'plan.kind',label:'Kind',kind:'select',options:['unlimited','visits'],required:true},{name:'plan.visits',label:'Visits (visit plans)',kind:'number'},{name:'plan.durationDays',label:'Duration (days)',kind:'number',required:true},{name:'plan.active',label:'Offered',kind:'checkbox'},{name:'revision',label:'Current revision (0 for new)',kind:'number',required:true}]},
   {command:'erase-member',owner:true,title:'Erase a member (owner)',fields:[{name:'email',label:'Email',kind:'email',required:true}],submit:'Erase'}]},
};
