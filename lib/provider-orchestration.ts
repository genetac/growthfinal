import { AsyncLocalStorage } from "node:async_hooks";
import { runtimeValue } from "./runtime";
import { requestHash, type ObservationArchive, type ObservationRequest } from "./market-observations";
import {
  resolveResearchProviderCredentials,
  researchProviderConfigured,
  type ResearchProviderCredentials,
} from "./research-provider-credentials";
import type {
  Business,
  ProviderDatasetId,
  ProviderEvidenceBundle,
  ProviderEvidenceDataset,
  ProviderEvidenceScalar,
} from "./types";

const DATAFORSEO_ORIGIN = "https://api.dataforseo.com/v3";
const DATASET_ORDER: ProviderDatasetId[] = [
  "serp",
  "backlink-summary",
  "keywords",
  "anchors",
  "on-page",
  "new-lost-backlinks",
  "referring-domains",
  "backlink-competitors",
  "top-linked-pages",
  "link-gap",
];

const DATASET_DEFINITIONS: Record<
  ProviderDatasetId,
  { label: string; capability: string; freshnessDays: number }
> = {
  serp: {
    label: "Localized organic SERP",
    capability: "Exact result-window positions and observed organic competitors",
    freshnessDays: 7,
  },
  keywords: {
    label: "Ranked keyword portfolio",
    capability: "Ranked keywords, positions and provider-supplied search demand",
    freshnessDays: 8,
  },
  "backlink-summary": {
    label: "Backlink profile",
    capability: "Backlinks, referring domains, link rank and broken-link totals",
    freshnessDays: 30,
  },
  anchors: {
    label: "Anchor-text profile",
    capability: "Observed anchor text with backlink and referring-domain counts",
    freshnessDays: 30,
  },
  "referring-domains": {
    label: "Referring domains",
    capability: "Source domains linking to the target, ordered by provider rank",
    freshnessDays: 30,
  },
  "backlink-competitors": {
    label: "Backlink competitors",
    capability: "Domains sharing part of the target's backlink profile",
    freshnessDays: 30,
  },
  "link-gap": {
    label: "Link-gap candidates",
    capability: "Domains linking to measured competitors but not the target",
    freshnessDays: 30,
  },
  "top-linked-pages": {
    label: "Top linked pages",
    capability: "Target pages with the strongest measured backlink profiles",
    freshnessDays: 30,
  },
  "new-lost-backlinks": {
    label: "New and lost links",
    capability: "Thirty-day new/lost backlink and referring-domain movement",
    freshnessDays: 7,
  },
  "on-page": {
    label: "External OnPage verification",
    capability: "Provider-side page crawl, checks and page-level SEO signals",
    freshnessDays: 14,
  },
};

type BlueprintProfile = ProviderEvidenceBundle["profile"];

type DataForSeoTask = {
  id?: string;
  status_code?: number;
  status_message?: string;
  cost?: number;
  result?: Array<Record<string, unknown>>;
};

type DataForSeoResponse = {
  status_code?: number;
  status_message?: string;
  cost?: number;
  tasks_count?: number;
  tasks_error?: number;
  tasks?: DataForSeoTask[];
};

type DataForSeoCall = {
  endpoint: string;
  taskId: string;
  costUsd: number;
  result: Array<Record<string, unknown>>;
  /** The scan-archive observation this answer is (reused: taken from the archive, no request made). */
  observation?: { id: string; capturedAt: string; reused: boolean };
};

// ---- scan archive (Growth Decisions phase A) -----------------------------------------------------------------------
// A run started with an archive writes every DataForSEO answer to it and reuses a fresh market answer to the exact same
// request instead of paying again. Runs without an archive behave as before.
const archiveContext = new AsyncLocalStorage<ObservationArchive>();
export const DATAFORSEO_ADAPTER_VERSION = "dataforseo-live-1";
const PATH_DATASET: Array<[RegExp, ProviderDatasetId]> = [
  [/^serp\/google\/organic\//, "serp"], [/^dataforseo_labs\/google\/ranked_keywords/, "keywords"], [/^backlinks\/summary/, "backlink-summary"],
  [/^backlinks\/anchors/, "anchors"], [/^backlinks\/referring_domains/, "referring-domains"], [/^backlinks\/competitors/, "backlink-competitors"],
  [/^backlinks\/domain_pages_summary/, "top-linked-pages"], [/^backlinks\/domain_intersection/, "link-gap"], [/^backlinks\/(history|timeseries|bulk_new_lost)/, "new-lost-backlinks"],
  [/^on_page\//, "on-page"],
];
/** What an archived DataForSEO request is about, for search and reuse. Public market data only. */
export function dataForSeoObservationRequest(path: string, task: Record<string, unknown>): ObservationRequest {
  const clean = path.replace(/^\/+/, "");
  const datasetId = PATH_DATASET.find(([re]) => re.test(clean))?.[1];
  const labs = /^dataforseo_labs\/google\/keyword_(overview|ideas)/.exec(clean);
  const def = datasetId ? DATASET_DEFINITIONS[datasetId] : labs ? { freshnessDays: 30 } : null;
  const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
  const excluded = Array.isArray(task.exclude_targets) ? str(task.exclude_targets[0]) : "";
  const [subjectKind, subjectKey]: [ObservationRequest["subjectKind"], string] =
    task.keyword !== undefined ? ["query", str(task.keyword)]
      : task.url !== undefined ? ["url", str(task.url)]
        : task.target !== undefined ? ["domain", str(task.target)]
          : excluded ? ["domain", excluded] : ["area", clean];
  return {
    provider: "dataforseo", endpoint: clean, capability: datasetId ?? (labs ? `keyword-${labs[1]}` : clean), adapterVersion: DATAFORSEO_ADAPTER_VERSION, scope: "market",
    subjectKind, subjectKey, locationCode: str(task.location_code ?? task.location_name), language: str(task.language_code ?? task.language_name), device: str(task.device),
    request: task, freshnessDays: def?.freshnessDays ?? 7,
  };
}
/** Run provider work with the scan archive attached. */
export function withObservationArchive<T>(archive: ObservationArchive | undefined, fn: () => Promise<T>): Promise<T> {
  return archive ? archiveContext.run(archive, fn) : fn();
}

class DataForSeoRequestError extends Error {
  endpoint: string;
  taskId: string;
  costUsd: number;

  constructor(
    message: string,
    input: { endpoint: string; taskId?: string; costUsd?: number },
  ) {
    super(message);
    this.name = "DataForSeoRequestError";
    this.endpoint = input.endpoint;
    this.taskId = input.taskId || "";
    this.costUsd = input.costUsd || 0;
  }
}

type SerpRun = {
  dataset: ProviderEvidenceDataset;
  visibility: number | null;
  competitors: string[];
};

export type ProviderBlueprintResult = {
  bundle: ProviderEvidenceBundle;
  visibility: number | null;
  authority: number | null;
  competitors: string[];
};

const text = (value: unknown, limit = 500) =>
  String(value ?? "").replace(/\s+/g, " ").trim().slice(0, limit);

const number = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const integer = (value: unknown) => {
  const parsed = number(value);
  return parsed === null ? null : Math.round(parsed);
};

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const array = (value: unknown): Array<Record<string, unknown>> =>
  Array.isArray(value)
    ? value.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object" && !Array.isArray(item)),
      )
    : [];

const scalarRow = (
  value: Record<string, ProviderEvidenceScalar | undefined>,
) =>
  Object.fromEntries(
    Object.entries(value).filter(
      ([, item]) => item !== undefined && item !== "",
    ),
  ) as Record<string, ProviderEvidenceScalar>;

const addDays = (iso: string, days: number) =>
  new Date(new Date(iso).getTime() + days * 86_400_000).toISOString();

const dateOnly = (date: Date) => date.toISOString().slice(0, 10);

function targetDomain(business: Business) {
  if (!business.website) return "";
  try {
    return new URL(
      /^https?:\/\//i.test(business.website)
        ? business.website
        : `https://${business.website}`,
    ).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

function marketSettings(business: Business) {
  const country = business.country.trim().toLowerCase();
  const countryAliases: Record<string, string> = {
    lithuania: "lt",
    lietuva: "lt",
    latvia: "lv",
    estonia: "ee",
    poland: "pl",
    germany: "de",
    france: "fr",
    spain: "es",
    italy: "it",
    ireland: "ie",
    "united kingdom": "uk",
    uk: "uk",
    "united states": "us",
    usa: "us",
  };
  const countryCode = /^[a-z]{2}$/.test(country)
    ? country
    : countryAliases[country] || "";
  return {
    query: `${business.category || "local business"} ${business.city || business.country}`.trim(),
    market: [business.city, business.country].filter(Boolean).join(", "),
    location:
      [business.city, business.country].filter(Boolean).join(",") || runtimeValue("DATAFORSEO_LOCATION_NAME"),
    language:
      ({lt:"lt",lv:"lv",ee:"et",pl:"pl",de:"de",fr:"fr",es:"es",it:"it",ie:"en",uk:"en",us:"en"} as Record<string,string>)[countryCode] || runtimeValue("DATAFORSEO_LANGUAGE_CODE") || "en",
    countryCode,
  };
}

function emptyDataset(
  id: ProviderDatasetId,
  input: {
    providerId?: string;
    providerLabel?: string;
    endpoint?: string;
    target?: string;
    query?: string;
    location?: string;
    language?: string;
    status?: ProviderEvidenceDataset["status"];
    note: string;
    attempts?: ProviderEvidenceDataset["attempts"];
    taskId?: string;
    costUsd?: number;
    creditUnits?: number | null;
  },
): ProviderEvidenceDataset {
  const capturedAt = new Date().toISOString();
  const definition = DATASET_DEFINITIONS[id];
  return {
    id,
    label: definition.label,
    capability: definition.capability,
    providerId: input.providerId || "none",
    providerLabel: input.providerLabel || "No capable provider completed",
    status: input.status || "not-measured",
    evidenceState: "not-measured",
    source: "No provider response",
    endpoint: input.endpoint || "",
    target: input.target || "",
    query: input.query || "",
    location: input.location || "",
    language: input.language || "",
    device: id === "serp" || id === "on-page" ? "desktop" : "database",
    capturedAt,
    freshUntil: capturedAt,
    taskId: input.taskId || "",
    costUsd: input.costUsd || 0,
    creditUnits: input.creditUnits ?? null,
    itemCount: 0,
    metrics: {},
    rows: [],
    attempts: input.attempts || [],
    note: input.note,
  };
}

function measuredDataset(
  id: ProviderDatasetId,
  input: {
    providerId: string;
    providerLabel: string;
    endpoint: string;
    source: string;
    target: string;
    query?: string;
    location?: string;
    language?: string;
    device?: ProviderEvidenceDataset["device"];
    taskId?: string;
    costUsd?: number;
    creditUnits?: number | null;
    metrics?: Record<string, ProviderEvidenceScalar>;
    rows?: Array<Record<string, ProviderEvidenceScalar>>;
    attempts?: ProviderEvidenceDataset["attempts"];
    note: string;
    observation?: DataForSeoCall["observation"];
  },
): ProviderEvidenceDataset {
  const reused = input.observation?.reused === true;
  const capturedAt = reused ? input.observation!.capturedAt : new Date().toISOString();
  const definition = DATASET_DEFINITIONS[id];
  const rows = input.rows || [];
  return {
    id,
    label: definition.label,
    capability: definition.capability,
    providerId: input.providerId,
    providerLabel: input.providerLabel,
    status: "measured",
    evidenceState: "measured",
    source: input.source,
    endpoint: input.endpoint,
    target: input.target,
    query: input.query || "",
    location: input.location || "",
    language: input.language || "",
    device: input.device || "database",
    capturedAt,
    freshUntil: addDays(capturedAt, definition.freshnessDays),
    taskId: input.taskId || "",
    costUsd: input.costUsd || 0,
    creditUnits: input.creditUnits ?? null,
    itemCount: rows.length,
    metrics: input.metrics || {},
    rows,
    attempts: input.attempts || [
      {
        providerId: input.providerId,
        status: "completed",
        detail: reused ? `Reused from the scan archive (captured ${capturedAt}); no provider request was made.` : "Provider returned a valid live response.",
      },
    ],
    note: reused ? `${input.note} Reused from the scan archive; captured ${capturedAt}.` : input.note,
    ...(input.observation ? { observationId: input.observation.id, reusedFrom: reused ? capturedAt : undefined } : {}),
  };
}

function dataForSeoConfigured(credentials: ResearchProviderCredentials) {
  return researchProviderConfigured("dataforseo", credentials);
}

async function dataForSeoLive(
  path: string,
  task: Record<string, unknown>,
  credentials: ResearchProviderCredentials,
): Promise<DataForSeoCall> {
  const tasks = [task];
  if (tasks.length !== 1) {
    throw new Error("DataForSEO Live requests must contain exactly one task.");
  }
  const endpoint = `${DATAFORSEO_ORIGIN}/${path.replace(/^\/+/, "")}`;
  const archive = archiveContext.getStore();
  const observed = archive ? dataForSeoObservationRequest(path, task) : null;
  const hash = observed ? await requestHash(observed) : "";
  if (archive && observed) {
    const now = new Date().toISOString();
    const hit = await archive.reusable(hash, now).catch(() => null);
    const raw = hit?.raw as DataForSeoTask | undefined;
    if (hit && raw && Array.isArray(raw.result)) {
      await archive.reused(hit.observation, now).catch(() => undefined);
      return { endpoint, taskId: hit.observation.taskId, costUsd: 0, result: raw.result, observation: { id: hit.observation.id, capturedAt: hit.observation.capturedAt, reused: true } };
    }
  }
  const login = credentials.dataforseo.login;
  const password = credentials.dataforseo.password;
  if (!login || !password) throw new Error("DataForSEO credentials are not configured.");
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${login}:${password}`)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(tasks),
    signal: AbortSignal.timeout(45_000),
  });
  const payload = (await response.json().catch(() => ({}))) as DataForSeoResponse;
  const completed = payload.tasks?.[0];
  const reportedCost = Number(completed?.cost ?? payload.cost ?? 0) || 0;
  const failure = (message: string) =>
    new DataForSeoRequestError(message, {
      endpoint,
      taskId: completed?.id,
      costUsd: reportedCost,
    });
  if (!response.ok) {
    throw failure(`DataForSEO returned HTTP ${response.status}.`);
  }
  if (payload.status_code !== undefined && payload.status_code !== 20000) {
    throw failure(
      `DataForSEO request failed (${payload.status_code}): ${payload.status_message || "unknown error"}`,
    );
  }
  if (payload.tasks_count !== undefined && payload.tasks_count !== 1) {
    throw failure("DataForSEO returned an unexpected Live task count.");
  }
  if (!completed || completed.status_code !== 20000) {
    throw failure(
      `DataForSEO task failed${completed?.status_code ? ` (${completed.status_code})` : ""}: ${completed?.status_message || "missing task result"}`,
    );
  }
  const call: DataForSeoCall = {
    endpoint,
    taskId: completed.id || "",
    costUsd: reportedCost,
    result: completed.result || [],
  };
  if (archive && observed) {
    // A paid answer is returned even if archiving fails; the dataset then says it was not archived.
    try {
      const first = call.result[0] as Record<string, unknown> | undefined;
      const items = Array.isArray(first?.items) ? (first!.items as unknown[]) : call.result;
      const o = await archive.record(observed, { hash, raw: completed, rows: items.slice(0, 500), itemCount: Number(first?.items_count ?? first?.total_count ?? items.length) || items.length, costUsd: reportedCost, taskId: call.taskId, capturedAt: new Date().toISOString() });
      call.observation = { id: o.id, capturedAt: o.capturedAt, reused: false };
    } catch {
      call.observation = undefined;
    }
  }
  return call;
}

/** One DataForSEO Live request for other adapters (keyword discovery); archived when run inside withObservationArchive. */
export async function dataForSeoRequest(path: string, task: Record<string, unknown>, credentials: ResearchProviderCredentials) {
  return dataForSeoLive(path, task, credentials);
}
export { DataForSeoRequestError };

function serpRows(items: Array<Record<string, unknown>>) {
  return items
    .filter((item) => text(item.type) === "organic" || !item.type)
    .map((item) => {
      const url = text(item.url || item.link, 2_000);
      let domain = text(item.domain, 240).replace(/^www\./i, "");
      if (!domain && /^https?:\/\//i.test(url)) {
        try {
          domain = new URL(url).hostname.replace(/^www\./i, "");
        } catch {
          domain = "";
        }
      }
      return scalarRow({
        position: integer(item.rank_absolute ?? item.position),
        domain,
        title: text(item.title, 300),
        url,
      });
    })
    .filter((row) => row.domain || row.url)
    .slice(0, 20);
}

function serpOutcome(
  dataset: ProviderEvidenceDataset,
  domain: string,
): SerpRun {
  const rows = dataset.rows;
  const own = rows.find((row) =>
    domain && text(row.domain).toLowerCase().endsWith(domain.toLowerCase()),
  );
  const ownPosition = integer(own?.position);
  return {
    dataset: {
      ...dataset,
      metrics: {
        ...dataset.metrics,
        ownOrganicPosition: ownPosition,
        resultWindow: rows.length,
        targetFound: ownPosition !== null,
      },
    },
    visibility:
      !domain
        ? null
        : ownPosition === null
          ? 0
          : clamp(100 - ownPosition * 3, 0, 100),
    competitors: rows
      .map((row) => text(row.domain, 240))
      .filter(
        (candidate, index, all) =>
          candidate &&
          !candidate.endsWith(domain) &&
          all.indexOf(candidate) === index,
      )
      .slice(0, 8),
  };
}

async function dataForSeoSerp(
  business: Business,
  domain: string,
  credentials: ResearchProviderCredentials,
): Promise<SerpRun> {
  const market = marketSettings(business);
  const response = await dataForSeoLive("serp/google/organic/live/advanced", {
    keyword: market.query,
    location_name: market.location,
    language_code: market.language,
    device: "desktop",
    depth: 20,
  }, credentials);
  const firstResult = response.result[0] || {};
  const rows = serpRows(array(firstResult.items));
  return serpOutcome(
    measuredDataset("serp", {
      providerId: "dataforseo",
      providerLabel: "DataForSEO",
      endpoint: response.endpoint,
      source: "DataForSEO Google Organic Live Advanced",
      target: domain,
      query: market.query,
      location: market.location,
      language: market.language,
      device: "desktop",
      taskId: response.taskId,
      costUsd: response.costUsd,
      observation: response.observation,
      rows,
      metrics: {
        returnedOrganicResults: rows.length,
      },
      note:
        "A localized desktop result-window snapshot. Position is exact only for this query, location, language, device and capture time.",
    }),
    domain,
  );
}

async function serpApiSerp(
  business: Business,
  domain: string,
  credentials: ResearchProviderCredentials,
): Promise<SerpRun> {
  const key = credentials.serpapi.apiKey;
  if (!key) throw new Error("SERPAPI_API_KEY is not configured.");
  const market = marketSettings(business);
  const params = new URLSearchParams({
    api_key: key,
    engine: "google",
    q: market.query,
    location: market.market,
    hl: market.language,
    device: "desktop",
    output: "json",
  });
  if (market.countryCode) params.set("gl", market.countryCode);
  const response = await fetch(`https://serpapi.com/search.json?${params}`, {
    signal: AbortSignal.timeout(45_000),
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok || payload.error) {
    throw new Error(
      `SerpApi returned ${response.status}${payload.error ? `: ${text(payload.error, 240)}` : ""}`,
    );
  }
  const metadata = record(payload.search_metadata);
  if (metadata.status && text(metadata.status).toLowerCase() !== "success") {
    throw new Error(`SerpApi search status was ${text(metadata.status)}.`);
  }
  const rows = serpRows(array(payload.organic_results));
  return serpOutcome(
    measuredDataset("serp", {
      providerId: "serpapi",
      providerLabel: "SerpApi",
      endpoint: "https://serpapi.com/search.json",
      source: "SerpApi Google Search API",
      target: domain,
      query: market.query,
      location: market.market,
      language: market.language,
      device: "desktop",
      taskId: text(metadata.id, 180),
      creditUnits: 1,
      rows,
      metrics: { returnedOrganicResults: rows.length },
      note:
        "One SerpApi search credit was used. The API did not return a USD task cost; position is scoped to this exact snapshot.",
    }),
    domain,
  );
}

async function valueSerp(
  business: Business,
  domain: string,
  credentials: ResearchProviderCredentials,
): Promise<SerpRun> {
  const key = credentials.valueserp.apiKey;
  if (!key) throw new Error("VALUESERP_API_KEY is not configured.");
  const market = marketSettings(business);
  const params = new URLSearchParams({
    api_key: key,
    q: market.query,
    location: market.market,
    hl: market.language,
    output: "json",
  });
  if (market.countryCode) params.set("gl", market.countryCode);
  const response = await fetch(`https://api.valueserp.com/search?${params}`, {
    signal: AbortSignal.timeout(45_000),
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  const requestInfo = record(payload.request_info);
  if (!response.ok || requestInfo.success === false) {
    throw new Error(
      `VALUE SERP returned ${response.status}${requestInfo.message ? `: ${text(requestInfo.message, 240)}` : ""}`,
    );
  }
  const rows = serpRows(array(payload.organic_results));
  return serpOutcome(
    measuredDataset("serp", {
      providerId: "valueserp",
      providerLabel: "VALUE SERP",
      endpoint: "https://api.valueserp.com/search",
      source: "VALUE SERP Google Search API",
      target: domain,
      query: market.query,
      location: market.market,
      language: market.language,
      device: "desktop",
      taskId: text(requestInfo.request_id, 180),
      creditUnits: 1,
      rows,
      metrics: { returnedOrganicResults: rows.length },
      note:
        "One VALUE SERP search credit was used. The API did not return a USD task cost; position is scoped to this exact snapshot.",
    }),
    domain,
  );
}

function serpProviderOrder() {
  const supported = ["dataforseo", "serpapi", "valueserp"];
  const configured = text(runtimeValue("GROWTH_OS_SERP_PROVIDER_ORDER"), 200)
    .toLowerCase()
    .split(",")
    .map((item) => item.trim())
    .filter((item) => supported.includes(item));
  return [...new Set([...configured, ...supported])];
}

async function runSerpRouter(
  business: Business,
  domain: string,
  credentials: ResearchProviderCredentials,
  budget?: {reserve:()=>boolean;settle:(cost:number)=>void;release?:()=>void},
): Promise<SerpRun> {
  const attempts: ProviderEvidenceDataset["attempts"] = [];
  const runners = {
    dataforseo: () => dataForSeoSerp(business, domain, credentials),
    serpapi: () => serpApiSerp(business, domain, credentials),
    valueserp: () => valueSerp(business, domain, credentials),
  } as const;
  const configured = {
    dataforseo: researchProviderConfigured("dataforseo", credentials),
    serpapi: researchProviderConfigured("serpapi", credentials),
    valueserp: researchProviderConfigured("valueserp", credentials),
  } as const;
  for (const provider of serpProviderOrder()) {
    const key = provider as keyof typeof runners;
    if (!configured[key]) {
      attempts.push({
        providerId: key,
        status: "not-configured",
        detail: "No private credential is configured.",
      });
      continue;
    }
    if (budget && !budget.reserve()) {
      attempts.push({providerId:key,status:'failed',detail:'Skipped before request: provider budget is reserved or exhausted.'});
      break;
    }
    try {
      const result = await runners[key]();
      budget?.settle(result.dataset.costUsd);
      if (result.dataset.reusedFrom) budget?.release?.(); // taken from the scan archive: not a provider request
      const completedCost = result.dataset.costUsd;
      result.dataset.costUsd = completedCost + attempts.reduce(
        (total, attempt) => total + (attempt.costUsd || 0),
        0,
      );
      result.dataset.attempts = [
        ...attempts,
        {
          providerId: key,
          status: "completed",
          detail: result.dataset.reusedFrom
            ? `Reused from the scan archive (captured ${result.dataset.reusedFrom}); no provider request was made.`
            : "This provider supplied the canonical SERP snapshot.",
          taskId: result.dataset.taskId,
          costUsd: completedCost,
        },
      ];
      return result;
    } catch (error) {
      const providerError =
        error instanceof DataForSeoRequestError ? error : null;
      budget?.settle(providerError?.costUsd || 0);
      attempts.push({
        providerId: key,
        status: "failed",
        detail: error instanceof Error ? error.message : "Request failed.",
        taskId: providerError?.taskId,
        costUsd: providerError?.costUsd,
      });
    }
  }
  const market = marketSettings(business);
  return {
    dataset: emptyDataset("serp", {
      target: domain,
      query: market.query,
      location: market.market,
      language: market.language,
      attempts,
      costUsd: attempts.reduce(
        (total, attempt) => total + (attempt.costUsd || 0),
        0,
      ),
      note:
        "No SERP provider completed. Rankings and named organic competitors remain not measured; Growth OS did not substitute AI output.",
    }),
    visibility: null,
    competitors: [],
  };
}

function baseDataForSeoInput(
  business: Business,
  domain: string,
  id: ProviderDatasetId,
  call: DataForSeoCall,
) {
  const market = marketSettings(business);
  return {
    providerId: "dataforseo",
    providerLabel: "DataForSEO",
    endpoint: call.endpoint,
    source: `DataForSEO ${DATASET_DEFINITIONS[id].label}`,
    target: domain,
    location: market.location,
    language: market.language,
    taskId: call.taskId,
    costUsd: call.costUsd,
    observation: call.observation,
  };
}

async function backlinkSummary(business: Business, domain: string, credentials: ResearchProviderCredentials) {
  const call = await dataForSeoLive("backlinks/summary/live", {
    target: domain,
    include_subdomains: true,
    exclude_internal_backlinks: true,
    rank_scale: "one_hundred",
  }, credentials);
  const result = call.result[0] || {};
  const metrics = scalarRow({
    rank: integer(result.rank),
    backlinks: integer(result.backlinks),
    referringDomains: integer(result.referring_domains),
    referringMainDomains: integer(result.referring_main_domains),
    referringPages: integer(result.referring_pages),
    brokenBacklinks: integer(result.broken_backlinks),
    backlinkSpamScore: integer(result.backlinks_spam_score),
  });
  return measuredDataset("backlink-summary", {
    ...baseDataForSeoInput(business, domain, "backlink-summary", call),
    metrics,
    rows: [metrics],
    note:
      "Provider-index backlink totals and 0–100 link rank. This is not Moz Domain Authority, Ahrefs DR, or proof that any link was acquired by Growth OS.",
  });
}

async function rankedKeywords(business: Business, domain: string, credentials: ResearchProviderCredentials) {
  const market = marketSettings(business);
  const call = await dataForSeoLive(
    "dataforseo_labs/google/ranked_keywords/live",
    {
      target: domain,
      location_name: market.location,
      language_code: market.language,
      item_types: ["organic", "local_pack", "ai_overview_reference"],
      ignore_synonyms: true,
      limit: 20,
    },
    credentials,
  );
  const result = call.result[0] || {};
  const rows = array(result.items).map((item) => {
    const keywordData = record(item.keyword_data);
    const keywordInfo = record(keywordData.keyword_info);
    const rankedElement = record(item.ranked_serp_element);
    const serpItem = record(rankedElement.serp_item);
    const searchIntent = record(keywordData.search_intent_info);
    return scalarRow({
      keyword: text(keywordData.keyword || item.keyword, 220),
      searchVolume: integer(keywordInfo.search_volume),
      competition: number(keywordInfo.competition),
      competitionLevel: text(keywordInfo.competition_level, 40),
      cpcUsd: number(keywordInfo.cpc),
      keywordInfoUpdatedAt: text(keywordInfo.last_updated_time, 80),
      position: integer(serpItem.rank_absolute),
      resultType: text(serpItem.type, 80),
      resultDomain: text(serpItem.domain || serpItem.main_domain, 240),
      url: text(serpItem.url, 2_000),
      keywordDifficulty: integer(rankedElement.keyword_difficulty),
      mainIntent: text(searchIntent.main_intent, 80),
      rankingUpdatedAt: text(rankedElement.last_updated_time, 80),
    });
  });
  const returnedSearchVolume = rows.reduce(
    (total, row) => total + (number(row.searchVolume) || 0),
    0,
  );
  return measuredDataset("keywords", {
    ...baseDataForSeoInput(business, domain, "keywords", call),
    rows,
    metrics: {
      databaseKeywordCount: integer(result.total_count),
      returnedKeywords: rows.length,
      returnedSampleSearchVolume: returnedSearchVolume,
    },
    note:
      "The total count belongs to the provider database. Search-volume totals shown here cover only the returned sample and must not be presented as site traffic.",
  });
}

async function anchors(business: Business, domain: string, credentials: ResearchProviderCredentials) {
  const call = await dataForSeoLive("backlinks/anchors/live", {
    target: domain,
    include_subdomains: true,
    exclude_internal_backlinks: true,
    rank_scale: "one_hundred",
    order_by: ["backlinks,desc"],
    limit: 20,
  }, credentials);
  const result = call.result[0] || {};
  const rows = array(result.items).map((item) =>
    scalarRow({
      anchor: text(item.anchor, 300) || "(empty anchor)",
      backlinks: integer(item.backlinks),
      referringDomains: integer(item.referring_domains),
      rank: integer(item.rank),
      spamScore: integer(item.backlinks_spam_score),
    }),
  );
  return measuredDataset("anchors", {
    ...baseDataForSeoInput(business, domain, "anchors", call),
    rows,
    metrics: {
      distinctAnchors: integer(result.total_count),
      returnedAnchors: rows.length,
    },
    note:
      "Anchor distribution is evidence for risk and topical analysis. It is not an instruction to mass-produce exact-match links.",
  });
}

async function onPage(business: Business, domain: string, credentials: ResearchProviderCredentials) {
  const targetUrl = /^https?:\/\//i.test(business.website)
    ? business.website
    : `https://${business.website}`;
  const call = await dataForSeoLive("on_page/instant_pages", {
    url: targetUrl,
    load_resources: false,
    enable_javascript: false,
    store_raw_html: false,
    check_spell: false,
    return_despite_timeout: true,
  }, credentials);
  const result = call.result[0] || {};
  const item = array(result.items)[0] || {};
  const page = record(item.html_page || item);
  const meta = record(page.meta);
  const content = record(meta.content);
  const checks = record(page.checks);
  const issueCheck = /^(?:no_|high_|low_|is_redirect$|is_[45]xx_code$|is_broken$|is_http$|has_meta_refresh_redirect$|https_to_http_links$|size_greater_than_|has_render_blocking_resources$|broken_|duplicate_)/;
  const failedChecks = Object.entries(checks)
    .filter(([key, value]) => value === true && issueCheck.test(key))
    .map(([key]) => key)
    .slice(0, 20);
  const metrics = scalarRow({
    statusCode: integer(page.status_code),
    onPageScore: number(page.onpage_score),
    wordCount: integer(content.plain_text_word_count),
    internalLinks: integer(meta.internal_links_count),
    externalLinks: integer(meta.external_links_count),
    titleLength: integer(meta.title_length),
    descriptionLength: integer(meta.description_length),
    failedCheckCount: failedChecks.length,
  });
  return measuredDataset("on-page", {
    ...baseDataForSeoInput(business, domain, "on-page", call),
    device: "desktop",
    rows: [
      scalarRow({
        url: text(page.url || targetUrl, 2_000),
        title: text(meta.title || meta.meta_title, 300),
        canonical: text(meta.canonical, 2_000),
        failedChecks: failedChecks.join(", "),
        ...metrics,
      }),
    ],
    metrics,
    note:
      "Cost-saving single-page verification with JavaScript and resource loading disabled. The built-in five-page preflight remains the implementation source; browser-rendered checks require an explicit higher-cost run.",
  });
}

async function newLostBacklinks(business: Business, domain: string, credentials: ResearchProviderCredentials) {
  const end = new Date();
  const start = new Date(end.getTime() - 30 * 86_400_000);
  const call = await dataForSeoLive(
    "backlinks/timeseries_new_lost_summary/live",
    {
      target: domain,
      date_from: dateOnly(start),
      date_to: dateOnly(end),
      group_range: "day",
      include_subdomains: true,
    },
    credentials,
  );
  const result = call.result[0] || {};
  const rawItems = array(result.items);
  const rows = rawItems.slice(-31).map((item) =>
    scalarRow({
      date: text(item.date, 40),
      newBacklinks: integer(item.new_backlinks),
      lostBacklinks: integer(item.lost_backlinks),
      newReferringDomains: integer(item.new_referring_domains),
      lostReferringDomains: integer(item.lost_referring_domains),
    }),
  );
  const totals = rows.reduce<{
    newBacklinks: number;
    lostBacklinks: number;
    newReferringDomains: number;
    lostReferringDomains: number;
  }>(
    (current, row) => ({
      newBacklinks: current.newBacklinks + (number(row.newBacklinks) || 0),
      lostBacklinks: current.lostBacklinks + (number(row.lostBacklinks) || 0),
      newReferringDomains:
        current.newReferringDomains + (number(row.newReferringDomains) || 0),
      lostReferringDomains:
        current.lostReferringDomains + (number(row.lostReferringDomains) || 0),
    }),
    {
      newBacklinks: 0,
      lostBacklinks: 0,
      newReferringDomains: 0,
      lostReferringDomains: 0,
    },
  );
  return measuredDataset("new-lost-backlinks", {
    ...baseDataForSeoInput(business, domain, "new-lost-backlinks", call),
    rows,
    metrics: totals,
    note:
      "Thirty-day index movement. A lost link can reflect crawler/index change; investigate the source URL before assigning recovery work.",
  });
}

async function referringDomains(business: Business, domain: string, credentials: ResearchProviderCredentials) {
  const call = await dataForSeoLive("backlinks/referring_domains/live", {
    target: domain,
    include_subdomains: true,
    exclude_internal_backlinks: true,
    rank_scale: "one_hundred",
    order_by: ["rank,desc"],
    limit: 20,
  }, credentials);
  const result = call.result[0] || {};
  const rows = array(result.items).map((item) =>
    scalarRow({
      domain: text(item.domain || item.target, 240),
      rank: integer(item.rank),
      backlinks: integer(item.backlinks),
      firstSeen: text(item.first_seen, 60),
      lostDate: text(item.lost_date, 60),
    }),
  );
  return measuredDataset("referring-domains", {
    ...baseDataForSeoInput(business, domain, "referring-domains", call),
    rows,
    metrics: {
      databaseReferringDomains: integer(result.total_count),
      returnedDomains: rows.length,
    },
    note:
      "Top provider-index referring domains. Relevance, editorial legitimacy and contact suitability still require human qualification.",
  });
}

async function backlinkCompetitors(business: Business, domain: string, credentials: ResearchProviderCredentials) {
  const call = await dataForSeoLive("backlinks/competitors/live", {
    target: domain,
    main_domain: true,
    exclude_large_domains: true,
    exclude_internal_backlinks: true,
    rank_scale: "one_hundred",
    order_by: ["intersections,desc", "rank,desc"],
    limit: 10,
  }, credentials);
  const result = call.result[0] || {};
  const rows = array(result.items).map((item) =>
    scalarRow({
      domain: text(item.target || item.domain, 240),
      rank: integer(item.rank),
      intersections: integer(
        item.intersections ?? item.backlinks_intersection ?? item.referring_domains,
      ),
    }),
  );
  return measuredDataset("backlink-competitors", {
    ...baseDataForSeoInput(business, domain, "backlink-competitors", call),
    rows,
    metrics: {
      databaseCompetitors: integer(result.total_count),
      returnedCompetitors: rows.length,
    },
    note:
      "Backlink-profile competitors are not automatically commercial or local competitors. Use them only for authority research.",
  });
}

async function topLinkedPages(business: Business, domain: string, credentials: ResearchProviderCredentials) {
  const call = await dataForSeoLive("backlinks/domain_pages_summary/live", {
    target: domain,
    include_subdomains: true,
    exclude_internal_backlinks: true,
    rank_scale: "one_hundred",
    order_by: ["backlinks,desc"],
    limit: 15,
  }, credentials);
  const result = call.result[0] || {};
  const rows = array(result.items).map((item) =>
    scalarRow({
      url: text(item.url, 2_000),
      rank: integer(item.rank),
      backlinks: integer(item.backlinks),
      referringDomains: integer(item.referring_domains),
      brokenBacklinks: integer(item.broken_backlinks),
      firstSeen: text(item.first_seen, 60),
    }),
  );
  return measuredDataset("top-linked-pages", {
    ...baseDataForSeoInput(business, domain, "top-linked-pages", call),
    rows,
    metrics: {
      databasePages: integer(result.total_count),
      returnedPages: rows.length,
    },
    note:
      "Use this to preserve or improve pages already earning links. Counts do not prove that a page converts or ranks for a target query.",
  });
}

async function linkGap(
  business: Business,
  domain: string,
  competitorDomains: string[],
  credentials: ResearchProviderCredentials,
) {
  const targets = Object.fromEntries(
    competitorDomains.slice(0, 3).map((candidate, index) => [
      String(index + 1),
      candidate,
    ]),
  );
  if (Object.keys(targets).length < 2) {
    return emptyDataset("link-gap", {
      providerId: "dataforseo",
      providerLabel: "DataForSEO",
      target: domain,
      note:
        "At least two measured competitor domains are required before a defensible link-gap request can run.",
    });
  }
  const call = await dataForSeoLive("backlinks/domain_intersection/live", {
    targets,
    exclude_targets: [domain],
    include_subdomains: false,
    exclude_internal_backlinks: true,
    intersection_mode: "all",
    rank_scale: "one_hundred",
    limit: 20,
  }, credentials);
  const result = call.result[0] || {};
  const rows = array(result.items).map((item) => {
    const intersection = record(item.domain_intersection);
    const measuredTargets = Object.values(intersection).map((value) =>
      record(value),
    );
    const firstTarget = measuredTargets[0] || {};
    const summary = record(item.summary);
    return scalarRow({
      domain: text(firstTarget.target, 240),
      rank: integer(firstTarget.rank),
      competitorLinks:
        integer(summary.intersections_count) ?? measuredTargets.length,
      backlinksAcrossComparedTargets: measuredTargets.reduce(
        (total, target) => total + (integer(target.backlinks) || 0),
        0,
      ),
    });
  }).filter((row) => Boolean(row.domain));
  return measuredDataset("link-gap", {
    ...baseDataForSeoInput(business, domain, "link-gap", call),
    rows,
    metrics: {
      candidateDomains: integer(result.total_count),
      returnedCandidates: rows.length,
      comparedCompetitors: Object.keys(targets).length,
      comparedCompetitorDomains: Object.values(targets).join(", "),
    },
    note:
      "These are source-domain candidates, not approved prospects or promised placements. Manually verify topical relevance, editorial standards, contact route and link policy before outreach.",
  });
}

function profileDatasetIds(profile: BlueprintProfile) {
  if (profile === "complete") return DATASET_ORDER;
  return DATASET_ORDER.filter((id) =>
    [
      "serp",
      "backlink-summary",
      "keywords",
      "anchors",
      "on-page",
      "new-lost-backlinks",
    ].includes(id),
  );
}

export async function runProviderEvidenceBlueprint(
  business: Business,
  input: {
    profile?: BlueprintProfile;
    budgetLimitUsd?: number;
    credentials?: ResearchProviderCredentials;
    /** Scan archive for this run: answers are stored and fresh market answers reused (Growth Decisions phase A). */
    archive?: ObservationArchive;
  } = {},
): Promise<ProviderBlueprintResult> {
  return withObservationArchive(input.archive, () => providerEvidenceBlueprint(business, input));
}

async function providerEvidenceBlueprint(
  business: Business,
  input: {
    profile?: BlueprintProfile;
    budgetLimitUsd?: number;
    credentials?: ResearchProviderCredentials;
  },
): Promise<ProviderBlueprintResult> {
  const credentials = input.credentials || resolveResearchProviderCredentials();
  const profile: BlueprintProfile =
    input.profile === "complete" ? "complete" : "credit-saver";
  const configuredBudget = number(
    runtimeValue("GROWTH_OS_PROVIDER_BUDGET_USD"),
  );
  const budgetLimitUsd = clamp(
    number(input.budgetLimitUsd) ??
      configuredBudget ??
      (profile === "complete" ? 0.5 : 0.2),
    0.01,
    5,
  );
  const reservePerRequest = clamp(
    number(runtimeValue("DATAFORSEO_REQUEST_RESERVE_USD")) ?? 0.025,
    0.001,
    1,
  );
  const requestedIds = profileDatasetIds(profile);
  const domain = targetDomain(business);
  const market = marketSettings(business);
  let totalCostUsd=0,requestCount=0,reservedCost=0;
  const maxRequests=clamp(integer(runtimeValue("DATAFORSEO_MAX_REQUESTS_PER_SCAN")) ?? (profile==='complete'?10:6),1,30);
  const budget={
    reserve:()=>{if(requestCount>=maxRequests||totalCostUsd+reservedCost+reservePerRequest>budgetLimitUsd)return false;requestCount++;reservedCost+=reservePerRequest;return true;},
    settle:(cost:number)=>{reservedCost=Math.max(0,reservedCost-reservePerRequest);totalCostUsd+=Math.max(0,cost);},
    release:()=>{requestCount=Math.max(0,requestCount-1);},
  };
  const serp=await runSerpRouter(business,domain,credentials,budget);
  const datasets=new Map<ProviderDatasetId,ProviderEvidenceDataset>([["serp",serp.dataset]]);

  const run = async (
    id: ProviderDatasetId,
    operation: () => Promise<ProviderEvidenceDataset>,
  ) => {
    if (!requestedIds.includes(id)) return;
    if (!dataForSeoConfigured(credentials)) {
      datasets.set(
        id,
        emptyDataset(id, {
          providerId: "dataforseo",
          providerLabel: "DataForSEO",
          target: domain,
          note:
            "This dataset requires DataForSEO Backlinks, Labs or OnPage access. A SERP fallback cannot supply it.",
          attempts: [
            {
              providerId: "dataforseo",
              status: "not-configured",
              detail: "No server-side DataForSEO execution credential is available.",
            },
          ],
        }),
      );
      return;
    }
    if (!domain && id !== "on-page") {
      datasets.set(
        id,
        emptyDataset(id, {
          providerId: "dataforseo",
          providerLabel: "DataForSEO",
          note: "A normalized public target domain is required for this dataset.",
        }),
      );
      return;
    }
    if (!budget.reserve()) {
      datasets.set(
        id,
        emptyDataset(id, {
          providerId: "dataforseo",
          providerLabel: "DataForSEO",
          target: domain,
          status: "skipped-budget",
          note: `Skipped before request: the per-run guard allows ${maxRequests} calls and reserves $${reservePerRequest.toFixed(3)} against a $${budgetLimitUsd.toFixed(2)} limit.`,
        }),
      );
      return;
    }
    try {
      const dataset = await operation();
      if (!dataset.endpoint || dataset.reusedFrom) requestCount -= 1;
      datasets.set(id, dataset);
      budget.settle(dataset.costUsd);
    } catch (error) {
      const providerError =
        error instanceof DataForSeoRequestError ? error : null;
      budget.settle(providerError?.costUsd || 0);
      datasets.set(
        id,
        emptyDataset(id, {
          providerId: "dataforseo",
          providerLabel: "DataForSEO",
          target: domain,
          status: "error",
          endpoint: providerError?.endpoint,
          taskId: providerError?.taskId,
          costUsd: providerError?.costUsd,
          note:
            error instanceof Error
              ? error.message
              : "The provider request failed; no substitute data was generated.",
          attempts: [
            {
              providerId: "dataforseo",
              status: "failed",
              detail:
                error instanceof Error ? error.message : "Provider request failed.",
              taskId: providerError?.taskId,
              costUsd: providerError?.costUsd,
            },
          ],
        }),
      );
    }
  };

  await run("backlink-summary", () => backlinkSummary(business, domain, credentials));
  await run("keywords", () => rankedKeywords(business, domain, credentials));
  await run("anchors", () => anchors(business, domain, credentials));
  await run("on-page", () => onPage(business, domain, credentials));
  await run("new-lost-backlinks", () => newLostBacklinks(business, domain, credentials));
  await run("referring-domains", () => referringDomains(business, domain, credentials));
  await run("backlink-competitors", () =>
    backlinkCompetitors(business, domain, credentials),
  );
  await run("top-linked-pages", () => topLinkedPages(business, domain, credentials));

  const backlinkCompetitorDomains =
    datasets
      .get("backlink-competitors")
      ?.rows.map((row) => text(row.domain, 240))
      .filter(Boolean) || [];
  const gapCompetitors = [
    ...serp.competitors,
    ...backlinkCompetitorDomains,
  ].filter(
    (candidate, index, all) =>
      candidate && !candidate.endsWith(domain) && all.indexOf(candidate) === index,
  );
  await run("link-gap", () => linkGap(business, domain, gapCompetitors, credentials));

  for (const id of DATASET_ORDER) {
    if (datasets.has(id)) continue;
    datasets.set(
      id,
      emptyDataset(id, {
        providerId: "dataforseo",
        providerLabel: "DataForSEO",
        target: domain,
        note:
          profile === "credit-saver"
            ? "Not requested in credit-saver mode. Run the complete blueprint only when the extra dataset is needed."
            : "The dataset did not complete and remains unavailable.",
      }),
    );
  }

  const orderedDatasets = DATASET_ORDER.map((id) => datasets.get(id)!);
  const measuredDatasetIds = orderedDatasets
    .filter((dataset) => dataset.status === "measured")
    .map((dataset) => dataset.id);
  const missingDatasetIds = orderedDatasets
    .filter((dataset) => dataset.status !== "measured")
    .map((dataset) => dataset.id);
  const summary = orderedDatasets.find(
    (dataset) => dataset.id === "backlink-summary",
  );
  const authorityRank = number(summary?.metrics.rank);
  const bundle: ProviderEvidenceBundle = {
    schemaVersion: "1.0",
    profile,
    generatedAt: new Date().toISOString(),
    targetDomain: domain,
    market: market.market,
    query: market.query,
    primarySerpProvider:
      serp.dataset.status === "measured" ? serp.dataset.providerId : "none",
    credentialSources: {
      dataforseo: credentials.dataforseo.source,
      serpapi: credentials.serpapi.source,
      valueserp: credentials.valueserp.source,
    },
    totalCostUsd: Number(totalCostUsd.toFixed(6)),
    budgetLimitUsd,
    requestCount,
    maximumConcurrency: 1,
    liveSingleTaskEnforced: true,
    datasetOrder: DATASET_ORDER,
    datasets: orderedDatasets,
    measuredDatasetIds,
    missingDatasetIds,
    anchorBoundary:
      "The main AI may interpret only these locked provider fields and retained source rows. It must not replace missing rankings, demand, traffic, backlinks, authority, or competitor facts with model knowledge.",
    acquisitionBoundary:
      "Backlink and link-gap APIs analyze an index and produce candidates. They do not create links, guarantee placement, authorize outreach, or prove editorial quality. Every prospect and placement requires separate human qualification, outreach, approval and URL verification.",
  };
  return {
    bundle,
    visibility: serp.visibility,
    authority:
      authorityRank === null ? null : clamp(Math.round(authorityRank), 0, 100),
    competitors: serp.competitors,
  };
}

export function providerEvidenceDigest(bundle?: ProviderEvidenceBundle | null) {
  if (!bundle) return "No locked external provider dataset is stored.";
  const measured = bundle.datasets.filter(
    (dataset) => dataset.status === "measured",
  );
  return [
    `PROVIDER BUNDLE ${bundle.schemaVersion} · ${bundle.generatedAt}`,
    `TARGET: ${bundle.targetDomain || "not supplied"}`,
    `MARKET: ${bundle.market || "not supplied"}`,
    `QUERY: ${bundle.query || "not supplied"}`,
    `PROFILE: ${bundle.profile} · REQUESTS: ${bundle.requestCount} · REPORTED USD COST: ${bundle.totalCostUsd.toFixed(6)}`,
    ...measured.map((dataset) =>
      [
        `${dataset.id.toUpperCase()} · ${dataset.providerLabel} · ${dataset.capturedAt}`,
        `Scope: target=${dataset.target || "n/a"}; query=${dataset.query || "n/a"}; location=${dataset.location || "n/a"}; language=${dataset.language || "n/a"}; device=${dataset.device}`,
        `Metrics: ${JSON.stringify(dataset.metrics)}`,
        `Rows: ${JSON.stringify(dataset.rows.slice(0, 20))}`,
        `Boundary: ${dataset.note}`,
      ].join("\n"),
    ),
    `MISSING DATASETS: ${bundle.missingDatasetIds.join(", ") || "none"}`,
    bundle.anchorBoundary,
    bundle.acquisitionBoundary,
  ].join("\n\n");
}

export async function runProviderSerpSnapshot(
  business: Business,
  credentials: ResearchProviderCredentials = resolveResearchProviderCredentials(),
  archive?: ObservationArchive,
): Promise<ProviderBlueprintResult> {
  return withObservationArchive(archive, () => providerSerpSnapshot(business, credentials));
}

async function providerSerpSnapshot(
  business: Business,
  credentials: ResearchProviderCredentials,
): Promise<ProviderBlueprintResult> {
  const domain = targetDomain(business);
  const market = marketSettings(business);
  const budgetLimit=clamp(number(runtimeValue('GROWTH_OS_PROVIDER_BUDGET_USD'))??0.2,0,5),reserve=clamp(number(runtimeValue('DATAFORSEO_REQUEST_RESERVE_USD'))??0.025,0.001,1);
  let requests=0,spent=0,reserved=0;const maxRequests=clamp(integer(runtimeValue('DATAFORSEO_MAX_REQUESTS_PER_SCAN'))??3,1,30);
  const serp=await runSerpRouter(business,domain,credentials,{reserve:()=>{if(requests>=maxRequests||spent+reserved+reserve>budgetLimit)return false;requests++;reserved+=reserve;return true;},settle:cost=>{reserved=Math.max(0,reserved-reserve);spent+=Math.max(0,cost);},release:()=>{requests=Math.max(0,requests-1);}});
  const datasets = DATASET_ORDER.map((id) =>
    id === "serp"
      ? serp.dataset
      : emptyDataset(id, {
          providerId: "dataforseo",
          providerLabel: "DataForSEO",
          target: domain,
          note:
            "Not requested during the automatic scan. Run the approval-gated provider blueprint to spend credits on this dataset.",
        }),
  );
  const measuredDatasetIds = datasets
    .filter((dataset) => dataset.status === "measured")
    .map((dataset) => dataset.id);
  const missingDatasetIds = datasets
    .filter((dataset) => dataset.status !== "measured")
    .map((dataset) => dataset.id);
  return {
    bundle: {
      schemaVersion: "1.0",
      profile: "credit-saver",
      generatedAt: new Date().toISOString(),
      targetDomain: domain,
      market: market.market,
      query: market.query,
      primarySerpProvider:
        serp.dataset.status === "measured" ? serp.dataset.providerId : "none",
      credentialSources: {
        dataforseo: credentials.dataforseo.source,
        serpapi: credentials.serpapi.source,
        valueserp: credentials.valueserp.source,
      },
      totalCostUsd: serp.dataset.costUsd,
      budgetLimitUsd: budgetLimit,
      requestCount: serp.dataset.attempts.filter(
        (attempt) => attempt.status !== "not-configured",
      ).length,
      maximumConcurrency: 1,
      liveSingleTaskEnforced: true,
      datasetOrder: DATASET_ORDER,
      datasets,
      measuredDatasetIds,
      missingDatasetIds,
      anchorBoundary:
        "The main AI may interpret only these locked provider fields and retained source rows. It must not replace missing rankings, demand, traffic, backlinks, authority, or competitor facts with model knowledge.",
      acquisitionBoundary:
        "No backlink dataset was requested during this automatic scan. A SERP response cannot be used as backlink evidence or as proof of link acquisition.",
    },
    visibility: serp.visibility,
    authority: null,
    competitors: serp.competitors,
  };
}
