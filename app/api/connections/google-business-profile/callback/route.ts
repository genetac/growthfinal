import { NextResponse } from "next/server";
import { finishGoogleBusinessProfileConnection } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function GET(request: Request) {
  const inputUrl = new URL(request.url);
  const landing = new URL("/app", request.url);
  landing.searchParams.set("view", "controls");
  if (inputUrl.searchParams.get("error")) {
    landing.searchParams.set("gbp", "cancelled");
    return NextResponse.redirect(landing, 303);
  }
  try {
    const result = await finishGoogleBusinessProfileConnection(
      await ownerFromRequest(request, "operate"),
      actorFromRequest(request),
      inputUrl.searchParams.get("state") || "",
      inputUrl.searchParams.get("code") || "",
    );
    landing.pathname = `/clients/${encodeURIComponent(result.businessId)}/onboarding`;
    landing.search = "";
    landing.searchParams.set("gbp", "select");
  } catch {
    landing.searchParams.set("gbp", "error");
  }
  return NextResponse.redirect(landing, 303);
}
