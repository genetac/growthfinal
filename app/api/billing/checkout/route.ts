import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { workspaces } from "@/db/schema";
import { createCheckout } from "@/lib/billing";
import { isCheckoutPlan } from "@/lib/entitlements";
import { ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "billing");
    const workspace = await getDb().query.workspaces.findFirst({
      where: eq(workspaces.ownerEmail, owner),
    });
    if (!workspace) throw new Error("Load the workspace before checkout.");
    const input = (await request.json().catch(() => ({}))) as {
      plan?: unknown;
    };
    if (!isCheckoutPlan(input.plan)) {
      throw new Error("Choose Starter, Pro or Agency.");
    }
    const url = await createCheckout(
      workspace.id,
      owner,
      new URL(request.url).origin,
      input.plan,
    );
    return NextResponse.json({ url });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Checkout failed." },
      { status: 400 },
    );
  }
}
