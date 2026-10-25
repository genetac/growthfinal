import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { businesses, growthPrograms } from "@/db/schema";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { ownerFromRequest } from "@/lib/runtime";
import {
  assertGrowthProgramPlanningSafety,
  compileGrowthProgramFromSources,
} from "@/lib/growth-program-ingestion";
import { persistGrowthProgramBundle } from "@/lib/growth-program-persistence";
import type { Business, GrowthProgramImportSpec } from "@/lib/types";

export const dynamic = "force-dynamic";

const PLANNING_BOUNDARY =
  "Planning-only surface: this endpoint compiles approved documents into the canonical Growth Program planning tables. It does not execute connectors, send outreach, publish, or alter websites; execution remains behind the canonical GrowthAction/Policy workflow.";

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const businessId = new URL(request.url).searchParams.get("businessId") || "";
    if (!businessId) throw new Error("businessId is required.");
    if (!snapshot.businesses.some((business) => business.id === businessId)) throw new Error("Business is not available in this workspace.");
    const db = getDb();
    const programs = await db
      .select({
        id: growthPrograms.id,
        title: growthPrograms.title,
        version: growthPrograms.version,
        status: growthPrograms.status,
        planningMode: growthPrograms.planningMode,
        primaryObjective: growthPrograms.primaryObjective,
        startsAt: growthPrograms.startsAt,
        targetEndAt: growthPrograms.targetEndAt,
        createdAt: growthPrograms.createdAt,
        updatedAt: growthPrograms.updatedAt,
      })
      .from(growthPrograms)
      .where(and(eq(growthPrograms.workspaceId, snapshot.workspace.id), eq(growthPrograms.businessId, businessId)))
      .orderBy(desc(growthPrograms.updatedAt));
    return NextResponse.json({ programs, boundary: PLANNING_BOUNDARY }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Growth Programs could not be loaded." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "approve");
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const input = await request.json() as { businessId?: string; spec?: GrowthProgramImportSpec };
    const businessId = String(input.businessId || "").trim();
    const spec = input.spec;
    if (!businessId) throw new Error("businessId is required.");
    if (!spec || typeof spec !== "object") throw new Error("A Growth Program import spec is required.");
    if (!snapshot.businesses.some((business) => business.id === businessId)) throw new Error("Business is not available in this workspace.");

    const db = getDb();
    const businessRows = await db
      .select()
      .from(businesses)
      .where(and(eq(businesses.workspaceId, snapshot.workspace.id), eq(businesses.id, businessId)))
      .limit(1);
    const businessRow = businessRows[0];
    if (!businessRow) throw new Error("Business is not available in this workspace.");

    const bundle = await compileGrowthProgramFromSources({
      business: businessRow as unknown as Business,
      spec,
      createId: () => crypto.randomUUID(),
    });
    assertGrowthProgramPlanningSafety(bundle);
    const receipt = await persistGrowthProgramBundle(bundle);
    if (receipt.status === "existing") {
      return NextResponse.json(
        {
          error: "A Growth Program with this title and version already exists for this business.",
          existingProgramId: receipt.programId,
          boundary: PLANNING_BOUNDARY,
        },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { receipt, program: bundle.program, boundary: PLANNING_BOUNDARY },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Growth Program could not be persisted." }, { status: 400 });
  }
}
