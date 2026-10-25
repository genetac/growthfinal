import { NextResponse } from "next/server";
import { googleAnalyticsCallbackUri } from "@/lib/google-analytics-connections";
import { startGoogleAnalyticsConnection } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function GET(request: Request) {
  try {
    const businessId = new URL(request.url).searchParams.get("businessId");
    if (!businessId) throw new Error("Choose a business before connecting GA4.");
    const authorizationUrl = await startGoogleAnalyticsConnection(
      await ownerFromRequest(request, "operate"),
      actorFromRequest(request),
      businessId,
      googleAnalyticsCallbackUri(request),
    );
    return NextResponse.redirect(authorizationUrl, 302);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "GA4 connection could not start." }, { status: 400 });
  }
}
