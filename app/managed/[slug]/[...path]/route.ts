import { getManagedSiteAsset } from "@/lib/product-data";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string; path: string[] }> },
) {
  const { slug, path } = await context.params;
  const asset = await getManagedSiteAsset(
    slug,
    path.join("/"),
    new URL(request.url).origin,
  );
  if (!asset) return new Response("Managed site asset not found.", { status: 404 });
  return new Response(asset.body, {
    headers: {
      "Content-Type": asset.contentType,
      "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
      "X-Content-Type-Options": "nosniff",
      "X-Growth-OS-Release": String(asset.releaseNumber),
    },
  });
}
