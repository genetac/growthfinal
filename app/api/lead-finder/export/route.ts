import { exportLeadsCsv } from "@/lib/lead-finder";
import { leadFinderContext, leadFinderError } from "@/lib/lead-finder-http";

export async function GET(request: Request) {
  try {
    const ctx = await leadFinderContext(request, "read");
    const params = new URL(request.url).searchParams;
    const csv = await exportLeadsCsv(ctx, {
      runId: params.get("runId") || "", status: params.get("status") || "", typeId: params.get("typeId") || "",
      website: params.get("website") || "", search: params.get("search") || "",
    });
    return new Response("﻿" + csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="leads-${new Date().toISOString().slice(0, 10)}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return leadFinderError(error);
  }
}
