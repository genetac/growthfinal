import { NextResponse } from "next/server";
import { ingestScoutWorkflowEvents } from "@/lib/product-data";
import { ownerFromRequest } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as { events?: Array<Record<string, unknown>> };
    const result = await ingestScoutWorkflowEvents(owner, Array.isArray(input.events) ? input.events : []);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Scout outbox ingestion failed." },
      { status: 400 },
    );
  }
}
