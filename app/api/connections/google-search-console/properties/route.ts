import { NextResponse } from "next/server";
import {
  chooseGoogleSearchConsoleProperty,
  getGoogleSearchConsolePropertyOptions,
  getWorkspaceSnapshot,
  removeGoogleSearchConsoleConnection,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const businessId = new URL(request.url).searchParams.get("businessId");
    if (!businessId) throw new Error("Choose a business before loading Search Console properties.");
    return NextResponse.json({ properties: await getGoogleSearchConsolePropertyOptions(owner, businessId) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Search Console properties could not be loaded." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as { businessId?: string; property?: string };
    if (!input.businessId || !input.property) throw new Error("Choose one authorized Search Console property.");
    const selected = await chooseGoogleSearchConsoleProperty(owner, actorFromRequest(request), input.businessId, input.property);
    return NextResponse.json({ selected, snapshot: await getWorkspaceSnapshot(owner, request) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Search Console property could not be selected." }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as { businessId?: string };
    if (!input.businessId) throw new Error("Choose a business to disconnect Search Console.");
    await removeGoogleSearchConsoleConnection(owner, actorFromRequest(request), input.businessId);
    return NextResponse.json(await getWorkspaceSnapshot(owner, request));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Search Console could not be disconnected." }, { status: 400 });
  }
}
