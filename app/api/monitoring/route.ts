import { NextResponse } from "next/server";
import {
  getBusinessMonitoringState,
  getWorkspaceSnapshot,
  runBusinessMonitoringCycle,
  runBusinessMonitoringCycleIfDue,
  saveBusinessMonitoringProfile,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { assertRequestPermission } from "@/lib/access";
import type { MonitoringProfile } from "@/lib/monitoring-engine";

export const dynamic = "force-dynamic";

type MonitoringOperation = "get" | "save-profile" | "run-now" | "run-if-due";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const actor = actorFromRequest(request);
    const input = (await request.json()) as {
      businessId?: string;
      operation?: MonitoringOperation;
      profile?: Partial<MonitoringProfile>;
    };
    if (!input.businessId) throw new Error("Choose a business dossier.");
    const operation: MonitoringOperation = input.operation || "get";
    await assertRequestPermission(request, operation === "save-profile" ? "approve" : "operate", input.businessId);
    const result = operation === "save-profile"
      ? await saveBusinessMonitoringProfile(owner, actor, input.businessId, input.profile || {})
      : operation === "run-now"
        ? await runBusinessMonitoringCycle(owner, actor, input.businessId)
        : operation === "run-if-due"
          ? await runBusinessMonitoringCycleIfDue(owner, actor, input.businessId)
          : await getBusinessMonitoringState(owner, input.businessId);
    return NextResponse.json({ result, snapshot: await getWorkspaceSnapshot(owner, request) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Monitoring operation failed." },
      { status: 400 },
    );
  }
}
