import {createHash,createHmac,randomUUID} from 'node:crypto';
import type {Order} from '@prisma/client';
export function outcomeRequest(order:Order,kind:'created'|'paid',settings:{origin:string;token:string;businessId:string;currency:string}) {
 const target=new URL(settings.origin);if(target.protocol!=='https:'||target.username||target.password||target.pathname!=='/'||target.search||target.hash)throw Error('Use the canonical HTTPS Growth OS origin.');
 const secret=settings.token.match(/^gos_(?:test|live)\.[^.]+\.([^.]+)$/)?.[1];if(!secret)throw Error('A scoped Growth OS API token is required.');
 const eventId=createHash('sha256').update(`${settings.businessId}:${order.id}:${kind}`).digest('hex');
 const body=JSON.stringify({business_id:settings.businessId,receipt:{event_type:kind==='paid'?'sale.recorded':order.type==='reservation'?'booking.created':'lead.received',occurred_at:new Date(kind==='paid'&&order.paidAt?order.paidAt:order.createdAt).toISOString(),quantity:1,amount:kind==='paid'?order.total:null,currency:settings.currency,source_system:'growth-client-runtime',source_event_id:eventId,association:'unattributed',channel:'website',metadata:{runtime:'node',paymentVerified:kind==='paid'}}});
 const timestamp=String(Math.floor(Date.now()/1000)),nonce=randomUUID(),path='/api/v1/outcomes',digest=createHash('sha256').update(body).digest('hex');
 const signature=createHmac('sha256',secret).update(['v1',timestamp,nonce,'POST',path,digest].join('\n')).digest('hex');
 return {url:new URL(path,target).toString(),body,headers:{'Content-Type':'application/json',Authorization:'Bearer '+settings.token,'Idempotency-Key':'client-outcome-'+eventId,'x-growthos-timestamp':timestamp,'x-growthos-nonce':nonce,'x-growthos-signature':'v1='+signature}};
}
export async function sendGrowthOutcome(order:Order,kind:'created'|'paid'):Promise<{state:'waiting'|'complete'|'uncertain';detail?:string;receiptId?:string;recorded?:boolean}> {
 const origin=process.env.GROWTH_OS_OUTCOME_ORIGIN,token=process.env.GROWTH_OS_OUTCOME_TOKEN,businessId=process.env.GROWTH_OS_BUSINESS_ID;
 if(!origin||!token||!businessId)return {state:'waiting',detail:'Configure the business-scoped outcomes:write API connection.'};
 const request=outcomeRequest(order,kind,{origin,token,businessId,currency:process.env.CLIENT_CURRENCY||'EUR'});
 const response=await fetch(request.url,{method:'POST',headers:request.headers,body:request.body,redirect:'manual',signal:AbortSignal.timeout(15000)});
 const result=await response.json().catch(()=>null);
 if(result?.error?.code==='operation_review_required')return {state:'uncertain',detail:'Growth OS needs reconciliation of the original operation key.'};
 if(!response.ok)throw Error(`Growth OS outcome delivery failed (${response.status}).`);
 if(typeof result?.data?.id!=='string'||!result.data.id)return {state:'uncertain',detail:'The API returned no usable outcome receipt. Review before replaying.'};
 return {state:'complete',receiptId:result.data.id,recorded:true};
}
