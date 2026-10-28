import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { sendDueCampaigns } from "@/lib/marketing-email";

export const dynamic = "force-dynamic";

/**
 * Continue approved marketing campaigns in limited batches (per run and per day). Schedule hourly:
 *   curl -fsS -X POST -H "x-cron-secret: $CRON_SECRET" https://example.com/api/cron/campaigns
 * Does nothing while marketing e-mail is switched off.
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
  return NextResponse.json({ ok: true, at: new Date().toISOString(), ...(await sendDueCampaigns()) });
}
