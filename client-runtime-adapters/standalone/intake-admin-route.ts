import {can,cmsActor,isAdmin} from '@/lib/auth';
import {intakeRuntime} from '@/lib/growth-intake-runtime';
import {readIntakeJson,sameIntakeOrigin,intakeFailure} from '@/lib/growth-intake-http';
import {requireClientModule} from '@/lib/growth-modules';
import type {IntakeFormInput,IntakeSubmissionState} from '@/lib/growth-intake-store';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const headers={'Cache-Control':'no-store'};
export async function GET(req:Request){
 const disabled=requireClientModule('intake');if(disabled)return disabled;
 if(!(await can('customers')))return Response.json({error:'Unauthorized.'},{status:401,headers});
 try{
  const store=intakeRuntime(),url=new URL(req.url),id=url.searchParams.get('form'),submissionId=url.searchParams.get('submission');
  if(submissionId){if(!(await isAdmin()))return Response.json({error:'Owner permission required.'},{status:403,headers});const submission=store.getSubmission(submissionId);return submission?Response.json({submission},{headers}):Response.json({error:'Request not found.'},{status:404,headers});}
  if(id){const form=store.getForm(id,true);return form?Response.json({form},{headers}):Response.json({error:'Form not found.'},{status:404,headers});}
  const submissions=store.list(url.searchParams.get('before'));
  return Response.json({forms:store.listForms(),submissions,nextBefore:submissions.length===50?submissions[submissions.length-1].id:null},{headers});
 }catch(e){return intakeFailure(e);}
}
export async function POST(req:Request){
 const disabled=requireClientModule('intake');if(disabled)return disabled;
 if(!(await can('customers')))return Response.json({error:'Unauthorized.'},{status:401,headers});
 if(!sameIntakeOrigin(req))return Response.json({error:'Invalid request origin.'},{status:403,headers});
 try{
  const b=await readIntakeJson(req,65_536) as Record<string,unknown>;
  if(!b||typeof b!=='object'||Array.isArray(b))return Response.json({error:'Invalid request.'},{status:400,headers});
  const allowed=b.action==='save-form'?['action','id','form','revision']:b.action==='move'?['action','id','state','revision']:b.action==='erase'?['action','id']:[];
  if(!allowed.length||Object.keys(b).some(k=>!allowed.includes(k))||typeof b.id!=='string')return Response.json({error:'Invalid action or fields.'},{status:400,headers});
  if((b.action==='save-form'||b.action==='erase')&&!(await isAdmin()))return Response.json({error:'Owner permission required.'},{status:403,headers});
  const store=intakeRuntime(),by=await cmsActor(),now=new Date().toISOString();
  const result=b.action==='save-form'?store.saveForm(b.id,b.form as IntakeFormInput,b.revision as number,by,now):b.action==='move'?store.move(b.id,b.state as IntakeSubmissionState,b.revision as number,by,now):store.erase(b.id,by,now);
  return Response.json(result,{headers});
 }catch(e){return intakeFailure(e);}
}
