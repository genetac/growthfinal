import { NextResponse } from "next/server";
import {
  chooseGoogleAnalyticsProperty,
  getGoogleAnalyticsPropertyOptions,
  getWorkspaceSnapshot,
  removeGoogleAnalyticsConnection,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const businessId = new URL(request.url).searchParams.get("businessId");
    if (!businessId) throw new Error("Choose a business before loading GA4 properties.");
    return NextResponse.json({ properties: await getGoogleAnalyticsPropertyOptions(owner, businessId) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "GA4 properties could not be loaded." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as { businessId?: string; property?: string };
    if (!input.businessId || !input.property) throw new Error("Choose one authorized GA4 property.");
    const selected = await chooseGoogleAnalyticsProperty(owner, actorFromRequest(request), input.businessId, input.property);
    return NextResponse.json({ selected, snapshot: await getWorkspaceSnapshot(owner, request) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "GA4 property could not be selected." }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as { businessId?: string };
    if (!input.businessId) throw new Error("Choose a business to disconnect GA4.");
    await removeGoogleAnalyticsConnection(owner, actorFromRequest(request), input.businessId);
    return NextResponse.json(await getWorkspaceSnapshot(owner, request));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "GA4 could not be disconnected." }, { status: 400 });
  }
}
