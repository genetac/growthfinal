import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {ClassesStore} from './store.ts';

export const store=()=>moduleStore('classes',(db,tenant)=>new ClassesStore(db,tenant));
type B=Record<string,unknown>;
export const api:ModuleApi<ClassesStore>={
 module:'classes',permission:'orders',publicLimit:30,
 queries:{
  timetable:{run:({store,now},p)=>({sessions:store.timetable(p.get('from')||now.slice(0,10),Number(p.get('days')||'7'),now)})},
  roster:{run:({store},p)=>({roster:store.roster(String(p.get('sessionId')||''))})},
  export:{owner:true,run:({store},p)=>({bookings:store.exportFor(String(p.get('email')||''))})},
 },
 commands:{
  'save-settings':{owner:true,fields:['zone','published'],run:({store,now},b:B)=>store.saveSettings(String(b.zone),b.published as boolean,now)},
  'save-type':{owner:true,fields:['id','type','revision'],run:({store},b:B)=>store.saveType(String(b.id),b.type,b.revision as number)},
  schedule:{owner:true,fields:['typeId','weekdays','time','from','to','capacity','instructor'],run:({store,now},b:B)=>{const {action:_a,...rest}=b;return store.schedule(rest as never,now);}},
  'set-capacity':{fields:['sessionId','capacity','revision'],run:({store,now},b:B)=>store.setCapacity(String(b.sessionId),b.capacity as number,b.revision as number,now)},
  'cancel-session':{owner:true,fields:['sessionId','revision'],run:({store,now},b:B)=>store.cancelSession(String(b.sessionId),b.revision as number,now)},
  book:{fields:['sessionId','name','email','key'],run:({store,actor,now},b:B)=>{const {action:_a,...rest}=b;return store.book(rest as never,now,actor);}},
  cancel:{fields:['id'],run:({store,actor,now},b:B)=>store.staffCancel(String(b.id),actor,now)},
  mark:{fields:['id','state'],run:({store,actor,now},b:B)=>store.mark(String(b.id),b.state as 'attended',actor,now)},
  'erase-person':{owner:true,fields:['email'],run:({store,now},b:B)=>store.eraseFor(String(b.email),now)},
 },
 publicQueries:{timetable:{run:({store,now},p)=>({sessions:store.timetable(p.get('from')||now.slice(0,10),Math.min(14,Number(p.get('days')||'7')),now).filter(s=>s.state==='scheduled'&&!s.past).map(({revision:_r,...s})=>s)})}},
 publicCommands:{
  book:{fields:['sessionId','name','email','key'],run:({store,now},b:B)=>{const {action:_a,...rest}=b;return store.book(rest as never,now);}},
  view:{fields:['key'],run:({store},b:B)=>store.view(String(b.key))},
  cancel:{fields:['key'],run:({store,now},b:B)=>store.cancelByKey(String(b.key),now)},
 },
 publicUi:{title:'Class timetable',intro:'Book a place. If a class is full you join the waitlist and move up automatically when a place frees. Keep the confirmation reference to cancel.',
  views:[{query:'timetable',title:'Upcoming classes',params:[{name:'from',label:'From',kind:'date'}],columns:[{key:'local.date',label:'Date'},{key:'local.time',label:'Time'},{key:'title',label:'Class'},{key:'instructor',label:'With'},{key:'placesLeft',label:'Places left'},{key:'waitlisted',label:'Waitlist'}],
   rowActions:[{command:'book',label:'Book',fields:[{name:'name',label:'Name',kind:'text',required:true},{name:'email',label:'Email',kind:'email',required:true},{name:'key',label:'',kind:'key'}],map:{sessionId:'id'}}]}],forms:[]},
 ui:{title:'Classes',intro:'Sessions have a capacity; when full, people join a waitlist and exactly one is promoted for each freed place. Members-only classes check memberships when that module is installed. No message is sent; inform people yourself when a session is cancelled.',
  views:[{query:'timetable',title:'Timetable',params:[{name:'from',label:'From',kind:'date'},{name:'days',label:'Days',kind:'number'}],columns:[{key:'local.date',label:'Date'},{key:'local.time',label:'Time'},{key:'title',label:'Class'},{key:'capacity',label:'Capacity'},{key:'booked',label:'Booked'},{key:'waitlisted',label:'Waitlist'},{key:'state',label:'State'}],
   rowActions:[{command:'set-capacity',label:'Capacity',fields:[{name:'capacity',label:'New capacity',kind:'number',required:true}],map:{sessionId:'id',revision:'revision'}},{command:'cancel-session',label:'Cancel session',owner:true,confirm:'Cancel this session for everyone?',map:{sessionId:'id',revision:'revision'}}]},
   {query:'roster',title:'Roster',params:[{name:'sessionId',label:'Session ID',kind:'text',required:true}],columns:[{key:'name',label:'Name'},{key:'email',label:'Email'},{key:'state',label:'State'},{key:'position',label:'Waitlist #'}],
    rowActions:[{command:'mark',label:'Attended',map:{id:'id'},fields:[{name:'state',label:'Mark',kind:'select',options:['attended','no_show'],required:true}]},{command:'cancel',label:'Cancel',confirm:'Cancel this place?',map:{id:'id'}}]}],
  forms:[{command:'save-settings',owner:true,title:'Settings (owner)',fields:[{name:'zone',label:'Time zone',kind:'text',required:true,hint:'Europe/Vilnius'},{name:'published',label:'Public bookings open',kind:'checkbox'}]},
   {command:'save-type',owner:true,title:'Class type (owner)',fields:[{name:'id',label:'Type ID',kind:'text',required:true},{name:'type.title',label:'Title',kind:'text',required:true},{name:'type.durationMin',label:'Minutes',kind:'number',required:true},{name:'type.capacity',label:'Default capacity',kind:'number',required:true},{name:'type.instructor',label:'Instructor',kind:'text'},{name:'type.membersOnly',label:'Members only',kind:'checkbox'},{name:'type.notice',label:'Privacy notice',kind:'textarea',required:true},{name:'revision',label:'Current revision (0 for new)',kind:'number',required:true}]},
   {command:'schedule',owner:true,title:'Schedule sessions (owner)',fields:[{name:'typeId',label:'Type ID',kind:'text',required:true},{name:'weekdays',label:'Weekdays',kind:'list',required:true,hint:'mon, wed'},{name:'time',label:'Start time',kind:'text',required:true,hint:'18:30'},{name:'from',label:'From',kind:'date',required:true},{name:'to',label:'To',kind:'date',required:true}]},
   {command:'book',title:'Book someone in',fields:[{name:'sessionId',label:'Session ID',kind:'text',required:true},{name:'name',label:'Name',kind:'text',required:true},{name:'email',label:'Email',kind:'email',required:true},{name:'key',label:'',kind:'key'}],submit:'Book'}]},
};
