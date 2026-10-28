import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { runRetention } from "@/lib/retention";
import { sendPushToUser } from "@/lib/push";
import { runtime } from "@/lib/engagement-runtime";

export const dynamic = "force-dynamic";

/**
 * Monthly retention sweep (decision H4). Members inactive for 18 months who agreed to be contacted get one
 * reminder; at 24 months the account is closed, what is left is written off, and the person is unlinked.
 *   curl -fsS -X POST -H "x-cron-secret: $CRON_SECRET" https://example.com/api/cron/retention
 */
async function guard(req: NextRequest): Promise<boolean> {
  const expected = (process.env.CRON_SECRET || "").trim();
  if (expected.length < 24) return false;
  const provided = (req.headers.get("x-cron-secret") || "").trim();
  const a = Buffer.from(provided), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!(await guard(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { engine, contacts } = await runtime();
  const r = await runRetention();
  let pushed = 0;
  for (const accountId of r.reminded) {
    const row = engine.db.prepare("SELECT subject_id FROM eng_accounts WHERE id = ?").get(accountId) as { subject_id: string } | undefined;
    const c = row ? contacts.get(row.subject_id) : undefined;
    // The reminder is sent only to someone who still agrees to push at this moment.
    if (c?.userId && contacts.canContact(c.id, "push")) {
      const s = await sendPushToUser(c.userId, { title: "Jūsų lojalumo taškai", body: "Seniai nesimatėme. Prisijunkite ir pasitikrinkite savo taškus.", tag: "alma-retention", url: "/mano" }).catch(() => ({ sent: 0 }));
      if (s.sent > 0) pushed++;
    }
  }
  return NextResponse.json({ ok: true, at: new Date().toISOString(), reminded: r.reminded.length, remindersPushed: pushed, closed: r.closed.length });
}
