import { and, desc, eq, gte, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import {
  hostedMobileProspects,
  hostedProspectEmailDeliveries,
  workspaceOutreachEmailConnections,
} from "@/db/schema";
import { assertRequestPermission } from "./access";
import { sendGmailOutreachMessage } from "./gmail-outreach";
import { ensureWorkspaceIdentity, recordHostedProspectActivity } from "./product-data";
import { actorFromRequest } from "./runtime";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;

function cleanEmail(value: unknown) {
  const email = String(value || "").trim().toLowerCase().replace(/^mailto:/i, "").split(/[?&#]/)[0];
  return EMAIL_RE.test(email) ? email : "";
}

function cleanText(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function safeFollowUpDays(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.min(30, Math.round(parsed))) : 3;
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  const bytes = new Uint8Array(digest);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function publicDelivery(row: typeof hostedProspectEmailDeliveries.$inferSelect) {
  return {
    id: row.id,
    prospectId: row.prospectId,
    provider: row.providerId,
    senderEmail: row.senderEmail,
    recipientEmail: row.recipientEmail,
    subject: row.subject,
    providerMessageId: row.providerMessageId,
    providerThreadId: row.providerThreadId,
    status: row.status,
    requestedAt: row.requestedAt,
    acceptedAt: row.acceptedAt,
    failedAt: row.failedAt,
    lastError: row.lastError,
  };
}

export async function sendHostedProspectEmail(
  request: Request,
  input: {
    prospectId?: unknown;
    recipientEmail?: unknown;
    subject?: unknown;
    body?: unknown;
    idempotencyKey?: unknown;
    followUpDays?: unknown;
  },
) {
  const readAccess = await assertRequestPermission(request, "read");
  const workspace = await ensureWorkspaceIdentity(readAccess.ownerEmail);
  const prospectId = cleanText(input.prospectId, 240);
  if (!prospectId) throw new Error("Prospect ID is required.");
  const prospect = await getDb().query.hostedMobileProspects.findFirst({
    where: and(
      eq(hostedMobileProspects.workspaceId, workspace.id),
      eq(hostedMobileProspects.id, prospectId),
    ),
  });
  if (!prospect) throw new Error("Hosted prospect was not found in this workspace.");
  await assertRequestPermission(request, "operate", prospect.businessId || "");
  if (prospect.doNotContact) throw new Error("This prospect is marked Do not contact.");

  const recipientEmail = cleanEmail(input.recipientEmail);
  const storedRecipient = cleanEmail(prospect.contactEmail);
  if (!recipientEmail || recipientEmail !== storedRecipient) {
    throw new Error("Save the source-linked business email on this prospect before sending.");
  }
  const subject = cleanText(input.subject, 220);
  const body = typeof input.body === "string" ? input.body.trim().slice(0, 15_000) : "";
  if (!subject) throw new Error("Email subject is required.");
  if (!body) throw new Error("Email body is required.");
  const idempotencyKey = cleanText(input.idempotencyKey, 320);
  if (!/^[A-Za-z0-9._:-]{12,320}$/.test(idempotencyKey)) {
    throw new Error("A valid idempotency key is required for email sending.");
  }

  const existing = await getDb().query.hostedProspectEmailDeliveries.findFirst({
    where: and(
      eq(hostedProspectEmailDeliveries.workspaceId, workspace.id),
      eq(hostedProspectEmailDeliveries.idempotencyKey, idempotencyKey),
    ),
  });
  if (existing) return { duplicate: true, delivery: publicDelivery(existing) };

  const connection = await getDb().query.workspaceOutreachEmailConnections.findFirst({
    where: eq(workspaceOutreachEmailConnections.workspaceId, workspace.id),
  });
  if (!connection || connection.status !== "connected") {
    throw new Error("Connect Gmail outreach before sending from Growth OS.");
  }

  const timestamp = now();
  const deliveryId = id("prospect_email");
  await getDb().insert(hostedProspectEmailDeliveries).values({
    id: deliveryId,
    workspaceId: workspace.id,
    prospectId: prospect.id,
    businessId: prospect.businessId,
    idempotencyKey,
    providerId: "gmail-send",
    senderEmail: connection.senderEmail,
    recipientEmail,
    subject,
    bodyHash: await sha256(body),
    status: "pending",
    requestedBy: actorFromRequest(request),
    requestedAt: timestamp,
    updatedAt: timestamp,
  }).onConflictDoNothing();
  const claimed = await getDb().query.hostedProspectEmailDeliveries.findFirst({
    where: and(
      eq(hostedProspectEmailDeliveries.workspaceId, workspace.id),
      eq(hostedProspectEmailDeliveries.idempotencyKey, idempotencyKey),
    ),
  });
  if (!claimed) throw new Error("Growth OS could not reserve this email send.");
  if (claimed.id !== deliveryId) return { duplicate: true, delivery: publicDelivery(claimed) };

  // The pending row is inserted before the quota check so simultaneous sends are
  // counted as commitments. D1 serializes writes, which makes this a useful safety
  // ceiling without pretending it is a provider-delivery quota.
  const utcDayStart = new Date(timestamp);
  utcDayStart.setUTCHours(0, 0, 0, 0);
  const committedToday = await getDb()
    .select({ id: hostedProspectEmailDeliveries.id })
    .from(hostedProspectEmailDeliveries)
    .where(and(
      eq(hostedProspectEmailDeliveries.workspaceId, workspace.id),
      inArray(hostedProspectEmailDeliveries.status, ["pending", "accepted"]),
      gte(hostedProspectEmailDeliveries.requestedAt, utcDayStart.toISOString()),
    ));
  if (committedToday.length > Math.max(1, connection.dailySendLimit)) {
    const failedAt = now();
    await getDb().update(hostedProspectEmailDeliveries).set({
      status: "failed",
      failedAt,
      lastError: "Growth OS daily outreach send limit reached.",
      updatedAt: failedAt,
    }).where(eq(hostedProspectEmailDeliveries.id, deliveryId));
    throw new Error(`Growth OS daily Gmail send limit reached (${connection.dailySendLimit}/day).`);
  }

  try {
    const result = await sendGmailOutreachMessage({ workspaceId: workspace.id, recipientEmail, subject, body });
    const acceptedAt = result.acceptedAt;
    await getDb().update(hostedProspectEmailDeliveries).set({
      senderEmail: result.senderEmail,
      providerMessageId: result.messageId,
      providerThreadId: result.threadId,
      status: "accepted",
      acceptedAt,
      lastError: "",
      updatedAt: acceptedAt,
    }).where(eq(hostedProspectEmailDeliveries.id, deliveryId));

    const followUpDays = safeFollowUpDays(input.followUpDays);
    const followUpAt = prospect.followUpAt || (followUpDays > 0
      ? new Date(Date.parse(acceptedAt) + followUpDays * 86_400_000).toISOString()
      : null);
    await getDb().update(hostedMobileProspects).set({
      stage: prospect.stage === "new" ? "contacted" : prospect.stage,
      nextAction: prospect.nextAction || (followUpAt ? "Follow up on Gmail outreach" : prospect.nextAction),
      followUpAt,
      lastOutreachIntentChannel: "email",
      lastOutreachIntentAt: acceptedAt,
      workflowUpdatedAt: acceptedAt,
      updatedAt: acceptedAt,
    }).where(eq(hostedMobileProspects.id, prospect.id));

    await recordHostedProspectActivity({
      workspaceId: workspace.id,
      prospectId: prospect.id,
      businessId: prospect.businessId,
      idempotencyKey: `gmail-accepted:${deliveryId}`,
      activityType: "email-send-accepted",
      channel: "email",
      outcome: "gmail-accepted",
      note: "Gmail accepted the send request and returned a message ID. Delivery, read and reply are not confirmed.",
      payload: {
        deliveryId,
        providerMessageId: result.messageId,
        providerThreadId: result.threadId,
        recipientEmail,
      },
      actor: actorFromRequest(request),
      occurredAt: acceptedAt,
    });

    const row = await getDb().query.hostedProspectEmailDeliveries.findFirst({
      where: eq(hostedProspectEmailDeliveries.id, deliveryId),
    });
    return { duplicate: false, delivery: row ? publicDelivery(row) : null, followUpAt };
  } catch (error) {
    const failedAt = now();
    const message = error instanceof Error ? error.message : "Gmail send request failed.";
    await getDb().update(hostedProspectEmailDeliveries).set({
      status: "failed",
      failedAt,
      lastError: message.slice(0, 1000),
      updatedAt: failedAt,
    }).where(eq(hostedProspectEmailDeliveries.id, deliveryId));
    await recordHostedProspectActivity({
      workspaceId: workspace.id,
      prospectId: prospect.id,
      businessId: prospect.businessId,
      idempotencyKey: `gmail-failed:${deliveryId}`,
      activityType: "email-send-failed",
      channel: "email",
      outcome: "failed",
      note: `Gmail did not accept the send request: ${message}`.slice(0, 1200),
      payload: { deliveryId, recipientEmail },
      actor: actorFromRequest(request),
      occurredAt: failedAt,
    }).catch(() => undefined);
    throw error;
  }
}

export async function listHostedProspectEmailDeliveries(request: Request, prospectId: string) {
  const access = await assertRequestPermission(request, "read");
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  const prospect = await getDb().query.hostedMobileProspects.findFirst({
    where: and(eq(hostedMobileProspects.workspaceId, workspace.id), eq(hostedMobileProspects.id, prospectId)),
  });
  if (!prospect) return [];
  if (access.businessIds !== null && (!prospect.businessId || !access.businessIds.includes(prospect.businessId))) return [];
  const rows = await getDb().select().from(hostedProspectEmailDeliveries)
    .where(and(
      eq(hostedProspectEmailDeliveries.workspaceId, workspace.id),
      eq(hostedProspectEmailDeliveries.prospectId, prospect.id),
    ))
    .orderBy(desc(hostedProspectEmailDeliveries.requestedAt));
  return rows.slice(0, 20).map(publicDelivery);
}
