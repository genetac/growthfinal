import { NextResponse } from "next/server";
import { assertRequestPermission } from "@/lib/access";
import { actorFromRequest } from "@/lib/runtime";
import {
  approveSiteStudioMenu,
  saveSiteStudioMenu,
} from "@/lib/site-studio";

function failure(error: unknown, message: string) {
  return NextResponse.json(
    { error: error instanceof Error ? error.message : message },
    { status: 400 },
  );
}

export async function PUT(request: Request) {
  try {
    const input = (await request.json()) as {
      businessId?: string;
      rawText?: string;
    };
    if (!input.businessId) throw new Error("Choose a business dossier.");
    const access = await assertRequestPermission(
      request,
      "operate",
      input.businessId,
    );
    return NextResponse.json(
      await saveSiteStudioMenu(
        access.ownerEmail,
        actorFromRequest(request),
        input.businessId,
        input.rawText || "",
      ),
    );
  } catch (error) {
    return failure(error, "Menu draft could not be saved.");
  }
}

export async function PATCH(request: Request) {
  try {
    const input = (await request.json()) as { businessId?: string };
    if (!input.businessId) throw new Error("Choose a business dossier.");
    const access = await assertRequestPermission(
      request,
      "approve",
      input.businessId,
    );
    return NextResponse.json(
      await approveSiteStudioMenu(
        access.ownerEmail,
        actorFromRequest(request),
        input.businessId,
      ),
    );
  } catch (error) {
    return failure(error, "Menu approval failed.");
  }
}
