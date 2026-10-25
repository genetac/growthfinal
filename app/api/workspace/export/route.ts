import { getWorkspaceSnapshot } from "@/lib/product-data";
import { ownerFromRequest } from "@/lib/runtime";

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const date = new Date().toISOString().slice(0, 10);
    return new Response(
      JSON.stringify(
        {
          format: "growth-os-workspace-export",
          schemaVersion: "1.0",
          exportedAt: new Date().toISOString(),
          truthBoundary:
            "This export contains stored evidence and operator records. Missing provider data remains unavailable and no secret environment values are included.",
          snapshot,
        },
        null,
        2,
      ),
      {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="growth-os-workspace-${date}.json"`,
          "Cache-Control": "private, no-store",
        },
      },
    );
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error ? error.message : "Workspace export failed.",
      },
      { status: 400 },
    );
  }
}
