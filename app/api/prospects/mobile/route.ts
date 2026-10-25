import { NextResponse } from "next/server";
import {
  listHostedMobileProspects,
  recordHostedMobileOutreachIntent,
  updateHostedMobileProspect,
} from "@/lib/product-data";
import { ownerFromRequest } from "@/lib/runtime";
import { listHostedProspectEmailDeliveries, sendHostedProspectEmail } from "@/lib/hosted-prospect-email";
import {
  convertHostedProspectToManagedClient,
  getHostedProspectSalesCloseState,
  issueHostedProspectProposalLink,
  materializeHostedProspect,
  prepareHostedProspectProposal,
  sendHostedProspectProposalEmail,
} from "@/lib/hosted-prospect-sales-close";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const url = new URL(request.url);
    const prospectId = url.searchParams.get("prospectId") || undefined;
    const result = await listHostedMobileProspects(owner, {
      includeClosed: url.searchParams.get("closed") === "1",
      includeSuppressed: url.searchParams.get("suppressed") === "1",
      prospectId,
    });
    const [emailDeliveries, salesClose] = prospectId
      ? await Promise.all([
          listHostedProspectEmailDeliveries(request, prospectId),
          getHostedProspectSalesCloseState(request, prospectId),
        ])
      : [[], null];
    return NextResponse.json({ ...result, emailDeliveries, salesClose });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Hosted prospect queue could not be loaded." },
      { status: 400 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as Record<string, unknown>;
    const prospectId = String(input.prospectId || "").trim();
    if (!prospectId) throw new Error("A hosted prospect ID is required.");
    if (input.action === "record-outreach-intent") {
      const result = await recordHostedMobileOutreachIntent(owner, owner, prospectId, input);
      return NextResponse.json(result);
    }
    if (input.action === "update") {
      const patch = input.patch && typeof input.patch === "object" && !Array.isArray(input.patch)
        ? (input.patch as Record<string, unknown>)
        : {};
      const prospect = await updateHostedMobileProspect(owner, owner, prospectId, patch);
      return NextResponse.json({ ok: true, prospect });
    }
    if (input.action === "send-email") {
      const result = await sendHostedProspectEmail(request, {
        prospectId,
        recipientEmail: input.recipientEmail,
        subject: input.subject,
        body: input.body,
        idempotencyKey: input.idempotencyKey,
        followUpDays: input.followUpDays,
      });
      return NextResponse.json(result);
    }
    if (input.action === "materialize") {
      return NextResponse.json(await materializeHostedProspect(request, prospectId));
    }
    if (input.action === "prepare-proposal") {
      return NextResponse.json(await prepareHostedProspectProposal(request, {
        prospectId,
        catalogItemIds: input.catalogItemIds,
        opportunityIds: input.opportunityIds,
        title: input.title,
        validDays: input.validDays,
      }));
    }
    if (input.action === "issue-proposal-link") {
      return NextResponse.json(await issueHostedProspectProposalLink(request, {
        prospectId,
        proposalId: input.proposalId,
      }));
    }
    if (input.action === "send-proposal-email") {
      return NextResponse.json(await sendHostedProspectProposalEmail(request, {
        prospectId,
        proposalId: input.proposalId,
        recipientEmail: input.recipientEmail,
        subject: input.subject,
        body: input.body,
        idempotencyKey: input.idempotencyKey,
        followUpDays: input.followUpDays,
      }));
    }
    if (input.action === "convert-client") {
      return NextResponse.json(await convertHostedProspectToManagedClient(request, {
        prospectId,
        proposalId: input.proposalId,
      }));
    }
    throw new Error("Unsupported hosted prospect action.");
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Hosted prospect action failed." },
      { status: 400 },
    );
  }
}
