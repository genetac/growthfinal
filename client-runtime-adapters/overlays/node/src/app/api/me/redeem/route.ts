import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/userauth";
import { redeemReward, redeemStampCard } from "@/lib/loyalty";
import { sendPushToUser } from "@/lib/push";

export const dynamic = "force-dynamic";

/** Spend loyalty points (or a full stamp card) on a reward → unique voucher code. */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const rewardId = String(b.rewardId || "");
  const stampCard = b.stampCard === true;
  if (!rewardId && !stampCard) return NextResponse.json({ error: "Pasirinkite prizą." }, { status: 400 });
  // A repeated tap with the same key returns the same voucher instead of spending twice.
  const key = typeof b.key === "string" && /^[A-Za-z0-9:_-]{8,80}$/.test(b.key) ? `web:${user.id}:${b.key}` : undefined;

  try {
    const redemption = stampCard ? await redeemStampCard(user.id, key) : await redeemReward(user.id, rewardId, key);
    if (!redemption.pendingApproval) {
      sendPushToUser(user.id, {
        title: "Prizas iškeistas ✓",
        body: `${redemption.code} — parodykite šį kodą atsiėmimo metu.`,
        tag: "alma-reward",
        url: "/mano",
      }).catch(() => {});
    }
    return NextResponse.json({ ok: true, redemption });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Iškeisti nepavyko." }, { status: 400 });
  }
}
