import {randomUUID,createHash} from 'node:crypto';
import {sendGrowthOutcome} from './growth-outcomes';
import {db} from './db';
import {publishOrderEvent} from './events';
import {emailOrderEvent,emailReservationEvent,notifyRestaurant} from './mail';
import {sendPushToSubscription} from './push';
import {awardForOrder} from './loyalty';
import {deliveryResult,deliveryJobState,terminalDelivery,type DeliveryEffect,type DeliveryResult} from './delivery-state';

type Job={kind:'created'|'paid'|'outcome';orderId:string;sourceKind?:'created'|'paid';state:string;attempts:number;effects?:Record<string,DeliveryEffect>;startedAt?:string;leaseUntil?:string;leaseToken?:string;nextAttemptAt?:string;error?:string;results?:Record<string,DeliveryResult|null>;[key:string]:unknown};
const at=()=>new Date().toISOString();
const delay=(attempts:number)=>new Date(Date.now()+Math.min(3600000,30000*2**Math.max(0,attempts-1))).toISOString();
function decode(raw:string):Job {
  const job=JSON.parse(raw) as Job;
  if(String(job?.kind).startsWith('outcome-')){job.sourceKind=String(job.kind).slice(8) as 'created'|'paid';job.kind='outcome';}
  if(!job||!['created','paid','outcome'].includes(job.kind)||typeof job.orderId!=='string'||!job.orderId||job.orderId.length>200||!['pending','waiting','running','complete','failed','uncertain'].includes(job.state)||!Number.isSafeInteger(job.attempts)||job.attempts<0)throw Error('Malformed delivery job.');
  if(job.effects && (Array.isArray(job.effects)||typeof job.effects!=='object'||Object.keys(job.effects).length>205))throw Error('Malformed delivery effects.');
  if(job.kind==='outcome'&&!['created','paid'].includes(job.sourceKind||''))throw Error('Malformed outcome kind.');
  for(const effect of Object.values(job.effects||{}))if(!effect||!['pending','running','delivered','skipped','waiting','failed','uncertain'].includes(effect.state)||!Number.isSafeInteger(effect.attempts)||effect.attempts<0)throw Error('Malformed recipient delivery state.');
  return job;
}
async function compare(key:string,expected:string,job:Job){const value=JSON.stringify(job);if((await db.setting.updateMany({where:{key,value:expected},data:{value}})).count!==1)throw Error('Delivery lease changed.');return value;}

/** Per-recipient progress is saved before and after every external send. A
 * restart never resends a successful effect or guesses an uncertain outcome. */
export async function drainClientOutbox(limit=5) {
  const count=Math.min(25,Math.max(1,Math.floor(limit))),rows=await db.$queryRaw<Array<{key:string;value:string}>>`SELECT key,value FROM Setting WHERE key LIKE 'outbox:%' AND CASE
 WHEN NOT json_valid(value) THEN 1
 WHEN json_extract(value,'$.state')='running' THEN COALESCE(json_extract(value,'$.leaseUntil'),strftime('%Y-%m-%dT%H:%M:%fZ',json_extract(value,'$.startedAt'),'+5 minutes'),'')<=${at()}
 WHEN COALESCE(json_extract(value,'$.nextAttemptAt'),'')>${at()} THEN 0
 WHEN json_extract(value,'$.state') IN ('pending','waiting') THEN 1
 WHEN json_extract(value,'$.state') IN ('uncertain','failed') THEN EXISTS(SELECT 1 FROM json_each(Setting.value,'$.effects') effect WHERE CASE WHEN effect.type='object' THEN json_extract(effect.value,'$.state') IN ('pending','waiting') ELSE 0 END)
 WHEN json_extract(value,'$.state')='complete' THEN json_type(value,'$.results')='object' AND json_type(value,'$.effects') IS NULL
 ELSE 0 END ORDER BY updatedAt ASC LIMIT ${Math.min(100,count*4)}`;
  let processed=0;
  for(const row of rows){
    let job:Job;
    try{job=decode(row.value);}catch{const quarantineId='outbox-quarantine:'+randomUUID();await db.$transaction(async tx=>{if((await tx.setting.updateMany({where:{key:row.key,value:row.value},data:{value:JSON.stringify({kind:'quarantined',state:'failed',error:'Malformed delivery job; review the retained quarantine record.',quarantineId,rawHash:createHash('sha256').update(row.value).digest('hex'),at:at()})}})).count===1)await tx.setting.create({data:{key:quarantineId,value:JSON.stringify({jobKey:row.key,rawValue:row.value,at:at()})}});});continue;}
    if(job.nextAttemptAt&&Date.parse(job.nextAttemptAt)>Date.now())continue;
    if(job.state==='running'){
      const expiry=job.leaseUntil?Date.parse(job.leaseUntil):Date.parse(job.startedAt||'')+300000;
      if(Number.isFinite(expiry)&&expiry>Date.now())continue;
      if(job.effects)for(const [key,effect]of Object.entries(job.effects))if(effect.state==='running')effect.state=key==='outcome'?'pending':'uncertain';
      job.state=job.effects?deliveryJobState(job.effects):job.stage==='initializing'?'pending':'uncertain';job.error='Worker stopped during a send. Review unknown recipient delivery before retrying.';job.leaseToken='';
      await compare(row.key,row.value,job).catch(()=>undefined);continue;
    }
    let stored=row.value;const token=randomUUID();job={...job,state:'running',stage:job.effects?'delivering':'initializing',startedAt:at(),leaseUntil:new Date(Date.now()+300000).toISOString(),leaseToken:token,attempts:job.attempts+1};
    try{stored=await compare(row.key,stored,job);}catch{continue;}
    const save=async()=>{if(job.state==='running')job.leaseUntil=new Date(Date.now()+300000).toISOString();stored=await compare(row.key,stored,job);};
    try{
      const order=await db.order.findUniqueOrThrow({where:{id:job.orderId}}),baseUrl=process.env.SITE_URL||process.env.NEXTAUTH_URL;
      if(!job.effects){
        if(job.kind==='paid'&&order.paymentStatus!=='paid')throw Error('Payment is no longer paid. Review this notification.');
        if(job.kind==='outcome')job.effects={outcome:{state:'pending',attempts:0}};
        else{
          const subs=await db.pushSubscription.findMany({where:{audience:'owner'},select:{id:true},take:201});if(subs.length>200)throw Error('Recipient limit exceeded. Review the notification audience.');
          job.effects={};
          for(const channel of job.kind==='paid'?['customer']:['customer','restaurant'])job.effects[channel]=job.results?.[channel]?deliveryResult(job.results[channel]!):{state:'pending',attempts:0};
          if(job.results){job.effects['legacy-push']={state:'uncertain',attempts:0,error:'Legacy push receipt unavailable. Automatic replay is disabled.'};}
          else for(const sub of subs)job.effects['push:'+sub.id]={state:'pending',attempts:0,subscriptionId:sub.id};
          if(job.kind==='paid')await awardForOrder(order);
          publishOrderEvent({type:job.kind==='paid'?'paid':'created',orderId:order.id,number:order.number,status:order.status,paymentStatus:order.paymentStatus});
        }
        job.stage='delivering';
        await save();
      }
      for(const [channel,effect]of Object.entries(job.effects)){
        if(terminalDelivery(effect.state)||['uncertain','failed'].includes(effect.state)||effect.nextAttemptAt&&Date.parse(effect.nextAttemptAt)>Date.now())continue;
        if(effect.attempts>=5){effect.state='failed';effect.error='Delivery attempts exhausted. Review and explicitly retry this recipient.';await save();continue;}
        effect.state='running';effect.attempts++;await save();
        let result:DeliveryResult;
        try{
          if(channel==='outcome'){
            const outcome=await sendGrowthOutcome(order,job.sourceKind||'created');result={ok:outcome.state==='complete',state:outcome.state==='complete'?'delivered':outcome.state==='waiting'?'waiting':outcome.state==='uncertain'?'uncertain':'pending',receiptId:outcome.receiptId,error:outcome.detail};
          }else if(channel==='customer')result=!order.email?{ok:false,state:'skipped',error:'No customer email supplied.'}:!baseUrl?{ok:false,state:'waiting',error:'Set SITE_URL before sending customer notifications.'}:job.kind==='paid'?await emailOrderEvent(order,'paid',baseUrl):order.type==='pickup'?await emailOrderEvent(order,'received',baseUrl):await emailReservationEvent(order,'received',baseUrl);
          else if(channel==='restaurant')result=!baseUrl?{ok:false,state:'waiting',error:'Set SITE_URL before sending notifications.'}:await notifyRestaurant(order,baseUrl);
          else result=await sendPushToSubscription(effect.subscriptionId||'',{title:`Order #${order.number}`,body:`${order.total.toFixed(2)}`,tag:'order-'+order.id,url:'/admin',orderId:order.id});
        }catch{result={ok:false,state:channel==='outcome'?'pending':'uncertain',error:channel==='outcome'?'Outcome connection failed. The same operation key will be retained.':'Delivery acceptance is unknown. Review this recipient before retrying.'};}
        const normalized=deliveryResult(result),attempts=effect.attempts;Object.assign(effect,normalized,{attempts:normalized.state==='waiting'?Math.max(0,attempts-1):attempts});effect.state=normalized.state;
        if(effect.state==='pending'&&effect.attempts>=5)effect.state='failed';
        if(['pending','waiting'].includes(effect.state))effect.nextAttemptAt=effect.state==='waiting'?new Date(Date.now()+300000).toISOString():delay(effect.attempts);else delete effect.nextAttemptAt;
        await save();
      }
      job.state=deliveryJobState(job.effects);job.leaseToken='';delete job.leaseUntil;
      const due=Object.values(job.effects).filter(e=>['pending','waiting'].includes(e.state)).map(e=>e.nextAttemptAt||at()).sort();job.nextAttemptAt=due[0];if(job.state==='complete'){job.completedAt=at();delete job.results;}await save();processed++;
    }catch(error){
      // A failed CAS means another holder owns this record; never overwrite it.
      const current=await db.setting.findUnique({where:{key:row.key}});if(current?.value===stored){const saved=decode(stored);for(const [name,effect]of Object.entries(saved.effects||{}))if(effect.state==='running')effect.state=name==='outcome'?'pending':'uncertain';saved.state=saved.effects?deliveryJobState(saved.effects):'failed';saved.error='Delivery processing was interrupted. Review saved recipient states.';saved.leaseToken='';saved.nextAttemptAt=delay(1);await compare(row.key,stored,saved).catch(()=>undefined);}
    }
    if(processed>=count)break;
  }
  return {processed};
}

export async function resolveClientOutbox(key:string,action:string,note:string,effectId='',actor='authorized-staff'){
  if(!key.startsWith('outbox:')||!['acknowledge','retry'].includes(action)||note.trim().length<8)throw Error('Choose a recipient and add a provider review note of at least eight characters.');
  const row=await db.setting.findUniqueOrThrow({where:{key}}),job=decode(row.value);
  if(job.state==='running')throw Error('A delivery worker owns this job. Recover an expired lease before resolving recipients.');
  if(effectId==='initialization'&&!job.effects&&job.stage==='initializing'&&job.state==='failed'){
    job.state=action==='retry'?'pending':'complete';job.error=action==='retry'?'Operator authorized preparation retry.':'Operator acknowledged preparation failure; no delivery is asserted.';job.nextAttemptAt=at();
    const review={action,note:note.trim().slice(0,500),at:at()};await db.$transaction(async tx=>{if((await tx.setting.updateMany({where:{key,value:row.value},data:{value:JSON.stringify(job)}})).count!==1)throw Error('Delivery changed.');await tx.setting.create({data:{key:'outbox-review:'+randomUUID(),value:JSON.stringify({jobKey:key,effectId,actor,...review})}});});return {ok:true,state:job.state,effectId};
  }
  if(effectId==='legacy-unknown'&&!job.effects&&['uncertain','failed'].includes(job.state)&&job.stage!=='initializing'){
    if(action!=='acknowledge')throw Error('A legacy send has no recipient receipts. Automatic or whole-job replay is disabled.');
    job.effects={'legacy-unknown':{state:'uncertain',attempts:job.attempts}};
  }
  if(!job.effects||!effectId||!job.effects[effectId])throw Error('Choose one saved recipient effect; whole-job replay is disabled.');
  if(effectId.startsWith('legacy-')&&action==='retry')throw Error('Legacy recipient receipts are unavailable; no replay is allowed.');
  const effect=job.effects[effectId];if(!['uncertain','failed','waiting'].includes(effect.state))throw Error('This recipient is not awaiting resolution.');
  const review={action,note:note.trim().slice(0,500),at:at()};
  effect.state=action==='retry'?'pending':'skipped';effect.review=review;effect.error=action==='retry'?'Operator authorized a recipient-specific retry.':'Operator acknowledged this effect; delivery is not asserted.';effect.attempts=action==='retry'?0:effect.attempts;delete effect.nextAttemptAt;
  job.state=deliveryJobState(job.effects);job.nextAttemptAt=at();job.leaseToken='';
  await db.$transaction(async tx=>{if((await tx.setting.updateMany({where:{key,value:row.value},data:{value:JSON.stringify(job)}})).count!==1)throw Error('Delivery changed. Refresh before resolving.');await tx.setting.create({data:{key:'outbox-review:'+randomUUID(),value:JSON.stringify({jobKey:key,effectId,actor,...review})}});});
  return {ok:true,state:job.state,effectId};
}

export async function listClientOutbox(){
 const rows=await db.setting.findMany({where:{key:{startsWith:'outbox:'}},orderBy:{updatedAt:'desc'},take:100});
 return rows.map(row=>{try{const job=decode(row.value);const effects=Object.entries(job.effects||{}).map(([id,effect])=>({id,...effect,canResolve:job.state!=='running'&&['waiting','uncertain','failed'].includes(effect.state),canRetry:!id.startsWith('legacy-')}));if(!job.effects&&job.stage==='initializing'&&job.state==='failed')effects.push({id:'initialization',state:'failed',attempts:0,canResolve:true,canRetry:true});if(!job.effects&&job.stage!=='initializing'&&['uncertain','failed'].includes(job.state))effects.push({id:'legacy-unknown',state:'uncertain',attempts:job.attempts,canResolve:true,canRetry:false});return {key:row.key,kind:job.kind,orderId:job.orderId,state:job.state,error:job.error||'',nextAttemptAt:job.nextAttemptAt||'',effects};}catch{return {key:row.key,state:'failed',error:'Malformed delivery job is quarantined or awaiting isolation.',effects:[]};}});
}
