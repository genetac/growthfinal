import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/userauth";
import { enrolMember } from "@/lib/loyalty";

export const dynamic = "force-dynamic";

/**
 * Join the loyalty program. The member must agree to the terms and confirm they are 18 or
 * older; the parent or guardian joins for a child. Both answers are recorded. An optional friend's
 * code (referral) is checked after the member has joined; a wrong code does not stop the joining.
 */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  try {
    const r = await enrolMember(user.id, { consent: b.consent === true, adultConfirmed: b.adult === true, referralCode: typeof b.referralCode === "string" ? b.referralCode.slice(0, 32) : undefined });
    return NextResponse.json({ ok: true, referral: r.referral });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Prisijungti nepavyko." }, { status: 400 });
  }
}
