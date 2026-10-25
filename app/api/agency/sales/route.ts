import { NextResponse } from "next/server";
import {
  convertProspectToManagedClient,
  createAgencyProposal,
  getAgencySalesState,
  issueAgencyProposal,
  markBusinessAsProspect,
  saveAgencyServiceCatalogItem,
  withdrawAgencyProposal,
} from "@/lib/agency-sales-pipeline";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    return NextResponse.json(await getAgencySalesState(request), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Agency sales pipeline could not load.",
      },
      { status: 400 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as Record<string, unknown>;
    const command = String(input.command || "");
    const result =
      command === "mark-prospect"
        ? await markBusinessAsProspect(request, input)
        : command === "save-service"
          ? await saveAgencyServiceCatalogItem(request, input)
          : command === "create-proposal"
            ? await createAgencyProposal(request, input)
            : command === "issue-proposal"
              ? await issueAgencyProposal(request, input.proposalId)
              : command === "withdraw-proposal"
                ? await withdrawAgencyProposal(request, input.proposalId)
                : command === "convert-client"
                  ? await convertProspectToManagedClient(request, input)
                  : (() => {
                      throw new Error(
                        "Choose a supported agency sales command.",
                      );
                    })();
    return NextResponse.json({
      result,
      state: await getAgencySalesState(request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Agency sales operation failed.",
      },
      { status: 400 },
    );
  }
}
