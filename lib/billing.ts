import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { productLicenses, subscriptions, workspaces } from "@/db/schema";
import {
  isCheckoutPlan,
  normalizedPlan,
  type CheckoutPlan,
} from "./entitlements";
import { runtimeValue } from "./runtime";
import {reserveOperation, releaseOperation} from './operation-reservations';

type StripeObject = Record<string, unknown> & {
  id?: string;
  url?: string;
  customer?: string;
  subscription?: string;
  status?: string;
  client_reference_id?: string;
  metadata?: {
    workspace_id?: string;
    plan?: string;
    product?: string;
    email?: string;
  };
  current_period_end?: number;
};

async function stripe(path: string, body: URLSearchParams) {
  const secret = runtimeValue("STRIPE_SECRET_KEY");
  if (!secret) throw new Error("Stripe is not configured.");
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
    signal: AbortSignal.timeout(15000),
  });
  const payload = (await response.json()) as StripeObject & {
    error?: { message?: string };
  };
  if (!response.ok) {
    throw new Error(payload.error?.message || "Stripe request failed.");
  }
  return payload;
}

export async function createScoutCheckout(ownerEmail: string, origin: string) {
  const priceId = runtimeValue("STRIPE_PRICE_SCOUT");
  if (!priceId) throw new Error("STRIPE_PRICE_SCOUT is not configured.");
  const session = await stripe(
    "checkout/sessions",
    new URLSearchParams({
      mode: "payment",
      "line_items[0][price]": priceId,
      "line_items[0][quantity]": "1",
      customer_email: ownerEmail,
      "metadata[product]": "growth-os-scout",
      "metadata[email]": ownerEmail,
      success_url: `${origin}/extension?purchase=success`,
      cancel_url: `${origin}/extension?purchase=cancelled`,
      allow_promotion_codes: "true",
    }),
  );
  if (!session.url) throw new Error("Stripe did not return a checkout URL.");
  return session.url;
}

export async function createCheckout(
  workspaceId: string,
  ownerEmail: string,
  origin: string,
  plan: CheckoutPlan,
) {
  const priceVariables: Record<CheckoutPlan, string> = {
    starter: "STRIPE_PRICE_STARTER",
    pro: "STRIPE_PRICE_PRO",
    agency: "STRIPE_PRICE_AGENCY",
  };
  const priceId =
    runtimeValue(priceVariables[plan]) ||
    (plan === "agency" ? runtimeValue("STRIPE_PRICE_ID") : "");
  if (!priceId) {
    throw new Error(`${priceVariables[plan]} is not configured.`);
  }
  const session = await stripe(
    "checkout/sessions",
    new URLSearchParams({
      mode: "subscription",
      "line_items[0][price]": priceId,
      "line_items[0][quantity]": "1",
      client_reference_id: workspaceId,
      customer_email: ownerEmail,
      "metadata[workspace_id]": workspaceId,
      "metadata[plan]": plan,
      "subscription_data[metadata][workspace_id]": workspaceId,
      "subscription_data[metadata][plan]": plan,
      success_url: `${origin}/app?billing=success`,
      cancel_url: `${origin}/app?billing=cancelled`,
      allow_promotion_codes: "true",
    }),
  );
  if (!session.url) throw new Error("Stripe did not return a checkout URL.");
  return session.url;
}

export async function createPortal(customerId: string, origin: string) {
  const session = await stripe(
    "billing_portal/sessions",
    new URLSearchParams({
      customer: customerId,
      return_url: `${origin}/app`,
    }),
  );
  if (!session.url) throw new Error("Stripe did not return a portal URL.");
  return session.url;
}

function bytes(value: string) {
  return new TextEncoder().encode(value);
}

function hex(value: ArrayBuffer) {
  return Array.from(new Uint8Array(value))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function safeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let result = 0;
  for (let index = 0; index < left.length; index += 1) {
    result |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return result === 0;
}

export async function verifyWebhook(raw: string, signature: string) {
  const secret = runtimeValue("STRIPE_WEBHOOK_SECRET");
  if (!secret) throw new Error("Stripe webhook secret is not configured.");
  const parts=signature.split(',').map(item=>item.trim().split('=',2));
  const timestamp=parts.find(([key])=>key==='t')?.[1]||'';
  const signatures=parts.filter(([key])=>key==='v1').map(([,value])=>value);
  if(!/^\d+$/.test(timestamp)||!signatures.length||!Number.isFinite(Number(timestamp))||Math.abs(Date.now()/1000-Number(timestamp))>300)throw Error('Invalid or expired Stripe signature.');
  const key = await crypto.subtle.importKey(
    "raw",
    bytes(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    bytes(`${timestamp}.${raw}`),
  );
  if (!signatures.some(value=>safeEqual(hex(digest),value))) {
    throw new Error("Invalid Stripe signature.");
  }
}

/** Stripe deliveries may duplicate or arrive out of order. Retrieve the current
 * subscription before projection; inbox, version fence and entitlements commit
 * in one database transaction. A cancelled subscription ID is terminal. */
export async function applyStripeEvent(raw: string) {
  if(raw.length>1_000_000)throw Error('Stripe event is too large.');
  const event=JSON.parse(raw) as {id:string;created:number;type:string;data:{object:StripeObject & {payment_status?:string}}};
  if(!/^evt_[A-Za-z0-9_]+$/.test(event.id)||!Number.isSafeInteger(event.created)||event.created<=0||!event.data?.object?.id)throw Error('Malformed Stripe event.');
  const accepted=['checkout.session.completed','checkout.session.async_payment_succeeded','customer.subscription.created','customer.subscription.updated','customer.subscription.deleted'];
  if(!accepted.includes(event.type))return;
  const digest=hex(await crypto.subtle.digest('SHA-256',bytes(raw)));
  const prior=await env.DB.prepare('SELECT payload_hash FROM stripe_event_inbox WHERE id=?').bind(event.id).first<{payload_hash:string}>();
  if(prior){if(prior.payload_hash!==digest)throw Error('Stripe event ID was reused with another payload.');return;}
  let object=event.data.object;
  const at=new Date().toISOString();
  const inbox=env.DB.prepare("INSERT INTO stripe_event_inbox(id,event_type,provider_object_id,provider_created_at,payload_hash,state,received_at,processed_at) VALUES(?,?,?,?,?,'processed',?,?) ON CONFLICT(id) DO NOTHING").bind(event.id,event.type,object.id,event.created,digest,at,at);
  if(object.metadata?.product==='growth-os-scout') {
    if(!event.type.startsWith('checkout.session.'))return;
    if(object.payment_status!=='paid') {await inbox.run();return;}
    const email=String(object.metadata.email||'').trim().toLowerCase();
    if(!email||!email.includes('@'))throw Error('Scout checkout is missing a licensed email.');
    await env.DB.batch([inbox,env.DB.prepare(`INSERT INTO product_licenses(id,workspace_id,email,product,status,provider_session_id,provider_customer_id,issued_at,updated_at) VALUES(?,NULL,?,'growth-os-scout','active',?,?,?,?) ON CONFLICT(provider_session_id) DO NOTHING`).bind(`license_${crypto.randomUUID()}`,email,object.id,typeof object.customer==='string'?object.customer:null,at,at)]);return;
  }
  const checkout=event.type.startsWith('checkout.session.');
  const workspaceId=object.client_reference_id||object.metadata?.workspace_id;
  if(!workspaceId)return;
  const subscriptionId=checkout?(typeof object.subscription==='string'?object.subscription:''):object.id;
  if(!subscriptionId||!/^sub_[A-Za-z0-9_]+$/.test(subscriptionId))throw Error('A Stripe subscription ID is required.');
  // Serialize before retrieving provider state. Event timestamps are metadata,
  // not a complete ordering key, and two distinct updates may share a second.
  const lease=await reserveOperation({workspaceId,businessId:'billing-workspace',meter:'billing-reconcile',operationKey:workspaceId,limit:null,ttlMs:60000});
  try {
  const replay=await env.DB.prepare('SELECT payload_hash FROM stripe_event_inbox WHERE id=?').bind(event.id).first<{payload_hash:string}>();
  if(replay){if(replay.payload_hash!==digest)throw Error('Stripe event ID was reused with another payload.');return;}
  const deleted=event.type==='customer.subscription.deleted';
  if(!deleted) {
    const secret=runtimeValue('STRIPE_SECRET_KEY');if(!secret)throw Error('Stripe reconciliation requires the server credential.');
    const response=await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(subscriptionId)}`,{headers:{Authorization:`Bearer ${secret}`},signal:AbortSignal.timeout(15000),redirect:'manual'});
    if(!response.ok)throw Error('Stripe subscription reconciliation failed; delivery must retry.');
    const current=await response.json() as StripeObject;
    if(current.id!==subscriptionId||current.metadata?.workspace_id!==workspaceId)throw Error('Stripe subscription workspace mismatch.');
    object=current;
  }
  const existing=await getDb().query.subscriptions.findFirst({where:eq(subscriptions.workspaceId,workspaceId)});
  // An old subscription cannot downgrade or replace a newer subscription.
  if(existing?.providerSubscriptionId && existing.providerSubscriptionId!==subscriptionId && !checkout){await inbox.run();return;}
  if(existing?.providerSubscriptionId && existing.providerSubscriptionId!==subscriptionId && checkout && !['cancelled','canceled','incomplete_expired'].includes(existing.status))throw Error('A different current subscription already owns this workspace. Reconcile it before replacing the subscription.');
  const terminal=deleted||['canceled','incomplete_expired'].includes(String(object.status));
  const active=!terminal&&['active','trialing'].includes(String(object.status));
  const requestedPlan=isCheckoutPlan(object.metadata?.plan)?object.metadata.plan:normalizedPlan(existing?.plan||'trial');
  const plan=active?requestedPlan:'trial';
  const currentPeriod=object.current_period_end?new Date(object.current_period_end*1000).toISOString():null;
  const guard='billing-commit:'+crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO research_commit_checks(id,allowed) VALUES(?,CASE WHEN EXISTS(SELECT 1 FROM operation_reservations WHERE id=? AND workspace_id=? AND meter='billing-reconcile' AND lease_token=? AND state='reserved' AND expires_at>?) AND EXISTS(SELECT 1 FROM workspaces WHERE id=?) THEN 1 ELSE NULL END)`).bind(guard,lease.id,workspaceId,lease.token,new Date().toISOString(),workspaceId),
    inbox,
    env.DB.prepare(`INSERT INTO billing_object_versions(id,workspace_id,provider_created_at,terminal,last_event_id,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET provider_created_at=MAX(billing_object_versions.provider_created_at,excluded.provider_created_at),terminal=excluded.terminal,last_event_id=excluded.last_event_id,updated_at=excluded.updated_at WHERE billing_object_versions.workspace_id=excluded.workspace_id AND billing_object_versions.terminal=0`).bind(subscriptionId,workspaceId,event.created,terminal?1:0,event.id,at),
    env.DB.prepare(`INSERT INTO subscriptions(id,workspace_id,provider_customer_id,provider_subscription_id,plan,status,renewal_at,updated_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM billing_object_versions WHERE id=? AND last_event_id=?) ON CONFLICT(workspace_id) DO UPDATE SET provider_customer_id=excluded.provider_customer_id,provider_subscription_id=excluded.provider_subscription_id,plan=excluded.plan,status=excluded.status,renewal_at=excluded.renewal_at,updated_at=excluded.updated_at`).bind(existing?.id||`sub_${crypto.randomUUID()}`,workspaceId,typeof object.customer==='string'?object.customer:null,subscriptionId,plan,terminal?'cancelled':String(object.status),currentPeriod,at,subscriptionId,event.id),
    env.DB.prepare(`UPDATE workspaces SET plan=?,updated_at=? WHERE id=? AND EXISTS(SELECT 1 FROM billing_object_versions WHERE id=? AND last_event_id=?)`).bind(plan,at,workspaceId,subscriptionId,event.id),
    env.DB.prepare('DELETE FROM research_commit_checks WHERE id=?').bind(guard),
  ]);
  } finally {await releaseOperation(lease);}
}
