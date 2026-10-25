import { NextResponse } from "next/server";
import { finishGoogleAnalyticsConnection } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function GET(request: Request) {
  const inputUrl = new URL(request.url);
  const landing = new URL("/app", request.url);
  landing.searchParams.set("view", "controls");
  if (inputUrl.searchParams.get("error")) {
    landing.searchParams.set("ga4", "cancelled");
    return NextResponse.redirect(landing, 303);
  }
  try {
    const result = await finishGoogleAnalyticsConnection(
      await ownerFromRequest(request, "operate"),
      actorFromRequest(request),
      inputUrl.searchParams.get("state") || "",
      inputUrl.searchParams.get("code") || "",
    );
    landing.pathname = `/clients/${encodeURIComponent(result.businessId)}/onboarding`;
    landing.search = "";
    landing.searchParams.set("ga4", "select");
  } catch {
    landing.searchParams.set("ga4", "error");
  }
  return NextResponse.redirect(landing, 303);
}
