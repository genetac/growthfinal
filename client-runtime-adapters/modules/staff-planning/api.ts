import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {StaffPlanningStore} from './store.ts';

export const store=()=>moduleStore('staff-planning',(db,tenant)=>new StaffPlanningStore(db,tenant));
type B=Record<string,unknown>;
export const api:ModuleApi<StaffPlanningStore>={
 module:'staff-planning',permission:'users',
 queries:{
  rota:{run:({store,now,owner},p)=>({shifts:store.rota(p.get('from')||now.slice(0,10),Number(p.get('days')||'7'),!owner)})},
  timesheet:{run:({store,now},p)=>({entries:store.timesheet(p.get('from')||now.slice(0,10),p.get('to')||now.slice(0,10),p.get('state')||undefined)})},
  'approved-hours':{owner:true,run:({store},p)=>store.approvedHours(String(p.get('from')||''),String(p.get('to')||''))},
 },
 commands:{
  'set-zone':{owner:true,fields:['zone'],run:({store},b:B)=>store.setZone(String(b.zone))},
  'save-person':{owner:true,fields:['id','person','revision'],run:({store},b:B)=>store.savePerson(String(b.id),b.person as never,b.revision as number)},
  'add-shift':{owner:true,fields:['staffId','date','start','end','role','location'],run:({store,now},b:B)=>{const {action:_a,...rest}=b;return store.addShift(rest as never,now);}},
  publish:{owner:true,fields:['from','to'],run:({store},b:B)=>store.publish(String(b.from),String(b.to))},
  'cancel-shift':{owner:true,fields:['id','revision'],run:({store},b:B)=>store.cancelShift(String(b.id),b.revision as number)},
  'clock-in':{fields:['staffId','requestKey'],run:({store,now},b:B)=>store.clockIn(String(b.staffId),now,String(b.requestKey))},
  'clock-out':{fields:['staffId','breakMin','note'],run:({store,now},b:B)=>store.clockOut(String(b.staffId),(b.breakMin as number)??0,b.note as string|undefined,now)},
  'add-time':{fields:['staffId','date','start','end','breakMin','note'],run:({store,now},b:B)=>{const {action:_a,...rest}=b;return store.addTime(rest as never,now);}},
  decide:{owner:true,fields:['id','decision','revision'],run:({store,actor},b:B)=>store.decide(String(b.id),b.decision as 'approved',b.revision as number,actor)},
 },
 ui:{title:'Rota and time',intro:'The owner plans and publishes shifts; staff see published shifts and record time. A person cannot be in two shifts or two time records at once. Only owner-approved time appears in the hours export; payroll is calculated elsewhere.',
  views:[{query:'rota',title:'Rota',params:[{name:'from',label:'From',kind:'date'},{name:'days',label:'Days',kind:'number'}],columns:[{key:'date',label:'Date'},{key:'start',label:'Start'},{key:'end',label:'End'},{key:'name',label:'Staff'},{key:'role',label:'Role'},{key:'location',label:'Location'},{key:'state',label:'State'}],rowActions:[{command:'cancel-shift',label:'Cancel',owner:true,confirm:'Cancel this shift?',map:{id:'id',revision:'revision'}}]},
   {query:'timesheet',title:'Time records',params:[{name:'from',label:'From',kind:'date'},{name:'to',label:'To',kind:'date'},{name:'state',label:'State',kind:'select',options:['open','submitted','approved','rejected']}],columns:[{key:'date',label:'Date'},{key:'name',label:'Staff'},{key:'start',label:'In'},{key:'end',label:'Out'},{key:'breakMin',label:'Break'},{key:'minutes',label:'Minutes'},{key:'state',label:'State'},{key:'note',label:'Note'}],
    rowActions:[{command:'decide',label:'Decide',owner:true,fields:[{name:'decision',label:'Decision',kind:'select',options:['approved','rejected'],required:true}],map:{id:'id',revision:'revision'}}]},
   {query:'approved-hours',title:'Approved hours (owner)',params:[{name:'from',label:'From',kind:'date',required:true},{name:'to',label:'To',kind:'date',required:true}],columns:[{key:'name',label:'Staff'},{key:'hours',label:'Hours'},{key:'entries',label:'Entries'}]}],
  forms:[{command:'clock-in',title:'Clock in',fields:[{name:'staffId',label:'Staff ID',kind:'text',required:true},{name:'requestKey',label:'',kind:'key'}],submit:'Clock in'},
   {command:'clock-out',title:'Clock out',fields:[{name:'staffId',label:'Staff ID',kind:'text',required:true},{name:'breakMin',label:'Break minutes',kind:'number'},{name:'note',label:'Note',kind:'text'}],submit:'Clock out'},
   {command:'add-time',title:'Missed clocking',fields:[{name:'staffId',label:'Staff ID',kind:'text',required:true},{name:'date',label:'Date',kind:'date',required:true},{name:'start',label:'Start',kind:'text',required:true,hint:'09:00'},{name:'end',label:'End',kind:'text',required:true,hint:'17:00'},{name:'breakMin',label:'Break minutes',kind:'number',required:true},{name:'note',label:'Reason',kind:'text',required:true}],submit:'Submit'},
   {command:'add-shift',owner:true,title:'Add a shift (owner)',fields:[{name:'staffId',label:'Staff ID',kind:'text',required:true},{name:'date',label:'Date',kind:'date',required:true},{name:'start',label:'Start',kind:'text',required:true,hint:'09:00'},{name:'end',label:'End',kind:'text',required:true,hint:'17:00'},{name:'role',label:'Role',kind:'text'},{name:'location',label:'Location',kind:'text'}]},
   {command:'publish',owner:true,title:'Publish shifts (owner)',fields:[{name:'from',label:'From',kind:'date',required:true},{name:'to',label:'To',kind:'date',required:true}],submit:'Publish'},
   {command:'save-person',owner:true,title:'Staff member (owner)',fields:[{name:'id',label:'Staff ID',kind:'text',required:true},{name:'person.name',label:'Name',kind:'text',required:true},{name:'person.role',label:'Role',kind:'text',required:true},{name:'person.active',label:'Active',kind:'checkbox'},{name:'revision',label:'Current revision (0 for new)',kind:'number',required:true}]},
   {command:'set-zone',owner:true,title:'Time zone (owner)',fields:[{name:'zone',label:'Time zone',kind:'text',required:true,hint:'Europe/Vilnius'}]}]},
};
