import { NextResponse } from "next/server";
import {
  chooseGoogleBusinessProfileLocation,
  getGoogleBusinessProfileLocationOptions,
  getWorkspaceSnapshot,
  removeGoogleBusinessProfileConnection,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const businessId = new URL(request.url).searchParams.get("businessId");
    if (!businessId) throw new Error("Choose a business before loading locations.");
    return NextResponse.json({
      locations: await getGoogleBusinessProfileLocationOptions(
        owner,
        businessId,
      ),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Google Business Profile locations could not be loaded.",
      },
      { status: 400 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as {
      businessId?: string;
      locationName?: string;
    };
    if (!input.businessId || !input.locationName) {
      throw new Error("Choose one authorized Google Business Profile location.");
    }
    const selected = await chooseGoogleBusinessProfileLocation(
      owner,
      actorFromRequest(request),
      input.businessId,
      input.locationName,
    );
    return NextResponse.json({
      selected,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Google Business Profile location could not be selected.",
      },
      { status: 400 },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as { businessId?: string };
    if (!input.businessId) throw new Error("Choose a business to disconnect.");
    await removeGoogleBusinessProfileConnection(
      owner,
      actorFromRequest(request),
      input.businessId,
    );
    return NextResponse.json(await getWorkspaceSnapshot(owner, request));
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Google Business Profile could not be disconnected.",
      },
      { status: 400 },
    );
  }
}
