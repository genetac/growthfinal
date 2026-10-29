/**
 * Keyword discovery (Growth Decisions phase C) with DataForSEO Labs, through the scan archive.
 *
 *   overview — metrics for the given phrases (up to 700 per request). Phrases with fresh metrics in the archive for the
 *              same market are not requested again; only the rest are.
 *   ideas    — related phrases for up to 200 seeds (up to 1,000 ideas per request).
 *
 * A phrase the provider has no data for is recorded as "no data": unknown, never zero demand. Paid-search competition
 * and organic keyword difficulty are kept as separate fields. Every phrase also gets its own index row in the archive,
 * so a later client finds it by itself. Provider coverage for each market must be confirmed on the actual account.
 */
import { dataForSeoRequest, DataForSeoRequestError, withObservationArchive } from "./provider-orchestration";
import { freshDerived, storeDerived, subjectKey, type ObservationArchive, type ObservationRequest, type StoredObservation } from "./market-observations";
import { researchProviderConfigured, type ResearchProviderCredentials } from "./research-provider-credentials";
import { runtimeValue } from "./runtime";

export const KEYWORD_METRICS = "keyword-metrics";
export const KEYWORD_FRESH_DAYS = 30;

export interface KeywordMetric {
  keyword: string;
  status: "measured" | "no-data";
  searchVolume: number | null;
  cpcUsd: number | null;
  /** Paid-search competition (0-1) and its level: an advertising measure, not organic difficulty. */
  adCompetition: number | null;
  adCompetitionLevel: string | null;
  /** Organic difficulty on the provider's own 0-100 scale. Not comparable with other providers' scales. */
  keywordDifficulty: number | null;
  mainIntent: string | null;
  monthly: Array<{ year: number; month: number; volume: number | null }>;
  provider: "dataforseo";
  observedAt: string;
  from: "provider" | "archive";
}

const COUNTRY_LOCATION: Record<string, [string, string]> = {
  lt: ["Lithuania", "lt"], lv: ["Latvia", "lv"], ee: ["Estonia", "et"], pl: ["Poland", "pl"], de: ["Germany", "de"], fr: ["France", "fr"], es: ["Spain", "es"], it: ["Italy", "it"],
  ie: ["Ireland", "en"], uk: ["United Kingdom", "en"], gb: ["United Kingdom", "en"], us: ["United States", "en"],
};
const ALIASES: Record<string, string> = { lithuania: "lt", lietuva: "lt", latvia: "lv", estonia: "ee", poland: "pl", germany: "de", france: "fr", spain: "es", italy: "it", ireland: "ie", "united kingdom": "uk", "united states": "us", usa: "us" };

/** Labs works per country: the business's country and its main language, unless configured otherwise. */
export function labsMarket(country: string, language?: string) {
  const c = country.trim().toLowerCase();
  const code = /^[a-z]{2}$/.test(c) ? c : ALIASES[c] || "";
  const [locationName, lang] = COUNTRY_LOCATION[code] ?? [runtimeValue("DATAFORSEO_LABS_LOCATION_NAME") || "", runtimeValue("DATAFORSEO_LANGUAGE_CODE") || "en"];
  return { locationName, languageCode: (language || lang).toLowerCase() };
}

/** Lower case, single spaces, at most 80 characters and 10 words (the provider's limits); duplicates removed. */
export function normalizeSeeds(seeds: unknown[], max: number) {
  const out: string[] = [];
  for (const s of seeds) {
    const t = String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
    if (!t || t.length > 80 || t.split(" ").length > 10 || out.includes(t)) continue;
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
export function metricFromItem(item: Record<string, unknown>, observedAt: string, from: KeywordMetric["from"]): KeywordMetric {
  const info = (item.keyword_info ?? {}) as Record<string, unknown>;
  const props = (item.keyword_properties ?? {}) as Record<string, unknown>;
  const intent = (item.search_intent_info ?? {}) as Record<string, unknown>;
  const monthly = Array.isArray(info.monthly_searches) ? (info.monthly_searches as Array<Record<string, unknown>>).slice(0, 12).map((m) => ({ year: Number(m.year), month: Number(m.month), volume: num(m.search_volume) })) : [];
  return {
    keyword: String(item.keyword ?? "").toLowerCase(), status: "measured", searchVolume: num(info.search_volume), cpcUsd: num(info.cpc),
    adCompetition: num(info.competition), adCompetitionLevel: typeof info.competition_level === "string" ? info.competition_level : null,
    keywordDifficulty: num(props.keyword_difficulty), mainIntent: typeof intent.main_intent === "string" ? intent.main_intent : null,
    monthly, provider: "dataforseo", observedAt, from,
  };
}
const noData = (keyword: string, observedAt: string, from: KeywordMetric["from"]): KeywordMetric => ({ keyword, status: "no-data", searchVolume: null, cpcUsd: null, adCompetition: null, adCompetitionLevel: null, keywordDifficulty: null, mainIntent: null, monthly: [], provider: "dataforseo", observedAt, from });

const keywordReq = (keyword: string, m: { locationName: string; languageCode: string }): ObservationRequest => ({
  provider: "dataforseo", endpoint: "keyword-metrics", capability: KEYWORD_METRICS, adapterVersion: "dataforseo-labs-1", scope: "market",
  subjectKind: "query", subjectKey: keyword, locationCode: m.locationName, language: m.languageCode, device: "", request: { keyword, location: m.locationName, language: m.languageCode }, freshnessDays: KEYWORD_FRESH_DAYS,
});

export interface DiscoveryInput {
  workspaceId: string; businessId: string | null; mode: "overview" | "ideas"; seeds: unknown[]; country: string; language?: string;
  credentials: ResearchProviderCredentials; archive: ObservationArchive; budgetLimitUsd?: number; limit?: number;
}

export interface DiscoveryResult {
  mode: DiscoveryInput["mode"]; market: { locationName: string; languageCode: string };
  keywords: KeywordMetric[]; requested: string[]; fromArchive: number; costUsd: number;
  status: "complete" | "not-configured" | "skipped-budget" | "error"; detail: string; observationId: string | null;
}

/** Overview or ideas for a seed set, within a budget cap, archive first. */
export async function discoverKeywords(input: DiscoveryInput): Promise<DiscoveryResult> {
  const market = labsMarket(input.country, input.language);
  const now = new Date().toISOString();
  const seeds = normalizeSeeds(input.seeds, input.mode === "overview" ? 700 : 200);
  const base = { mode: input.mode, market, requested: [] as string[], fromArchive: 0, costUsd: 0, observationId: null as string | null };
  if (!seeds.length) return { ...base, keywords: [], status: "error", detail: "Give at least one phrase (up to 80 characters and 10 words)." };
  if (!market.locationName) return { ...base, keywords: [], status: "error", detail: "No DataForSEO Labs location is known for this country; set DATAFORSEO_LABS_LOCATION_NAME." };
  // Overview: what this market already has fresh in the archive is not bought again.
  const known = input.mode === "overview" ? await freshDerived(input.workspaceId, KEYWORD_METRICS, "query", seeds, market.locationName, market.languageCode, now) : new Map<string, StoredObservation>();
  const archived: KeywordMetric[] = [...known.values()].map((o) => {
    const r = (o.rows[0] ?? {}) as Partial<KeywordMetric>;
    return r.status === "measured" ? { ...(r as KeywordMetric), from: "archive" as const } : noData(o.subjectKey, o.capturedAt, "archive");
  });
  const missing = input.mode === "overview" ? seeds.filter((k) => !known.has(subjectKey("query", k))) : seeds;
  if (!missing.length) return { ...base, keywords: archived, fromArchive: archived.length, status: "complete", detail: "Everything was already in the archive and fresh; nothing was requested." };
  if (!researchProviderConfigured("dataforseo", input.credentials)) return { ...base, keywords: archived, fromArchive: archived.length, status: "not-configured", detail: "DataForSEO is not configured for this workspace. Phrases already in the archive are shown." };
  const reserve = Number(runtimeValue("DATAFORSEO_REQUEST_RESERVE_USD")) || 0.025;
  const budget = Math.min(Math.max(Number(input.budgetLimitUsd ?? 0.2) || 0.2, 0.01), 5);
  if (reserve > budget) return { ...base, keywords: archived, fromArchive: archived.length, status: "skipped-budget", detail: `The budget cap ($${budget.toFixed(2)}) is below the per-request reserve ($${reserve.toFixed(3)}).` };
  const path = input.mode === "overview" ? "dataforseo_labs/google/keyword_overview/live" : "dataforseo_labs/google/keyword_ideas/live";
  const task: Record<string, unknown> = input.mode === "overview"
    ? { keywords: [...missing].sort(), location_name: market.locationName, language_code: market.languageCode }
    : { keywords: [...missing].sort(), location_name: market.locationName, language_code: market.languageCode, limit: Math.min(Math.max(Math.floor(Number(input.limit ?? 100)) || 100, 1), 1000) };
  try {
    const call = await withObservationArchive(input.archive, () => dataForSeoRequest(path, task, input.credentials));
    const observedAt = call.observation?.capturedAt ?? now;
    const from = call.observation?.reused ? "archive" : "provider";
    const items = ((call.result[0]?.items ?? []) as Array<Record<string, unknown>>).filter((i) => i && i.keyword);
    const metrics = items.map((i) => metricFromItem(i, observedAt, from));
    const returned = new Set(metrics.map((m) => m.keyword));
    const absent = input.mode === "overview" ? missing.filter((k) => !returned.has(k)).map((k) => noData(k, observedAt, from)) : [];
    if (call.observation && !call.observation.reused) {
      // One index row per phrase (also "no data" ones, so they are not bought again while fresh).
      await storeDerived(input.workspaceId, input.businessId, { id: call.observation.id }, [...metrics, ...absent].map((m) => ({ req: keywordReq(m.keyword, market), rows: [m], itemCount: m.status === "measured" ? 1 : 0, capturedAt: observedAt })));
    }
    return { ...base, requested: missing, keywords: [...archived, ...metrics, ...absent], fromArchive: archived.length + (call.observation?.reused ? metrics.length : 0), costUsd: call.costUsd, observationId: call.observation?.id ?? null, status: "complete",
      detail: call.observation?.reused ? `Reused an archived answer captured ${observedAt}; nothing was requested.` : `${metrics.length} phrases measured, ${absent.length} without data (unknown, not zero).` };
  } catch (error) {
    const e = error instanceof DataForSeoRequestError ? error : null;
    return { ...base, requested: missing, keywords: archived, fromArchive: archived.length, costUsd: e?.costUsd ?? 0, status: "error", detail: error instanceof Error ? error.message.slice(0, 300) : "The provider request failed." };
  }
}

/** Discovery for one business of the caller's workspace, with the workspace's own provider credentials. */
export async function discoverForBusiness(ownerEmail: string, input: { businessId: string; mode: DiscoveryInput["mode"]; seeds: unknown[]; budgetLimitUsd?: number; limit?: number; forceFresh?: boolean; language?: string }) {
  const { env } = await import("cloudflare:workers");
  const { ensureWorkspaceIdentity } = await import("./product-data");
  const { resolveWorkspaceIntegrationValues } = await import("./integration-settings");
  const { resolveResearchProviderCredentials } = await import("./research-provider-credentials");
  const { d1ObservationArchive } = await import("./market-observations");
  const workspace = await ensureWorkspaceIdentity(ownerEmail);
  const b = await env.DB.prepare("SELECT id, country FROM businesses WHERE id=? AND workspace_id=?").bind(input.businessId, workspace.id).first<{ id: string; country: string }>();
  if (!b) throw new Error("Business not found in this workspace.");
  if (!["overview", "ideas"].includes(input.mode)) throw new Error("Choose overview or ideas.");
  return discoverKeywords({
    workspaceId: workspace.id, businessId: b.id, mode: input.mode, seeds: Array.isArray(input.seeds) ? input.seeds : [], country: b.country, language: input.language,
    credentials: resolveResearchProviderCredentials(await resolveWorkspaceIntegrationValues(workspace.id)),
    archive: d1ObservationArchive({ workspaceId: workspace.id, businessId: b.id, runId: `keywords:${b.id}:${crypto.randomUUID()}`, forceFresh: input.forceFresh === true }),
    budgetLimitUsd: input.budgetLimitUsd, limit: input.limit,
  });
}
