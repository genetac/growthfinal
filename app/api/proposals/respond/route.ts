import { NextResponse } from "next/server";
import { submitAgencyProposalResponse } from "@/lib/agency-sales-pipeline";

export async function POST(request: Request) {
  try {
    return NextResponse.json({
      result: await submitAgencyProposalResponse(await request.json()),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Proposal response could not be recorded.",
      },
      { status: 400 },
    );
  }
}
