/**
 * Scan archive (Growth Decisions phase A; decisions G1, G2): every provider answer kept as its own dated observation,
 * indexed by what was asked, so a later run or a new client can find it, follow its history and reuse it instead of
 * paying again. Nothing is updated in place.
 *
 *   scope "market"  — public data about markets and public domains (SERPs, keyword metrics, backlinks, page crawls):
 *                     visible to, and reusable by, every business in the workspace.
 *   scope "private" — data that belongs to one business (Search Console, Business Profile, its own figures): visible to
 *                     that business only, never reused for another.
 *
 * Full raw answers are stored compressed in R2 (`BUCKET`) so they can be read again later, also by a better adapter;
 * `rows_json` keeps the normalized rows. A reuse is possible only when the raw answer is in R2.
 */
import { env } from "cloudflare:workers";

export type ObservationScope = "market" | "private";
export type SubjectKind = "query" | "domain" | "url" | "place" | "area";

export interface ObservationRequest {
  provider: string;
  /** Provider path, e.g. "serp/google/organic/live/advanced". */
  endpoint: string;
  capability: string;
  adapterVersion: string;
  scope: ObservationScope;
  subjectKind: SubjectKind;
  subjectKey: string;
  locationCode: string;
  language: string;
  device: string;
  /** The exact request sent (no credentials). Its canonical form is part of the hash. */
  request: Record<string, unknown>;
  freshnessDays: number;
}

export interface StoredObservation {
  id: string;
  requestHash: string;
  provider: string;
  endpoint: string;
  capability: string;
  scope: ObservationScope;
  businessId: string | null;
  subjectKind: SubjectKind;
  subjectKey: string;
  locationCode: string;
  language: string;
  device: string;
  status: "measured" | "empty";
  itemCount: number;
  costUsd: number;
  taskId: string;
  rows: unknown[];
  rawKey: string | null;
  source: string;
  capturedAt: string;
  freshUntil: string;
}

/** The archive a provider run writes to and reads from. One instance per run. */
export interface ObservationArchive {
  workspaceId: string;
  businessId: string | null;
  runId: string;
  /** Skip reuse for this run (an operator asked for fresh answers). Answers are still recorded. */
  forceFresh: boolean;
  /** A fresh market observation for this exact request, with its raw answer, or null. */
  reusable(hash: string, now: string): Promise<{ observation: StoredObservation; raw: unknown } | null>;
  /** Store a new answer (and its raw form) and record that this run paid for it. */
  record(req: ObservationRequest, answer: { hash: string; raw: unknown; rows: unknown[]; itemCount: number; costUsd: number; taskId: string; capturedAt: string }): Promise<StoredObservation>;
  /** Record that this run reused an observation at no cost. */
  reused(observation: StoredObservation, now: string): Promise<void>;
}

type Row = Record<string, unknown>;

/** Stable JSON: keys sorted at every level, so the same request always gives the same text. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  return `{${Object.keys(value as Row).filter((k) => (value as Row)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson((value as Row)[k])}`).join(",")}}`;
}

async function sha256Hex(text: string | Uint8Array) {
  const data = typeof text === "string" ? new TextEncoder().encode(text) : text;
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", data as BufferSource));
  return [...d].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** What identifies a question: provider, endpoint and the exact request. The adapter version is not part of it. */
export function requestHash(req: Pick<ObservationRequest, "provider" | "endpoint" | "request">) {
  return sha256Hex(canonicalJson({ provider: req.provider, endpoint: req.endpoint.replace(/^\/+/, ""), request: req.request }));
}

/** Keys that make the same subject match across clients: lower case, no protocol, no www, no trailing slash. */
export function subjectKey(kind: SubjectKind, raw: string) {
  const t = String(raw || "").trim().toLowerCase();
  if (kind === "domain") return t.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  if (kind === "url") return t.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
  return t.replace(/\s+/g, " ");
}

export const addDays = (iso: string, days: number) => new Date(Date.parse(iso) + days * 86_400_000).toISOString();
const sql = (q: string, ...args: unknown[]) => env.DB.prepare(q).bind(...args);
const MAX_ROWS_JSON = 200_000;

async function gzip(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
/** R2 objects expose arrayBuffer(); some stand-ins only a body stream. */
async function objectBytes(obj: { arrayBuffer?: () => Promise<ArrayBuffer>; body?: ReadableStream | null }): Promise<ArrayBuffer> {
  return typeof obj.arrayBuffer === "function" ? obj.arrayBuffer() : new Response(obj.body ?? null).arrayBuffer();
}
async function gunzip(bytes: ArrayBuffer): Promise<string> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

export const toObservation = (r: Row): StoredObservation => ({
  id: String(r.id), requestHash: String(r.request_hash), provider: String(r.provider), endpoint: String(r.endpoint), capability: String(r.capability),
  scope: String(r.scope) as ObservationScope, businessId: r.business_id === null || r.business_id === undefined ? null : String(r.business_id),
  subjectKind: String(r.subject_kind) as SubjectKind, subjectKey: String(r.subject_key), locationCode: String(r.location_code), language: String(r.language), device: String(r.device),
  status: String(r.status) as StoredObservation["status"], itemCount: Number(r.item_count), costUsd: Number(r.cost_usd), taskId: String(r.task_id),
  rows: (() => { try { return JSON.parse(String(r.rows_json)); } catch { return []; } })(),
  rawKey: r.raw_key === null || r.raw_key === undefined ? null : String(r.raw_key), source: String(r.source), capturedAt: String(r.captured_at), freshUntil: String(r.fresh_until),
});

/** Store one observation row and its raw answer. Used by live runs and by the backfill. Returns the stored row. */
export async function storeObservation(workspaceId: string, businessId: string | null, req: ObservationRequest, answer: { hash: string; raw: unknown | null; rows: unknown[]; itemCount: number; costUsd: number; taskId: string; capturedAt: string; source: string }): Promise<StoredObservation> {
  const existing = await sql("SELECT * FROM market_observations WHERE workspace_id=? AND source=? AND request_hash=?", workspaceId, answer.source, answer.hash).first<Row>();
  if (existing) return toObservation(existing);
  const id = crypto.randomUUID();
  let rawKey: string | null = null, rawSha: string | null = null;
  if (answer.raw !== null && answer.raw !== undefined && env.BUCKET) {
    const text = JSON.stringify(answer.raw);
    rawSha = await sha256Hex(text);
    rawKey = `observations/${workspaceId}/${id}.json.gz`;
    await env.BUCKET.put(rawKey, await gzip(text), { httpMetadata: { contentType: "application/json", contentEncoding: "gzip" }, customMetadata: { sha256: rawSha, provider: req.provider, capturedAt: answer.capturedAt } });
  }
  let rowsJson = JSON.stringify(answer.rows ?? []);
  if (rowsJson.length > MAX_ROWS_JSON) rowsJson = JSON.stringify((answer.rows ?? []).slice(0, Math.max(1, Math.floor((answer.rows.length * MAX_ROWS_JSON) / rowsJson.length))));
  const now = new Date().toISOString();
  await sql(`INSERT INTO market_observations (id,workspace_id,scope,business_id,request_hash,provider,endpoint,capability,adapter_version,subject_kind,subject_key,location_code,language,device,request_json,status,item_count,cost_usd,task_id,rows_json,raw_key,raw_sha256,source,captured_at,fresh_until,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, workspaceId, req.scope, businessId, answer.hash, req.provider, req.endpoint.replace(/^\/+/, ""), req.capability, req.adapterVersion, req.subjectKind, subjectKey(req.subjectKind, req.subjectKey),
    req.locationCode, req.language, req.device, canonicalJson(req.request).slice(0, 20_000), answer.itemCount > 0 ? "measured" : "empty", answer.itemCount, answer.costUsd, answer.taskId,
    rowsJson, rawKey, rawSha, answer.source, answer.capturedAt, addDays(answer.capturedAt, req.freshnessDays), now).run();
  return toObservation((await sql("SELECT * FROM market_observations WHERE id=?", id).first<Row>())!);
}

/** The D1 + R2 archive for one provider run. */
export function d1ObservationArchive(input: { workspaceId: string; businessId: string | null; runId: string; forceFresh?: boolean }): ObservationArchive {
  const logUse = (o: StoredObservation, mode: "paid" | "reused", cost: number, at: string) =>
    sql("INSERT INTO observation_uses (id,workspace_id,business_id,run_id,observation_id,provider,capability,mode,cost_usd,used_at) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(run_id,observation_id) DO NOTHING",
      crypto.randomUUID(), input.workspaceId, input.businessId, input.runId, o.id, o.provider, o.capability, mode, cost, at).run();
  return {
    workspaceId: input.workspaceId, businessId: input.businessId, runId: input.runId, forceFresh: Boolean(input.forceFresh),
    async reusable(hash, now) {
      if (this.forceFresh || !env.BUCKET) return null;
      // Only market data is shared; private answers are never reused for another business (or at all by this path).
      const r = await sql("SELECT * FROM market_observations WHERE workspace_id=? AND request_hash=? AND scope='market' AND raw_key IS NOT NULL AND fresh_until>? ORDER BY captured_at DESC LIMIT 1", input.workspaceId, hash, now).first<Row>();
      if (!r) return null;
      const o = toObservation(r);
      const obj = await env.BUCKET.get(o.rawKey!);
      if (!obj) return null;
      try { return { observation: o, raw: JSON.parse(await gunzip(await objectBytes(obj))) }; } catch { return null; }
    },
    async record(req, answer) {
      const o = await storeObservation(input.workspaceId, input.businessId, req, { ...answer, source: `run:${input.runId}` });
      await logUse(o, "paid", answer.costUsd, answer.capturedAt);
      return o;
    },
    async reused(o, now) { await logUse(o, "reused", 0, now); },
  };
}

/** Raw answer of an observation, from R2. */
export async function observationRaw(o: Pick<StoredObservation, "rawKey">): Promise<unknown | null> {
  if (!o.rawKey || !env.BUCKET) return null;
  const obj = await env.BUCKET.get(o.rawKey);
  if (!obj) return null;
  try { return JSON.parse(await gunzip(await objectBytes(obj))); } catch { return null; }
}

/**
 * What a business may see from the archive: all market observations of the workspace plus its own private ones.
 * Filters narrow by subject, market and capability; newest first.
 */
export async function visibleObservations(workspaceId: string, businessId: string | null, f: { subjectKind?: SubjectKind; subjectKeys?: string[]; locationCode?: string; language?: string; capability?: string; limit?: number } = {}) {
  const where = ["workspace_id=?", "(scope='market' OR (scope='private' AND business_id IS NOT NULL AND business_id=?))"];
  const args: unknown[] = [workspaceId, businessId ?? "\u0000"];
  if (f.subjectKind) { where.push("subject_kind=?"); args.push(f.subjectKind); }
  const keys = (f.subjectKeys ?? []).map((k) => subjectKey(f.subjectKind ?? "query", k)).filter(Boolean).slice(0, 40);
  if (keys.length) { where.push(`subject_key IN (${keys.map(() => "?").join(",")})`); args.push(...keys); }
  if (f.locationCode) { where.push("location_code=?"); args.push(f.locationCode); }
  if (f.language) { where.push("language=?"); args.push(f.language); }
  if (f.capability) { where.push("capability=?"); args.push(f.capability); }
  const rows = (await sql(`SELECT * FROM market_observations WHERE ${where.join(" AND ")} ORDER BY captured_at DESC LIMIT ?`, ...args, Math.min(Math.max(f.limit ?? 50, 1), 200)).all<Row>()).results;
  return rows.map(toObservation);
}

/** Spend and reuse per provider for a workspace (optionally one run or one business), from the use ledger. */
export async function observationSpend(workspaceId: string, f: { runId?: string; businessId?: string; since?: string } = {}) {
  const where = ["workspace_id=?"]; const args: unknown[] = [workspaceId];
  if (f.runId) { where.push("run_id=?"); args.push(f.runId); }
  if (f.businessId) { where.push("business_id=?"); args.push(f.businessId); }
  if (f.since) { where.push("used_at>=?"); args.push(f.since); }
  const rows = (await sql(`SELECT provider, mode, COUNT(*) AS n, COALESCE(SUM(cost_usd),0) AS cost FROM observation_uses WHERE ${where.join(" AND ")} GROUP BY provider, mode ORDER BY provider, mode`, ...args).all<Row>()).results;
  return rows.map((r) => ({ provider: String(r.provider), mode: String(r.mode) as "paid" | "reused", count: Number(r.n), costUsd: Number(Number(r.cost).toFixed(6)) }));
}

// ---- backfill: provider datasets already inside past scans become observations ------------------------------------

type BackfillDataset = { id?: string; providerId?: string; status?: string; endpoint?: string; target?: string; query?: string; location?: string; language?: string; device?: string; capturedAt?: string; freshUntil?: string; taskId?: string; costUsd?: number; itemCount?: number; rows?: unknown[]; metrics?: Record<string, unknown> };

/**
 * Turn the measured provider datasets stored in a workspace's scans into observations, once each (the source
 * `scan:<scanId>:<datasetId>` is unique). Scans are not changed. Backfilled rows have no raw answer, so they are history
 * and prior knowledge, never reused in place of a paid call.
 */
export async function backfillScanObservations(workspaceId: string, opts: { limit?: number } = {}) {
  const scansRows = (await sql(`SELECT s.id, s.business_id, s.evidence_json FROM canonical_scan_snapshots s JOIN businesses b ON b.id = s.business_id
    WHERE b.workspace_id = ? ORDER BY s.created_at LIMIT ?`, workspaceId, Math.min(Math.max(opts.limit ?? 200, 1), 1000)).all<Row>()).results;
  let scans = 0, created = 0, skipped = 0;
  for (const scan of scansRows) {
    let evidence: { providerEvidence?: { datasets?: BackfillDataset[] } } = {};
    try { evidence = JSON.parse(String(scan.evidence_json || "{}")); } catch { skipped++; continue; }
    const datasets = (evidence.providerEvidence?.datasets ?? []).filter((d) => d.status === "measured" && d.id);
    if (!datasets.length) continue;
    scans++;
    for (const d of datasets) {
      const endpoint = String(d.endpoint || d.id).replace(/^https?:\/\/[^/]+\/(v3\/)?/, "");
      const isQuery = d.id === "serp" && d.query;
      const req: ObservationRequest = {
        provider: d.providerId || "unknown", endpoint, capability: String(d.id), adapterVersion: "backfill-1", scope: "market",
        subjectKind: isQuery ? "query" : d.target ? (String(d.target).includes("/") ? "url" : "domain") : "area", subjectKey: String(isQuery ? d.query : d.target || d.id),
        locationCode: String(d.location || ""), language: String(d.language || ""), device: String(d.device || ""),
        request: { backfilledFrom: "scan", query: d.query || null, target: d.target || null, location: d.location || null, language: d.language || null, device: d.device || null },
        freshnessDays: 0,
      };
      const capturedAt = d.capturedAt && !Number.isNaN(Date.parse(d.capturedAt)) ? d.capturedAt : new Date(0).toISOString();
      const hash = await requestHash(req);
      const source = `scan:${scan.id}:${d.id}`;
      const before = await sql("SELECT id FROM market_observations WHERE workspace_id=? AND source=? AND request_hash=?", workspaceId, source, hash).first<Row>();
      if (before) { skipped++; continue; }
      await storeObservation(workspaceId, String(scan.business_id), req, { hash, raw: null, rows: [...(d.rows ?? []), ...(d.metrics && Object.keys(d.metrics).length ? [{ metrics: d.metrics }] : [])], itemCount: Number(d.itemCount ?? d.rows?.length ?? 0), costUsd: Number(d.costUsd ?? 0), taskId: String(d.taskId ?? ""), capturedAt, source });
      created++;
    }
  }
  return { scansWithProviderData: scans, created, skipped };
}

// ---- prior knowledge for a business (phase B) --------------------------------------------------------------------

/**
 * What the archive already knows that matters to this business: earlier SERPs for its searches in its market, data on
 * its own domain and on the competitors seen in those SERPs, and other businesses of the workspace in the same city and
 * category. Market data only (plus its own private rows); never another business's private data.
 */
export async function priorKnowledge(workspaceId: string, businessId: string, now = new Date().toISOString()) {
  const b = await sql("SELECT id, name, category, city, country, website FROM businesses WHERE id=? AND workspace_id=?", businessId, workspaceId).first<Row>();
  if (!b) return null;
  const domain = subjectKey("domain", String(b.website || ""));
  const city = String(b.city || "").trim();
  const category = String(b.category || "").trim();
  const ownDomain = domain ? await visibleObservations(workspaceId, businessId, { subjectKind: "domain", subjectKeys: [domain], limit: 50 }) : [];
  // Searches in this market: SERP observations whose query names the city or the category.
  const serps = (await sql(`SELECT * FROM market_observations WHERE workspace_id=? AND scope='market' AND subject_kind='query' AND (subject_key LIKE ? OR subject_key LIKE ?) ORDER BY captured_at DESC LIMIT 60`,
    workspaceId, `%${city.toLowerCase()}%`, `%${category.toLowerCase()}%`).all<Row>()).results.map(toObservation);
  const competitorDomains = [...new Set(serps.flatMap((o) => (o.rows as Array<Record<string, unknown>>).map((r) => subjectKey("domain", String(r?.domain ?? ""))).filter((d) => d && d !== domain)))].slice(0, 30);
  const competitors = competitorDomains.length ? await visibleObservations(workspaceId, businessId, { subjectKind: "domain", subjectKeys: competitorDomains, limit: 100 }) : [];
  const neighbours = (await sql(`SELECT b.id, b.name, b.category, b.city, (SELECT COUNT(*) FROM market_observations o WHERE o.workspace_id=b.workspace_id AND o.business_id=b.id AND o.scope='market') AS observations
    FROM businesses b WHERE b.workspace_id=? AND b.id<>? AND lower(b.city)=lower(?) AND lower(b.category)=lower(?) ORDER BY b.created_at DESC LIMIT 20`, workspaceId, businessId, city, category).all<Row>()).results
    .map((r) => ({ businessId: String(r.id), name: String(r.name), category: String(r.category), city: String(r.city), observations: Number(r.observations) }));
  const summarize = (o: StoredObservation) => ({ id: o.id, provider: o.provider, capability: o.capability, subject: `${o.subjectKind}:${o.subjectKey}`, location: o.locationCode, language: o.language, capturedAt: o.capturedAt, fresh: o.freshUntil > now, reusable: o.freshUntil > now && o.rawKey !== null && o.scope === "market", items: o.itemCount, source: o.source.startsWith("scan:") ? "earlier scan" : "provider run" });
  return {
    business: { id: String(b.id), name: String(b.name), category, city, domain },
    ownDomain: ownDomain.map(summarize),
    marketSearches: serps.map((o) => ({ ...summarize(o), topDomains: (o.rows as Array<Record<string, unknown>>).slice(0, 5).map((r) => String(r?.domain ?? "")).filter(Boolean) })),
    competitors: competitors.map(summarize),
    sameCityAndCategory: neighbours,
    boundary: "Market observations are shared within this workspace. Another business's private data is never shown. Dates show how old each observation is; a stale one is history, not a current fact.",
  };
}

// ---- any provider: reuse a fresh archived answer or call and archive ---------------------------------------------

export interface ArchivedAnswer<T> { raw: T; costUsd: number; observation: { id: string; capturedAt: string; reused: boolean } | null }

/**
 * The archive step for adapters other than the DataForSEO orchestrator. `call` runs only when no fresh market answer to
 * the same request exists (or the run forces fresh answers). A failure to archive never loses a paid answer.
 */
export async function archivedRequest<T>(archive: ObservationArchive | undefined, req: ObservationRequest, call: () => Promise<{ raw: T; rows: unknown[]; itemCount: number; costUsd: number; taskId?: string }>): Promise<ArchivedAnswer<T>> {
  const hash = archive ? await requestHash(req) : "";
  const now = new Date().toISOString();
  if (archive && req.scope === "market") {
    const hit = await archive.reusable(hash, now).catch(() => null);
    if (hit) {
      await archive.reused(hit.observation, now).catch(() => undefined);
      return { raw: hit.raw as T, costUsd: 0, observation: { id: hit.observation.id, capturedAt: hit.observation.capturedAt, reused: true } };
    }
  }
  const answer = await call();
  if (!archive) return { raw: answer.raw, costUsd: answer.costUsd, observation: null };
  try {
    const o = await archive.record(req, { hash, raw: answer.raw, rows: answer.rows.slice(0, 500), itemCount: answer.itemCount, costUsd: answer.costUsd, taskId: answer.taskId ?? "", capturedAt: now });
    return { raw: answer.raw, costUsd: answer.costUsd, observation: { id: o.id, capturedAt: o.capturedAt, reused: false } };
  } catch {
    return { raw: answer.raw, costUsd: answer.costUsd, observation: null };
  }
}

/**
 * Derived, per-subject index rows (for example one row per keyword from a batch answer), so later runs find each item by
 * itself. They carry no raw answer: history and lookup only, never reused as a provider answer.
 */
export async function storeDerived(workspaceId: string, businessId: string | null, parent: { id: string }, items: Array<{ req: ObservationRequest; rows: unknown[]; itemCount: number; capturedAt: string }>) {
  const out: StoredObservation[] = [];
  for (const it of items) out.push(await storeObservation(workspaceId, businessId, it.req, { hash: await requestHash(it.req), raw: null, rows: it.rows, itemCount: it.itemCount, costUsd: 0, taskId: "", capturedAt: it.capturedAt, source: `derived:${parent.id}` }));
  return out;
}

/** Fresh derived rows for these subjects (newest per subject), e.g. keyword metrics already bought for this market. */
export async function freshDerived(workspaceId: string, capability: string, subjectKind: SubjectKind, keys: string[], locationCode: string, language: string, now: string) {
  const norm = [...new Set(keys.map((k) => subjectKey(subjectKind, k)).filter(Boolean))];
  const found = new Map<string, StoredObservation>();
  for (let i = 0; i < norm.length; i += 80) {
    const chunk = norm.slice(i, i + 80);
    const rows = (await sql(`SELECT * FROM market_observations WHERE workspace_id=? AND scope='market' AND capability=? AND subject_kind=? AND location_code=? AND language=? AND fresh_until>? AND subject_key IN (${chunk.map(() => "?").join(",")}) ORDER BY captured_at DESC`,
      workspaceId, capability, subjectKind, locationCode, language, now, ...chunk).all<Row>()).results.map(toObservation);
    for (const o of rows) if (!found.has(o.subjectKey)) found.set(o.subjectKey, o);
  }
  return found;
}
