import { NextResponse } from "next/server";
import {
  closeAgencyOrderRequest,
  compileAgencyOrderProposal,
  createProspectFromAgencyOrder,
  getAgencyOrderState,
  issueAgencyOrderPortal,
  linkAgencyOrderToBusiness,
  rerunAgencyOrderQualification,
  revokeAgencyOrderPortal,
  saveAgencyOrderPortal,
} from "@/lib/agency-order-engine";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    return NextResponse.json(await getAgencyOrderState(request), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Agency order center could not load.",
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
      command === "save-portal"
        ? await saveAgencyOrderPortal(request, input)
        : command === "issue-portal"
          ? await issueAgencyOrderPortal(request, input.portalId)
          : command === "revoke-portal"
            ? await revokeAgencyOrderPortal(request, input.portalId)
            : command === "qualify-order"
              ? await rerunAgencyOrderQualification(
                  request,
                  input.orderRequestId,
                )
              : command === "link-business"
                ? await linkAgencyOrderToBusiness(request, input)
                : command === "create-prospect"
                  ? await createProspectFromAgencyOrder(
                      request,
                      input.orderRequestId,
                    )
                  : command === "compile-proposal"
                    ? await compileAgencyOrderProposal(request, input)
                    : command === "close-order"
                      ? await closeAgencyOrderRequest(
                          request,
                          input.orderRequestId,
                        )
                      : (() => {
                          throw new Error(
                            "Choose a supported agency order command.",
                          );
                        })();
    return NextResponse.json({
      result,
      state: await getAgencyOrderState(request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Agency order operation failed.",
      },
      { status: 400 },
    );
  }
}
