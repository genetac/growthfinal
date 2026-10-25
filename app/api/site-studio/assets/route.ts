import { NextResponse } from "next/server";
import { assertRequestPermission } from "@/lib/access";
import { actorFromRequest } from "@/lib/runtime";
import {
  analyzeSiteStudioAsset,
  deleteSiteStudioAsset,
  updateSiteStudioAsset,
  uploadSiteStudioAssets,
} from "@/lib/site-studio";

export const dynamic = "force-dynamic";

function failure(error: unknown, message: string) {
  return NextResponse.json(
    { error: error instanceof Error ? error.message : message },
    { status: 400 },
  );
}

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const businessId = String(form.get("businessId") || "");
    if (!businessId) throw new Error("Choose a business dossier.");
    const access = await assertRequestPermission(request, "operate", businessId);
    const files = form
      .getAll("files")
      .filter((entry): entry is File => entry instanceof File);
    return NextResponse.json(
      await uploadSiteStudioAssets(
        access.ownerEmail,
        actorFromRequest(request),
        businessId,
        {
          kind: String(form.get("kind") || ""),
          slot: String(form.get("slot") || ""),
          rightsConfirmed: String(form.get("rightsConfirmed")) === "true",
          files,
        },
      ),
    );
  } catch (error) {
    return failure(error, "Website media could not be uploaded.");
  }
}

export async function PATCH(request: Request) {
  try {
    const input = (await request.json()) as {
      businessId?: string;
      assetId?: string;
      action?: "update" | "analyze";
      altText?: unknown;
      slot?: unknown;
    };
    if (!input.businessId || !input.assetId) {
      throw new Error("Business and asset are required.");
    }
    const access = await assertRequestPermission(
      request,
      "operate",
      input.businessId,
    );
    const actor = actorFromRequest(request);
    const state =
      input.action === "analyze"
        ? await analyzeSiteStudioAsset(
            access.ownerEmail,
            actor,
            input.businessId,
            input.assetId,
          )
        : await updateSiteStudioAsset(
            access.ownerEmail,
            actor,
            input.businessId,
            input.assetId,
            { altText: input.altText, slot: input.slot },
          );
    return NextResponse.json(state);
  } catch (error) {
    return failure(error, "Website media could not be updated.");
  }
}

export async function DELETE(request: Request) {
  try {
    const input = (await request.json()) as {
      businessId?: string;
      assetId?: string;
    };
    if (!input.businessId || !input.assetId) {
      throw new Error("Business and asset are required.");
    }
    const access = await assertRequestPermission(
      request,
      "operate",
      input.businessId,
    );
    return NextResponse.json(
      await deleteSiteStudioAsset(
        access.ownerEmail,
        actorFromRequest(request),
        input.businessId,
        input.assetId,
      ),
    );
  } catch (error) {
    return failure(error, "Website media could not be removed.");
  }
}
