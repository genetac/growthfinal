import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/userauth";
import { eraseMember } from "@/lib/retention";
import { contactForUser } from "@/lib/loyalty";
import { logPrivacy } from "@/lib/engagement-operations";

export const dynamic = "force-dynamic";

/**
 * "Erase me": the member's loyalty data. Unredeemed points are forfeited (the page says so before
 * the member confirms), accounts are closed and unlinked from the person, consents are withdrawn.
 * Orders and invoices keep their own accounting retention.
 */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  if (b.confirm !== true) return NextResponse.json({ error: "Patvirtinkite ištrynimą." }, { status: 400 });
  const cid = (await contactForUser(user.id)).id; // looked up first: erasure unlinks the person
  const r = await eraseMember(user.id, `member:${user.id}`);
  await logPrivacy("erase", cid, `member:${user.id}`);
  return NextResponse.json({ ok: true, forfeited: r.forfeited });
}
