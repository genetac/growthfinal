import type { NinetyDayCampaign } from "./types";

const stringArray = {
  type: "array",
  items: { type: "string" },
} as const;

const campaignSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "title",
    "summary",
    "evidenceBoundary",
    "primaryOutcome",
    "audience",
    "offer",
    "conversionPath",
    "keywordClusters",
    "pageBlueprint",
    "aiPromptPortfolio",
    "phases",
    "articles",
    "localPosts",
    "authorityQueue",
    "authorityDiscovery",
    "publishingSystem",
    "automation",
  ],
  properties: {
    title: { type: "string" },
    summary: { type: "string" },
    evidenceBoundary: { type: "string" },
    primaryOutcome: { type: "string" },
    audience: { type: "string" },
    offer: { type: "string" },
    conversionPath: { type: "string" },
    keywordClusters: {
      type: "array",
      minItems: 3,
      maxItems: 8,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "cluster",
          "intent",
          "primaryQuery",
          "supportingQueries",
          "destination",
        ],
        properties: {
          cluster: { type: "string" },
          intent: { type: "string" },
          primaryQuery: { type: "string" },
          supportingQueries: stringArray,
          destination: { type: "string" },
        },
      },
    },
    pageBlueprint: {
      type: "array",
      minItems: 6,
      maxItems: 10,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "key",
          "pageType",
          "title",
          "targetQuery",
          "searchIntent",
          "jobToBeDone",
          "proofNeeded",
          "schemaTypes",
          "internalLinks",
          "conversionAction",
          "status",
        ],
        properties: {
          key: { type: "string" },
          pageType: { type: "string" },
          title: { type: "string" },
          targetQuery: { type: "string" },
          searchIntent: { type: "string" },
          jobToBeDone: { type: "string" },
          proofNeeded: stringArray,
          schemaTypes: stringArray,
          internalLinks: stringArray,
          conversionAction: { type: "string" },
          status: { type: "string", enum: ["planned"] },
        },
      },
    },
    aiPromptPortfolio: {
      type: "array",
      minItems: 8,
      maxItems: 16,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "prompt",
          "intent",
          "targetAnswer",
          "targetPage",
          "evidenceNeeded",
          "status",
        ],
        properties: {
          prompt: { type: "string" },
          intent: { type: "string" },
          targetAnswer: { type: "string" },
          targetPage: { type: "string" },
          evidenceNeeded: { type: "string" },
          status: { type: "string", enum: ["hypothesis"] },
        },
      },
    },
    phases: {
      type: "array",
      minItems: 3,
      maxItems: 3,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["days", "objective", "actions", "exitCriteria"],
        properties: {
          days: { type: "string" },
          objective: { type: "string" },
          actions: stringArray,
          exitCriteria: stringArray,
        },
      },
    },
    articles: {
      type: "array",
      minItems: 12,
      maxItems: 12,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "key",
          "week",
          "title",
          "targetQuery",
          "intent",
          "articleType",
          "outline",
          "internalLinks",
          "externalEvidenceNeeded",
          "imagePrompt",
          "imageAlt",
          "backlinkAngle",
          "status",
        ],
        properties: {
          key: { type: "string" },
          week: { type: "integer", minimum: 1, maximum: 13 },
          title: { type: "string" },
          targetQuery: { type: "string" },
          intent: { type: "string" },
          articleType: { type: "string" },
          outline: stringArray,
          internalLinks: stringArray,
          externalEvidenceNeeded: stringArray,
          imagePrompt: { type: "string" },
          imageAlt: { type: "string" },
          backlinkAngle: { type: "string" },
          status: { type: "string", enum: ["draft"] },
        },
      },
    },
    localPosts: {
      type: "array",
      minItems: 12,
      maxItems: 12,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["week", "topic", "callToAction", "evidenceNeeded"],
        properties: {
          week: { type: "integer", minimum: 1, maximum: 13 },
          topic: { type: "string" },
          callToAction: { type: "string" },
          evidenceNeeded: { type: "string" },
        },
      },
    },
    authorityQueue: {
      type: "array",
      minItems: 8,
      maxItems: 12,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "opportunityType",
          "prospectCriteria",
          "qualificationSteps",
          "pitchAngle",
          "targetAsset",
          "risk",
          "status",
        ],
        properties: {
          opportunityType: { type: "string" },
          prospectCriteria: { type: "string" },
          qualificationSteps: stringArray,
          pitchAngle: { type: "string" },
          targetAsset: { type: "string" },
          risk: { type: "string", enum: ["low", "review"] },
          status: { type: "string", enum: ["research"] },
        },
      },
    },
    authorityDiscovery: {
      type: "array",
      minItems: 8,
      maxItems: 12,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "opportunityType",
          "searchQuery",
          "searchUrl",
          "targetAsset",
          "pitchAngle",
          "qualificationChecklist",
          "status",
        ],
        properties: {
          opportunityType: { type: "string" },
          searchQuery: { type: "string" },
          searchUrl: { type: "string" },
          targetAsset: { type: "string" },
          pitchAngle: { type: "string" },
          qualificationChecklist: stringArray,
          status: { type: "string", enum: ["live-search"] },
        },
      },
    },
    publishingSystem: {
      type: "object",
      additionalProperties: false,
      required: [
        "weeklyCadence",
        "channels",
        "qualityGate",
        "distributionSteps",
        "humanApprovalRequired",
      ],
      properties: {
        weeklyCadence: { type: "string" },
        channels: stringArray,
        qualityGate: stringArray,
        distributionSteps: stringArray,
        humanApprovalRequired: { type: "boolean", const: true },
      },
    },
    automation: {
      type: "object",
      additionalProperties: false,
      required: [
        "publishingCadence",
        "newsTriggers",
        "approvalGates",
        "measurementCadence",
        "stopConditions",
      ],
      properties: {
        publishingCadence: { type: "string" },
        newsTriggers: stringArray,
        approvalGates: stringArray,
        measurementCadence: { type: "string" },
        stopConditions: stringArray,
      },
    },
  },
} as const;

function outputText(payload: Record<string, unknown>) {
  if (typeof payload.output_text === "string") return payload.output_text;
  const output = Array.isArray(payload.output) ? payload.output : [];
  for (const item of output) {
    if (!item || typeof item !== "object") continue;
    const content = Array.isArray((item as { content?: unknown }).content)
      ? ((item as { content: unknown[] }).content)
      : [];
    for (const part of content) {
      if (
        part &&
        typeof part === "object" &&
        typeof (part as { text?: unknown }).text === "string"
      ) {
        return (part as { text: string }).text;
      }
    }
  }
  return "";
}

function validCampaign(value: unknown): value is NinetyDayCampaign {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const campaign = value as Partial<NinetyDayCampaign>;
  return (
    typeof campaign.title === "string" &&
    typeof campaign.evidenceBoundary === "string" &&
    Array.isArray(campaign.keywordClusters) &&
    campaign.keywordClusters.length >= 3 &&
    Array.isArray(campaign.pageBlueprint) &&
    campaign.pageBlueprint.length >= 6 &&
    Array.isArray(campaign.aiPromptPortfolio) &&
    campaign.aiPromptPortfolio.length >= 8 &&
    Array.isArray(campaign.phases) &&
    campaign.phases.length === 3 &&
    Array.isArray(campaign.articles) &&
    campaign.articles.length === 12 &&
    Array.isArray(campaign.localPosts) &&
    campaign.localPosts.length === 12 &&
    Array.isArray(campaign.authorityQueue) &&
    campaign.authorityQueue.length >= 8 &&
    Array.isArray(campaign.authorityDiscovery) &&
    campaign.authorityDiscovery.length >= 8 &&
    Boolean(campaign.publishingSystem) &&
    Boolean(campaign.automation)
  );
}

const campaignSystemPrompt =
  "You are the planning engine inside an evidence-led local SEO and GEO operating system. Build an executable 90-day plan from only the supplied business facts and scan evidence. Never invent rankings, traffic, backlink counts, competitor facts, news, customer claims, awards, prices, contact details, or named backlink prospects. Keyword and AI-answer prompt ideas are hypotheses until verified. Build a connected page blueprint where every query and AI prompt maps to a useful destination, proof requirement, schema choice, internal link and conversion action. Authority discovery must use honest Google search URLs built from encoded search queries so a human can choose real publishers; never claim that a search result is a prospect or placement. Authority work must require manual qualification and must exclude paid links, link farms, fake listings, automated spam and guaranteed placement. Every article, image, outreach item and publishing action stays draft and requires human approval. Make internal links connect useful topic clusters to service and conversion pages. Make image prompts business-relevant and avoid trademarks or unverifiable visual claims. Return one JSON object only, without markdown fences.";

export function parseCampaignResponse(text: string, providerLabel: string) {
  const normalized = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
  const candidate = normalized.slice(
    Math.max(0, normalized.indexOf("{")),
    normalized.lastIndexOf("}") + 1,
  );
  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate || normalized);
  } catch {
    throw new Error(`${providerLabel} returned an unreadable campaign response.`);
  }
  if (!validCampaign(parsed)) {
    throw new Error(`${providerLabel} returned an incomplete 90-day campaign.`);
  }
  parsed.authorityDiscovery = parsed.authorityDiscovery.map((item) => ({
    ...item,
    searchUrl: `https://www.google.com/search?q=${encodeURIComponent(item.searchQuery)}`,
    status: "live-search" as const,
  }));
  return parsed;
}

export async function generateNinetyDayCampaignWithAI(input: {
  providerLabel: string;
  evidence: Record<string, unknown>;
  generate: (system: string, prompt: string, maxTokens: number) => Promise<string>;
}) {
  const text = await input.generate(
    campaignSystemPrompt,
    [
      `Create the 90-day campaign from this evidence JSON:\n${JSON.stringify(input.evidence)}`,
      "The response must satisfy this JSON Schema exactly:",
      JSON.stringify(campaignSchema),
    ].join("\n\n"),
    16_000,
  );
  if (!text.trim()) {
    throw new Error(`${input.providerLabel} returned no structured campaign.`);
  }
  return parseCampaignResponse(text, input.providerLabel);
}

export async function generateNinetyDayCampaign(input: {
  apiKey: string;
  model: string;
  safetyIdentifier: string;
  evidence: Record<string, unknown>;
}) {
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${input.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: input.model,
      store: false,
      safety_identifier: input.safetyIdentifier,
      reasoning: { effort: "medium" },
      max_output_tokens: 16_000,
      input: [
        {
          role: "system",
          content: campaignSystemPrompt,
        },
        {
          role: "user",
          content: `Create the 90-day campaign from this evidence JSON:\n${JSON.stringify(input.evidence)}`,
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "growth_os_90_day_campaign",
          description:
            "An approval-gated 90-day local growth, content, internal-link and legitimate authority plan.",
          strict: true,
          schema: campaignSchema,
        },
      },
    }),
  });
  const payload = (await response.json()) as Record<string, unknown>;
  if (!response.ok) {
    const error = payload.error as { message?: string } | undefined;
    throw new Error(
      error?.message || `OpenAI returned HTTP ${response.status}.`,
    );
  }
  const text = outputText(payload);
  if (!text) throw new Error("OpenAI returned no structured campaign.");
  return parseCampaignResponse(text, "OpenAI");
}
