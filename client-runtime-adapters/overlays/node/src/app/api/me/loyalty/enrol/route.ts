import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/userauth";
import { enrolMember } from "@/lib/loyalty";

export const dynamic = "force-dynamic";

/**
 * Join the loyalty program. The member must agree to the terms and confirm they are 18 or
 * older; the parent or guardian joins for a child. Both answers are recorded.
 */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  try {
    await enrolMember(user.id, { consent: b.consent === true, adultConfirmed: b.adult === true });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Prisijungti nepavyko." }, { status: 400 });
  }
}
