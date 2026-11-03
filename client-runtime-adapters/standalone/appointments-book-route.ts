import {appointmentsRuntime} from '@/lib/growth-appointments-runtime';
import {readAppointmentJson,appointmentFailure,onlyFields} from '@/lib/growth-appointments-http';
import {requireClientModule} from '@/lib/growth-modules';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const headers={'Cache-Control':'no-store'};
/** Book, view or cancel. The caller-generated token is the customer's private manage key and stays out of URLs. */
export async function POST(req:Request){
 const disabled=requireClientModule('appointments');if(disabled)return disabled;
 try{
  const store=appointmentsRuntime(),now=new Date().toISOString(),limit=store.consumePublicLimit(now);
  if(limit.limited)return Response.json({error:'Too many requests. Please try again shortly.'},{status:429,headers:{...headers,'Retry-After':String(limit.retryAfterSec)}});
  const body=await readAppointmentJson(req);
  if(body.action==='view'||body.action==='cancel'){
   onlyFields(body,['action','requestKey']);
   if(body.action==='view'){const booking=store.findByToken(String(body.requestKey));return booking?Response.json({booking},{headers}):Response.json({error:'Booking not found.'},{status:404,headers});}
   return Response.json(store.cancelByToken(String(body.requestKey),now),{headers});
  }
  onlyFields(body,['serviceId','resourceId','start','requestKey','customer','website']);
  if(body.website!==undefined&&body.website!=='')return Response.json({error:'Invalid request.'},{status:400,headers});
  return Response.json(store.book({serviceId:String(body.serviceId),resourceId:String(body.resourceId),start:String(body.start),requestKey:String(body.requestKey),customer:body.customer},now),{headers});
 }catch(e){return appointmentFailure(e);}
}
