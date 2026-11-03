import {intakeRuntime} from '@/lib/growth-intake-runtime';
import {readIntakeJson,intakeFailure} from '@/lib/growth-intake-http';
import {requireClientModule} from '@/lib/growth-modules';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export async function POST(req:Request){
 const disabled=requireClientModule('intake');if(disabled)return disabled;
 try{
  const store=intakeRuntime(),now=new Date().toISOString(),limit=store.consumePublicLimit(now);
  if(limit.limited)return Response.json({error:'Too many requests. Please try again shortly.'},{status:429,headers:{'Cache-Control':'no-store','Retry-After':String(limit.retryAfterSec)}});
  const body=await readIntakeJson(req) as Record<string,unknown>;
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['formId','requestKey','answers','website'].includes(k))||typeof body.formId!=='string'||typeof body.requestKey!=='string'||(body.website!==undefined&&body.website!==''))return Response.json({error:'Invalid request.'},{status:400,headers:{'Cache-Control':'no-store'}});
  return Response.json(store.submit(body.formId,body.requestKey,body.answers,now),{headers:{'Cache-Control':'no-store'}});
 }catch(e){return intakeFailure(e);}
}
