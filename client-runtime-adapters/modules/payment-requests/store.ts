/** Payments: payment requests in exact minor units, manual payments, and an optional Stripe adapter.
 * Card data never reaches this app. A provider timeout is recorded as uncertain and reconciled; it is never retried blindly or shown as paid. */
import type {DatabaseSync} from 'node:sqlite';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {ScopedStore,appendOnly,bad,text,optionalText,iso,actor,isDate,currency,minor,oneOf,newId,sha,paymentAsksSchema,type Row} from '../../kernel/node/kernel.ts';

export type IntentState='open'|'pending'|'uncertain'|'succeeded'|'failed'|'cancelled'|'partially_refunded'|'refunded';
export type StripeFetch=(url:string,init:{method:string;headers:Record<string,string>;body?:string})=>Promise<{ok:boolean;status:number;json():Promise<unknown>}>;
const paid=['succeeded','partially_refunded','refunded'];

/** Stripe-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "t.body">; several v1 values may be present during secret rotation. */
export function verifyStripeSignature(rawBody:string,header:string|null,secret:string,nowSec:number,toleranceSec=300):boolean{
 if(!header||!secret)return false;
 const parts=header.split(',').map(p=>p.split('=')),t=Number(parts.find(([k])=>k==='t')?.[1]),sigs=parts.filter(([k])=>k==='v1').map(([,v])=>v);
 if(!Number.isSafeInteger(t)||!sigs.length||Math.abs(nowSec-t)>toleranceSec)return false;
 const expected=Buffer.from(createHmac('sha256',secret).update(`${t}.${rawBody}`).digest('hex'));
 return sigs.some(s=>{const b=Buffer.from(String(s));return b.length===expected.length&&timingSafeEqual(b,expected);});
}

export class PaymentsStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS payment_intents (tenant_id TEXT NOT NULL, id TEXT NOT NULL, amount_minor INTEGER NOT NULL CHECK(amount_minor>0), currency TEXT NOT NULL, reference TEXT NOT NULL, description TEXT,
    state TEXT NOT NULL, provider TEXT, provider_ref TEXT, checkout_url TEXT, checkout_params TEXT, attempt INTEGER NOT NULL DEFAULT 0, paid_minor INTEGER NOT NULL DEFAULT 0, refunded_minor INTEGER NOT NULL DEFAULT 0, problem TEXT,
    revision INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, CHECK(refunded_minor<=paid_minor), PRIMARY KEY(tenant_id,id));
   CREATE UNIQUE INDEX IF NOT EXISTS payment_provider_ref ON payment_intents(provider,provider_ref) WHERE provider_ref IS NOT NULL;
   CREATE TABLE IF NOT EXISTS payment_records (tenant_id TEXT NOT NULL, id TEXT NOT NULL, intent_id TEXT NOT NULL, kind TEXT NOT NULL, amount_minor INTEGER NOT NULL, method TEXT, provider_event TEXT, evidence TEXT, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS payment_provider_events (provider TEXT NOT NULL, event_id TEXT NOT NULL, tenant_id TEXT NOT NULL, type TEXT NOT NULL, intent_id TEXT, outcome TEXT NOT NULL, received_at TEXT NOT NULL, PRIMARY KEY(provider,event_id));`);
  // Versioned read model for other packs (the online store reconciles orders by reference); they never write here.
  this.db.exec(`${paymentAsksSchema}
   DROP VIEW IF EXISTS growth_payment_status_v1;
   CREATE VIEW growth_payment_status_v1 AS SELECT tenant_id, id payment_id, reference, currency, amount_minor, paid_minor, refunded_minor, state, checkout_url FROM payment_intents;`);
  appendOnly(this.db,'payment_records');appendOnly(this.db,'payment_provider_events');
 }
 create(input:{amountMinor:number;currency:string;reference:string;description?:string;requestKey:string},now:string){
  const amount=minor(input?.amountMinor,'The amount',1),cur=currency(input.currency),ref=text(input.reference,120,'invalid_payment','A reference'),desc=optionalText(input.description,300,'invalid_payment'),at=iso(now);
  return this.command('payments:create',input.requestKey,{amount,cur,ref,desc},now,()=>{const id=newId();
   this.run("INSERT INTO payment_intents(tenant_id,id,amount_minor,currency,reference,description,state,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,'open',1,?,?)",this.tenant,id,amount,cur,ref,desc??null,at,at);return {id,state:'open'};});
 }
 private row(id:string){const r=this.get('SELECT * FROM payment_intents WHERE tenant_id=? AND id=?',this.tenant,id);if(!r)bad('not_found','Payment not found.');return r!;}
 private set(id:string,fields:Record<string,unknown>,at:string){const keys=Object.keys(fields);this.run(`UPDATE payment_intents SET ${keys.map(k=>k+'=?').join(',')},revision=revision+1,updated_at=? WHERE tenant_id=? AND id=?`,...keys.map(k=>fields[k]),at,this.tenant,id);}
 private record(intentId:string,kind:string,amount:number,by:string,at:string,extra:{method?:string;event?:string;evidence?:string}={}){this.run('INSERT INTO payment_records(tenant_id,id,intent_id,kind,amount_minor,method,provider_event,evidence,at,by_actor) VALUES(?,?,?,?,?,?,?,?,?,?)',this.tenant,newId(),intentId,kind,amount,extra.method??null,extra.event??null,extra.evidence??null,at,by);}
 /** Staff confirm money that arrived outside a gateway (bank, cash, terminal). */
 recordManual(input:{id:string;method:string;receivedOn:string;evidence:string;requestKey:string},by:string,now:string){
  const who=actor(by),at=iso(now),method=oneOf(input?.method,['bank','cash','card-terminal','other'] as const,'invalid_payment','Method'),evidence=text(input.evidence,300,'invalid_payment','Evidence');if(!isDate(input.receivedOn))bad('invalid_payment','The date is invalid.');
  return this.command('payments:manual',input.requestKey,{...input},now,()=>{const r=this.row(input.id);if(!['open','failed','uncertain'].includes(String(r.state)))bad('invalid_state','This payment is '+String(r.state)+'.');
   if(r.state==='uncertain')bad('invalid_state','Reconcile the provider attempt before recording a manual payment, so it is not paid twice.');
   this.record(input.id,'payment',Number(r.amount_minor),who,at,{method,evidence});this.set(input.id,{state:'succeeded',paid_minor:Number(r.amount_minor),provider:'manual'},at);return {state:'succeeded'};});
 }
 cancel(id:string,expectedRevision:number,now:string){const at=iso(now);return this.tx(()=>{const r=this.row(id);if(Number(r.revision)!==expectedRevision)bad('stale_revision','The payment changed; reload.');if(!['open','failed'].includes(String(r.state)))bad('invalid_state','Only an unpaid request without a live checkout can be cancelled.');this.set(id,{state:'cancelled'},at);return {state:'cancelled'};});}
 /** Create a Stripe Checkout Session. The intent ID is the provider idempotency key and the exact request is stored,
  * so a retry after an unknown outcome replays the same request and cannot create a second charge. */
 async startStripe(id:string,urls:{successUrl:string;cancelUrl:string},env:{STRIPE_SECRET_KEY?:string},fetcher:StripeFetch,now:string){
  const at=iso(now);if(!env.STRIPE_SECRET_KEY)bad('unavailable','Stripe is not configured for this business.');
  for(const u of [urls?.successUrl,urls?.cancelUrl]){let ok=false;try{ok=new URL(String(u)).protocol==='https:';}catch{}if(!ok)bad('invalid_request','Return addresses must be https.');}
  const r=this.row(id);if(r.state==='pending'&&r.checkout_url)return {state:'pending',checkoutUrl:String(r.checkout_url)};if(r.state!=='open')bad('invalid_state','This payment is '+String(r.state)+'.');
  const body=new URLSearchParams({mode:'payment',success_url:urls.successUrl,cancel_url:urls.cancelUrl,'line_items[0][quantity]':'1','line_items[0][price_data][currency]':String(r.currency).toLowerCase(),'line_items[0][price_data][unit_amount]':String(r.amount_minor),'line_items[0][price_data][product_data][name]':String(r.description??r.reference),'metadata[growth_intent_id]':id,'metadata[growth_tenant]':this.tenant,client_reference_id:id}).toString();
  const attempt=Number(r.attempt??0)+1;
  this.tx(()=>this.set(id,{state:'uncertain',provider:'stripe',checkout_params:body,attempt,problem:'Checkout requested; outcome not yet confirmed'},at));
  return this.sendCheckout(id,body,'growth-'+id+'-'+attempt,env,fetcher,at);
 }
 private async sendCheckout(id:string,body:string,idempotencyKey:string,env:{STRIPE_SECRET_KEY?:string},fetcher:StripeFetch,at:string){
  let res;try{res=await fetcher('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{authorization:'Bearer '+env.STRIPE_SECRET_KEY,'content-type':'application/x-www-form-urlencoded','idempotency-key':idempotencyKey},body});}
  catch{return {state:'uncertain' as IntentState,checkoutUrl:null};}
  const v=await res.json().catch(()=>({})) as {id?:string;url?:string;error?:{message?:string}};
  if(!res.ok||!v.id||!v.url){const definite=res.status>=400&&res.status<500&&res.status!==409&&res.status!==429;this.tx(()=>this.set(id,{state:definite?'open':'uncertain',problem:(v.error?.message??('Provider status '+res.status)).slice(0,300)},at));return {state:(definite?'open':'uncertain') as IntentState,checkoutUrl:null};}
  this.tx(()=>this.set(id,{state:'pending',provider_ref:v.id,checkout_url:v.url,problem:null},at));return {state:'pending' as IntentState,checkoutUrl:v.url};
 }
 /** Resolve an uncertain or pending checkout with the provider: replay the stored idempotent create, or read the session. */
 async reconcileStripe(id:string,env:{STRIPE_SECRET_KEY?:string},fetcher:StripeFetch,now:string){
  const at=iso(now),r=this.row(id);if(!['uncertain','pending'].includes(String(r.state))||r.provider!=='stripe')bad('invalid_state','Nothing to reconcile.');
  if(!env.STRIPE_SECRET_KEY)bad('unavailable','Stripe is not configured for this business.');
  if(!r.provider_ref)return this.sendCheckout(id,String(r.checkout_params),'growth-'+id+'-'+Number(r.attempt),env,fetcher,at);
  let res;try{res=await fetcher('https://api.stripe.com/v1/checkout/sessions/'+encodeURIComponent(String(r.provider_ref)),{method:'GET',headers:{authorization:'Bearer '+env.STRIPE_SECRET_KEY}});}catch{return {state:String(r.state)};}
  const v=await res.json().catch(()=>({})) as {payment_status?:string;amount_total?:number;currency?:string;status?:string};
  if(!res.ok)return {state:String(r.state)};
  return this.applySession(id,v,'reconcile:'+id+':'+Date.parse(now),at);
 }
 private applySession(id:string,s:{payment_status?:string;amount_total?:number;currency?:string;status?:string},eventId:string,at:string){
  return this.tx(()=>{const r=this.row(id);
   if(s.payment_status==='paid'){
    if(Number(s.amount_total)!==Number(r.amount_minor)||String(s.currency).toUpperCase()!==String(r.currency)){this.set(id,{problem:'Provider amount or currency does not match; review before treating as paid.'},at);return {state:String(r.state),mismatch:true};}
    if(paid.includes(String(r.state)))return {state:String(r.state),changed:false};
    this.record(id,'payment',Number(r.amount_minor),'stripe',at,{method:'stripe',event:eventId});this.set(id,{state:'succeeded',paid_minor:Number(r.amount_minor),problem:null},at);return {state:'succeeded',changed:true};
   }
   if(s.status==='expired'&&!paid.includes(String(r.state))){this.set(id,{state:'open',checkout_url:null,provider_ref:null,problem:'Checkout expired'},at);return {state:'open'};}
   return {state:String(r.state)};
  });
 }
 /** Apply a verified Stripe event once. Later events never move a paid payment backwards. */
 applyStripeEvent(event:{id:string;type:string;data:{object:Record<string,unknown>}},now:string){
  const at=iso(now),obj=event?.data?.object??{},meta=(obj.metadata??{}) as Record<string,string>;
  if(typeof event?.id!=='string'||typeof event.type!=='string')bad('invalid_event','Malformed event.');
  if(this.get("SELECT 1 FROM payment_provider_events WHERE provider='stripe' AND event_id=?",event.id))return {duplicate:true};
  const intentId=meta.growth_intent_id??(typeof obj.client_reference_id==='string'?obj.client_reference_id:undefined);
  const r=intentId?this.get('SELECT * FROM payment_intents WHERE tenant_id=? AND id=?',this.tenant,intentId):undefined;
  let outcome='ignored';
  if(r&&meta.growth_tenant&&meta.growth_tenant!==this.tenant)outcome='foreign';
  else if(r&&event.type==='checkout.session.completed'){const o=this.applySession(String(r.id),{payment_status:String(obj.payment_status),amount_total:Number(obj.amount_total),currency:String(obj.currency)},event.id,at) as {mismatch?:boolean};outcome=o.mismatch?'mismatch':'applied';}
  else if(r&&event.type==='checkout.session.expired'){this.applySession(String(r.id),{status:'expired'},event.id,at);outcome='applied';}
  else if(r&&event.type==='charge.refunded'){
   const refunded=Number(obj.amount_refunded);
   this.tx(()=>{const cur=this.row(String(r.id));if(!paid.includes(String(cur.state))||!Number.isSafeInteger(refunded)||refunded<=Number(cur.refunded_minor)){outcome='stale';return;}
    const total=Math.min(refunded,Number(cur.paid_minor));this.record(String(r.id),'refund',total-Number(cur.refunded_minor),'stripe',at,{method:'stripe',event:event.id});
    this.set(String(r.id),{refunded_minor:total,state:total>=Number(cur.paid_minor)?'refunded':'partially_refunded'},at);outcome='applied';});
  }
  else if(r&&event.type==='payment_intent.payment_failed'){this.tx(()=>{const cur=this.row(String(r.id));if(paid.includes(String(cur.state))){outcome='stale';return;}this.set(String(r.id),{state:'failed',problem:'Payment failed at the provider'},at);outcome='applied';});}
  this.run('INSERT INTO payment_provider_events(provider,event_id,tenant_id,type,intent_id,outcome,received_at) VALUES(?,?,?,?,?,?,?)','stripe',event.id,this.tenant,event.type,r?String(r.id):null,outcome,at);
  return {duplicate:false,outcome};
 }
 /** Turns payment asks from other packs (the online store's payment-link orders) into payment requests, each exactly once,
  * and starts a checkout for each when Stripe is configured and return addresses are given. Asks whose order was cancelled
  * cancel their unpaid payment, or are listed for a refund when the payment was already made. Safe to run on a schedule. */
 async takeAsks(input:{successUrl?:string;cancelUrl?:string},by:string,env:{STRIPE_SECRET_KEY?:string},fetcher:StripeFetch,now:string){
  actor(by);const at=iso(now),checkout=!!(input?.successUrl||input?.cancelUrl),created:{reference:string;paymentId:string;state:string;checkoutUrl:string|null;problem?:string}[]=[],attention:{reference:string;paymentId:string;problem:string}[]=[];
  for(const a of this.all("SELECT source,reference,amount_minor,currency,description FROM growth_payment_asks WHERE tenant_id=? AND state='asked' ORDER BY created_at,reference LIMIT 50",this.tenant)){
   const made=this.create({amountMinor:Number(a.amount_minor),currency:String(a.currency),reference:String(a.reference),description:String(a.description),requestKey:'ask-'+sha('growth-ask-v1:'+String(a.source)+':'+String(a.reference)).slice(0,40)},now);
   this.run("UPDATE growth_payment_asks SET state='taken',payment_id=?,updated_at=? WHERE tenant_id=? AND source=? AND reference=? AND state='asked'",made.id,at,this.tenant,String(a.source),String(a.reference));
   let state='open',checkoutUrl:string|null=null,problem:string|undefined;
   if(checkout){try{const s=await this.startStripe(made.id,{successUrl:String(input.successUrl),cancelUrl:String(input.cancelUrl)},env,fetcher,now);state=String(s.state);checkoutUrl=s.checkoutUrl??null;}catch(e){problem=e instanceof Error?e.message:'Checkout could not be started.';}}
   created.push({reference:String(a.reference),paymentId:made.id,state,checkoutUrl,...(problem?{problem}:{})});
  }
  for(const a of this.all("SELECT source,reference,payment_id FROM growth_payment_asks WHERE tenant_id=? AND state='withdrawn' AND payment_id IS NOT NULL ORDER BY updated_at,reference LIMIT 50",this.tenant)){
   const r=this.get('SELECT state FROM payment_intents WHERE tenant_id=? AND id=?',this.tenant,String(a.payment_id));const st=String(r?.state??'');
   if(st==='open'||st==='failed'||st==='cancelled'){this.tx(()=>{if(st!=='cancelled')this.set(String(a.payment_id),{state:'cancelled'},at);this.run("UPDATE growth_payment_asks SET state='closed',updated_at=? WHERE tenant_id=? AND source=? AND reference=?",at,this.tenant,String(a.source),String(a.reference));});}
   else attention.push({reference:String(a.reference),paymentId:String(a.payment_id),problem:paid.includes(st)?'The order was cancelled after payment; refund the customer.':'The order was cancelled while a checkout is '+st+'; reconcile it, then cancel or refund.'});
  }
  this.run("UPDATE growth_payment_asks SET state='closed',updated_at=? WHERE tenant_id=? AND state='withdrawn' AND payment_id IS NULL",at,this.tenant);
  return {created,attention};
 }
 /** Refund of a manual payment, recorded by the owner after money was returned. Gateway refunds arrive as provider events. */
 recordRefund(input:{id:string;amountMinor:number;evidence:string;requestKey:string},by:string,now:string){
  const who=actor(by),at=iso(now),amount=minor(input?.amountMinor,'The amount',1),evidence=text(input.evidence,300,'invalid_payment','Evidence');
  return this.command('payments:refund',input.requestKey,{...input},now,()=>{const r=this.row(input.id);if(!paid.includes(String(r.state)))bad('invalid_state','Only a paid payment can be refunded.');if(r.provider!=='manual')bad('invalid_state','Refund gateway payments in the provider dashboard; the refund then arrives as an event.');
   const total=Number(r.refunded_minor)+amount;if(total>Number(r.paid_minor))bad('invalid_payment','The refund exceeds what was paid.');
   this.record(input.id,'refund',amount,who,at,{evidence});this.set(input.id,{refunded_minor:total,state:total===Number(r.paid_minor)?'refunded':'partially_refunded'},at);return {refundedMinor:total};});
 }
 private present(r:Row){return {id:String(r.id),amountMinor:Number(r.amount_minor),currency:String(r.currency),reference:String(r.reference),description:r.description?String(r.description):null,state:String(r.state) as IntentState,provider:r.provider?String(r.provider):null,checkoutUrl:r.checkout_url?String(r.checkout_url):null,paidMinor:Number(r.paid_minor),refundedMinor:Number(r.refunded_minor),problem:r.problem?String(r.problem):null,revision:Number(r.revision),updatedAt:String(r.updated_at)};}
 list(state?:string){if(state)oneOf(state,['open','pending','uncertain','succeeded','failed','cancelled','partially_refunded','refunded'] as const);return (state?this.all('SELECT * FROM payment_intents WHERE tenant_id=? AND state=? ORDER BY updated_at DESC LIMIT 500',this.tenant,state):this.all('SELECT * FROM payment_intents WHERE tenant_id=? ORDER BY updated_at DESC LIMIT 500',this.tenant)).map(r=>this.present(r));}
 detail(id:string){const r=this.row(id);return {...this.present(r),records:this.all('SELECT kind,amount_minor,method,provider_event,evidence,at,by_actor FROM payment_records WHERE tenant_id=? AND intent_id=? ORDER BY at,rowid',this.tenant,id).map(x=>({kind:String(x.kind),amountMinor:Number(x.amount_minor),method:x.method?String(x.method):null,event:x.provider_event?String(x.provider_event):null,evidence:x.evidence?String(x.evidence):null,at:String(x.at),by:String(x.by_actor)})),
  events:this.all("SELECT event_id,type,outcome,received_at FROM payment_provider_events WHERE tenant_id=? AND intent_id=? ORDER BY received_at",this.tenant,id).map(e=>({id:String(e.event_id),type:String(e.type),outcome:String(e.outcome),at:String(e.received_at)}))};}
 /** Settlement check: totals of confirmed payments and refunds per currency for a period. */
 settlement(from:string,to:string){if(!isDate(from)||!isDate(to)||to<from)bad('invalid_request','Choose a date range.');const out:Record<string,{paidMinor:number;refundedMinor:number}>={};
  for(const r of this.all('SELECT r.kind,r.amount_minor,i.currency FROM payment_records r JOIN payment_intents i ON i.tenant_id=r.tenant_id AND i.id=r.intent_id WHERE r.tenant_id=? AND substr(r.at,1,10)>=? AND substr(r.at,1,10)<=?',this.tenant,from,to)){const o=out[String(r.currency)]??={paidMinor:0,refundedMinor:0};if(r.kind==='payment')o.paidMinor+=Number(r.amount_minor);else o.refundedMinor+=Number(r.amount_minor);}
  return {totals:out,attention:this.list().filter(i=>i.state==='uncertain'||i.problem).map(i=>({id:i.id,reference:i.reference,state:i.state,problem:i.problem}))};}
}
