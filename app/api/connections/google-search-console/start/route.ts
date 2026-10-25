import { NextResponse } from "next/server";
import { googleSearchConsoleCallbackUri } from "@/lib/google-search-console-connections";
import { startGoogleSearchConsoleConnection } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function GET(request: Request) {
  try {
    const businessId = new URL(request.url).searchParams.get("businessId");
    if (!businessId) throw new Error("Choose a business before connecting Search Console.");
    const authorizationUrl = await startGoogleSearchConsoleConnection(
      await ownerFromRequest(request, "operate"),
      actorFromRequest(request),
      businessId,
      googleSearchConsoleCallbackUri(request),
    );
    return NextResponse.redirect(authorizationUrl, 302);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Search Console connection could not start." }, { status: 400 });
  }
}
