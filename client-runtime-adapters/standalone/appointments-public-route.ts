import {appointmentsRuntime} from '@/lib/growth-appointments-runtime';
import {appointmentFailure} from '@/lib/growth-appointments-http';
import {requireClientModule} from '@/lib/growth-modules';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const headers={'Cache-Control':'no-store'};
/** Public catalogue, or free slots when a service is given. Never exposes customer details. */
export async function GET(req:Request){
 const disabled=requireClientModule('appointments');if(disabled)return disabled;
 try{
  const store=appointmentsRuntime(),url=new URL(req.url),service=url.searchParams.get('service');
  if(!service){const catalogue=store.publicCatalogue();return catalogue?Response.json({catalogue},{headers}):Response.json({error:'Booking is unavailable.'},{status:404,headers});}
  if(!store.publicCatalogue())return Response.json({error:'Booking is unavailable.'},{status:404,headers});
  const days=Number(url.searchParams.get('days')||'7'),resource=url.searchParams.get('resource')||undefined;
  return Response.json({slots:store.slots(service,url.searchParams.get('from')||'',days,new Date().toISOString(),resource)},{headers});
 }catch(e){return appointmentFailure(e);}
}
