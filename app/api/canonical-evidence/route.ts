import { NextResponse } from "next/server";
import { getCanonicalBusinessEvidence } from "@/lib/product-data";
import { ownerFromRequest } from "@/lib/runtime";

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "read");
    const url = new URL(request.url);
    const businessId = url.searchParams.get("businessId") || "";
    if (!businessId) throw new Error("businessId is required.");
    return NextResponse.json(await getCanonicalBusinessEvidence(owner, businessId));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Canonical evidence could not be loaded." },
      { status: 400 },
    );
  }
}
