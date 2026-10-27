import {drainClientOutbox} from "./client-outbox";
import { db } from "./db";
import { pushHistory, STATUS_LT } from "./orders";
import { publishOrderEvent } from "./events";
import { emailOrderEvent } from "./mail";
import { sendPushToAll, sendPushToUser } from "./push";
import { awardForOrder, getLoyaltyConfig } from "./loyalty";

/**
 * Marks an order as paid — the single funnel used by the Stripe webhook,
 * the Stripe return-page verification and the PayPal capture step.
 * Idempotent: a second call for the same order is a no-op.
 */
export async function markOrderPaid(
  orderId: string,
  opts: { method: "stripe" | "paypal" | "venue"; ref: string; baseUrl?: string }
): Promise<{ ok: boolean; number?: string; trackToken?: string; status?: string; alreadyPaid?: boolean }> {
  const outcome=await db.$transaction(async tx=>{
    const order=await tx.order.findUnique({where:{id:orderId}});if(!order)return {ok:false};
    if(order.paymentStatus==='paid')return {ok:true,number:order.number,trackToken:order.trackToken,status:order.status,alreadyPaid:true};
    if(order.status==='cancelled')throw Error('Payment arrived after cancellation. Reconcile payment and stock manually.');
    const status=['new','awaiting'].includes(order.status)?'confirmed':order.status;
    const changed=await tx.order.updateMany({where:{id:orderId,paymentStatus:order.paymentStatus,status:order.status},data:{paymentStatus:'paid',paymentMethod:opts.method,paymentRef:opts.ref.slice(0,200),paidAt:new Date(),status,isRead:true,historyJson:pushHistory(order,status,{by:opts.method==='venue'?'admin':'payment',label:`Apmokėta (${opts.method})`})}});
    if(changed.count!==1)throw Error('Order changed during payment reconciliation. Retry.');
    await tx.setting.create({data:{key:'outbox:paid:'+orderId,value:JSON.stringify({kind:'paid',orderId,state:'pending',attempts:0})}});
    await tx.setting.create({data:{key:'outbox:outcome-paid:'+order.id,value:JSON.stringify({kind:'outcome',sourceKind:'paid',orderId:order.id,state:'pending',attempts:0})}});
    return {ok:true,number:order.number,trackToken:order.trackToken,status};
  });
  await drainClientOutbox(5).catch(()=>{});return outcome;
}

/**
 * Award loyalty points for an order (idempotent). Called after payment and
 * after an admin marks a pay-on-pickup order completed. Notifies the
 * customer's opted-in devices with a short confirmation push.
 */
export async function awardLoyaltyFor(orderId: string) {
  try {
    const order = await db.order.findUnique({ where: { id: orderId } });
    if (!order?.userId) return null;
    const cfg = await getLoyaltyConfig();
    if (!cfg.enabled) return null;
    const award = await awardForOrder(order);
    if (award && award.points > 0) {
      sendPushToUser(order.userId, {
        title: `＋ ${award.points} ${cfg.pointsLabel} ✓`,
        body: cfg.language === "en" ? `Order #${order.number} — your ${cfg.programName} balance is on /mano.` : `Užsakymas #${order.number} — „${cfg.programName}“ likutį matote /mano puslapyje.`,
        tag: "loyalty",
        url: "/mano",
      }).catch(() => {});
    }
    return award;
  } catch {
    return null; // loyalty must never break order flow
  }
}
