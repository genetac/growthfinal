import { NextResponse } from "next/server";
import {
  generateNinetyDayCampaign,
  generateNinetyDayCampaignWithAI,
  parseCampaignResponse,
} from "@/lib/openai-campaign";
import { resolvePrimaryAIConnection, runPrimaryAIText } from "@/lib/ai-provider-connections";
import { runAITaskText } from "@/lib/ai-task-router";
import {
  buildDeterministicCampaign,
  sliceCampaignWindow,
} from "@/lib/campaign-compiler";
import {
  assertWorkspaceEntitlement,
  getWorkspaceSnapshot,
  saveCampaignPlan,
} from "@/lib/product-data";
import {
  actorFromRequest,
  ownerFromRequest,
  runtimeValue,
} from "@/lib/runtime";
import type { CampaignHorizonDays } from "@/lib/types";

async function safetyIdentifier(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 64);
}

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const { businessId, horizonDays: requestedHorizon, startDay: requestedStart } = (await request.json()) as {
      businessId?: string;
      horizonDays?: number;
      startDay?: number;
    };
    if (!businessId) throw new Error("Choose a business dossier first.");
    const allowedHorizons = new Set<CampaignHorizonDays>([1, 7, 30, 60, 90]);
    const horizonDays = allowedHorizons.has(
      Number(requestedHorizon || 90) as CampaignHorizonDays,
    )
      ? (Number(requestedHorizon || 90) as CampaignHorizonDays)
      : 90;
    const startDay = Math.max(
      1,
      Math.min(90, Math.round(Number(requestedStart || 1))),
    );
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const routerAvailable = snapshot.aiRouter.routes.some((route) =>
      route.enabled && route.status === "connected" && route.taskClasses.includes("reasoning")
    );
    const primaryConnection = routerAvailable ? null : await resolvePrimaryAIConnection(snapshot.workspace.id);
    if (!routerAvailable && snapshot.aiProviderConnection && !primaryConnection) {
      throw new Error("Verify the saved AI connection in Controls before generating AI campaign work.");
    }
    const apiKey = routerAvailable || primaryConnection ? "" : runtimeValue("OPENAI_API_KEY");
    const business = snapshot.businesses.find(
      (item) => item.id === businessId,
    );
    if (!business) throw new Error("Business not found in this workspace.");
    const scans = snapshot.scans.filter(
      (item) => item.businessId === businessId,
    );
    if (!scans.length) {
      throw new Error(
        "Import or complete a real scan before generating the 90-day campaign.",
      );
    }
    // Check the plan before making an optional paid model call. The save
    // boundary checks again before persistence to keep every entry point safe.
    await assertWorkspaceEntitlement(owner, "campaign");
    const evidence = {
      business: {
        name: business.name,
        category: business.category,
        city: business.city,
        country: business.country,
        website: business.website || null,
        address: business.address || null,
        primaryGoal: business.primaryGoal,
      },
      latestScan: {
        source: scans[0].source,
        evidenceState: scans[0].evidenceState,
        summary: scans[0].summary,
        capturedAt: scans[0].createdAt,
      },
      findings: snapshot.findings
        .filter((item) => item.businessId === businessId)
        .slice(0, 30)
        .map((item) => ({
          pillar: item.pillar,
          title: item.title,
          detail: item.detail,
          evidenceState: item.evidenceState,
          source: item.source,
        })),
      measuredMetrics: snapshot.metrics
        .filter((item) => item.businessId === businessId)
        .slice(0, 30)
        .map((item) => ({
          metric: item.metric,
          value: item.value,
          evidenceState: item.evidenceState,
          capturedAt: item.capturedAt,
        })),
      approvedStrategy:
        snapshot.strategies.find(
          (item) =>
            item.businessId === businessId && item.status === "approved",
        ) || null,
      truthRules: [
        "Missing metrics stay unavailable.",
        "Keyword targets are hypotheses until a live SERP provider verifies them.",
        "No ranking or traffic guarantee.",
        "No named backlink prospect unless it was present in supplied evidence.",
        "Publishing, outreach and images remain drafts until human approval.",
      ],
      requestedWindow: {
        startDay,
        horizonDays,
        endDay: Math.min(90, startDay + horizonDays - 1),
      },
    };
    let routedProviderId = "routed";
    const model = routerAvailable
      ? "Task router"
      : primaryConnection
        ? `${primaryConnection.providerLabel} · ${primaryConnection.model}`
        : apiKey
          ? runtimeValue("OPENAI_MODEL") || "gpt-5.6"
          : "Growth OS rules engine";
    const fullPlan = routerAvailable
      ? await generateNinetyDayCampaignWithAI({
          providerLabel: "Growth OS AI Router", evidence,
          generate: async (system, prompt, maxTokens) => {
            const routedCampaign = await runAITaskText({
              workspaceId: snapshot.workspace.id, businessId, taskClass: "reasoning",
              riskClass: "normal", system, prompt, maxTokens,
              validateText: (raw) => { parseCampaignResponse(raw, "Growth OS AI Router"); },
            });
            routedProviderId = routedCampaign.route.providerId || "routed";
            return routedCampaign.text;
          },
        })
      : primaryConnection
        ? await generateNinetyDayCampaignWithAI({
            providerLabel: primaryConnection.providerLabel, evidence,
            generate: (system, prompt, maxTokens) => runPrimaryAIText(primaryConnection, system, prompt, maxTokens),
          })
      : apiKey
        ? await generateNinetyDayCampaign({
          apiKey,
          model: runtimeValue("OPENAI_MODEL") || "gpt-5.6",
          safetyIdentifier: await safetyIdentifier(owner),
          evidence,
        })
        : buildDeterministicCampaign(business);
    const plan = sliceCampaignWindow(fullPlan, { startDay, horizonDays });
    const campaignId = await saveCampaignPlan(
      owner,
      actorFromRequest(request),
      businessId,
      model,
      plan,
      evidence,
    );
    return NextResponse.json({
      campaignId,
      plan,
      generatorMode: routerAvailable
        ? `ai-task-router:${routedProviderId}`
        : primaryConnection
          ? primaryConnection.providerId
          : apiKey
          ? "openai-runtime-fallback"
          : "local-rules",
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Campaign generation failed.",
      },
      { status: 400 },
    );
  }
}
