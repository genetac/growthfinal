import { getSharedDossier } from "@/lib/product-data";
import { createDossierPdf } from "@/lib/dossier-pdf.mjs";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const dossier = await getSharedDossier(token);
  if (!dossier) return new Response("Dossier not found.", { status: 404 });
  const pdf = await createDossierPdf(dossier);
  const safeName = dossier.business.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const body = Uint8Array.from(pdf).buffer;
  return new Response(body, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${safeName || "growth-os"}-dossier.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
