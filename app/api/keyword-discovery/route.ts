import { NextResponse } from "next/server";
import { ownerFromRequest } from "@/lib/runtime";
import { discoverForBusiness } from "@/lib/keyword-discovery";

/** POST { businessId, mode: "overview" | "ideas", seeds: string[], budgetLimitUsd?, limit?, forceFresh? } — archive first, paid only for what is missing. */
export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "operate");
    const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const result = await discoverForBusiness(owner, {
      businessId: String(b.businessId || ""), mode: b.mode === "ideas" ? "ideas" : "overview", seeds: Array.isArray(b.seeds) ? b.seeds : String(b.seeds || "").split(/\n|,/),
      budgetLimitUsd: b.budgetLimitUsd === undefined ? undefined : Number(b.budgetLimitUsd), limit: b.limit === undefined ? undefined : Number(b.limit), forceFresh: b.forceFresh === true,
    });
    return NextResponse.json({ result });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Keyword discovery failed." }, { status: 400 });
  }
}
