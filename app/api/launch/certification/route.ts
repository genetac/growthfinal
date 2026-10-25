import { NextResponse } from "next/server";
import { assertRequestPermission } from "@/lib/access";
import { actorFromRequest } from "@/lib/runtime";
import { ensureWorkspaceIdentity } from "@/lib/product-data";
import {
  latestProductionCertification,
  productionCertificationById,
  startProductionCertification,
} from "@/lib/production-certification";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const access = await assertRequestPermission(request, "manage-team");
    const workspace = access.workspaceId ? { id: access.workspaceId } : await ensureWorkspaceIdentity(access.ownerEmail);
    const runId = new URL(request.url).searchParams.get("runId")?.trim() || "";
    const run = runId
      ? await productionCertificationById(workspace.id, runId)
      : await latestProductionCertification(workspace.id);
    return NextResponse.json({ run });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Production certification could not be read." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const access = await assertRequestPermission(request, "manage-team");
    const workspace = access.workspaceId ? { id: access.workspaceId } : await ensureWorkspaceIdentity(access.ownerEmail);
    const run = await startProductionCertification({ workspaceId: workspace.id, actor: actorFromRequest(request) });
    return NextResponse.json({ run }, { status: 202 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Production certification could not be started." }, { status: 400 });
  }
}
