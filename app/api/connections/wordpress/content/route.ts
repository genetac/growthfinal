import { NextResponse } from "next/server";
import { assertRequestPermission } from "@/lib/access";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import {
  discoverManagedWordPressCapabilitiesForOwner,
  listManagedWordPressResources,
  loadManagedWordPressResource,
  prepareCurrentGrowthActionForWordPress,
  wordPressManagedState,
} from "@/lib/wordpress-action-preparation";
import type { WordPressMutationPayload, WordPressResourceType, WordPressSemanticMapping } from "@/lib/wordpress-managed";

export const dynamic = "force-dynamic";

function resourceType(value: unknown): WordPressResourceType {
  return String(value || "") === "post" ? "post" : "page";
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const businessId = url.searchParams.get("businessId") || "";
    if (!businessId) throw new Error("Choose a managed business.");
    await assertRequestPermission(request, "read", businessId);
    const type = resourceType(url.searchParams.get("type"));
    const resourceId = url.searchParams.get("resourceId") || "";
    const owner = await ownerFromRequest(request);
    if (url.searchParams.get("capabilities") === "1") return NextResponse.json({ capabilities: await discoverManagedWordPressCapabilitiesForOwner(owner, businessId) });
    if (resourceId) return NextResponse.json({ resource: await loadManagedWordPressResource(owner, businessId, type, resourceId) });
    return NextResponse.json({ resources: await listManagedWordPressResources(owner, businessId, type, url.searchParams.get("search") || "") });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "WordPress content could not be loaded." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const input = await request.json() as { businessId?: string; mode?: "create" | "update"; resourceType?: WordPressResourceType; resourceId?: string; payload?: WordPressMutationPayload; mediaAssetId?: string; semanticMapping?: WordPressSemanticMapping };
    if (!input.businessId) throw new Error("Choose a managed business.");
    await assertRequestPermission(request, "approve", input.businessId);
    const owner = await ownerFromRequest(request);
    const result = await prepareCurrentGrowthActionForWordPress(owner, actorFromRequest(request), input.businessId, {
      mode: input.mode === "create" ? "create" : "update",
      resourceType: resourceType(input.resourceType),
      resourceId: input.resourceId,
      payload: input.payload || {},
      mediaAssetId: input.mediaAssetId || "",
      semanticMapping: input.semanticMapping,
    });
    return NextResponse.json({ result, state: await wordPressManagedState(owner, input.businessId) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "WordPress Growth Action could not be prepared." }, { status: 400 });
  }
}
