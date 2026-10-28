import { NextResponse } from "next/server";
import {
  getWorkspaceSnapshot,
  syncProviderEvidenceBlueprint,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import type { ProviderEvidenceBundle } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "operate");
    const input = (await request.json()) as {
      businessId?: string;
      profile?: ProviderEvidenceBundle["profile"];
      budgetLimitUsd?: number;
      forceFresh?: boolean;
    };
    if (!input.businessId) throw new Error("Choose a business dossier first.");
    if (input.profile && !["credit-saver", "complete"].includes(input.profile)) {
      throw new Error("Choose the credit-saver or complete provider profile.");
    }
    const budget = Number(input.budgetLimitUsd);
    if (
      input.budgetLimitUsd !== undefined &&
      (!Number.isFinite(budget) || budget < 0.01 || budget > 5)
    ) {
      throw new Error("The per-run provider guard must be between $0.01 and $5.00.");
    }
    const bundle = await syncProviderEvidenceBlueprint(
      owner,
      actorFromRequest(request),
      {
        businessId: input.businessId,
        profile: input.profile,
        budgetLimitUsd:
          input.budgetLimitUsd === undefined ? undefined : budget,
        forceFresh: input.forceFresh === true,
      },
    );
    return NextResponse.json({
      bundle,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "The provider evidence blueprint could not complete.",
      },
      { status: 400 },
    );
  }
}
