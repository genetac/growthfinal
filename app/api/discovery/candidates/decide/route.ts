import { NextResponse } from "next/server";
import { decidePendingBusinessCandidate } from "@/lib/product-data";
import { ownerFromRequest, principalEmailFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "approve");
    const input = (await request.json()) as {
      businessId?: string;
      decision?: string;
    };
    const businessId = String(input.businessId || "").trim();
    if (input.decision !== "approve" && input.decision !== "reject") throw new Error("An explicit approve or reject decision is required.");
    const decision = input.decision;
    if (!businessId) {
      throw new Error("A discovery candidate id is required.");
    }
    return NextResponse.json(
      await decidePendingBusinessCandidate(
        owner,
        principalEmailFromRequest(request),
        businessId,
        decision,
      ),
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Discovery candidate decision failed.",
      },
      { status: 400 },
    );
  }
}
