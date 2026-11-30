'use client';
import type {BusinessCaseView} from '@/lib/business-case';

/** Browser helpers shared by the Case bar and the module workspace, so both show the same persisted case. */
export const CASE_CHANGED_EVENT='growth-case-changed';
export type CaseRequestError=Error&{status:number;code:string};

async function parse(response:Response):Promise<BusinessCaseView>{
  const body=await response.json().catch(()=>({error:'The business case could not be read.'})) as Record<string,unknown>;
  if(!response.ok){const error=new Error(String(body.error||'The business case could not be saved.')) as CaseRequestError;error.status=response.status;error.code=String(body.code||'');throw error;}
  return body as unknown as BusinessCaseView;
}

export async function fetchBusinessCase(businessId:string,signal?:AbortSignal){
  return parse(await fetch('/api/business-cases?businessId='+encodeURIComponent(businessId),{cache:'no-store',signal}));
}

/** `source` names the screen that sent the command, so it can ignore its own change notice. */
export async function businessCaseCommand(body:Record<string,unknown>,source=''){
  const view=await parse(await fetch('/api/business-cases',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}));
  window.dispatchEvent(new CustomEvent(CASE_CHANGED_EVENT,{detail:{businessId:view.business.id,revision:view.case?.revision??0,source}}));
  return view;
}
