import { NextResponse } from "next/server";
import { aiRouteErrorResponse } from "@/lib/ai-route-response";
import {
  getWorkspaceSnapshot,
  saveCampaignImage,
} from "@/lib/product-data";
import {
  actorFromRequest,
  ownerFromRequest,
  runtimeValue,
} from "@/lib/runtime";
import type { NinetyDayCampaign } from "@/lib/types";
import { resolvePrimaryAIConnection } from "@/lib/ai-provider-connections";

function decodeBase64(value: string) {
  const decoded = atob(value);
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const { businessId, campaignId, articleKey } = (await request.json()) as {
      businessId?: string;
      campaignId?: string;
      articleKey?: string;
    };
    if (!businessId || !campaignId || !articleKey) {
      throw new Error("Campaign and article selection are required.");
    }
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const primaryConnection = await resolvePrimaryAIConnection(
      snapshot.workspace.id,
    );
    if (snapshot.aiProviderConnection && !primaryConnection) {
      throw new Error(
        "Verify the saved main AI connection in Controls before generating an image.",
      );
    }
    if (primaryConnection && primaryConnection.providerId !== "openai") {
      throw new Error(
        "Image generation currently requires OpenAI as the main AI provider or a deployment-owner image adapter. The selected text engine remains available for plans and content.",
      );
    }
    const apiKey =
      primaryConnection?.apiKey || runtimeValue("OPENAI_API_KEY");
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "OpenAI image generation is not connected. Select and verify OpenAI as the main AI provider in Controls, or configure the deployment-owner image adapter.",
          code: "OPENAI_SETUP_REQUIRED",
        },
        { status: 503 },
      );
    }
    const business = snapshot.businesses.find(
      (item) => item.id === businessId,
    );
    const campaign = snapshot.campaigns.find(
      (item) => item.id === campaignId && item.businessId === businessId,
    );
    if (!business || !campaign) {
      throw new Error("Campaign not found in this business dossier.");
    }
    const plan = JSON.parse(campaign.planJson) as NinetyDayCampaign;
    const article = plan.articles.find((item) => item.key === articleKey);
    if (!article) throw new Error("Article was not found in this campaign.");
    const model = runtimeValue("OPENAI_IMAGE_MODEL") || "gpt-image-2";
    const response = await fetch(
      `${(primaryConnection?.baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "")}/images/generations`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          prompt: [
            `Create a polished editorial image for ${business.name}, a ${business.category} serving ${business.city}, ${business.country}.`,
            article.imagePrompt,
            "Do not include logos, trademarks, statistics, awards, customer quotations, rankings, or text overlays. The image must not imply an unverified business claim.",
          ].join(" "),
          size: "1536x1024",
          quality: "medium",
          output_format: "jpeg",
          n: 1,
        }),
      },
    );
    const payload = (await response.json()) as {
      data?: Array<{ b64_json?: string }>;
      error?: { message?: string };
    };
    if (!response.ok) {
      throw new Error(
        payload.error?.message ||
          `OpenAI image generation returned HTTP ${response.status}.`,
      );
    }
    const base64 = payload.data?.[0]?.b64_json;
    if (!base64) throw new Error("OpenAI returned no image data.");
    const assetId = await saveCampaignImage(
      owner,
      actorFromRequest(request),
      {
        businessId,
        campaignId,
        articleKey,
        altText: article.imageAlt,
        model,
        bytes: decodeBase64(base64),
        contentType: "image/jpeg",
      },
    );
    return NextResponse.json({
      assetId,
      url: `/api/campaign/assets/${assetId}`,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    const aiRoute = aiRouteErrorResponse(error);
    if (aiRoute) return aiRoute;
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Image generation failed.",
      },
      { status: 400 },
    );
  }
}
