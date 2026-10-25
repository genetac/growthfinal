import { NextResponse } from "next/server";
import { discoverMapBusinesses } from "@/lib/providers";
import { ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    await ownerFromRequest(request);
    const input = (await request.json()) as {
      category?: string;
      city?: string;
      country?: string;
      limit?: number;
    };
    return NextResponse.json(
      await discoverMapBusinesses({
        category: input.category || "",
        city: input.city || "",
        country: input.country || "Lithuania",
        limit: input.limit,
      }),
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Maps discovery failed.",
      },
      { status: 400 },
    );
  }
}
