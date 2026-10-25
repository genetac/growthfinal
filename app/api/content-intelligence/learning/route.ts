import { NextResponse } from "next/server";
import { assertRequestPermission } from "@/lib/access";
import { createD1ContentIntelligenceRepositories } from "@/lib/content-intelligence/d1-repositories";
import { getContentLearningState, prepareContentExperimentLink } from "@/lib/content-intelligence/outcome-learning";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { ownerFromRequest } from "@/lib/runtime";

export const dynamic = "force-dynamic";

async function resolveScope(request: Request, businessId: string) {
  const owner = await ownerFromRequest(request);
  await assertRequestPermission(request, "read", businessId);
  const workspace = await getWorkspaceSnapshot(owner, request);
  const business = workspace.businesses.find((row) => row.id === businessId);
  if (!business) throw new Error("Business was not found in this workspace.");
  return { owner, workspace, business, scope: { workspaceId: workspace.workspace.id, businessId } };
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const businessId = String(url.searchParams.get("businessId") || "").trim();
    const artifactId = String(url.searchParams.get("artifactId") || "").trim() || undefined;
    if (!businessId) throw new Error("businessId is required.");
    const { scope } = await resolveScope(request, businessId);
    const repositories = createD1ContentIntelligenceRepositories();
    const state = await getContentLearningState({ repositories, scope, artifactId });
    return NextResponse.json(state);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Content learning failed." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as {
      operation?: "prepare-experiment";
      businessId?: string;
      experimentId?: string;
      controlArtifactId?: string;
      variantArtifactId?: string;
      primaryMetric?: string;
      aggregation?: "count" | "rate" | "value";
      goalDirection?: "increase" | "decrease";
      minimumSamplePerWindow?: number;
      windowDays?: number;
      sourceKind?: "system" | "outreach" | "analytics" | "search-console" | "authority-verification" | "proposal" | "manual-verified";
    };
    if (input.operation !== "prepare-experiment") throw new Error("Only prepare-experiment is available through this API. Verified outcomes are ingested by trusted server integrations.");
    const businessId = String(input.businessId || "").trim();
    if (!businessId) throw new Error("businessId is required.");
    const owner = await ownerFromRequest(request);
    await assertRequestPermission(request, "operate", businessId);
    const workspace = await getWorkspaceSnapshot(owner, request);
    if (!workspace.businesses.some((row) => row.id === businessId)) throw new Error("Business was not found in this workspace.");
    const scope = { workspaceId: workspace.workspace.id, businessId };
    const repositories = createD1ContentIntelligenceRepositories();
    const link = await prepareContentExperimentLink({
      repositories,
      scope,
      experimentId: String(input.experimentId || ""),
      controlArtifactId: String(input.controlArtifactId || ""),
      variantArtifactId: String(input.variantArtifactId || ""),
      primaryMetric: String(input.primaryMetric || ""),
      aggregation: input.aggregation || "rate",
      goalDirection: input.goalDirection || "increase",
      minimumSamplePerWindow: Number(input.minimumSamplePerWindow || 20),
      windowDays: Number(input.windowDays || 14),
      sourceKind: input.sourceKind || "system",
      createdAt: new Date().toISOString(),
    });
    return NextResponse.json({ link, boundary: "Experiment preparation binds exact immutable artifact revisions. It does not execute, publish, send, or claim causality." });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Content experiment preparation failed." }, { status: 400 });
  }
}
