import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { assertRequestPermission } from "@/lib/access";
import { LeadFinderError, type LeadFinderContext, type LeadFinderDb } from "@/lib/lead-finder";
import { ensureWorkspaceIdentity } from "@/lib/product-data";
import { principalEmailFromRequest, runtimeValue } from "@/lib/runtime";

/** Lead finding works across a whole workspace, so members limited to some businesses cannot use it. */
export async function leadFinderContext(request: Request, permission: "read" | "operate"): Promise<LeadFinderContext> {
  const access = await assertRequestPermission(request, permission);
  if (access.businessIds !== null) throw new LeadFinderError("Finding businesses works across the whole workspace. Ask an owner or admin.", 403);
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  const actor = permission === "read" ? access.memberEmail || access.ownerEmail : principalEmailFromRequest(request);
  return { db: env.DB as unknown as LeadFinderDb, workspaceId: workspace.id, actor, endpoint: runtimeValue("GROWTH_OS_OVERPASS_URL") };
}

export function leadFinderError(error: unknown) {
  // Request-boundary errors (origin, host, content type) carry their own 4xx status.
  const own = error && typeof error === "object" && "status" in error ? Number((error as { status: unknown }).status) : NaN;
  const status = error instanceof LeadFinderError ? error.status : Number.isInteger(own) && own >= 400 && own < 600 ? own : 400;
  return NextResponse.json({ error: error instanceof Error ? error.message : "The lead finder request failed." }, { status });
}
