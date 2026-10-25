import type {
  Business,
  ContentItem,
  ContentProductionDocument,
  ContentQualityCheck,
} from "./types";

type ProductionEvidence = {
  business: Pick<
    Business,
    | "name"
    | "category"
    | "city"
    | "country"
    | "website"
    | "phone"
    | "address"
    | "primaryGoal"
  >;
  content: Pick<
    ContentItem,
    "title" | "contentType" | "targetQuery" | "intent" | "brief"
  >;
  approvedStrategy: Record<string, unknown> | null;
  latestScan: Record<string, unknown> | null;
  findings: Array<Record<string, unknown>>;
};

const stringArray = {
  type: "array",
  items: { type: "string" },
} as const;

const productionSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "title",
    "slug",
    "metaTitle",
    "metaDescription",
    "excerpt",
    "directAnswer",
    "sections",
    "faq",
    "internalLinks",
    "schemaTypes",
    "claims",
    "callToAction",
    "reviewerChecklist",
    "truthBoundary",
  ],
  properties: {
    title: { type: "string" },
    slug: { type: "string" },
    metaTitle: { type: "string" },
    metaDescription: { type: "string" },
    excerpt: { type: "string" },
    directAnswer: { type: "string" },
    sections: {
      type: "array",
      minItems: 3,
      maxItems: 10,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["heading", "paragraphs", "keyPoints"],
        properties: {
          heading: { type: "string" },
          paragraphs: {
            type: "array",
            minItems: 1,
            maxItems: 4,
            items: { type: "string" },
          },
          keyPoints: stringArray,
        },
      },
    },
    faq: {
      type: "array",
      minItems: 3,
      maxItems: 8,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["question", "answer"],
        properties: {
          question: { type: "string" },
          answer: { type: "string" },
        },
      },
    },
    internalLinks: {
      type: "array",
      maxItems: 12,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["anchor", "target"],
        properties: {
          anchor: { type: "string" },
          target: { type: "string" },
        },
      },
    },
    schemaTypes: stringArray,
    claims: {
      type: "array",
      maxItems: 16,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["claim", "evidenceRequired", "sourceUrl", "status"],
        properties: {
          claim: { type: "string" },
          evidenceRequired: { type: "string" },
          sourceUrl: { type: "string" },
          status: { type: "string", enum: ["requires-proof"] },
        },
      },
    },
    callToAction: { type: "string" },
    reviewerChecklist: stringArray,
    truthBoundary: { type: "string" },
  },
} as const;

const clean = (value: unknown, limit = 4_000) =>
  typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, limit)
    : "";

const list = (value: unknown, limit = 12) =>
  Array.isArray(value)
    ? value.map((item) => clean(item, 1_000)).filter(Boolean).slice(0, limit)
    : [];

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

export const productionSlug = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90) || "growth-os-draft";

export function buildLocalProductionDraft(
  evidence: ProductionEvidence,
): ContentProductionDocument {
  const business = evidence.business;
  const brief = record(
    typeof evidence.content.brief === "string"
      ? (() => {
          try {
            return JSON.parse(evidence.content.brief) as unknown;
          } catch {
            return {};
          }
        })()
      : evidence.content.brief,
  );
  const outline = list(brief.outline, 8);
  const proofSlots = list(brief.proofSlots, 10);
  const internalTargets = list(brief.internalLinks, 10);
  const headings = outline.length >= 3
    ? outline
    : [
        `What to know about ${business.category} in ${business.city}`,
        "How to compare the available options",
        "What evidence to check before deciding",
        "The safest next step",
      ];
  const title = clean(evidence.content.title, 180) ||
    `${business.category} in ${business.city}`;
  const query = clean(evidence.content.targetQuery, 180) || business.category;
  return {
    title,
    slug: productionSlug(title),
    metaTitle: title.slice(0, 60),
    metaDescription: `A practical, evidence-led guide to ${query} for people in ${business.city}. Review the stated proof before making a decision.`.slice(0, 160),
    excerpt: `A production framework for ${query}, prepared from the approved ${business.name} business identity and current Growth OS evidence.`,
    directAnswer: `${business.name} is being positioned for ${business.category.toLowerCase()} searches in ${business.city}. This local draft provides the answer structure, proof gates and next-step path; service details, availability, prices and outcome claims must be confirmed by the owner before public release.`,
    sections: headings.map((heading, index) => ({
      heading,
      paragraphs: [
        index === 0
          ? `Answer the intent behind “${query}” directly using only current facts the business owner has approved. Keep the useful answer ahead of promotional language.`
          : `Complete this section with first-party experience, current local details and source-backed facts that specifically support “${heading}”. Do not add a statistic, result or comparison without its evidence.`,
      ],
      keyPoints:
        index === 2 && proofSlots.length
          ? proofSlots.slice(0, 5)
          : [
              "State what is known",
              "Identify what the customer should verify",
              "Connect the answer to the most useful next step",
            ],
    })),
    faq: [
      {
        question: `How should someone compare ${business.category.toLowerCase()} options in ${business.city}?`,
        answer:
          "Compare the verified service scope, relevant experience, process, availability and the terms offered to you. Avoid relying on an unsupported ranking or promotional superlative.",
      },
      {
        question: "Which business claims should be checked?",
        answer:
          "Check any claim about price, timing, qualifications, availability, reviews, results or guarantees against a current first-party record or a named public source.",
      },
      {
        question: "What is the next step?",
        answer: clean(brief.callToAction, 500) ||
          `Contact ${business.name} through its verified public channel and confirm that the service fits your needs.`,
      },
    ],
    internalLinks: internalTargets.map((target) => ({
      anchor: target.replaceAll("-", " "),
      target,
    })),
    schemaTypes: list(brief.schemaRecommendation, 8),
    claims: proofSlots.map((slot) => ({
      claim: slot,
      evidenceRequired: `Attach approved first-party proof or a current named source for: ${slot}`,
      sourceUrl: "",
      status: "requires-proof" as const,
    })),
    callToAction: clean(brief.callToAction, 500) ||
      `Continue to the verified ${business.name} contact or booking path.`,
    reviewerChecklist: [
      "Replace every production instruction with useful final copy",
      "Verify all business-specific and time-sensitive claims",
      "Resolve internal links and the canonical URL",
      "Confirm schema describes visible page content only",
      "Test the conversion action and consent-safe analytics",
    ],
    truthBoundary:
      "Local structure-only production draft. It contains no measured ranking, traffic, competitor or backlink claim and must be reviewed before public release.",
  };
}

function outputText(payload: Record<string, unknown>) {
  if (typeof payload.output_text === "string") return payload.output_text;
  const output = Array.isArray(payload.output) ? payload.output : [];
  for (const item of output) {
    const itemRecord = record(item);
    const content = Array.isArray(itemRecord.content) ? itemRecord.content : [];
    for (const part of content) {
      const text = record(part).text;
      if (typeof text === "string") return text;
    }
  }
  return "";
}

function validProductionDocument(
  value: unknown,
): value is ContentProductionDocument {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const document = value as Partial<ContentProductionDocument>;
  return Boolean(
    clean(document.title) &&
      clean(document.metaTitle) &&
      clean(document.metaDescription) &&
      clean(document.directAnswer) &&
      Array.isArray(document.sections) &&
      document.sections.length >= 3 &&
      Array.isArray(document.faq) &&
      document.faq.length >= 3 &&
      Array.isArray(document.internalLinks) &&
      Array.isArray(document.claims) &&
      Array.isArray(document.reviewerChecklist) &&
      clean(document.truthBoundary),
  );
}

const productionSystemPrompt =
  "You are the production editor inside Growth OS. Convert the supplied approved business identity, scan evidence, strategy and content brief into a genuinely useful local SEO/GEO draft. Use only facts present in the evidence. Never invent rankings, traffic, backlinks, reviews, awards, qualifications, prices, availability, guarantees, customer results, statistics, competitor claims, news, citations, source URLs or contact details. Write an answer-first draft for a real reader, not keyword filler. A keyword remains a hypothesis unless the evidence marks it measured. Put any desirable but unsupported business assertion in claims with status requires-proof instead of stating it as fact in the article. sourceUrl must be empty unless the exact URL exists in the supplied evidence. Internal-link targets are editorial destinations, not claims that a URL already exists. Do not use guaranteed, number one, best, leading or similar superiority language without explicit evidence. Keep publishing and public release subject to owner review. Return one JSON object only, without markdown fences.";

export function parseProductionResponse(
  text: string,
  evidence: ProductionEvidence,
  providerLabel: string,
) {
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
    throw new Error(`${providerLabel} returned an unreadable content draft.`);
  }
  if (!validProductionDocument(parsed)) {
    throw new Error(`${providerLabel} returned an incomplete content draft.`);
  }
  parsed.slug = productionSlug(parsed.slug || parsed.title);
  parsed.metaTitle = clean(parsed.metaTitle, 60);
  parsed.metaDescription = clean(parsed.metaDescription, 160);
  parsed.claims = parsed.claims.map((claim) => ({
    ...claim,
    sourceUrl:
      claim.sourceUrl && JSON.stringify(evidence).includes(claim.sourceUrl)
        ? claim.sourceUrl
        : "",
    status: "requires-proof" as const,
  }));
  return parsed;
}

export async function generatePrimaryAIProductionDraft(input: {
  providerLabel: string;
  evidence: ProductionEvidence;
  generate: (system: string, prompt: string, maxTokens: number) => Promise<string>;
}) {
  const text = await input.generate(
    productionSystemPrompt,
    [
      `Produce one structured article or page draft from this evidence JSON:\n${JSON.stringify(input.evidence)}`,
      "The response must satisfy this JSON Schema exactly:",
      JSON.stringify(productionSchema),
    ].join("\n\n"),
    12_000,
  );
  if (!text.trim()) {
    throw new Error(`${input.providerLabel} returned no structured content draft.`);
  }
  return parseProductionResponse(text, input.evidence, input.providerLabel);
}

export async function generateOpenAIProductionDraft(input: {
  apiKey: string;
  model: string;
  safetyIdentifier: string;
  evidence: ProductionEvidence;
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
      max_output_tokens: 12_000,
      input: [
        {
          role: "system",
          content: productionSystemPrompt,
        },
        {
          role: "user",
          content: `Produce one structured article or page draft from this evidence JSON:\n${JSON.stringify(input.evidence)}`,
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "growth_os_content_production_draft",
          description:
            "A versioned, evidence-bounded local content draft for owner review.",
          strict: true,
          schema: productionSchema,
        },
      },
    }),
  });
  const payload = (await response.json()) as Record<string, unknown>;
  if (!response.ok) {
    const error = record(payload.error);
    throw new Error(
      clean(error.message) || `OpenAI returned HTTP ${response.status}.`,
    );
  }
  const text = outputText(payload);
  if (!text) throw new Error("OpenAI returned no structured content draft.");
  return parseProductionResponse(text, input.evidence, "OpenAI");
}

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

export function renderProductionHtml(document: ContentProductionDocument) {
  const listHtml = (items: string[]) =>
    items.length
      ? `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
      : "";
  const sections = document.sections
    .map(
      (section) =>
        `<section><h2>${escapeHtml(section.heading)}</h2>${section.paragraphs
          .map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`)
          .join("")}${listHtml(section.keyPoints)}</section>`,
    )
    .join("\n");
  const faq = document.faq.length
    ? `<section><h2>Frequently asked questions</h2>${document.faq
        .map(
          (item) =>
            `<h3>${escapeHtml(item.question)}</h3><p>${escapeHtml(item.answer)}</p>`,
        )
        .join("")}</section>`
    : "";
  const proofGate = document.claims.length
    ? `<aside data-growth-os-proof-gate="true"><h2>Editor proof gate — remove before public release</h2>${listHtml(
        document.claims.map(
          (claim) => `${claim.claim}: ${claim.evidenceRequired}`,
        ),
      )}</aside>`
    : "";
  return [
    `<p class="growth-os-direct-answer">${escapeHtml(document.directAnswer)}</p>`,
    sections,
    faq,
    `<p><strong>${escapeHtml(document.callToAction)}</strong></p>`,
    proofGate,
    `<!-- Growth OS truth boundary: ${escapeHtml(document.truthBoundary)} -->`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function evaluateProductionDraft(
  document: ContentProductionDocument,
  generator: string,
): ContentQualityCheck[] {
  const rendered = [
    document.directAnswer,
    ...document.sections.flatMap((section) => [
      section.heading,
      ...section.paragraphs,
      ...section.keyPoints,
    ]),
    ...document.faq.flatMap((item) => [item.question, item.answer]),
  ].join(" ");
  const words = rendered.split(/\s+/).filter(Boolean).length;
  const prohibited = /\b(guaranteed|#1|number one|best in|top-ranked|instant rankings?)\b/i.test(
    rendered,
  );
  return [
    {
      id: "structure",
      label: "Answer-first structure",
      state:
        document.directAnswer && document.sections.length >= 3 ? "pass" : "fail",
      detail: `${document.sections.length} sections and ${document.faq.length} FAQ answers are present.`,
    },
    {
      id: "metadata",
      label: "Search metadata",
      state:
        document.metaTitle.length > 0 &&
        document.metaTitle.length <= 60 &&
        document.metaDescription.length > 0 &&
        document.metaDescription.length <= 160
          ? "pass"
          : "fail",
      detail: `Title ${document.metaTitle.length}/60 · description ${document.metaDescription.length}/160 characters.`,
    },
    {
      id: "claims",
      label: "Unsupported-claim boundary",
      state: prohibited ? "fail" : document.claims.length ? "review" : "pass",
      detail: prohibited
        ? "A prohibited ranking or superiority phrase must be removed."
        : document.claims.length
          ? `${document.claims.length} proposed claim${document.claims.length === 1 ? "" : "s"} remain in the editor proof gate.`
          : "No unsupported claim candidate was declared.",
    },
    {
      id: "depth",
      label: "Production depth",
      state: generator === "local-template" || words < 450 ? "review" : "pass",
      detail:
        generator === "local-template"
          ? `${words} words · local structure only; connect the main AI engine or complete the copy manually.`
          : `${words} words of structured reader-facing copy.`,
    },
    {
      id: "review",
      label: "Editorial release gate",
      state: document.reviewerChecklist.length >= 4 ? "pass" : "fail",
      detail: `${document.reviewerChecklist.length} owner checks must be completed before public release.`,
    },
  ];
}

export function productionSchemaRecommendation(
  document: ContentProductionDocument,
) {
  return {
    recommendedTypes: document.schemaTypes,
    status: "editorial-recommendation",
    boundary:
      "Generate final JSON-LD only after visible content and business facts are approved.",
  };
}
