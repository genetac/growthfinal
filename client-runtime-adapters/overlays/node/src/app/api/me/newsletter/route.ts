import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/userauth";
import { contactForUser } from "@/lib/loyalty";
import { runtime } from "@/lib/engagement-runtime";

export const dynamic = "force-dynamic";

/**
 * The member's own newsletter switch. Every change is a new consent record (who, when, from where); turning it
 * on again after an unsubscribe lifts the earlier block, because the newer "yes" wins. Order e-mails are not affected.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { contacts } = await runtime();
  const c = await contactForUser(user.id);
  return NextResponse.json({ subscribed: contacts.canContact(c.id, "marketing_email"), email: c.emailNorm });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  if (typeof b.subscribe !== "boolean") return NextResponse.json({ error: "subscribe must be true or false" }, { status: 400 });
  const { contacts } = await runtime();
  const c = await contactForUser(user.id);
  if (b.subscribe && !c.emailNorm) return NextResponse.json({ error: "Paskyroje nėra el. pašto adreso." }, { status: 400 });
  if (contacts.canContact(c.id, "marketing_email") !== b.subscribe) {
    contacts.recordConsent(c.id, "marketing_email", b.subscribe ? "granted" : "withdrawn", { version: "member-page-v1", source: "member-page", at: new Date().toISOString() });
  }
  return NextResponse.json({ ok: true, subscribed: contacts.canContact(c.id, "marketing_email") });
}
