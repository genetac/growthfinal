import { NextResponse } from "next/server";
import { assertRequestPermission } from "@/lib/access";
import { productionLaunchReadiness } from "@/lib/production-launch-readiness";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await assertRequestPermission(request, "manage-team");
    return NextResponse.json(await productionLaunchReadiness());
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Production readiness could not be evaluated." }, { status: 400 });
  }
}
