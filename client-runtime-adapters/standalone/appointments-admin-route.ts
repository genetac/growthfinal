import {can,cmsActor,isAdmin} from '@/lib/auth';
import {appointmentsRuntime} from '@/lib/growth-appointments-runtime';
import {readAppointmentJson,sameAppointmentOrigin,appointmentFailure,onlyFields} from '@/lib/growth-appointments-http';
import {requireClientModule} from '@/lib/growth-modules';
import type {AppointmentSettingsInput,AppointmentResourceInput,AppointmentServiceInput} from '@/lib/growth-appointments-store';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const headers={'Cache-Control':'no-store'};
// Front-desk staff with order permission run the calendar; configuration, erasure and access export are owner actions.
const ownerActions=['save-settings','save-resource','save-service','erase','export'];
const fields:Record<string,string[]>={'save-settings':['action','settings','revision'],'save-resource':['action','id','resource','revision'],'save-service':['action','id','service','revision'],cancel:['action','id','revision'],reschedule:['action','id','resourceId','start','revision'],erase:['action','id'],export:['action','email']};
export async function GET(req:Request){
 const disabled=requireClientModule('appointments');if(disabled)return disabled;
 if(!(await can('orders')))return Response.json({error:'Unauthorized.'},{status:401,headers});
 try{
  const store=appointmentsRuntime(),url=new URL(req.url),id=url.searchParams.get('booking');
  if(id){const booking=store.getBooking(id);return booking?Response.json({booking},{headers}):Response.json({error:'Booking not found.'},{status:404,headers});}
  const from=url.searchParams.get('from')||new Date().toISOString(),to=url.searchParams.get('to')||new Date(Date.parse(from)+7*86_400_000).toISOString();
  return Response.json({configuration:store.listConfiguration(),bookings:store.list(from,to,url.searchParams.get('resource')||undefined)},{headers});
 }catch(e){return appointmentFailure(e);}
}
export async function POST(req:Request){
 const disabled=requireClientModule('appointments');if(disabled)return disabled;
 if(!(await can('orders')))return Response.json({error:'Unauthorized.'},{status:401,headers});
 if(!sameAppointmentOrigin(req))return Response.json({error:'Invalid request origin.'},{status:403,headers});
 try{
  const b=await readAppointmentJson(req,32_768),action=String(b.action);
  if(!fields[action])return Response.json({error:'Invalid action.'},{status:400,headers});
  onlyFields(b,fields[action]);
  if(ownerActions.includes(action)&&!(await isAdmin()))return Response.json({error:'Owner permission required.'},{status:403,headers});
  const store=appointmentsRuntime(),by=await cmsActor(),now=new Date().toISOString(),id=String(b.id??''),revision=b.revision as number;
  const result=action==='save-settings'?store.saveSettings(b.settings as AppointmentSettingsInput,revision,by,now)
   :action==='save-resource'?store.saveResource(id,b.resource as AppointmentResourceInput,revision,by,now)
   :action==='save-service'?store.saveService(id,b.service as AppointmentServiceInput,revision,by,now)
   :action==='cancel'?store.cancel(id,revision,by,now)
   :action==='reschedule'?store.reschedule(id,String(b.resourceId),String(b.start),revision,by,now)
   :action==='erase'?store.erase(id,by,now)
   :{bookings:store.exportFor(String(b.email))};
  return Response.json(result,{headers});
 }catch(e){return appointmentFailure(e);}
}
