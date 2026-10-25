import { scopedLocalQuery } from "./local-search-scope";
import { runtimeValue } from "./runtime";
import type { ResolvedAIConnection } from "./ai-provider-connections";
import { providerEvidenceDigest } from "./provider-orchestration";
import type {
  Business,
  ProviderEvidenceBundle,
  SearchEvidenceAIProviderId,
  SearchEvidenceCitation,
  SearchEvidenceGroundingMode,
  SearchEvidenceIntent,
  SearchEvidenceQuery,
  SearchEvidenceWorkspace,
} from "./types";

const foodCategory = (category: string) =>
  /restaurant|cafe|coffee|food|pizza|burger|bakery|bistro|bar|grill|sushi|kebab|pasta|steak|dessert|ice cream|restoran|kavin|maist|picer|kepykl|baras|suši/i.test(
    category,
  );

const lithuanianMarket = (country: string) =>
  /^(?:lithuania|lietuva|lt)$/i.test(country.trim());

const compact = (value: unknown, limit = 500) =>
  String(value || "").replace(/\s+/g, " ").trim().slice(0, limit);

const searchLocale = (business: Business) =>
  lithuanianMarket(business.country)
    ? { locale: "lt-LT", language: "lt", gl: "lt" }
    : { locale: "en", language: "en", gl: "us" };

const searchUrls = (query: string, language: string, gl: string) => ({
  googleSearchUrl: `https://www.google.com/search?${new URLSearchParams({ q: query, hl: language, gl }).toString()}`,
  googleMapsUrl: `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query }).toString()}`,
});

export const searchEvidenceAIProviders: Array<{
  id: SearchEvidenceAIProviderId;
  label: string;
  evidenceMode: string;
}> = [
  { id: "auto", label: "Saved main AI", evidenceMode: "Uses the workspace's single verified AI connection" },
  { id: "gemini", label: "Gemini", evidenceMode: "The same connection can request official Google Search + Maps grounding" },
  { id: "openai", label: "OpenAI", evidenceMode: "Analyzes only operator-recorded Google evidence" },
  { id: "anthropic", label: "Anthropic", evidenceMode: "Analyzes only operator-recorded Google evidence" },
  { id: "deepseek", label: "DeepSeek", evidenceMode: "Analyzes only operator-recorded Google evidence" },
  { id: "groq", label: "Groq", evidenceMode: "Analyzes only operator-recorded Google evidence" },
  { id: "openrouter", label: "OpenRouter", evidenceMode: "Analyzes only operator-recorded Google evidence" },
  { id: "mistral", label: "Mistral", evidenceMode: "Analyzes only operator-recorded Google evidence" },
  { id: "ollama-cloud", label: "Ollama Cloud", evidenceMode: "Analyzes only operator-recorded Google evidence" },
  { id: "ollama", label: "Local Ollama", evidenceMode: "Analyzes only operator-recorded Google evidence" },
  { id: "custom", label: "Custom OpenAI-compatible", evidenceMode: "Analyzes only operator-recorded Google evidence" },
];

function isSearchEvidenceProvider(value: unknown): value is SearchEvidenceAIProviderId {
  return searchEvidenceAIProviders.some((provider) => provider.id === value);
}

export function normalizeSearchEvidenceProvider(value: unknown): SearchEvidenceAIProviderId {
  return isSearchEvidenceProvider(value) ? value : "auto";
}

function querySeed(
  business: Business,
): Array<{ query: string; intent: SearchEvidenceIntent; language: string }> {
  const category = compact(business.category || "local business", 120);
  const city = compact(business.city || business.country || "local area", 120);
  const isFood = foodCategory(category);
  const rows: Array<{
    query: string;
    intent: SearchEvidenceIntent;
    language: string;
  }> = [
    { query: `${category} ${city}`, intent: "category", language: "local" },
    { query: `best ${category} in ${city}`, intent: "quality", language: "en" },
    { query: `top rated ${category} in ${city}`, intent: "recommendation", language: "en" },
    { query: `most recommended ${category} in ${city}`, intent: "recommendation", language: "en" },
    { query: `${category} near ${city}`, intent: "nearby", language: "en" },
    { query: `${business.name} vs ${category} ${city}`, intent: "comparison", language: "en" },
  ];
  if (isFood) {
    rows.push(
      { query: `tastiest ${category} in ${city}`, intent: "taste", language: "en" },
      { query: `most delicious ${category} in ${city}`, intent: "taste", language: "en" },
      { query: `where to eat in ${city}`, intent: "recommendation", language: "en" },
    );
  } else {
    rows.push(
      { query: `most trusted ${category} in ${city}`, intent: "quality", language: "en" },
      { query: `which ${category} to choose in ${city}`, intent: "comparison", language: "en" },
    );
  }
  if (lithuanianMarket(business.country)) {
    rows.push(
      { query: `${category} ${city}`, intent: "category", language: "lt" },
      { query: `geriausi ${category} ${city}`, intent: "quality", language: "lt" },
      { query: `geriausiai įvertinti ${category} ${city}`, intent: "recommendation", language: "lt" },
      { query: `kur rasti ${category} ${city}`, intent: "nearby", language: "lt" },
      isFood
        ? { query: `skaniausi ${category} ${city}`, intent: "taste", language: "lt" }
        : { query: `patikimiausi ${category} ${city}`, intent: "quality", language: "lt" },
      isFood
        ? { query: `kur pavalgyti ${city}`, intent: "recommendation", language: "lt" }
        : { query: `kaip išsirinkti ${category} ${city}`, intent: "comparison", language: "lt" },
    );
  }
  return rows.filter(
    (row, index, all) =>
      all.findIndex(
        (candidate) => candidate.query.toLowerCase() === row.query.toLowerCase(),
      ) === index,
  );
}

function queriesFor(
  business: Business,
  generatedAt: string,
  extra: string[] = [],
): SearchEvidenceQuery[] {
  const locale = searchLocale(business);
  const seeds = [
    ...querySeed(business),
    ...extra.slice(0, 8).map((query) => ({
      query: scopedLocalQuery(compact(query, 180),business),
      intent: "comparison" as const,
      language: locale.language,
      source: "ai-grounding" as const,
    })),
  ].filter((row) => row.query);
  return seeds
    .filter(
      (row, index, all) =>
        all.findIndex(
          (candidate) => candidate.query.toLowerCase() === row.query.toLowerCase(),
        ) === index,
    )
    .slice(0, 20)
    .map((row, index) => ({
      id: `search-query-${index + 1}`,
      query: scopedLocalQuery(row.query,business),
      intent: row.intent,
      language: row.language === "local" ? locale.language : row.language,
      source:
        "source" in row && row.source === "ai-grounding"
          ? "ai-grounding"
          : "growth-os-rules",
      ...searchUrls(scopedLocalQuery(row.query,business), locale.language, locale.gl),
      evidenceState: "not-measured",
      generatedAt,
      observations: [],
    }));
}

type GeminiResponse = {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    groundingMetadata?: {
      webSearchQueries?: string[];
      groundingChunks?: Array<{
        web?: { uri?: string; title?: string };
        maps?: { uri?: string; title?: string; placeId?: string };
      }>;
    };
  }>;
  error?: { message?: string };
};

type GroundedEvidence = {
  summary: string;
  groundingQueries: string[];
  citations: SearchEvidenceCitation[];
  source: "gemini" | "recorded" | "provider" | "combined";
};

async function groundedGeminiAnalysis(
  business: Business,
  queries: SearchEvidenceQuery[],
  apiKey: string,
  model: string,
  capturedAt: string,
  providerEvidence?: ProviderEvidenceBundle | null,
): Promise<GroundedEvidence> {
  const lockedProviderEvidence = providerEvidence?.measuredDatasetIds.length
    ? compact(providerEvidenceDigest(providerEvidence), 24_000)
    : "No external provider dataset is attached. Keep those metrics unavailable.";
  if (!/^gemini-(?:3\.(?:[5-9]|\d{2,})|[4-9](?:\.|-))/i.test(model)) {
    throw new Error(
      "Combined Google Search + Maps grounding requires Gemini 3.5 Flash or later. Choose Gemini 3.6 Flash in Controls, or record the visible Google AI answer manually.",
    );
  }
  const prompt = [
    "You are the evidence collector inside Growth OS.",
    `Business: ${business.name}`,
    `Category: ${business.category}`,
    `Market: ${business.city}, ${business.country}`,
    `Website: ${business.website || "not supplied"}`,
    "Research the local competitive landscape for the exact buyer-language queries below.",
    ...queries.map((item, index) => `${index + 1}. ${item.query}`),
    "Use Google Search and Google Maps grounding. Name a business only when a returned source supports it.",
    "Do not claim an exact organic rank, Maps-pack rank, market leadership, best quality, tastiest food, traffic, keyword volume, or superiority.",
    "Treat best, top-rated, tastiest, most delicious, and similar language as search intent—not as a verified business claim.",
    "The following provider bundle is immutable. Values marked measured may be interpreted only inside their exact query, market, device, target and capture-time scope. Missing values must stay missing.",
    lockedProviderEvidence,
    "Return a concise English evidence brief with: MARKET SNAPSHOT, QUERY OPPORTUNITIES, EVIDENCE GAPS, and WHAT TO VERIFY MANUALLY.",
  ].join("\n");
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }, { googleMaps: {} }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 2_500 },
      }),
      signal: AbortSignal.timeout(60_000),
    },
  );
  const payload = (await response.json()) as GeminiResponse;
  if (!response.ok) {
    throw new Error(
      `Gemini grounded analysis returned HTTP ${response.status}${payload.error?.message ? `: ${payload.error.message}` : ""}. No local result was substituted.`,
    );
  }
  const candidate = payload.candidates?.[0];
  const summary = compact(
    candidate?.content?.parts?.map((part) => part.text || "").join("\n"),
    8_000,
  );
  if (!summary) {
    throw new Error("Gemini returned no grounded analysis. No local result was substituted.");
  }
  const grounding = candidate?.groundingMetadata;
  const citations: SearchEvidenceCitation[] = (grounding?.groundingChunks || [])
    .map((chunk): SearchEvidenceCitation | null => {
      const source = chunk.maps || chunk.web;
      const url = compact(source?.uri, 2_000);
      if (!url || !/^https:\/\//i.test(url)) return null;
      return {
        title: compact(source?.title || new URL(url).hostname, 220),
        url,
        provider: chunk.maps ? "Google Maps" : "Google Search",
        sourceKind: chunk.maps ? ("google-maps" as const) : ("google-search" as const),
        placeId: compact(chunk.maps?.placeId, 180),
        evidenceState: "observed" as const,
        capturedAt,
      };
    })
    .filter((item): item is SearchEvidenceCitation => item !== null)
    .filter(
      (item, index, all) =>
        all.findIndex((candidate) => candidate.url === item.url) === index,
    )
    .slice(0, 24);
  return {
    summary,
    groundingQueries: (grounding?.webSearchQueries || [])
      .map((query) => compact(query, 180))
      .filter(Boolean)
      .slice(0, 12),
    citations,
    source: "gemini",
  };
}

function providerGroundedEvidence(
  bundle: ProviderEvidenceBundle | null | undefined,
): GroundedEvidence | null {
  if (!bundle?.measuredDatasetIds.length) return null;
  const citations = bundle.datasets
    .filter((dataset) => dataset.status === "measured")
    .flatMap((dataset) =>
      dataset.rows.map((row) => ({ dataset, row })),
    )
    .map(({ dataset, row }): SearchEvidenceCitation | null => {
      const url = compact(row.url, 2_000);
      if (!/^https:\/\//i.test(url)) return null;
      return {
        title: compact(
          row.title || row.domain || row.keyword || dataset.label,
          220,
        ),
        url,
        provider: dataset.providerLabel,
        sourceKind: "web" as const,
        placeId: "",
        evidenceState: "observed" as const,
        capturedAt: dataset.capturedAt,
      };
    })
    .filter((item): item is SearchEvidenceCitation => item !== null)
    .filter(
      (item, index, all) =>
        all.findIndex((candidate) => candidate.url === item.url) === index,
    )
    .slice(0, 24);
  return {
    summary: providerEvidenceDigest(bundle),
    groundingQueries: bundle.query ? [bundle.query] : [],
    citations,
    source: "provider",
  };
}

function mergeGroundedEvidence(
  primary: GroundedEvidence | null,
  provider: GroundedEvidence | null,
): GroundedEvidence | null {
  if (!primary) return provider;
  if (!provider) return primary;
  return {
    summary: `${primary.summary}\n\nLOCKED EXTERNAL PROVIDER DATASETS:\n${provider.summary}`,
    groundingQueries: [...new Set([
      ...primary.groundingQueries,
      ...provider.groundingQueries,
    ])].slice(0, 20),
    citations: [...primary.citations, ...provider.citations]
      .filter(
        (item, index, all) =>
          all.findIndex((candidate) => candidate.url === item.url) === index,
      )
      .slice(0, 32),
    source: "combined",
  };
}

async function providerEvidenceHash(
  bundle?: ProviderEvidenceBundle | null,
) {
  if (!bundle?.measuredDatasetIds.length) return "";
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(bundle)),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

type AnalyzerConfig = {
  id: Exclude<SearchEvidenceAIProviderId, "auto" | "gemini">;
  label: string;
  model: string;
  apiKey: string;
  baseUrl: string;
  kind: "anthropic" | "ollama" | "openai-compatible";
  authType?: "bearer" | "x-api-key" | "none";
};

function analyzerConfig(
  provider: Exclude<SearchEvidenceAIProviderId, "auto" | "gemini">,
  primaryConnection?: ResolvedAIConnection | null,
): AnalyzerConfig {
  if (primaryConnection?.providerId === provider) {
    return {
      id: provider,
      label: primaryConnection.providerLabel,
      model: primaryConnection.model,
      apiKey: primaryConnection.apiKey,
      baseUrl: primaryConnection.baseUrl,
      kind:
        provider === "anthropic"
          ? "anthropic"
          : provider === "ollama" || provider === "ollama-cloud"
            ? "ollama"
            : "openai-compatible",
      authType: primaryConnection.authType,
    };
  }
  const configs: Record<typeof provider, AnalyzerConfig> = {
    openai: {
      id: "openai",
      label: "OpenAI",
      model: runtimeValue("OPENAI_SEARCH_MODEL") || runtimeValue("OPENAI_MODEL") || "gpt-5-mini",
      apiKey: runtimeValue("OPENAI_API_KEY"),
      baseUrl: "https://api.openai.com/v1",
      kind: "openai-compatible",
    },
    anthropic: {
      id: "anthropic",
      label: "Anthropic",
      model: runtimeValue("ANTHROPIC_MODEL") || "claude-sonnet-4-5",
      apiKey: runtimeValue("ANTHROPIC_API_KEY"),
      baseUrl: "https://api.anthropic.com/v1",
      kind: "anthropic",
    },
    deepseek: {
      id: "deepseek",
      label: "DeepSeek",
      model: runtimeValue("DEEPSEEK_MODEL") || "deepseek-v4-flash",
      apiKey: runtimeValue("DEEPSEEK_API_KEY"),
      baseUrl: runtimeValue("DEEPSEEK_BASE_URL") || "https://api.deepseek.com",
      kind: "openai-compatible",
    },
    groq: {
      id: "groq",
      label: "Groq",
      model: runtimeValue("GROQ_MODEL") || "llama-3.3-70b-versatile",
      apiKey: runtimeValue("GROQ_API_KEY"),
      baseUrl: "https://api.groq.com/openai/v1",
      kind: "openai-compatible",
    },
    openrouter: {
      id: "openrouter",
      label: "OpenRouter",
      model: runtimeValue("OPENROUTER_MODEL") || "openai/gpt-4.1-mini",
      apiKey: runtimeValue("OPENROUTER_API_KEY"),
      baseUrl: "https://openrouter.ai/api/v1",
      kind: "openai-compatible",
    },
    mistral: {
      id: "mistral",
      label: "Mistral",
      model: runtimeValue("MISTRAL_MODEL") || "mistral-small-latest",
      apiKey: runtimeValue("MISTRAL_API_KEY"),
      baseUrl: "https://api.mistral.ai/v1",
      kind: "openai-compatible",
    },
    "ollama-cloud": {
      id: "ollama-cloud",
      label: "Ollama Cloud",
      model: runtimeValue("OLLAMA_CLOUD_MODEL") || runtimeValue("OLLAMA_MODEL"),
      apiKey: runtimeValue("OLLAMA_CLOUD_API_KEY") || runtimeValue("OLLAMA_API_KEY"),
      baseUrl: runtimeValue("OLLAMA_CLOUD_HOST") || "https://ollama.com",
      kind: "ollama",
    },
    ollama: {
      id: "ollama",
      label: "Local Ollama",
      model: runtimeValue("OLLAMA_MODEL"),
      apiKey: runtimeValue("OLLAMA_API_KEY"),
      baseUrl: runtimeValue("OLLAMA_HOST") || "http://127.0.0.1:11434",
      kind: "ollama",
    },
    custom: {
      id: "custom",
      label: "Custom AI gateway",
      model: runtimeValue("CUSTOM_AI_MODEL"),
      apiKey: runtimeValue("CUSTOM_AI_API_KEY"),
      baseUrl: runtimeValue("CUSTOM_AI_BASE_URL"),
      kind: "openai-compatible",
      authType: ["none", "x-api-key"].includes(runtimeValue("CUSTOM_AI_AUTH_TYPE"))
        ? (runtimeValue("CUSTOM_AI_AUTH_TYPE") as "none" | "x-api-key")
        : "bearer",
    },
  };
  return configs[provider];
}

function responseText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value
      .map((item) =>
        typeof item === "string"
          ? item
          : item && typeof item === "object" && "text" in item
            ? String(item.text || "")
            : "",
      )
      .join("\n");
  }
  return "";
}

function trimBaseUrl(value: string) {
  return value.replace(/\/+$/, "");
}

async function callAnalyzer(config: AnalyzerConfig, system: string, prompt: string) {
  if (!config.model) {
    throw new Error(`Choose a ${config.label} model in the private runtime environment.`);
  }
  if (!config.baseUrl) {
    throw new Error(`Add the ${config.label} base URL to the private runtime environment.`);
  }
  if (config.id !== "ollama" && config.authType !== "none" && !config.apiKey) {
    throw new Error(`Connect ${config.label} before selecting it for the evidence brief.`);
  }
  if (config.kind === "anthropic") {
    const response = await fetch(`${trimBaseUrl(config.baseUrl)}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": config.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: config.model,
        max_tokens: 2_500,
        system,
        messages: [{ role: "user", content: prompt }],
      }),
      signal: AbortSignal.timeout(90_000),
    });
    const payload = (await response.json()) as {
      content?: unknown;
      error?: { message?: string };
    };
    if (!response.ok) {
      throw new Error(`${config.label} returned HTTP ${response.status}${payload.error?.message ? `: ${payload.error.message}` : ""}. No local result was substituted.`);
    }
    return responseText(payload.content);
  }
  if (config.kind === "ollama") {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
    const response = await fetch(`${trimBaseUrl(config.baseUrl)}/api/chat`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: config.model,
        stream: false,
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(180_000),
    });
    const payload = (await response.json()) as {
      message?: { content?: string };
      error?: string;
    };
    if (!response.ok) {
      throw new Error(`${config.label} returned HTTP ${response.status}${payload.error ? `: ${payload.error}` : ""}. No local result was substituted.`);
    }
    return responseText(payload.message?.content);
  }
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (config.authType === "x-api-key") headers["x-api-key"] = config.apiKey;
  else if (config.authType !== "none") headers.Authorization = `Bearer ${config.apiKey}`;
  if (config.id === "openrouter") headers["X-Title"] = "Growth OS Search Evidence";
  const response = await fetch(`${trimBaseUrl(config.baseUrl)}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: prompt },
      ],
      stream: false,
    }),
    signal: AbortSignal.timeout(90_000),
  });
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: unknown } }>;
    error?: { message?: string } | string;
  };
  if (!response.ok) {
    const error = typeof payload.error === "string" ? payload.error : payload.error?.message;
    throw new Error(`${config.label} returned HTTP ${response.status}${error ? `: ${error}` : ""}. No local result was substituted.`);
  }
  return responseText(payload.choices?.[0]?.message?.content);
}

function lockedEvidencePrompt(
  business: Business,
  evidence: GroundedEvidence,
  queries: SearchEvidenceQuery[],
) {
  return [
    `BUSINESS: ${business.name}`,
    `CATEGORY: ${business.category}`,
    `MARKET: ${business.city}, ${business.country}`,
    `WEBSITE: ${business.website || "not supplied"}`,
    "",
    "LOCKED GOOGLE EVIDENCE BRIEF:",
    evidence.summary,
    "",
    "ATTRIBUTED SOURCES (use only these source numbers):",
    ...evidence.citations.map(
      (citation, index) =>
        `[${index + 1}] ${citation.provider} · ${citation.title} · ${citation.url}`,
    ),
    "",
    "BUYER-LANGUAGE QUERIES:",
    ...queries.map((query, index) => `${index + 1}. ${query.query}`),
    "",
    "Write a concise English decision brief with MARKET SNAPSHOT, COMPETITOR PATTERNS, QUERY OPPORTUNITIES, EVIDENCE GAPS, and NEXT MANUAL CHECKS.",
    "Cite sources inline only as [1], [2], etc. Never add a URL, source, company fact, ranking, rating, or metric that is absent above.",
  ].join("\n");
}

async function analyzeLockedEvidence(
  provider: Exclude<SearchEvidenceAIProviderId, "auto" | "gemini">,
  business: Business,
  evidence: GroundedEvidence,
  queries: SearchEvidenceQuery[],
  primaryConnection?: ResolvedAIConnection | null,
) {
  const config = analyzerConfig(provider, primaryConnection);
  const summary = compact(
    await callAnalyzer(
      config,
      "You are the evidence-bounded competitor analyst inside Growth OS. The supplied Google source bundle is immutable. Do not browse, infer missing facts, or invent citations. Search-intent adjectives are hypotheses, not superiority claims.",
      lockedEvidencePrompt(business, evidence, queries),
    ),
    8_000,
  );
  if (!summary) {
    throw new Error(`${config.label} returned no evidence brief. No local result was substituted.`);
  }
  return { summary, model: config.model, label: config.label };
}

function priorGroundedEvidence(
  previousWorkspace: SearchEvidenceWorkspace | null | undefined,
): GroundedEvidence | null {
  const recorded = (previousWorkspace?.queries || []).flatMap((query) =>
    (query.observations || []).map((observation) => ({ query, observation })),
  );
  if (recorded.length) {
    return {
      summary: [
        "Operator-captured Google evidence:",
        ...recorded.map(
          ({ query, observation }, index) =>
            `${index + 1}. Query “${query.query}” showed ${observation.businessName} as ${observation.positionLabel} (${observation.resultType})${observation.answerExcerpt ? ` · visible AI answer excerpt: ${observation.answerExcerpt}` : ""}.`,
        ),
      ].join("\n"),
      groundingQueries: recorded.map(({ query }) => query.query).slice(0, 12),
      citations: recorded
        .map(({ observation }) => ({
          title:
            observation.sourceTitle ||
            `${observation.businessName} · ${observation.positionLabel}`,
          url: observation.resultUrl || observation.sourceUrl,
          provider:
            observation.resultType === "ai-overview"
              ? "Google AI Overview"
              : observation.resultType === "maps"
                ? "Google Maps"
                : "Google Search",
          sourceKind: "recorded-evidence" as const,
          placeId: "",
          evidenceState: "observed" as const,
          capturedAt: observation.observedAt,
        }))
        .filter((citation) => /^https:\/\//i.test(citation.url))
        .filter(
          (citation, index, all) =>
            all.findIndex((candidate) => candidate.url === citation.url) === index,
        )
        .slice(0, 24),
      source: "recorded",
    };
  }
  const citations = (previousWorkspace?.citations || []).filter(
    (citation) => /^https:\/\//i.test(citation.url),
  );
  if (!previousWorkspace?.summary || !citations.length) return null;
  return {
    summary: previousWorkspace.summary,
    groundingQueries: previousWorkspace.groundingQueries || [],
    citations,
    source: "recorded",
  };
}

function manualWorkspace(
  business: Business,
  generatedAt: string,
  baseQueries: SearchEvidenceQuery[],
): SearchEvidenceWorkspace {
  const locale = searchLocale(business);
  return {
    schemaVersion: "1.1",
    status: "manual-ready",
    generatedAt,
    generator: "local-rules",
    aiProvider: "auto",
    providerLabel: "No grounded AI provider connected",
    groundingMode: "manual",
    groundingProvider: "Operator verification",
    citationPolicy: "No AI citations are present. Record only sources the operator opens and observes.",
    model: "Immediate manual verification",
    market: [business.city, business.country].filter(Boolean).join(", "),
    locale: locale.locale,
    summary:
      "Growth OS prepared buyer-language Google and Maps searches for manual verification. Opening a search does not create ranking evidence; record only what you actually observe.",
    analysisState: "calculated",
    evidenceBoundary:
      "These are search hypotheses, not keyword-volume, rank, traffic, quality, taste, or superiority claims. Connect Gemini for Search/Maps grounding, use DataForSEO for measured positions, or record an exact result from the linked Google page.",
    groundingQueries: [],
    queries: baseQueries,
    citations: [],
  };
}

const normalizedMentionText = (value: unknown) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function geminiAppCitationUrls(sourceUrls: string | string[], reportText: string) {
  const supplied = Array.isArray(sourceUrls) ? sourceUrls.join("\n") : sourceUrls;
  const matches = `${supplied || ""}\n${reportText}`.match(/https:\/\/[^\s<>"'`\])}]+/gi) || [];
  const seen = new Set<string>();
  const output: string[] = [];
  for (const raw of matches) {
    try {
      const url = new URL(raw.replace(/[.,;:!?]+$/g, ""));
      if (url.protocol !== "https:" || /^(?:www\.)?gemini\.google\.com$/i.test(url.hostname)) continue;
      url.hash = "";
      if (seen.has(url.href)) continue;
      seen.add(url.href);
      output.push(url.href);
    } catch {}
    if (output.length >= 24) break;
  }
  return output;
}

export function importGeminiAppResearchWorkspace(input: {
  business: Business;
  reportText: string;
  sourceUrls: string | string[];
  observedBy: string;
  previousWorkspace?: SearchEvidenceWorkspace | null;
}): SearchEvidenceWorkspace {
  const generatedAt = new Date().toISOString();
  const reportText = String(input.reportText || "")
    .replace(/\r/g, "")
    .replace(/[\t ]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 12_000);
  if (reportText.length < 40) {
    throw new Error("Paste the reviewed Gemini App research report before importing it.");
  }
  const sourceUrls = geminiAppCitationUrls(input.sourceUrls, reportText);
  if (!sourceUrls.length) {
    throw new Error(
      "Paste at least one exact https source URL cited by the Gemini report. The Gemini conversation URL is not source evidence.",
    );
  }
  const locale = searchLocale(input.business);
  const base = input.previousWorkspace || manualWorkspace(
    input.business,
    generatedAt,
    queriesFor(input.business, generatedAt),
  );
  const targetBusinessName = compact(input.business.name, 180);
  const targetMentioned = Boolean(
    targetBusinessName &&
      normalizedMentionText(reportText).includes(normalizedMentionText(targetBusinessName)),
  );
  const citations: SearchEvidenceCitation[] = sourceUrls.map((url) => ({
    title: new URL(url).hostname.replace(/^www\./i, ""),
    url,
    provider: "Gemini App citation · operator reviewed",
    sourceKind: "gemini-app",
    placeId: "",
    evidenceState: "observed",
    capturedAt: generatedAt,
  }));
  const queries = base.queries.length
    ? base.queries
    : queriesFor(input.business, generatedAt);
  return {
    ...base,
    schemaVersion: "1.1",
    status: "verified",
    generatedAt,
    generator: "operator-imported",
    aiProvider: "gemini",
    providerLabel: "Gemini App · operator reviewed",
    groundingMode: "gemini-app",
    groundingProvider: "Gemini App report pasted and reviewed by the operator",
    citationPolicy:
      "Only exact source URLs pasted from the reviewed Gemini report are retained. Growth OS did not scrape the Gemini UI or add citations.",
    model: "Gemini App · operator-selected mode",
    market: [input.business.city, input.business.country].filter(Boolean).join(", "),
    locale: locale.locale,
    summary: reportText,
    analysisState: "calculated",
    evidenceBoundary:
      "This records one operator-reviewed Gemini App run. Mentioned/not mentioned applies only to this pasted run and is not a durable AI visibility score, ranking, recommendation, traffic or market-leadership measurement.",
    groundingQueries: queries.map((query) => query.query).slice(0, 20),
    queries,
    citations: [...citations, ...(base.citations || [])]
      .filter(
        (citation, index, all) =>
          all.findIndex((candidate) => candidate.url === citation.url) === index,
      )
      .slice(0, 32),
    aiAnswerObservation: {
      provider: "Gemini App",
      observedAt: generatedAt,
      observedBy: compact(input.observedBy, 180) || "workspace operator",
      targetBusinessName,
      targetMentioned,
      queryCount: queries.length,
      sourceUrlCount: sourceUrls.length,
      method: "operator-reviewed-paste",
      note: targetMentioned
        ? `${targetBusinessName} was text-matched in this imported Gemini report only.`
        : `${targetBusinessName || "The target business"} was not text-matched in this imported Gemini report; spelling and alias variants still require manual review.`,
    },
  };
}

export async function createSearchEvidenceWorkspace(
  business: Business,
  requestedProvider: SearchEvidenceAIProviderId = "auto",
  previousWorkspace?: SearchEvidenceWorkspace | null,
  primaryConnection?: ResolvedAIConnection | null,
  providerEvidence?: ProviderEvidenceBundle | null,
): Promise<SearchEvidenceWorkspace> {
  const generatedAt = new Date().toISOString();
  const locale = searchLocale(business);
  const baseQueries = queriesFor(business, generatedAt);
  const provider = primaryConnection
    ? primaryConnection.providerId
    : normalizeSearchEvidenceProvider(requestedProvider);
  const geminiKey = primaryConnection
    ? primaryConnection.providerId === "gemini"
      ? primaryConnection.apiKey
      : ""
    : runtimeValue("GEMINI_API_KEY");

  if (provider === "auto" && !geminiKey) {
    return manualWorkspace(business, generatedAt, baseQueries);
  }
  if (provider === "gemini" && !geminiKey) {
    throw new Error("Connect GEMINI_API_KEY before selecting Gemini Search + Maps grounding.");
  }

  const geminiModel =
    primaryConnection?.providerId === "gemini"
      ? primaryConnection.model
      : runtimeValue("GEMINI_GROUNDED_MODEL") ||
        runtimeValue("GEMINI_MODEL") ||
        "gemini-3.6-flash";
  const lockedProvider = providerGroundedEvidence(providerEvidence);
  const grounded = geminiKey
    ? await groundedGeminiAnalysis(
        business,
        baseQueries,
        geminiKey,
        geminiModel,
        generatedAt,
        providerEvidence,
      )
    : mergeGroundedEvidence(
        priorGroundedEvidence(previousWorkspace),
        lockedProvider,
      );

  if (!grounded) {
    throw new Error(
      "This main engine needs a locked Google evidence bundle. Open a prepared query and record the visible Search, Maps, or AI Overview result first—or choose Gemini as the main engine for official Search/Maps grounding.",
    );
  }

  const resolvedProvider = provider === "auto" ? "gemini" : provider;
  let summary = grounded.summary;
  let model = geminiModel;
  let providerLabel = "Gemini";
  let groundingMode: SearchEvidenceGroundingMode = "google-search-maps";
  let generator: SearchEvidenceWorkspace["generator"] = "provider-grounded";

  if (resolvedProvider !== "gemini") {
    const analyzed = await analyzeLockedEvidence(
      resolvedProvider,
      business,
      grounded,
      baseQueries,
      primaryConnection,
    );
    summary = analyzed.summary;
    model = analyzed.model;
    providerLabel = analyzed.label;
    groundingMode = grounded.source === "gemini" ? "google-search-maps" : "recorded-evidence";
    if (grounded.source === "provider" || grounded.source === "combined") {
      groundingMode = "provider-evidence";
    }
    generator = "evidence-bundle";
  }

  return {
    schemaVersion: "1.1",
    status: grounded.citations.length ? "grounded" : "manual-ready",
    generatedAt,
    generator,
    aiProvider: resolvedProvider,
    providerLabel,
    groundingMode,
    groundingProvider: grounded.source === "gemini"
      ? `Gemini ${geminiModel} · Google Search + Google Maps`
      : grounded.source === "provider"
        ? "Locked external provider evidence"
        : grounded.source === "combined"
          ? "Operator-recorded Google evidence + locked external provider evidence"
          : "Operator-captured Google Search, Maps or AI Overview evidence",
    citationPolicy:
      resolvedProvider === "gemini"
        ? "Citations were returned by Gemini grounding metadata."
        : grounded.source === "gemini"
          ? `${providerLabel} received a locked Gemini citation bundle and was instructed not to add sources.`
          : grounded.source === "provider"
            ? `${providerLabel} received only the locked measured provider bundle and was instructed not to add facts or sources.`
            : grounded.source === "combined"
              ? `${providerLabel} received the locked operator-recorded Google evidence and external provider bundle and was instructed not to add facts or sources.`
              : `${providerLabel} received only the operator-captured Google evidence stored in this dossier and was instructed not to add sources.`,
    model,
    market: [business.city, business.country].filter(Boolean).join(", "),
    locale: locale.locale,
    summary,
    analysisState: "calculated",
    evidenceBoundary:
      providerEvidence?.measuredDatasetIds.length
        ? "The AI interpreted the locked provider bundle and any attributed Google sources. Only provider fields explicitly stored as measured may be quoted, and only inside their retained query, market, device, target and capture-time scope. The AI did not create rankings, demand, traffic, backlinks, quality or superiority evidence."
        : "The AI interpreted attributed Google Search/Maps sources, but it did not measure exact rankings, keyword volume, traffic, quality, taste, or superiority. Open the exact query links or use a connected provider before quoting a position.",
    providerEvidenceHash: await providerEvidenceHash(providerEvidence),
    providerDatasetIds: providerEvidence?.measuredDatasetIds || [],
    groundingQueries: grounded.groundingQueries,
    queries: queriesFor(business, generatedAt, grounded.groundingQueries),
    citations: grounded.citations,
  };
}
