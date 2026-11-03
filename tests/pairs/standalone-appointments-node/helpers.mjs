import {stripTypeScriptTypes} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {SqliteAppointments} from '../../../client-runtime-adapters/standalone/appointments-node.ts';
import {readAppointmentJson,sameAppointmentOrigin,appointmentFailure,onlyFields} from '../../../client-runtime-adapters/standalone/appointments-http.ts';
import {build} from '../../helpers/standalone-crm.mjs';

/** Runs the generated route source against a real SQLite store, with authentication and module guards injected. */
export function fixture(t){
 const generated=build('node',['appointments']),db=new DatabaseSync(':memory:'),store=new SqliteAppointments(db,'local');store.migrate();t.after(()=>db.close());
 function route(path,{enabled=true,authorized=true,owner=true}={}){
  let source=generated.text(path).replace(/^import .*;\s*$/gm,'').replace(/^export const .*;\s*$/gm,'').replace(/export async function /g,'async function ');
  source=stripTypeScriptTypes(source);
  const methods=[...source.matchAll(/async function (GET|POST)\(/g)].map(m=>m[1]);
  return new Function('appointmentsRuntime','requireClientModule','readAppointmentJson','sameAppointmentOrigin','appointmentFailure','onlyFields','can','cmsActor','isAdmin',source+'\nreturn {'+methods.join(',')+'};')(
   ()=>store,()=>enabled?null:Response.json({error:'disabled'},{status:404}),readAppointmentJson,sameAppointmentOrigin,appointmentFailure,onlyFields,async()=>authorized,async()=>owner?'owner':'staff',async()=>owner);
 }
 return {generated,db,store,route};
}
export function request(path,body,origin='https://client.test'){
 return new Request('https://client.test'+path,{method:body?'POST':'GET',headers:body?{'content-type':'application/json',...(origin?{origin}:{})}:{},body:body?JSON.stringify(body):undefined});
}
const day=n=>new Date(Date.now()+n*86_400_000).toISOString().slice(0,10);
/** Every weekday open all day in UTC, so the public routes have free slots relative to the real clock. */
export async function configure(admin){
 const all=Object.fromEntries(['mon','tue','wed','thu','fri','sat','sun'].map(d=>[d,[['08:00','18:00']]]));
 for(const body of [
  {action:'save-settings',revision:0,settings:{timeZone:'UTC',slotStepMin:30,minNoticeMin:0,horizonDays:30,notice:'Used only to manage your appointment.',published:true}},
  {action:'save-resource',id:'room-1',revision:0,resource:{name:'Room 1',active:true,weekly:all,closedDates:[]}},
  {action:'save-service',id:'consult',revision:0,service:{title:'Consultation',durationMin:60,bufferBeforeMin:0,bufferAfterMin:0,resourceIds:['room-1'],published:true}},
 ]){const r=await admin.POST(request('/api/admin/appointments',body));if(r.status!==200)throw Error(JSON.stringify(await r.json()));}
 return {from:day(2)};
}
export const customer={name:'Ada',email:'ada@example.test'};
