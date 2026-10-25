import { NextResponse } from "next/server";
import {
  createDossierShare,
  listDossierShares,
  revokeDossierShare,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function GET(request: Request) {
  try {
    const businessId = new URL(request.url).searchParams.get("businessId");
    if (!businessId) throw new Error("Business is required.");
    return NextResponse.json({
      shares: await listDossierShares(await ownerFromRequest(request), businessId),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Shares failed." },
      { status: 400 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as {
      businessId?: string;
      label?: string;
      permission?: "view" | "review";
      clientName?: string;
      clientEmail?: string;
      expiresInDays?: number;
    };
    const { businessId } = input;
    if (!businessId) throw new Error("Business is required.");
    const share = await createDossierShare(
      await ownerFromRequest(request, "approve"),
      actorFromRequest(request),
      businessId,
      input,
    );
    return NextResponse.json({
      url: `${new URL(request.url).origin}/dossier/${share.token}`,
      pdfUrl: `${new URL(request.url).origin}/api/dossier/${share.token}/pdf`,
      expiresAt: share.expiresAt,
      share: share.share,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Share failed." },
      { status: 400 },
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const input = (await request.json()) as {
      businessId?: string;
      shareId?: string;
      action?: "revoke";
      note?: string;
    };
    if (!input.businessId || !input.shareId) {
      throw new Error("Business and dossier link are required.");
    }
    if (input.action !== "revoke") throw new Error("Unsupported share action.");
    return NextResponse.json({
      shares: await revokeDossierShare(
        await ownerFromRequest(request, "approve"),
        actorFromRequest(request),
        input.businessId,
        input.shareId,
        input.note,
      ),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Share action failed." },
      { status: 400 },
    );
  }
}
