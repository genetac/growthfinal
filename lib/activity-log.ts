/**
 * The shared append path for the activity log (`activity_events`).
 *
 * New code appends through `appendActivityEvent` instead of inserting rows
 * directly. The helper validates the row, lets the database assign the
 * sequence and returns the event hash in the same canonical form
 * `lib/activity-seal.ts` seals in batches. The engine host
 * (`lib/engine-host.ts`) uses it for every engine event, so engine receipts
 * land in the one sealed log.
 *
 * The sequence is the table's rowid. It grows with every append because the
 * migration 0081 triggers refuse updates of any event and deletes of sealed
 * ones. The one exception: if the newest event is deleted before it is
 * sealed, the next append reuses its number.
 *
 * Existing direct inserts (about 20 call sites, recorded in
 * docs/current/UNIFIED-PLATFORM-PLAN.md) still work; moving them onto this
 * helper is a separate, mechanical change.
 */
import { canonicalEvent } from "./activity-seal";

export type ActivityLogDb = {
  prepare(query: string): { bind(...values: unknown[]): { first<T = Record<string, unknown>>(): Promise<T | null> } };
};

export type ActivityAppend = {
  /** Defaults to a random `evt_` id. Pass a stable id to make a retry insert nothing new. */
  id?: string;
  workspaceId: string;
  businessId?: string | null;
  actor: string;
  action: string;
  detail: string;
  /** ISO timestamp from the caller's clock; defaults to now. */
  createdAt?: string;
};

export type ActivityAppendReceipt = {
  eventId: string;
  /** Database-assigned position in the activity log. */
  sequence: number;
  /** SHA-256 of the event in the canonical form the seal uses. */
  hash: string;
  createdAt: string;
};

export const ACTIVITY_DETAIL_MAX_CHARS = 8_000;
const ACTION_PATTERN = /^[a-z0-9][a-z0-9._:-]{0,119}$/i;

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function appendActivityEvent(db: ActivityLogDb, input: ActivityAppend): Promise<ActivityAppendReceipt> {
  const workspaceId = String(input.workspaceId || "").trim();
  const actor = String(input.actor || "").trim();
  const action = String(input.action || "").trim();
  if (!workspaceId) throw new Error("An activity event needs a workspace.");
  if (!actor || actor.length > 320) throw new Error("An activity event needs an actor of at most 320 characters.");
  if (!ACTION_PATTERN.test(action)) {
    throw new Error("An activity event action is 1-120 letters, digits, dots, colons, dashes or underscores.");
  }
  if (typeof input.detail !== "string" || input.detail.length > ACTIVITY_DETAIL_MAX_CHARS) {
    throw new Error(`An activity event detail is text of at most ${ACTIVITY_DETAIL_MAX_CHARS} characters.`);
  }
  const createdAt = input.createdAt ? new Date(input.createdAt).toISOString() : new Date().toISOString();
  const row = {
    id: input.id || `evt_${crypto.randomUUID()}`,
    workspace_id: workspaceId,
    business_id: input.businessId ? String(input.businessId) : null,
    actor,
    action,
    detail: input.detail,
    created_at: createdAt,
  };
  const inserted = await db
    .prepare("INSERT INTO activity_events (id, workspace_id, business_id, actor, action, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING rowid AS sequence")
    .bind(row.id, row.workspace_id, row.business_id, row.actor, row.action, row.detail, row.created_at)
    .first<{ sequence: number }>();
  if (!inserted) throw new Error("The activity event was not recorded.");
  return { eventId: row.id, sequence: Number(inserted.sequence), hash: await sha256Hex(canonicalEvent(row)), createdAt };
}
