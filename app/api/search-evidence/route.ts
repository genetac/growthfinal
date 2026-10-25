import { scopedPlanningBusiness } from "@/lib/research-market";
import { NextResponse } from "next/server";
import {
  confirmSearchEvidenceObservation,
  getWorkspaceSnapshot,
  saveSearchEvidenceWorkspace,
} from "@/lib/product-data";
import {
  createSearchEvidenceWorkspace,
  importGeminiAppResearchWorkspace,
} from "@/lib/search-evidence";
import { resolvePrimaryAIConnection } from "@/lib/ai-provider-connections";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import type {
  SearchEvidenceWorkspace,
  ScanEvidenceBundle,
} from "@/lib/types";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "operate");
    const { businessId } = (await request.json()) as {
      businessId?: string;
    };
    if (!businessId) throw new Error("Choose a business dossier first.");
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const primaryConnection = await resolvePrimaryAIConnection(
      snapshot.workspace.id,
    );
    if (snapshot.aiProviderConnection && !primaryConnection) {
      throw new Error(
        "Verify the saved main AI connection in Controls before running AI Search Evidence.",
      );
    }
    const business = snapshot.businesses.find((item) => item.id === businessId);
    if (!business) throw new Error("Business not found in this workspace.");
    const latestScan = snapshot.scans
      .filter((scan) => scan.businessId === businessId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
    if (!latestScan) {
      throw new Error("Run or import a real scan before building search evidence.");
    }
    let previousWorkspace: SearchEvidenceWorkspace | null = null;
    let providerEvidence: ScanEvidenceBundle["providerEvidence"] = undefined;
    try {
      const evidenceBundle = JSON.parse(
        latestScan.evidenceJson,
      ) as ScanEvidenceBundle;
      previousWorkspace = evidenceBundle.searchEvidence || null;
      providerEvidence = evidenceBundle.providerEvidence;
    } catch {
      previousWorkspace = null;
      providerEvidence = undefined;
    }
    const workspace = await createSearchEvidenceWorkspace(
      await scopedPlanningBusiness(owner,business),
      "auto",
      previousWorkspace,
      primaryConnection,
      providerEvidence,
    );
    await saveSearchEvidenceWorkspace(
      owner,
      actorFromRequest(request),
      businessId,
      workspace,
    );
    return NextResponse.json({
      workspace,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Search evidence could not be generated.",
      },
      { status: 400 },
    );
  }
}

export async function PUT(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "operate");
    const actor = actorFromRequest(request);
    const input = (await request.json()) as {
      businessId?: string;
      reportText?: string;
      sourceUrls?: string | string[];
    };
    if (!input.businessId) throw new Error("Choose a business dossier first.");
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const business = snapshot.businesses.find((item) => item.id === input.businessId);
    if (!business) throw new Error("Business not found in this workspace.");
    const latestScan = snapshot.scans
      .filter((scan) => scan.businessId === input.businessId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
    if (!latestScan) {
      throw new Error("Run or import one real scan before importing Gemini research evidence.");
    }
    let previousWorkspace: SearchEvidenceWorkspace | null = null;
    try {
      previousWorkspace = (JSON.parse(latestScan.evidenceJson) as ScanEvidenceBundle)
        .searchEvidence || null;
    } catch {
      previousWorkspace = null;
    }
    const workspace = importGeminiAppResearchWorkspace({
      business,
      reportText: input.reportText || "",
      sourceUrls: input.sourceUrls || "",
      observedBy: actor,
      previousWorkspace,
    });
    await saveSearchEvidenceWorkspace(owner, actor, business.id, workspace);
    return NextResponse.json({
      workspace,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gemini App research could not be imported.",
      },
      { status: 400 },
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "operate");
    const input = (await request.json()) as {
      businessId?: string;
      queryId?: string;
      businessName?: string;
      resultUrl?: string;
      resultType?: string;
      positionLabel?: string;
      answerExcerpt?: string;
      sourceTitle?: string;
    };
    if (!input.businessId) throw new Error("Choose a business dossier first.");
    await confirmSearchEvidenceObservation(
      owner,
      actorFromRequest(request),
      {
        businessId: input.businessId,
        queryId: input.queryId,
        businessName: input.businessName,
        resultUrl: input.resultUrl,
        resultType: input.resultType,
        positionLabel: input.positionLabel,
        answerExcerpt: input.answerExcerpt,
        sourceTitle: input.sourceTitle,
      },
    );
    return NextResponse.json(await getWorkspaceSnapshot(owner, request));
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Search observation could not be saved.",
      },
      { status: 400 },
    );
  }
}
