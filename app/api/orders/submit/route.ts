import { NextResponse } from "next/server";
import { submitPublicAgencyOrder } from "@/lib/agency-order-engine";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as Record<string, unknown>;
    return NextResponse.json(
      {
        result: await submitPublicAgencyOrder(String(input.token || ""), input),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Order request could not be recorded.",
      },
      {
        status: 400,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
