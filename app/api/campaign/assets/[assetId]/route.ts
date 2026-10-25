import { getCampaignImage } from "@/lib/product-data";
import { ownerFromRequest } from "@/lib/runtime";

export async function GET(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
) {
  const { assetId } = await context.params;
  const asset = await getCampaignImage(await ownerFromRequest(request), assetId);
  if (!asset) return new Response("Image not found.", { status: 404 });
  return new Response(asset.body, {
    headers: {
      "Content-Type": asset.contentType,
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
