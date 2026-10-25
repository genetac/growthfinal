import { NextResponse } from "next/server";
import {
  generateSiteRevision,
  getWorkspaceSnapshot,
} from "@/lib/product-data";
import {
  getSiteStudioState,
  saveSiteStudioProfile,
} from "@/lib/site-studio";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { assertRequestPermission } from "@/lib/access";

export const dynamic = "force-dynamic";

function failure(error: unknown, message: string) {
  return NextResponse.json(
    { error: error instanceof Error ? error.message : message },
    { status: 400 },
  );
}

export async function GET(request: Request) {
  try {
    const businessId = new URL(request.url).searchParams.get("businessId") || "";
    if (!businessId) throw new Error("Choose a business dossier.");
    return NextResponse.json(
      await getSiteStudioState(
        await ownerFromRequest(request),
        businessId,
        actorFromRequest(request),
      ),
    );
  } catch (error) {
    return failure(error, "Website Studio could not be loaded.");
  }
}

export async function PUT(request: Request) {
  try {
    const input = (await request.json()) as {
      businessId?: string;
      templateId?: unknown;
      language?: unknown;
      brief?: unknown;
      designTokens?: unknown;
      useAi?: unknown;
      factsConfirmed?: unknown;
    };
    if (!input.businessId) throw new Error("Choose a business dossier.");
    const access = await assertRequestPermission(
      request,
      "operate",
      input.businessId,
    );
    return NextResponse.json(
      await saveSiteStudioProfile(
        access.ownerEmail,
        actorFromRequest(request),
        input.businessId,
        input,
      ),
    );
  } catch (error) {
    return failure(error, "Website Studio profile could not be saved.");
  }
}

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as {
      businessId?: string;
      externalContent?: unknown;
      externalProviderLabel?: string;
    };
    if (!input.businessId) throw new Error("Choose a business dossier.");
    const access = await assertRequestPermission(
      request,
      "operate",
      input.businessId,
    );
    const actor = actorFromRequest(request);
    await generateSiteRevision(access.ownerEmail, actor, input.businessId, {
      externalContent: input.externalContent,
      externalProviderLabel: input.externalProviderLabel,
    });
    return NextResponse.json({
      state: await getSiteStudioState(
        access.ownerEmail,
        input.businessId,
        actor,
      ),
      snapshot: await getWorkspaceSnapshot(access.ownerEmail, request),
    });
  } catch (error) {
    return failure(error, "Website revision could not be generated.");
  }
}
