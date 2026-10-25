import { NextResponse } from "next/server";
import { submitDossierFeedback } from "@/lib/product-data";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await context.params;
    return NextResponse.json(
      await submitDossierFeedback(token, await request.json()),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Client review could not be recorded.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}
