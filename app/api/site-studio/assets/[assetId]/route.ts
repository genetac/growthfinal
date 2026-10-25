import { getSiteStudioAssetFile } from "@/lib/site-studio";
import { ownerFromRequest } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
) {
  try {
    const businessId = new URL(request.url).searchParams.get("businessId") || "";
    if (!businessId) return new Response("Business is required.", { status: 400 });
    const { assetId } = await context.params;
    const asset = await getSiteStudioAssetFile(
      await ownerFromRequest(request),
      businessId,
      assetId,
    );
    if (!asset) return new Response("Asset not found.", { status: 404 });
    return new Response(asset.body, {
      headers: {
        "Content-Type": asset.contentType,
        "Content-Disposition": `inline; filename="${asset.fileName.replace(/["\r\n]/g, "")}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return new Response(
      error instanceof Error ? error.message : "Asset could not be loaded.",
      { status: 400 },
    );
  }
}
