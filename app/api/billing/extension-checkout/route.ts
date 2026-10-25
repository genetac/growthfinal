import { NextResponse } from "next/server";
import { createScoutCheckout } from "@/lib/billing";
import { authenticatedEmailFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const email = authenticatedEmailFromRequest(request);
    if (!email) throw new Error("Sign in before purchasing a Scout license.");
    return NextResponse.json({
      url: await createScoutCheckout(email, new URL(request.url).origin),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Checkout failed." },
      { status: 400 },
    );
  }
}
