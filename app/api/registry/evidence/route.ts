import { NextResponse } from "next/server";
import {
  confirmLithuanianRegistryEvidence,
  getWorkspaceSnapshot,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "operate");
    const input = (await request.json()) as {
      businessId?: string;
      sourceUrl?: string;
      legalName?: string;
      companyCode?: string;
      managerName?: string;
      managerTitle?: string;
      publicPhone?: string;
      publicEmail?: string;
    };
    if (!input.businessId) throw new Error("Choose a business dossier first.");
    await confirmLithuanianRegistryEvidence(
      owner,
      actorFromRequest(request),
      {
        businessId: input.businessId,
        sourceUrl: input.sourceUrl,
        legalName: input.legalName,
        companyCode: input.companyCode,
        managerName: input.managerName,
        managerTitle: input.managerTitle,
        publicPhone: input.publicPhone,
        publicEmail: input.publicEmail,
      },
    );
    return NextResponse.json(await getWorkspaceSnapshot(owner, request));
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Registry evidence could not be confirmed.",
      },
      { status: 400 },
    );
  }
}
