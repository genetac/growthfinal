import { and, desc, eq, inArray, isNull, lte, or } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import {
  webhookDeliveries,
  webhookDeliveryAttempts,
  webhookSubscriptions,
} from "@/db/schema";
import {
  PUBLIC_API_ENGINE_VERSION,
  PUBLIC_WEBHOOK_EVENT_TYPES,
  createWebhookSigningSecret,
  nextWebhookAttemptAt,
  normalizeWebhookEventTypes,
  sha256Hex,
  signWebhookPayload,
  validateWebhookEndpoint,
  type PublicWebhookEventType,
} from "./public-api-contract";
import {
  credentialFingerprint,
  decryptCredential,
  encryptCredential,
} from "./credential-vault";
import { runtimeValue } from "./runtime";

const MAX_WEBHOOK_ATTEMPTS = 6;
const DELIVERY_LEASE_SECONDS = 30;
const SUBSCRIPTION_FAILURE_DISABLE_THRESHOLD = 10;
const SECRET_LIKE = /token|secret|password|credential|api.?key/i;

const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;

function safeJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function assertNoSecretLikePayload(value: unknown, path = "data") {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      assertNoSecretLikePayload(item, `${path}[${index}]`),
    );
    return;
  }
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (SECRET_LIKE.test(key)) {
      throw new Error(
        `Webhook payload field “${path}.${key}” is credential-like and cannot enter the delivery outbox.`,
      );
    }
    assertNoSecretLikePayload(nested, `${path}.${key}`);
  }
}

function allowLoopbackWebhooks() {
  return runtimeValue("NODE_ENV").toLowerCase() !== "production";
}

function subscriptionView(row: typeof webhookSubscriptions.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    endpointUrl: row.endpointUrl,
    eventTypes: safeJson<string[]>(row.eventTypesJson, []),
    status: row.status,
    signingVersion: row.signingVersion,
    secretFingerprint: row.secretFingerprint,
    consecutiveFailures: row.consecutiveFailures,
    lastDeliveryAt: row.lastDeliveryAt,
    lastDeliveryStatus: row.lastDeliveryStatus,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function deliveryView(row: typeof webhookDeliveries.$inferSelect) {
  return {
    id: row.id,
    subscriptionId: row.subscriptionId,
    eventId: row.eventId,
    eventType: row.eventType,
    businessId: row.businessId,
    payloadHash: row.payloadHash,
    status: row.status,
    attemptCount: row.attemptCount,
    nextAttemptAt: row.nextAttemptAt,
    lastHttpStatus: row.lastHttpStatus,
    lastError: row.lastError,
    deliveredAt: row.deliveredAt,
    deadLetteredAt: row.deadLetteredAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listWebhookControlState(workspaceId: string) {
  await ensureRuntimeSchema();
  const db = getDb();
  const subscriptions = await db
    .select()
    .from(webhookSubscriptions)
    .where(eq(webhookSubscriptions.workspaceId, workspaceId))
    .orderBy(desc(webhookSubscriptions.updatedAt));
  const subscriptionIds = subscriptions.map((row) => row.id);
  const [deliveries, attempts] = await Promise.all([
    db
      .select()
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.workspaceId, workspaceId))
      .orderBy(desc(webhookDeliveries.createdAt))
      .limit(100),
    subscriptionIds.length
      ? db
          .select()
          .from(webhookDeliveryAttempts)
          .where(inArray(webhookDeliveryAttempts.subscriptionId, db.select({id:webhookSubscriptions.id}).from(webhookSubscriptions).where(eq(webhookSubscriptions.workspaceId,workspaceId))))
          .orderBy(desc(webhookDeliveryAttempts.attemptedAt))
          .limit(200)
      : Promise.resolve([]),
  ]);
  return {
    eventTypes: [...PUBLIC_WEBHOOK_EVENT_TYPES],
    subscriptions: subscriptions.map(subscriptionView),
    deliveries: deliveries.map(deliveryView),
    attempts: attempts.map((row) => ({
        id: row.id,
        deliveryId: row.deliveryId,
        subscriptionId: row.subscriptionId,
        attemptNumber: row.attemptNumber,
        status: row.status,
        httpStatus: row.httpStatus,
        durationMs: row.durationMs,
        error: row.error,
        attemptedAt: row.attemptedAt,
      })),
  };
}

export async function createWebhookSubscription(input: {
  workspaceId: string;
  actor: string;
  name: string;
  endpointUrl: string;
  eventTypes: unknown;
}) {
  await ensureRuntimeSchema();
  const eventTypes = normalizeWebhookEventTypes(input.eventTypes);
  if (!eventTypes.length) {
    throw new Error("Choose at least one supported canonical webhook event.");
  }
  const endpointUrl = validateWebhookEndpoint(input.endpointUrl, {
    allowLoopback: allowLoopbackWebhooks(),
  });
  const secret = createWebhookSigningSecret();
  const timestamp = now();
  const subscriptionId = id("whsub");
  await getDb().insert(webhookSubscriptions).values({
    id: subscriptionId,
    workspaceId: input.workspaceId,
    name: String(input.name || "Webhook").trim().slice(0, 120) || "Webhook",
    endpointUrl,
    eventTypesJson: JSON.stringify(eventTypes),
    status: "active",
    signingVersion: "v1",
    secretEncrypted: await encryptCredential(secret),
    secretFingerprint: await credentialFingerprint(secret),
    consecutiveFailures: 0,
    lastDeliveryStatus: "never",
    createdBy: input.actor,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  const row = await getDb().query.webhookSubscriptions.findFirst({
    where: eq(webhookSubscriptions.id, subscriptionId),
  });
  if (!row) throw new Error("Webhook subscription could not be created.");
  return {
    subscription: subscriptionView(row),
    signingSecret: secret,
    secretShownOnce: true,
  };
}

export async function rotateWebhookSigningSecret(input: {
  workspaceId: string;
  subscriptionId: string;
}) {
  await ensureRuntimeSchema();
  const row = await getDb().query.webhookSubscriptions.findFirst({
    where: and(
      eq(webhookSubscriptions.id, input.subscriptionId),
      eq(webhookSubscriptions.workspaceId, input.workspaceId),
    ),
  });
  if (!row) throw new Error("Webhook subscription was not found.");
  const secret = createWebhookSigningSecret();
  const timestamp = now();
  await getDb()
    .update(webhookSubscriptions)
    .set({
      secretEncrypted: await encryptCredential(secret),
      secretFingerprint: await credentialFingerprint(secret),
      consecutiveFailures: 0,
      lastDeliveryStatus: "secret-rotated",
      updatedAt: timestamp,
    })
    .where(eq(webhookSubscriptions.id, row.id));
  const updated = await getDb().query.webhookSubscriptions.findFirst({
    where: eq(webhookSubscriptions.id, row.id),
  });
  return {
    subscription: updated ? subscriptionView(updated) : subscriptionView(row),
    signingSecret: secret,
    secretShownOnce: true,
  };
}

export async function setWebhookSubscriptionStatus(input: {
  workspaceId: string;
  subscriptionId: string;
  status: "active" | "disabled";
}) {
  await ensureRuntimeSchema();
  const timestamp = now();
  const updated = await getDb()
    .update(webhookSubscriptions)
    .set({ status: input.status, updatedAt: timestamp })
    .where(
      and(
        eq(webhookSubscriptions.id, input.subscriptionId),
        eq(webhookSubscriptions.workspaceId, input.workspaceId),
      ),
    )
    .returning();
  if (!updated.length) throw new Error("Webhook subscription was not found.");
  return subscriptionView(updated[0]);
}

export async function enqueueWebhookEvent(input: {
  workspaceId: string;
  businessId?: string | null;
  eventType: PublicWebhookEventType;
  data: Record<string, unknown>;
  eventId?: string;
  createdAt?: string;
}) {
  await ensureRuntimeSchema();
  if (!PUBLIC_WEBHOOK_EVENT_TYPES.includes(input.eventType)) {
    throw new Error(`Unsupported public webhook event: ${input.eventType}`);
  }
  assertNoSecretLikePayload(input.data);
  const db = getDb();
  const createdAt = input.createdAt || now();
  const eventId = input.eventId || id("whevt");
  const envelope = {
    schema_version: "1",
    event_id: eventId,
    type: input.eventType,
    created_at: createdAt,
    workspace_id: input.workspaceId,
    business_id: input.businessId || null,
    data: input.data,
    delivery_boundary:
      "At-least-once delivery. Deduplicate by event_id and verify X-GrowthOS-Signature before processing.",
  };
  const payloadJson = JSON.stringify(envelope);
  const payloadHash = await sha256Hex(payloadJson);
  const subscriptions = await db
    .select()
    .from(webhookSubscriptions)
    .where(
      and(
        eq(webhookSubscriptions.workspaceId, input.workspaceId),
        eq(webhookSubscriptions.status, "active"),
      ),
    );
  let queued = 0;
  for (const subscription of subscriptions) {
    const types = safeJson<string[]>(subscription.eventTypesJson, []);
    if (!types.includes(input.eventType)) continue;
    const deliveryId = `whd:${subscription.id}:${eventId}`;
    const inserted = await db
      .insert(webhookDeliveries)
      .values({
        id: deliveryId,
        workspaceId: input.workspaceId,
        businessId: input.businessId || null,
        subscriptionId: subscription.id,
        eventId,
        eventType: input.eventType,
        payloadJson,
        payloadHash,
        status: "queued",
        attemptCount: 0,
        nextAttemptAt: createdAt,
        leaseToken: "",
        lastError: "",
        createdAt,
        updatedAt: createdAt,
      })
      .onConflictDoNothing()
      .returning({ id: webhookDeliveries.id });
    queued += inserted.length;
  }
  return { eventId, eventType: input.eventType, payloadHash, queued };
}

export async function enqueueWebhookTestEvent(input: {
  workspaceId: string;
  subscriptionId: string;
}) {
  await ensureRuntimeSchema();
  const subscription = await getDb().query.webhookSubscriptions.findFirst({
    where: and(
      eq(webhookSubscriptions.id, input.subscriptionId),
      eq(webhookSubscriptions.workspaceId, input.workspaceId),
    ),
  });
  if (!subscription) throw new Error("Webhook subscription was not found.");
  const types = safeJson<PublicWebhookEventType[]>(
    subscription.eventTypesJson,
    [],
  );
  const eventType = types[0];
  if (!eventType) throw new Error("Webhook has no supported event subscription.");
  return enqueueWebhookEvent({
    workspaceId: input.workspaceId,
    eventType,
    data: {
      test: true,
      message: "Growth OS signed webhook test",
      api_engine_version: PUBLIC_API_ENGINE_VERSION,
    },
  });
}

async function claimWebhookDelivery(deliveryId: string) {
  const db = getDb();
  const timestamp = now();
  const leaseToken = crypto.randomUUID();
  const leaseExpiresAt = new Date(
    Date.now() + DELIVERY_LEASE_SECONDS * 1_000,
  ).toISOString();
  const rows = await db
    .update(webhookDeliveries)
    .set({
      status: "delivering",
      leaseToken,
      leaseExpiresAt,
      updatedAt: timestamp,
    })
    .where(
      and(
        eq(webhookDeliveries.id, deliveryId),
        inArray(webhookDeliveries.status, ["queued", "retrying"]),
        or(
          isNull(webhookDeliveries.nextAttemptAt),
          lte(webhookDeliveries.nextAttemptAt, timestamp),
        ),
      ),
    )
    .returning();
  return rows[0] || null;
}

export async function deliverWebhookDelivery(deliveryId: string) {
  await ensureRuntimeSchema();
  const db = getDb();
  const delivery = await claimWebhookDelivery(deliveryId);
  if (!delivery) return { claimed: false, deliveryId };
  const subscription = await db.query.webhookSubscriptions.findFirst({
    where: eq(webhookSubscriptions.id, delivery.subscriptionId),
  });
  if (!subscription || subscription.status !== "active") {
    const timestamp = now();
    await db
      .update(webhookDeliveries)
      .set({
        status: "dead-letter",
        lastError: "Webhook subscription is unavailable or disabled.",
        deadLetteredAt: timestamp,
        leaseToken: "",
        leaseExpiresAt: null,
        updatedAt: timestamp,
      })
      .where(eq(webhookDeliveries.id, delivery.id));
    return { claimed: true, delivered: false, status: "dead-letter" };
  }

  const attemptedAt = now();
  const attemptNumber = delivery.attemptCount + 1;
  const startedAt = Date.now();
  let httpStatus: number | null = null;
  let error = "";
  let delivered = false;
  try {
    const endpointUrl = validateWebhookEndpoint(subscription.endpointUrl, {
      allowLoopback: allowLoopbackWebhooks(),
    });
    const secret = await decryptCredential(subscription.secretEncrypted);
    const timestamp = String(Math.floor(Date.now() / 1_000));
    const signature = await signWebhookPayload({
      secret,
      timestamp,
      body: delivery.payloadJson,
    });
    const response = await fetch(endpointUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": `Growth-OS-Webhooks/${PUBLIC_API_ENGINE_VERSION}`,
        "X-GrowthOS-Event-Id": delivery.eventId,
        "X-GrowthOS-Delivery-Id": delivery.id,
        "X-GrowthOS-Timestamp": timestamp,
        "X-GrowthOS-Signature": signature,
        "X-GrowthOS-Attempt": String(attemptNumber),
      },
      body: delivery.payloadJson,
      signal: AbortSignal.timeout(10_000),
      redirect: "manual",
    });
    httpStatus = response.status;
    delivered = response.ok;
    if (!delivered) error = `Webhook endpoint returned HTTP ${response.status}.`;
  } catch (cause) {
    error = cause instanceof Error ? cause.message : "Webhook request failed.";
  }
  error = error.replace(/https?:\/\/[^\s]+/gi, "[endpoint]").slice(0, 500);
  const durationMs = Math.max(0, Date.now() - startedAt);
  const completedAt = now();
  await db
    .insert(webhookDeliveryAttempts)
    .values({
      id: `whattempt:${delivery.id}:${attemptNumber}`,
      deliveryId: delivery.id,
      subscriptionId: delivery.subscriptionId,
      attemptNumber,
      status: delivered ? "delivered" : "failed",
      httpStatus,
      durationMs,
      error,
      attemptedAt,
    })
    .onConflictDoNothing();

  if (delivered) {
    await Promise.all([
      db
        .update(webhookDeliveries)
        .set({
          status: "delivered",
          attemptCount: attemptNumber,
          nextAttemptAt: null,
          leaseToken: "",
          leaseExpiresAt: null,
          lastHttpStatus: httpStatus,
          lastError: "",
          deliveredAt: completedAt,
          updatedAt: completedAt,
        })
        .where(eq(webhookDeliveries.id, delivery.id)),
      db
        .update(webhookSubscriptions)
        .set({
          consecutiveFailures: 0,
          lastDeliveryAt: completedAt,
          lastDeliveryStatus: "delivered",
          updatedAt: completedAt,
        })
        .where(eq(webhookSubscriptions.id, subscription.id)),
    ]);
    return { claimed: true, delivered: true, status: "delivered" };
  }

  const nextAttemptAt = nextWebhookAttemptAt(attemptNumber);
  const deadLetter = attemptNumber >= MAX_WEBHOOK_ATTEMPTS || !nextAttemptAt;
  const consecutiveFailures = subscription.consecutiveFailures + 1;
  const disableSubscription =
    consecutiveFailures >= SUBSCRIPTION_FAILURE_DISABLE_THRESHOLD;
  await Promise.all([
    db
      .update(webhookDeliveries)
      .set({
        status: deadLetter ? "dead-letter" : "retrying",
        attemptCount: attemptNumber,
        nextAttemptAt: deadLetter ? null : nextAttemptAt,
        leaseToken: "",
        leaseExpiresAt: null,
        lastHttpStatus: httpStatus,
        lastError: error || "Webhook delivery failed.",
        deadLetteredAt: deadLetter ? completedAt : null,
        updatedAt: completedAt,
      })
      .where(eq(webhookDeliveries.id, delivery.id)),
    db
      .update(webhookSubscriptions)
      .set({
        status: disableSubscription ? "disabled" : subscription.status,
        consecutiveFailures,
        lastDeliveryAt: completedAt,
        lastDeliveryStatus: deadLetter ? "dead-letter" : "retrying",
        updatedAt: completedAt,
      })
      .where(eq(webhookSubscriptions.id, subscription.id)),
  ]);
  return {
    claimed: true,
    delivered: false,
    status: deadLetter ? "dead-letter" : "retrying",
    nextAttemptAt: deadLetter ? null : nextAttemptAt,
  };
}

export async function deliverDueWebhooks(
  limit = 25,
  workspaceId = "",
) {
  await ensureRuntimeSchema();
  const db = getDb();
  const timestamp = now();
  await db
    .update(webhookDeliveries)
    .set({
      status: "retrying",
      nextAttemptAt: timestamp,
      leaseToken: "",
      leaseExpiresAt: null,
      lastError: "Delivery lease expired before a terminal receipt was stored.",
      updatedAt: timestamp,
    })
    .where(
      and(
        eq(webhookDeliveries.status, "delivering"),
        lte(webhookDeliveries.leaseExpiresAt, timestamp),
        ...(workspaceId
          ? [eq(webhookDeliveries.workspaceId, workspaceId)]
          : []),
      ),
    );
  const due = await db
    .select({ id: webhookDeliveries.id })
    .from(webhookDeliveries)
    .where(
      and(
        inArray(webhookDeliveries.status, ["queued", "retrying"]),
        or(
          isNull(webhookDeliveries.nextAttemptAt),
          lte(webhookDeliveries.nextAttemptAt, timestamp),
        ),
        ...(workspaceId
          ? [eq(webhookDeliveries.workspaceId, workspaceId)]
          : []),
      ),
    )
    .limit(Math.max(1, Math.min(100, Math.floor(limit))));
  const results = [];
  for (const row of due) {
    results.push(await deliverWebhookDelivery(row.id));
  }
  return {
    checked: due.length,
    delivered: results.filter(
      (result) => "delivered" in result && result.delivered === true,
    ).length,
    results,
  };
}

const ACTIVITY_EVENT_MAP: Record<string, PublicWebhookEventType> = {
  "business-created": "business.created",
  "business-updated": "business.updated",
  "scan-completed": "scan.completed",
  "next-best-action-compiled": "opportunity.discovered",
  "canonical-action-approved": "action.approved",
  "canonical-action-approval-revoked": "action.approval_revoked",
  "execution-workflow-created": "action.execution_requested",
  "verification-verified": "verification.verified",
  "verification-failed": "verification.failed",
  "verification-inconclusive": "verification.inconclusive",
  "experiment-created": "experiment.created",
  "experiment-winner": "experiment.winner",
  "experiment-neutral": "experiment.neutral",
  "experiment-regression": "experiment.regression",
  "experiment-inconclusive": "experiment.inconclusive",
  "business-outcome-recorded": "business.outcome.recorded",
  "business-outcome-voided": "business.outcome.voided",
  "business-outcome-summary-updated": "business.outcome.summary_updated",
  "resource-allocation-compiled": "resource.allocation.compiled",
  "agency-batch-created": "agency.batch_created",
  "agency-batch-completed": "agency.batch_completed",
  "agency-batch-completed-with-errors": "agency.batch_completed_with_errors",
  "agency-batch-item-failed": "agency.batch_item_failed",
  "business-marked-prospect": "business.lifecycle_updated",
  "prospect-converted-to-managed-client": "prospect.converted",
  "agency-service-catalog-updated": "agency.service_catalog_updated",
  "agency-proposal-created": "proposal.created",
  "agency-proposal-sent": "proposal.sent",
  "agency-proposal-link-rotated": "proposal.sent",
  "agency-proposal-accepted": "proposal.accepted",
  "agency-proposal-declined": "proposal.declined",
  "agency-proposal-withdrawn": "proposal.withdrawn",
  "agency-order-portal-updated": "order.portal_updated",
  "agency-order-portal-activated": "order.portal_activated",
  "agency-order-portal-link-rotated": "order.portal_activated",
  "agency-order-portal-revoked": "order.portal_revoked",
  "agency-order-received": "order.received",
  "agency-order-qualified": "order.qualified",
  "agency-order-linked": "order.linked",
  "agency-order-prospect-created": "order.prospect_created",
  "agency-order-proposal-compiled": "order.proposal_compiled",
  "agency-order-closed": "order.closed",
};

export async function enqueueWebhookEventFromActivity(input: {
  workspaceId: string;
  businessId?: string | null;
  action: string;
  actor: string;
  detail: string;
}) {
  const canonical = PUBLIC_WEBHOOK_EVENT_TYPES.includes(
    input.action as PublicWebhookEventType,
  )
    ? (input.action as PublicWebhookEventType)
    : ACTIVITY_EVENT_MAP[input.action];
  if (!canonical) return null;
  return enqueueWebhookEvent({
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    eventType: canonical,
    data: {
      actor: input.actor,
      detail: input.detail.slice(0, 1_000),
      source: "growth-os-canonical-activity",
    },
  });
}
