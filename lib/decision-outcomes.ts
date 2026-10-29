/**
 * Growth Decisions phase F: outcomes and calibration.
 *
 * After an executed decision is completed, a measurement window is opened (`startMeasurement`): a baseline period before
 * completion and an equally long period after it, beginning after a lag (search engines need time). `recordOutcome`
 * compares the two from what the system already holds — Search Console measurements synced into
 * `provider_measurements` (site totals and the top queries kept with them) and archived result pages
 * (`market_observations`, capability `serp`) for the decision's phrases. Nothing is fetched or paid for here.
 *
 * An outcome is an observed change, never an attributed one: other work, seasonality and algorithm updates move the
 * same numbers. Every outcome keeps the scoring version and score it was predicted with, so the calibration report can
 * ask, per scoring version, whether higher scores went with better outcomes. A new scoring version is only proposed
 * from that report; it becomes active only when someone approves it, and the old one is retired, not edited.
 */
import { env } from "cloudflare:workers";
import { subjectKey, toObservation } from "./market-observations";
import { getDecision, DecisionError, activeVersionFor } from "./growth-decisions";
import { SCORING_VERSIONS, type Component, type ScoringVersion } from "./decision-scoring";

type Row = Record<string, unknown>;
const sql = (q: string, ...a: unknown[]) => env.DB.prepare(q).bind(...a);
const nowIso = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const DAY = 86_400_000;
const day = (iso: string) => iso.slice(0, 10);
const shift = (iso: string, days: number) => new Date(Date.parse(iso) + days * DAY).toISOString();
const round = (n: number, p = 1) => Math.round(n * 10 ** p) / 10 ** p;

export const COMPONENTS: Component[] = ["demand", "commercialFit", "achievability", "margin", "trend", "strategicFit"];
/** Below this many measured outcomes in a group, the report says "not enough outcomes" instead of a rate. */
export const MIN_OUTCOMES = 5;
/** A proposal may move a weight by at most this many points per version. */
export const MAX_WEIGHT_STEP = 5;

export interface MeasurementWindow { completedAt: string; baselineStart: string; baselineEnd: string; afterStart: string; afterEnd: string; days: number; lagDays: number }
export type Verdict = "improved" | "no_change" | "worse" | "insufficient_data" | "too_early";
export interface PeriodMetrics { clicks: number | null; impressions: number | null; position: number | null; periods: string[] }
export interface OutcomeMetrics {
  site: { baseline: PeriodMetrics; after: PeriodMetrics };
  phrases: { baseline: PeriodMetrics; after: PeriodMetrics; matched: string[]; note: string };
  serp: { baselinePosition: number | null; afterPosition: number | null; baselineAt: string | null; afterAt: string | null };
  limits: string[];
}

export function measurementWindow(completedAt: string, days = 56, lagDays = 14): MeasurementWindow {
  const d = Math.min(Math.max(Math.round(days), 14), 180), lag = Math.min(Math.max(Math.round(lagDays), 0), 60);
  return { completedAt, baselineStart: shift(completedAt, -d), baselineEnd: completedAt, afterStart: shift(completedAt, lag), afterEnd: shift(completedAt, lag + d), days: d, lagDays: lag };
}

/** Open the measurement window for a completed decision; moves it to `measuring`. */
export async function startMeasurement(ctx: { workspaceId: string; actor: string }, input: { id: string; revision: number; days?: number; lagDays?: number }) {
  const d = await getDecision(ctx.workspaceId, input.id);
  if (d.revision !== Number(input.revision)) throw new DecisionError("The decision changed since you opened it. Reload and try again.", 409);
  if (d.state !== "completed") throw new DecisionError("Only a completed decision can be measured.", 409);
  const done = d.receipts.filter((r) => r.status === "done" && r.completedAt).at(-1);
  if (!done) throw new DecisionError("No finished execution to measure from.", 409);
  const w = measurementWindow(done.completedAt!, input.days, input.lagDays);
  const at = nowIso();
  await env.DB.batch([
    sql("UPDATE growth_decisions SET state='measuring', revision=revision+1, updated_by=?, updated_at=? WHERE id=? AND revision=?", ctx.actor, at, input.id, input.revision),
    sql("INSERT INTO growth_decision_events (id,decision_id,version,kind,from_state,to_state,actor,reason,detail_json,at) VALUES (?,?,?,?,?,?,?,?,?,?)",
      uid(), input.id, d.version, "measurement-started", "completed", "measuring", ctx.actor, "", JSON.stringify({ window: w, externalRef: done.externalRef }), at),
  ]);
  return getDecision(ctx.workspaceId, input.id);
}

/** Pick non-overlapping Search Console periods that lie fully inside [start, end). */
function within(rows: Row[], start: string, end: string) {
  const inside = rows.filter((r) => String(r.period_start) >= day(start) && String(r.period_end) < day(end)).sort((a, b) => (String(a.period_start) < String(b.period_start) ? -1 : 1));
  const picked: Row[] = [];
  for (const r of inside) if (!picked.length || String(r.period_start) > String(picked.at(-1)!.period_end)) picked.push(r);
  return picked;
}

function siteMetrics(rows: Row[], start: string, end: string): PeriodMetrics {
  const byMetric = (m: string) => within(rows.filter((r) => r.metric === m), start, end);
  const clicks = byMetric("search_clicks"), impressions = byMetric("search_impressions"), position = byMetric("average_position");
  const sum = (xs: Row[]) => (xs.length ? xs.reduce((n, r) => n + Number(r.value), 0) : null);
  return { clicks: sum(clicks), impressions: sum(impressions), position: position.length ? round(position.reduce((n, r) => n + Number(r.value), 0) / position.length) : null, periods: clicks.map((r) => `${r.period_start}..${r.period_end}`) };
}

function phraseMetrics(rows: Row[], start: string, end: string, phrases: Set<string>) {
  const periods = within(rows.filter((r) => r.metric === "search_clicks"), start, end);
  let clicks = 0, impressions = 0, posWeighted = 0, seen = false;
  const matched = new Set<string>();
  for (const r of periods) {
    let top: Array<{ query?: string; clicks?: number; impressions?: number; position?: number }> = [];
    try { top = (JSON.parse(String(r.metadata_json ?? "{}")) as { topQueries?: typeof top }).topQueries ?? []; } catch { top = []; }
    for (const q of top) {
      const k = subjectKey("query", String(q.query ?? ""));
      if (!phrases.has(k)) continue;
      seen = true; matched.add(k);
      clicks += Number(q.clicks ?? 0); impressions += Number(q.impressions ?? 0); posWeighted += Number(q.position ?? 0) * Number(q.impressions ?? 0);
    }
  }
  const m: PeriodMetrics = { clicks: seen ? clicks : null, impressions: seen ? impressions : null, position: seen && impressions > 0 ? round(posWeighted / impressions) : null, periods: periods.map((r) => `${r.period_start}..${r.period_end}`) };
  return { m, matched };
}

/** The business's best position for the phrases in archived result pages captured in [start, end); the latest capture wins. */
async function serpPosition(workspaceId: string, website: string, phrases: string[], start: string, end: string) {
  const domain = subjectKey("domain", website || "");
  const keys = phrases.map((p) => subjectKey("query", p)).filter(Boolean).slice(0, 80);
  if (!domain || !keys.length) return { position: null as number | null, at: null as string | null, ids: [] as string[] };
  const obs = (await sql(`SELECT * FROM market_observations WHERE workspace_id=? AND scope='market' AND subject_kind='query' AND capability='serp' AND captured_at>=? AND captured_at<? AND subject_key IN (${keys.map(() => "?").join(",")}) ORDER BY captured_at DESC LIMIT 60`,
    workspaceId, start, end, ...keys).all<Row>()).results.map(toObservation);
  const latest = new Map<string, (typeof obs)[number]>();
  for (const o of obs) if (!latest.has(o.subjectKey)) latest.set(o.subjectKey, o);
  let best: number | null = null, at: string | null = null;
  const ids: string[] = [];
  for (const o of latest.values()) {
    ids.push(o.id);
    for (const r of o.rows as Array<Record<string, unknown>>) {
      const d = subjectKey("domain", String(r?.domain ?? "")), p = Number(r?.position ?? r?.rank_absolute);
      if (d && (d === domain || d.endsWith("." + domain)) && Number.isFinite(p) && (best === null || p < best)) best = p;
    }
    if (!at || o.capturedAt > at) at = o.capturedAt;
  }
  return { position: best, at, ids };
}

/** Direction from the evidence, most specific first: phrase clicks, phrase position, archived position, site clicks. */
export function verdictFor(m: OutcomeMetrics, windowOpen: boolean): { verdict: Verdict; basis: string } {
  if (windowOpen) return { verdict: "too_early", basis: "The after-period has not ended yet." };
  const rel = (a: number | null, b: number | null) => (a === null || b === null ? null : a === 0 ? (b > 0 ? 1 : 0) : (b - a) / a);
  const pc = rel(m.phrases.baseline.clicks, m.phrases.after.clicks);
  if (pc !== null && (m.phrases.baseline.clicks! + m.phrases.after.clicks!) >= 10) return { verdict: pc > 0.15 ? "improved" : pc < -0.15 ? "worse" : "no_change", basis: `Clicks for the decision's phrases ${pc >= 0 ? "+" : ""}${Math.round(pc * 100)}% (Search Console top queries).` };
  const pp = m.phrases.baseline.position !== null && m.phrases.after.position !== null ? m.phrases.baseline.position - m.phrases.after.position : null;
  if (pp !== null) return { verdict: pp >= 2 ? "improved" : pp <= -2 ? "worse" : "no_change", basis: `Average position for the phrases moved ${pp >= 0 ? "up" : "down"} ${Math.abs(round(pp))} (Search Console).` };
  const sp = m.serp.baselinePosition !== null && m.serp.afterPosition !== null ? m.serp.baselinePosition - m.serp.afterPosition : m.serp.baselinePosition === null && m.serp.afterPosition !== null ? 100 - m.serp.afterPosition : null;
  if (sp !== null) return { verdict: sp >= 2 ? "improved" : sp <= -2 ? "worse" : "no_change", basis: m.serp.baselinePosition === null ? `Now found at position ${m.serp.afterPosition} in archived result pages (not found before).` : `Best archived position ${m.serp.baselinePosition} → ${m.serp.afterPosition}.` };
  const sc = rel(m.site.baseline.clicks, m.site.after.clicks);
  if (sc !== null && (m.site.baseline.clicks! + m.site.after.clicks!) >= 30) return { verdict: sc > 0.15 ? "improved" : sc < -0.15 ? "worse" : "no_change", basis: `Whole-site clicks ${sc >= 0 ? "+" : ""}${Math.round(sc * 100)}%; no phrase-level data, so this is weak evidence.` };
  return { verdict: "insufficient_data", basis: "No Search Console periods or archived result pages cover both periods." };
}

/** Record what was observed for a measuring decision. Append-only: recording again adds a newer outcome. */
export async function recordOutcome(ctx: { workspaceId: string; actor: string }, input: { id: string; note?: string; now?: string }) {
  const d = await getDecision(ctx.workspaceId, input.id);
  if (d.state !== "measuring") throw new DecisionError("Start the measurement first.", 409);
  const started = d.events.filter((e) => e.kind === "measurement-started").at(-1);
  // A decision moved to measuring by a plain transition has no window yet: use the default one from its finished execution.
  const done = d.receipts.filter((r) => r.status === "done" && r.completedAt).at(-1);
  const w = (started?.detail as { window?: MeasurementWindow })?.window ?? (done ? measurementWindow(done.completedAt!) : null);
  if (!w) throw new DecisionError("No finished execution to measure from.", 409);
  const at = input.now ?? nowIso();
  const b = await sql("SELECT website FROM businesses WHERE id=?", d.businessId).first<Row>();
  const rows = (await sql("SELECT metric, value, period_start, period_end, metadata_json FROM provider_measurements WHERE workspace_id=? AND business_id=? AND provider_id='search-console' AND metric IN ('search_clicks','search_impressions','average_position') AND period_end>=? AND period_start<?",
    ctx.workspaceId, d.businessId, day(w.baselineStart), day(w.afterEnd)).all<Row>()).results;
  const phrases = d.content?.phrases ?? [];
  const keySet = new Set(phrases.map((p) => subjectKey("query", p)));
  const pb = phraseMetrics(rows, w.baselineStart, w.baselineEnd, keySet), pa = phraseMetrics(rows, w.afterStart, w.afterEnd, keySet);
  const sb = await serpPosition(ctx.workspaceId, String(b?.website ?? ""), phrases, w.baselineStart, w.baselineEnd);
  const sa = await serpPosition(ctx.workspaceId, String(b?.website ?? ""), phrases, w.afterStart, w.afterEnd);
  const metrics: OutcomeMetrics = {
    site: { baseline: siteMetrics(rows, w.baselineStart, w.baselineEnd), after: siteMetrics(rows, w.afterStart, w.afterEnd) },
    phrases: { baseline: pb.m, after: pa.m, matched: [...new Set([...pb.matched, ...pa.matched])], note: "Only the top queries kept with each Search Console sync are compared; phrases outside them are not counted." },
    serp: { baselinePosition: sb.position, afterPosition: sa.position, baselineAt: sb.at, afterAt: sa.at },
    limits: [
      "Observed change, not attributed: other work, seasonality and search engine updates move the same numbers.",
      ...(phrases.length ? [] : ["The decision lists no phrases; only whole-site numbers can be compared."]),
      ...(sb.at || sa.at ? [] : ["No archived result pages in either period; record a SERP scan to compare positions."]),
    ],
  };
  const { verdict, basis } = verdictFor(metrics, at < w.afterEnd);
  const score = d.scores.filter((s) => s.version === (d.approvedVersion ?? d.version)).at(-1) ?? d.latestScore;
  const id = uid();
  await env.DB.batch([
    sql("INSERT INTO decision_outcomes (id,workspace_id,decision_id,decision_version,score_id,scoring_version,predicted_score,confidence,action_type,window_json,metrics_json,verdict,observation_ids_json,note,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      id, ctx.workspaceId, d.id, d.approvedVersion ?? d.version, score?.id ?? null, score?.scoringVersion ?? "unscored", score?.score ?? null, score?.confidence ?? "low", d.actionType,
      JSON.stringify(w), JSON.stringify(metrics), verdict, JSON.stringify([...sb.ids, ...sa.ids]), `${basis}${input.note ? ` ${String(input.note).slice(0, 1000)}` : ""}`, ctx.actor, at),
    sql("INSERT INTO growth_decision_events (id,decision_id,version,kind,from_state,to_state,actor,reason,detail_json,at) VALUES (?,?,?,?,?,?,?,?,?,?)",
      uid(), d.id, d.version, "outcome-recorded", "measuring", "measuring", ctx.actor, "", JSON.stringify({ outcomeId: id, verdict }), at),
  ]);
  return { id, verdict, basis, window: w, metrics };
}

const toOutcome = (r: Row) => ({
  id: String(r.id), decisionId: String(r.decision_id), decisionVersion: Number(r.decision_version), scoreId: r.score_id === null ? null : String(r.score_id), scoringVersion: String(r.scoring_version),
  predictedScore: r.predicted_score === null ? null : Number(r.predicted_score), confidence: String(r.confidence), actionType: String(r.action_type), window: JSON.parse(String(r.window_json)) as MeasurementWindow,
  metrics: JSON.parse(String(r.metrics_json)) as OutcomeMetrics, verdict: String(r.verdict) as Verdict, observationIds: JSON.parse(String(r.observation_ids_json)) as string[], note: String(r.note), by: String(r.created_by), at: String(r.created_at),
});
export async function decisionOutcomes(workspaceId: string, decisionId: string) {
  return (await sql("SELECT * FROM decision_outcomes WHERE workspace_id=? AND decision_id=? ORDER BY created_at", workspaceId, decisionId).all<Row>()).results.map(toOutcome);
}

interface Group { n: number; improved: number; noChange: number; worse: number; rate: number | null; enough: boolean }
const group = (xs: Array<{ verdict: Verdict }>): Group => {
  const n = xs.length, improved = xs.filter((x) => x.verdict === "improved").length;
  return { n, improved, noChange: xs.filter((x) => x.verdict === "no_change").length, worse: xs.filter((x) => x.verdict === "worse").length, rate: n ? round(improved / n, 2) : null, enough: n >= MIN_OUTCOMES };
};

/**
 * Calibration per scoring version: for the latest conclusive outcome of each decision, did higher predicted scores go with
 * improvement? Also by score band, action type, confidence, category and city, and per component (average component value among
 * improved vs not improved). Groups with fewer than MIN_OUTCOMES are reported but marked as not enough.
 */
export async function calibrationReport(workspaceId: string) {
  const all = (await sql(`SELECT o.*, b.category AS business_category, b.city AS business_city FROM decision_outcomes o JOIN growth_decisions d ON d.id=o.decision_id JOIN businesses b ON b.id=d.business_id
    WHERE o.workspace_id=? ORDER BY o.created_at DESC`, workspaceId).all<Row>()).results.map((r) => ({ ...toOutcome(r), category: String(r.business_category ?? ""), city: String(r.business_city ?? "") }));
  const latest = new Map<string, (typeof all)[number]>();
  for (const o of all) if (!latest.has(o.decisionId) && (o.verdict === "improved" || o.verdict === "no_change" || o.verdict === "worse")) latest.set(o.decisionId, o);
  const conclusive = [...latest.values()];
  const pending = all.filter((o) => !latest.has(o.decisionId)).map((o) => o.decisionId).filter((v, i, a) => a.indexOf(v) === i).length;
  const scoreIds = conclusive.map((o) => o.scoreId).filter((x): x is string => Boolean(x));
  const components = new Map<string, Record<string, { value: number | null }>>();
  for (let i = 0; i < scoreIds.length; i += 90) {
    const chunk = scoreIds.slice(i, i + 90);
    for (const s of (await sql(`SELECT id, components_json FROM growth_decision_scores WHERE id IN (${chunk.map(() => "?").join(",")})`, ...chunk).all<Row>()).results) components.set(String(s.id), JSON.parse(String(s.components_json)));
  }
  const versions = [...new Set(conclusive.map((o) => o.scoringVersion))].sort();
  return {
    generatedAt: nowIso(), minOutcomes: MIN_OUTCOMES, conclusive: conclusive.length, pendingOrInconclusive: pending,
    note: "Outcomes are observed changes, not attributed effects. Read rates as signals to review, not proof.",
    versions: versions.map((v) => {
      const xs = conclusive.filter((o) => o.scoringVersion === v);
      const band = (lo: number, hi: number) => group(xs.filter((o) => o.predictedScore !== null && o.predictedScore >= lo && o.predictedScore < hi));
      const by = <K extends string>(f: (o: (typeof xs)[number]) => K) => Object.fromEntries([...new Set(xs.map(f))].map((k) => [k, group(xs.filter((o) => f(o) === k))]));
      const perComponent = Object.fromEntries(COMPONENTS.map((c) => {
        const val = (o: (typeof xs)[number]) => (o.scoreId ? components.get(o.scoreId)?.[c]?.value ?? null : null);
        const avg = (ys: typeof xs) => { const vs = ys.map(val).filter((x): x is number => x !== null); return vs.length ? { mean: round(vs.reduce((a, b) => a + b, 0) / vs.length), n: vs.length } : { mean: null, n: 0 }; };
        const imp = avg(xs.filter((o) => o.verdict === "improved")), not = avg(xs.filter((o) => o.verdict !== "improved"));
        const separation = imp.mean !== null && not.mean !== null && imp.n + not.n >= MIN_OUTCOMES ? round(imp.mean - not.mean) : null;
        return [c, { improved: imp, notImproved: not, separation }];
      })) as Record<Component, { improved: { mean: number | null; n: number }; notImproved: { mean: number | null; n: number }; separation: number | null }>;
      return { scoringVersion: v, overall: group(xs), bands: { high: band(70, 101), mid: band(40, 70), low: band(0, 40) }, byActionType: by((o) => o.actionType), byConfidence: by((o) => o.confidence), byCategory: by((o) => o.category || "unknown"), byCity: by((o) => o.city || "unknown"), components: perComponent };
    }),
  };
}

type Report = Awaited<ReturnType<typeof calibrationReport>>;

/**
 * Suggest weights for the next version from one version's report: components whose values separate improved from not
 * improved gain weight, the others lose it; each by at most MAX_WEIGHT_STEP; the total stays 100. Returns null when the
 * version has fewer than MIN_OUTCOMES conclusive outcomes.
 */
export function suggestWeights(report: Report, base: ScoringVersion) {
  const v = report.versions.find((x) => x.scoringVersion === base.id);
  if (!v || !v.overall.enough) return null;
  const w = { ...base.weights };
  const seps = COMPONENTS.map((c) => v.components[c].separation);
  const known = seps.filter((s): s is number => s !== null);
  if (!known.length) return null;
  const mean = known.reduce((a, b) => a + b, 0) / known.length;
  for (const c of COMPONENTS) {
    const s = v.components[c].separation;
    if (s === null) continue;
    w[c] = Math.max(0, w[c] + Math.max(-MAX_WEIGHT_STEP, Math.min(MAX_WEIGHT_STEP, Math.round((s - mean) / 5))));
  }
  // Keep the total at 100: give or take the difference from the largest weight.
  const total = COMPONENTS.reduce((n, c) => n + w[c], 0);
  const largest = COMPONENTS.reduce((a, c) => (w[c] > w[a] ? c : a), COMPONENTS[0]);
  w[largest] += 100 - total;
  return w;
}

const toVersion = (r: Row) => ({ id: String(r.id), status: String(r.status), weights: JSON.parse(String(r.weights_json)) as Record<Component, number>, basedOn: String(r.based_on), report: JSON.parse(String(r.report_json)), note: String(r.note), proposedBy: String(r.proposed_by), proposedAt: String(r.proposed_at), decidedBy: r.decided_by === null ? null : String(r.decided_by), decidedAt: r.decided_at === null ? null : String(r.decided_at), reason: r.decision_reason === null ? null : String(r.decision_reason) });

export async function scoringVersions(workspaceId: string) {
  const own = (await sql("SELECT * FROM scoring_versions WHERE workspace_id=? ORDER BY proposed_at", workspaceId).all<Row>()).results.map(toVersion);
  const activeOwn = own.find((v) => v.status === "active");
  return { builtIn: SCORING_VERSIONS.map((v) => ({ ...v, status: activeOwn ? "retired" : v.status })), workspace: own, active: activeOwn?.id ?? SCORING_VERSIONS.find((v) => v.status === "active")!.id };
}

/** Propose a new scoring version, with the report it was based on. It does nothing until approved. */
export async function proposeScoringVersion(ctx: { workspaceId: string; actor: string }, input: { weights?: Partial<Record<Component, number>>; note: string }) {
  const note = String(input.note ?? "").trim();
  if (!note) throw new DecisionError("Say why this version is proposed.");
  const base = await activeVersionFor(ctx.workspaceId);
  const report = await calibrationReport(ctx.workspaceId);
  const suggested = suggestWeights(report, base);
  const weights = { ...base.weights } as Record<Component, number>;
  const given = input.weights ?? suggested ?? null;
  if (!given) throw new DecisionError(`Not enough measured outcomes for ${base.id} (at least ${MIN_OUTCOMES}); give weights explicitly if you still want to propose one.`, 409);
  for (const c of COMPONENTS) if (given[c] !== undefined) { const x = Number(given[c]); if (!Number.isFinite(x) || x < 0 || x > 100) throw new DecisionError(`Weight for ${c} must be 0-100.`); weights[c] = Math.round(x); }
  if (COMPONENTS.reduce((n, c) => n + weights[c], 0) !== 100) throw new DecisionError("Weights must add up to 100.");
  if (COMPONENTS.every((c) => weights[c] === base.weights[c])) throw new DecisionError("These are the current weights.");
  const count = Number((await sql("SELECT COUNT(*) AS n FROM scoring_versions WHERE workspace_id=?", ctx.workspaceId).first<Row>())?.n ?? 0);
  const id = `growth-score-w${count + 1}-${ctx.workspaceId.slice(0, 8)}`;
  await sql("INSERT INTO scoring_versions (id,workspace_id,status,weights_json,based_on,report_json,note,proposed_by,proposed_at) VALUES (?,?,'proposed',?,?,?,?,?,?)",
    id, ctx.workspaceId, JSON.stringify(weights), base.id, JSON.stringify(report.versions.find((v) => v.scoringVersion === base.id) ?? null), note.slice(0, 2000), ctx.actor, nowIso()).run();
  return { id, weights, basedOn: base.id, suggested: suggested !== null && !input.weights };
}

/** Approve (becomes active; the previous workspace version is retired) or reject a proposed version, with a reason. */
export async function decideScoringVersion(ctx: { workspaceId: string; actor: string }, input: { id: string; approve: boolean; reason: string }) {
  const reason = String(input.reason ?? "").trim();
  if (!reason) throw new DecisionError("Give the reason.");
  const r = await sql("SELECT * FROM scoring_versions WHERE id=? AND workspace_id=?", input.id, ctx.workspaceId).first<Row>();
  if (!r) throw new DecisionError("Scoring version not found.", 404);
  if (r.status !== "proposed") throw new DecisionError(`This version is already ${r.status}.`, 409);
  const at = nowIso();
  if (!input.approve) {
    await sql("UPDATE scoring_versions SET status='rejected', decided_by=?, decided_at=?, decision_reason=? WHERE id=? AND status='proposed'", ctx.actor, at, reason.slice(0, 2000), input.id).run();
  } else {
    await env.DB.batch([
      sql("UPDATE scoring_versions SET status='retired' WHERE workspace_id=? AND status='active'", ctx.workspaceId),
      sql("UPDATE scoring_versions SET status='active', decided_by=?, decided_at=?, decision_reason=? WHERE id=? AND status='proposed'", ctx.actor, at, `${reason.slice(0, 1900)}${r.proposed_by === ctx.actor ? " (approved by the proposer)" : ""}`, input.id),
    ]);
  }
  return scoringVersions(ctx.workspaceId);
}
