import { NextResponse } from "next/server";
import {
  listPendingBusinessCandidates,
  upsertPendingBusinessCandidates,
} from "@/lib/product-data";
import { ownerFromRequest } from "@/lib/runtime";

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    return NextResponse.json({
      pending: await listPendingBusinessCandidates(owner),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Discovery candidates failed.",
      },
      { status: 400 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as {
      market?: { category?: string; city?: string; country?: string };
      candidates?: Array<Record<string, unknown>>;
    };
    const candidates = Array.isArray(input.candidates) ? input.candidates : [];
    if (!candidates.length) {
      return NextResponse.json({
        queued: 0,
        alreadyInDossiers: 0,
        pending: await listPendingBusinessCandidates(owner),
      });
    }
    return NextResponse.json(
      await upsertPendingBusinessCandidates(
        owner,
        owner,
        input.market || {},
        candidates,
      ),
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Discovery candidates failed.",
      },
      { status: 400 },
    );
  }
}
