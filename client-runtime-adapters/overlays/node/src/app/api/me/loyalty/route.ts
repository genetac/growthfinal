import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/userauth";
import { memberView } from "@/lib/loyalty";

export const dynamic = "force-dynamic";

/** The signed-in customer's loyalty card: balance, stamps, rewards, vouchers, ledger. Read from the engagement ledger. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await memberView(user.id));
}
