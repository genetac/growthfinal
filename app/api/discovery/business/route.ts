import { NextResponse } from "next/server";
import { prepareBusinessLookup } from "@/lib/business-lookup";
import { ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    await ownerFromRequest(request);
    const input = (await request.json()) as {
      companyName?: string;
      mapsUrl?: string;
      sourceUrl?: string;
      city?: string;
      country?: string;
    };
    return NextResponse.json(prepareBusinessLookup(input));
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Business lookup failed.",
      },
      { status: 400 },
    );
  }
}
