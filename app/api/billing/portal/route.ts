import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { subscriptions, workspaces } from "@/db/schema";
import { createPortal } from "@/lib/billing";
import { ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "billing");
    const workspace = await getDb().query.workspaces.findFirst({
      where: eq(workspaces.ownerEmail, owner),
    });
    if (!workspace) throw new Error("Load the workspace before billing.");
    const subscription = await getDb().query.subscriptions.findFirst({
      where: eq(subscriptions.workspaceId, workspace.id),
    });
    if (!subscription?.providerCustomerId) {
      throw new Error(
        "No Stripe customer exists yet. Choose a paid plan first.",
      );
    }
    const url = await createPortal(
      subscription.providerCustomerId,
      new URL(request.url).origin,
    );
    return NextResponse.json({ url });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Billing portal failed.",
      },
      { status: 400 },
    );
  }
}
