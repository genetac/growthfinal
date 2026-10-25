import { NextResponse } from "next/server";
import { assertRequestPermission } from "@/lib/access";
import {
  listBusinessOutcomeReceipts,
  recordBusinessOutcomeReceipt,
  voidBusinessOutcomeReceipt,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import type { BusinessOutcomeReceiptInput } from "@/lib/business-outcome-receipts";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const businessId = String(url.searchParams.get("businessId") || "").trim();
    if (!businessId) throw new Error("businessId is required.");
    await assertRequestPermission(request, "read", businessId);
    const owner = await ownerFromRequest(request);
    return NextResponse.json(await listBusinessOutcomeReceipts(owner, businessId, {
      limit: Number(url.searchParams.get("limit") || 100),
      includeVoided: url.searchParams.get("includeVoided") === "true",
    }));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Business outcomes could not be loaded." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      businessId?: string;
      operation?: "record" | "void";
      receiptId?: string;
      reason?: string;
      receipt?: BusinessOutcomeReceiptInput;
    };
    const businessId = String(body.businessId || "").trim();
    if (!businessId) throw new Error("Business is required.");
    await assertRequestPermission(request, "operate", businessId);
    const owner = await ownerFromRequest(request);
    const actor = actorFromRequest(request);
    if (body.operation === "void") {
      if (!body.receiptId) throw new Error("Receipt is required for voiding.");
      return NextResponse.json(await voidBusinessOutcomeReceipt(owner, actor, businessId, body.receiptId, String(body.reason || "")));
    }
    if (!body.receipt) throw new Error("Outcome receipt is required.");
    return NextResponse.json(await recordBusinessOutcomeReceipt(owner, actor, businessId, body.receipt, {
      sourceType: "manual",
      sourceSystem: "growth-os-operator",
      provenance: "owner-reported",
    }));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Business outcome operation failed." }, { status: 400 });
  }
}
