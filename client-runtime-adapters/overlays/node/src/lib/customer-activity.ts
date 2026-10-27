import { randomUUID } from "crypto";
import { db } from "./db";
import { customerKey } from "./customers";
import { awardForRecordedActivity, getLoyaltyConfig } from "./loyalty";
import { isActivityKind, activitySourceRef, type ActivityKind } from "./engagement";

/**
 * Customer activities that are not restaurant orders: appointments, visits /
 * check-ins, completed jobs, membership renewals, referrals and in-store
 * purchases. Staff record them in /admin or an integration posts them.
 *
 * Stored in its own table, created on first use (CREATE TABLE IF NOT EXISTS),
 * so existing installations need no migration and the reference seed stays
 * untouched. A non-empty reference makes a record idempotent: posting the same
 * kind + reference twice keeps one activity and one loyalty award.
 */

export type ActivityRow = {
  id: string;
  customerKey: string;
  name: string;
  email: string;
  phone: string;
  userId: string | null;
  kind: ActivityKind;
  sourceRef: string;
  amount: number;
  occurredAt: string;
  note: string;
  consent: boolean;
  recordedBy: string;
  createdAt: string;
};
export type RecordActivityInput = {
  kind: string;
  name?: string;
  email?: string;
  phone?: string;
  amount?: number;
  reference?: string;
  occurredAt?: string;
  note?: string;
  consent?: boolean;
  recordedBy?: string;
};

let ready: Promise<void> | null = null;
export function ensureActivityTable() {
  ready ||= (async () => {
    await db.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "CustomerActivity" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "customerKey" TEXT NOT NULL,
      "name" TEXT NOT NULL DEFAULT '',
      "email" TEXT NOT NULL DEFAULT '',
      "phone" TEXT NOT NULL DEFAULT '',
      "userId" TEXT,
      "kind" TEXT NOT NULL,
      "sourceRef" TEXT NOT NULL,
      "amount" REAL NOT NULL DEFAULT 0,
      "occurredAt" TEXT NOT NULL,
      "note" TEXT NOT NULL DEFAULT '',
      "consent" INTEGER NOT NULL DEFAULT 0,
      "recordedBy" TEXT NOT NULL DEFAULT '',
      "createdAt" TEXT NOT NULL
    )`);
    await db.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "CustomerActivity_sourceRef_key" ON "CustomerActivity"("sourceRef")`);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "CustomerActivity_customerKey_occurredAt_idx" ON "CustomerActivity"("customerKey","occurredAt")`);
  })().catch((error) => {
    ready = null;
    throw error;
  });
  return ready;
}

const clip = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "");
type Raw = Omit<ActivityRow, "consent" | "kind"> & { consent: number | bigint; kind: string };
const row = (r: Raw): ActivityRow => ({ ...r, kind: (isActivityKind(r.kind) ? r.kind : "visit") as ActivityKind, amount: Number(r.amount) || 0, consent: Number(r.consent) === 1 });

/** Validates and stores one activity, then credits loyalty if the customer has an account. */
const MESSAGES = {
  en: { kind: "Unknown activity type.", email: "Enter a valid e-mail address.", contact: "Enter the customer's e-mail or phone number.", amount: "The amount must be between 0 and 1,000,000.", date: "Use a valid date that is not in the future.", saved: "The activity could not be saved." },
  lt: { kind: "Nežinomas veiklos tipas.", email: "Įveskite teisingą el. pašto adresą.", contact: "Įveskite kliento el. paštą arba telefono numerį.", amount: "Suma turi būti nuo 0 iki 1 000 000.", date: "Nurodykite teisingą datą, ne ateityje.", saved: "Veiklos išsaugoti nepavyko." },
};

export async function recordActivity(input: RecordActivityInput): Promise<{ activity: ActivityRow; duplicate: boolean; award: { points: number; stamps: number } | null }> {
  const m = MESSAGES[(await getLoyaltyConfig()).language];
  if (!isActivityKind(input.kind)) throw new Error(m.kind);
  const kind = input.kind;
  const email = clip(input.email, 200).toLowerCase(), phone = clip(input.phone, 40), name = clip(input.name, 120);
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error(m.email);
  const key = customerKey({ email, phone });
  if (key === "p:" || key.length < 5) throw new Error(m.contact);
  const amount = Number(input.amount ?? 0);
  if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000) throw new Error(m.amount);
  const occurred = input.occurredAt ? new Date(input.occurredAt) : new Date();
  if (Number.isNaN(occurred.getTime()) || occurred.getTime() > Date.now() + 86_400_000) throw new Error(m.date);
  const reference = clip(input.reference, 120);
  const sourceRef = reference ? activitySourceRef(kind, reference) : `${kind}:manual:${randomUUID()}`;
  await ensureActivityTable();
  const user = email ? await db.user.findUnique({ where: { email }, select: { id: true } }) : null;
  const now = new Date().toISOString();
  const id = randomUUID();
  const inserted = await db.$executeRaw`INSERT OR IGNORE INTO "CustomerActivity" ("id","customerKey","name","email","phone","userId","kind","sourceRef","amount","occurredAt","note","consent","recordedBy","createdAt")
    VALUES (${id},${key},${name},${email},${phone},${user?.id ?? null},${kind},${sourceRef},${amount},${occurred.toISOString()},${clip(input.note, 500)},${input.consent === true ? 1 : 0},${clip(input.recordedBy, 120)},${now})`;
  const stored = (await db.$queryRaw<Raw[]>`SELECT * FROM "CustomerActivity" WHERE "sourceRef"=${sourceRef} LIMIT 1`)[0];
  if (!stored) throw new Error(m.saved);
  // Awarding is idempotent on the same source key, so a retry after a partial failure completes the award once.
  const award = stored.userId ? await awardForRecordedActivity({ userId: stored.userId, kind, reference: sourceRef.slice(kind.length + 1), amount: Number(stored.amount), label: stored.note || undefined }) : null;
  return { activity: row(stored), duplicate: inserted === 0, award };
}

export async function listActivities(opts: { key?: string; limit?: number } = {}): Promise<ActivityRow[]> {
  await ensureActivityTable();
  const limit = Math.max(1, Math.min(5000, Math.floor(opts.limit ?? 2000)));
  const rows = opts.key
    ? await db.$queryRaw<Raw[]>`SELECT * FROM "CustomerActivity" WHERE "customerKey"=${opts.key} ORDER BY "occurredAt" DESC LIMIT ${limit}`
    : await db.$queryRaw<Raw[]>`SELECT * FROM "CustomerActivity" ORDER BY "occurredAt" DESC LIMIT ${limit}`;
  return rows.map(row);
}

/** Latest activity per account, for dormancy checks across every activity type. */
export async function lastActivityByUser(): Promise<Map<string, Date>> {
  await ensureActivityTable();
  const rows = await db.$queryRaw<{ userId: string; last: string }[]>`SELECT "userId", MAX("occurredAt") AS last FROM "CustomerActivity" WHERE "userId" IS NOT NULL GROUP BY "userId"`;
  return new Map(rows.map((r) => [r.userId, new Date(r.last)]));
}
