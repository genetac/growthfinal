import {moduleStore} from '../../kernel/node/runtime.ts';
import {readRawBody,type ModuleApi} from '../../kernel/node/http.ts';
import {PaymentsStore,verifyStripeSignature,type StripeFetch} from './store.ts';

export const store=()=>moduleStore('payment-requests',(db,tenant)=>new PaymentsStore(db,tenant));
type B=Record<string,unknown>;
type Env={STRIPE_SECRET_KEY?:string;STRIPE_WEBHOOK_SECRET?:string};
let fetcher:StripeFetch=(url,init)=>fetch(url,init);
/** Tests replace the provider transport; production uses fetch. */
export function setPaymentsTransport(next:StripeFetch){fetcher=next;}
const env=():Env=>(globalThis as {process?:{env:Env}}).process?.env??{};
const headers={'Cache-Control':'no-store'};

/** Stripe calls this with the raw body; nothing is parsed or stored before the signature is verified. */
export async function webhook(req:Request,s:PaymentsStore,e:Env,nowMs=Date.now()):Promise<Response>{
 const length=Number(req.headers.get('content-length')||'0');if(length>262_144)return Response.json({error:'Too large.'},{status:413,headers});
 const raw=await readRawBody(req,262_144);if(raw===null)return Response.json({error:'Too large.'},{status:413,headers});
 if(!e.STRIPE_WEBHOOK_SECRET)return Response.json({error:'Not configured.'},{status:503,headers});
 if(!verifyStripeSignature(raw,req.headers.get('stripe-signature'),e.STRIPE_WEBHOOK_SECRET,Math.floor(nowMs/1000)))return Response.json({error:'Invalid signature.'},{status:400,headers});
 let event;try{event=JSON.parse(raw);}catch{return Response.json({error:'Invalid body.'},{status:400,headers});}
 try{return Response.json(s.applyStripeEvent(event,new Date(nowMs).toISOString()),{headers});}catch{return Response.json({error:'Not processed.'},{status:500,headers});}
}
export const api:ModuleApi<PaymentsStore>={
 module:'payment-requests',permission:'orders',
 queries:{
  list:{run:({store},p)=>({payments:store.list(p.get('state')||undefined)})},
  detail:{run:({store},p)=>store.detail(String(p.get('id')||''))},
  settlement:{owner:true,run:({store},p)=>store.settlement(String(p.get('from')||''),String(p.get('to')||''))},
 },
 commands:{
  create:{fields:['amountMinor','currency','reference','description','requestKey'],run:({store,now},b:B)=>store.create(b as never,now)},
  'record-manual':{fields:['id','method','receivedOn','evidence','requestKey'],run:({store,actor,now},b:B)=>store.recordManual(b as never,actor,now)},
  'start-stripe':{fields:['id','successUrl','cancelUrl'],run:({store,now},b:B)=>store.startStripe(String(b.id),{successUrl:String(b.successUrl),cancelUrl:String(b.cancelUrl)},env(),fetcher,now)},
  reconcile:{fields:['id'],run:({store,now},b:B)=>store.reconcileStripe(String(b.id),env(),fetcher,now)},
  cancel:{fields:['id','revision'],run:({store,now},b:B)=>store.cancel(String(b.id),b.revision as number,now)},
  'take-asks':{fields:['successUrl','cancelUrl'],run:({store,actor,now},b:B)=>store.takeAsks({successUrl:b.successUrl as string|undefined,cancelUrl:b.cancelUrl as string|undefined},actor,env(),fetcher,now)},
  'record-refund':{owner:true,fields:['id','amountMinor','evidence','requestKey'],run:({store,actor,now},b:B)=>store.recordRefund(b as never,actor,now)},
 },
 ui:{title:'Payments',intro:'Create a payment request, then either record money received by bank, cash or terminal, or (when Stripe is configured) send the customer a Checkout link. Only a verified provider event or a staff record marks a payment paid. Uncertain attempts must be reconciled first. No card details are stored here. Take payment asks turns online-store payment-link orders into payment requests once each (with a Stripe link when return addresses are given); run it on a schedule.',
  views:[{query:'list',title:'Payment requests',params:[{name:'state',label:'State',kind:'select',options:['open','pending','uncertain','succeeded','failed','cancelled','partially_refunded','refunded']}],
   columns:[{key:'reference',label:'Reference'},{key:'amountMinor',label:'Amount',money:'currency'},{key:'state',label:'State'},{key:'provider',label:'Via'},{key:'refundedMinor',label:'Refunded',money:'currency'},{key:'checkoutUrl',label:'Checkout link'},{key:'problem',label:'Attention'}],
   rowActions:[{command:'record-manual',label:'Record received',fields:[{name:'method',label:'Method',kind:'select',options:['bank','cash','card-terminal','other'],required:true},{name:'receivedOn',label:'Received on',kind:'date',required:true},{name:'evidence',label:'Evidence (bank ref, receipt no.)',kind:'text',required:true},{name:'requestKey',label:'',kind:'key'}],map:{id:'id'}},
    {command:'start-stripe',label:'Stripe link',fields:[{name:'successUrl',label:'Return after payment (https)',kind:'text',required:true},{name:'cancelUrl',label:'Return if cancelled (https)',kind:'text',required:true}],map:{id:'id'}},
    {command:'reconcile',label:'Reconcile',map:{id:'id'}},{command:'cancel',label:'Cancel',confirm:'Cancel this payment request?',map:{id:'id',revision:'revision'}},
    {command:'record-refund',label:'Record refund',owner:true,fields:[{name:'amountMinor',label:'Amount',kind:'money',required:true},{name:'evidence',label:'Evidence',kind:'text',required:true},{name:'requestKey',label:'',kind:'key'}],map:{id:'id'}}]},
   {query:'settlement',title:'Settlement (owner)',params:[{name:'from',label:'From',kind:'date',required:true},{name:'to',label:'To',kind:'date',required:true}],columns:[{key:'reference',label:'Needs attention'},{key:'state',label:'State'},{key:'problem',label:'Problem'}]}],
  forms:[{command:'take-asks',title:'Take payment asks from orders',fields:[{name:'successUrl',label:'Return after payment (https, optional)',kind:'text'},{name:'cancelUrl',label:'Return if cancelled (https, optional)',kind:'text'}],submit:'Take asks'},{command:'create',title:'New payment request',fields:[{name:'amountMinor',label:'Amount',kind:'money',required:true},{name:'currency',label:'Currency',kind:'text',required:true,hint:'EUR'},{name:'reference',label:'Reference (invoice or order no.)',kind:'text',required:true},{name:'description',label:'Description shown to the customer',kind:'text'},{name:'requestKey',label:'',kind:'key'}],submit:'Create',done:'Payment request created'}]},
};
