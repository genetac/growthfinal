import {intakeRuntime} from '@/lib/growth-intake-runtime';
import {intakeFailure} from '@/lib/growth-intake-http';
import {requireClientModule} from '@/lib/growth-modules';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export async function GET(req:Request){
 const disabled=requireClientModule('intake');if(disabled)return disabled;
 try{
  const id=new URL(req.url).searchParams.get('id')||'';
  if(!/^[a-z][a-z0-9_-]{0,63}$/.test(id))return Response.json({error:'Form unavailable.'},{status:404,headers:{'Cache-Control':'no-store'}});
  const form=intakeRuntime().getForm(id);return form?Response.json({form},{headers:{'Cache-Control':'no-store'}}):Response.json({error:'Form unavailable.'},{status:404,headers:{'Cache-Control':'no-store'}});
 }catch(e){return intakeFailure(e);}
}
