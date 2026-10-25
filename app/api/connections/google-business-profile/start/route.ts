import { NextResponse } from "next/server";
import { googleBusinessProfileCallbackUri } from "@/lib/google-business-profile-connections";
import { startGoogleBusinessProfileConnection } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function GET(request: Request) {
  try {
    const businessId = new URL(request.url).searchParams.get("businessId");
    if (!businessId) throw new Error("Choose a business before connecting Google.");
    const authorizationUrl = await startGoogleBusinessProfileConnection(
      await ownerFromRequest(request, "operate"),
      actorFromRequest(request),
      businessId,
      googleBusinessProfileCallbackUri(request),
    );
    return NextResponse.redirect(authorizationUrl, 302);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Google Business Profile connection could not start.",
      },
      { status: 400 },
    );
  }
}
