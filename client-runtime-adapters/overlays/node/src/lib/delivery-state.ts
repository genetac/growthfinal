export type DeliveryState = 'pending'|'running'|'delivered'|'skipped'|'waiting'|'failed'|'uncertain';
export type DeliveryResult = {ok:boolean;state?:DeliveryState;error?:string;receiptId?:string};
export type DeliveryEffect = {state:DeliveryState;attempts:number;nextAttemptAt?:string;error?:string;receiptId?:string;subscriptionId?:string;review?:{action:string;note:string;at:string}};
export const terminalDelivery=(state:DeliveryState)=>['delivered','skipped'].includes(state);
export function deliveryResult(result:DeliveryResult):DeliveryEffect {
  const state=result.state || (result.ok?'delivered':['no-recipient'].includes(result.error||'')?'skipped':['email-disabled','no-notify-email'].includes(result.error||'')?'waiting':'uncertain');
  return {state,attempts:0,error:result.error||'',receiptId:result.receiptId||''};
}
/** Only a definite pre-send failure or explicit provider rejection is safe to
 * repeat automatically. A timeout after DATA/acceptance remains uncertain. */
export function mailFailure(error:unknown):DeliveryResult {
  const value=error as {code?:string;command?:string;responseCode?:number;syscall?:string};
  const code=value?.code||'',smtp=value?.responseCode||0;
  const state=smtp>=400&&smtp<500?'pending':smtp>=500&&smtp<600?'failed':['ECONNREFUSED','ENOTFOUND','EAI_AGAIN','ENETUNREACH','EHOSTUNREACH'].includes(code)||['connect','getaddrinfo'].includes(value?.syscall||'')?'pending':code==='EAUTH'?'failed':'uncertain';
  return {ok:false,state,error:smtp?`SMTP rejected this delivery (${smtp}).`:state==='pending'?'Email connection failed before delivery.':state==='failed'?'Email configuration was rejected.':'Email acceptance is unknown. Check the provider before retrying.'};
}
export function deliveryJobState(effects:Record<string,DeliveryEffect>) {
  const rows=Object.values(effects);
  if(rows.every(row=>terminalDelivery(row.state)))return 'complete';
  if(rows.some(row=>row.state==='uncertain'))return 'uncertain';
  if(rows.some(row=>row.state==='failed'))return 'failed';
  return rows.some(row=>row.state==='pending'||row.state==='running')?'pending':'waiting';
}
