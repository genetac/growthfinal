import { NextResponse } from "next/server";
import { assertRequestPermission } from "@/lib/access";
import { certifyBusinessAI } from "@/lib/ai-live-certification";
import { ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "operate");
    const input = await request.json() as { businessId?: string; language?: string };
    const businessId = String(input.businessId || "").trim();
    if (!businessId) throw new Error("businessId is required.");
    await assertRequestPermission(request, "operate", businessId);
    return NextResponse.json(await certifyBusinessAI({ owner, request, businessId, language: input.language }));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "AI live certification failed." }, { status: 400 });
  }
}
