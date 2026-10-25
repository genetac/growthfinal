import { getManagedSiteAsset } from "@/lib/product-data";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const asset = await getManagedSiteAsset(
    slug,
    "index.html",
    new URL(request.url).origin,
  );
  if (!asset) return new Response("Managed site not found.", { status: 404 });
  return new Response(asset.body, {
    headers: {
      "Content-Type": asset.contentType,
      "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
      "X-Content-Type-Options": "nosniff",
      "X-Growth-OS-Release": String(asset.releaseNumber),
    },
  });
}
