/**
 * Keyword clusters (Growth Decisions phase E): phrases grouped by shared search intent and head terms, so one page or
 * listing answers one intent instead of one page per keyword variation. Deterministic and explainable: the same phrases
 * give the same clusters, and each cluster says why its phrases belong together.
 *
 * Method (`clusters-v1`): lower case, Lithuanian letters folded, stop words and the business's own city removed, each
 * remaining word cut to its first five letters (so "kėdainiai" / "kėdainiuose" and "picerija" / "picerijos" meet). Phrases
 * with the same head-word set form a group; groups that share at least half their head words and the same main intent are
 * merged. A cluster is flagged for review when its phrases disagree on intent, when it is very broad, or when nothing in it
 * has known demand. Every run, and every operator edit, is kept as its own set.
 */
import { env } from "cloudflare:workers";
import { labsMarket, KEYWORD_METRICS, type KeywordMetric } from "./keyword-discovery";
import { toObservation } from "./market-observations";

export const CLUSTER_ALGORITHM = "clusters-v1";
const STOP = new Set(["ir", "su", "be", "iš", "is", "į", "i", "ar", "kur", "kaip", "kas", "prie", "netoli", "arti", "the", "a", "an", "and", "or", "of", "in", "near", "me", "for", "to", "with", "best", "geriausias", "geriausia", "geriausi"]);
const FOLD: Record<string, string> = { ą: "a", č: "c", ę: "e", ė: "e", į: "i", š: "s", ų: "u", ū: "u", ž: "z" };
const fold = (s: string) => s.toLowerCase().replace(/[ąčęėįšųūž]/g, (c) => FOLD[c] ?? c);
const stem = (w: string) => w.slice(0, 5);

export interface ClusterPhrase { keyword: string; searchVolume: number | null; mainIntent: string | null; keywordDifficulty: number | null }
export interface Cluster {
  key: string; label: string; headTerms: string[]; intent: string | null; representative: string;
  phrases: ClusterPhrase[]; totalVolume: number | null; unknownVolume: number;
  flags: string[]; why: string;
}

export function headTerms(phrase: string, locationWords: string[]) {
  // Place names are compared on their first four letters, so short forms meet too ("kaunas" / "kaune").
  const loc = locationWords.flatMap((w) => fold(w).split(/[^a-z0-9]+/)).filter((w) => w.length >= 4).map((w) => w.slice(0, 4));
  return [...new Set(fold(phrase).split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w) && !loc.includes(w.slice(0, 4))).map(stem))].sort();
}

export function clusterPhrases(phrases: ClusterPhrase[], locationWords: string[]): Cluster[] {
  // 1. Same head-word set → same group.
  const groups = new Map<string, ClusterPhrase[]>();
  for (const p of phrases) {
    const h = headTerms(p.keyword, locationWords);
    const k = h.join(" ") || "(location only)";
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  // 2. Merge groups that share at least half of their head words and the same majority intent.
  const intentOf = (ps: ClusterPhrase[]) => { const c = new Map<string, number>(); for (const p of ps) if (p.mainIntent) c.set(p.mainIntent, (c.get(p.mainIntent) ?? 0) + 1); return [...c.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? null; };
  let list = [...groups.entries()].map(([k, ps]) => ({ terms: k === "(location only)" ? [] : k.split(" "), ps })).sort((a, b) => (a.terms.join(" ") < b.terms.join(" ") ? -1 : 1));
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (!a.terms.length || !b.terms.length) continue;
      const shared = a.terms.filter((t) => b.terms.includes(t)).length;
      if (shared / Math.min(a.terms.length, b.terms.length) >= 0.5 && intentOf(a.ps) === intentOf(b.ps)) {
        list[i] = { terms: [...new Set([...a.terms.filter((t) => b.terms.includes(t))])].sort(), ps: [...a.ps, ...b.ps] };
        list.splice(j, 1); merged = true; break outer;
      }
    }
  }
  list = list.sort((a, b) => (sumVol(b.ps) ?? -1) - (sumVol(a.ps) ?? -1) || (a.terms.join(" ") < b.terms.join(" ") ? -1 : 1));
  return list.map(({ terms, ps }) => {
    const sorted = [...ps].sort((a, b) => (b.searchVolume ?? -1) - (a.searchVolume ?? -1) || (a.keyword < b.keyword ? -1 : 1));
    const intents = new Set(ps.map((p) => p.mainIntent).filter(Boolean));
    const flags: string[] = [];
    if (intents.size > 1) flags.push(`mixed intent (${[...intents].join(", ")}): check it is one page`);
    if (ps.length > 25) flags.push("very broad: consider splitting");
    if (ps.every((p) => p.searchVolume === null)) flags.push("no known demand");
    if (!terms.length) flags.push("only the place name: no topic");
    return {
      key: terms.join("-") || "location-only", label: sorted[0].keyword, headTerms: terms, intent: intentOf(ps), representative: sorted[0].keyword,
      phrases: sorted, totalVolume: sumVol(ps), unknownVolume: ps.filter((p) => p.searchVolume === null).length, flags,
      why: terms.length ? `Phrases share the head words "${terms.join(", ")}" (place names removed)${intents.size === 1 ? ` and ${[...intents][0]} intent` : ""}.` : "Phrases name only the place.",
    };
  });
}
function sumVol(ps: ClusterPhrase[]) { const k = ps.filter((p) => p.searchVolume !== null); return k.length ? k.reduce((n, p) => n + (p.searchVolume ?? 0), 0) : null; }

type Row = Record<string, unknown>;
const sql = (q: string, ...a: unknown[]) => env.DB.prepare(q).bind(...a);

/** Cluster the business's market phrases from the archive (or the given phrases), and keep the set. */
export async function buildClusterSet(ctx: { workspaceId: string; actor: string }, input: { businessId: string; phrases?: string[] }) {
  const b = await sql("SELECT id, city, country FROM businesses WHERE id=? AND workspace_id=?", input.businessId, ctx.workspaceId).first<Row>();
  if (!b) throw new Error("Business not found in this workspace.");
  const market = labsMarket(String(b.country));
  const wanted = (input.phrases ?? []).map((p) => fold(String(p)).replace(/\s+/g, " ").trim()).filter(Boolean);
  const rows = (await sql(`SELECT * FROM market_observations WHERE workspace_id=? AND scope='market' AND capability=? AND location_code=? AND language=? ORDER BY captured_at DESC LIMIT 2000`, ctx.workspaceId, KEYWORD_METRICS, market.locationName, market.languageCode).all<Row>()).results.map(toObservation);
  const latest = new Map<string, ClusterPhrase>();
  for (const o of rows) {
    if (latest.has(o.subjectKey)) continue;
    if (wanted.length && !wanted.includes(fold(o.subjectKey))) continue;
    const m = (o.rows[0] ?? {}) as Partial<KeywordMetric>;
    latest.set(o.subjectKey, { keyword: o.subjectKey, searchVolume: m.searchVolume ?? null, mainIntent: m.mainIntent ?? null, keywordDifficulty: m.keywordDifficulty ?? null });
  }
  for (const w of wanted) if (![...latest.keys()].some((k) => fold(k) === w)) latest.set(w, { keyword: w, searchVolume: null, mainIntent: null, keywordDifficulty: null });
  const clusters = clusterPhrases([...latest.values()], [String(b.city)]);
  const id = crypto.randomUUID(), at = new Date().toISOString();
  await sql("INSERT INTO keyword_cluster_sets (id,workspace_id,business_id,algorithm_version,market_json,clusters_json,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)",
    id, ctx.workspaceId, input.businessId, CLUSTER_ALGORITHM, JSON.stringify(market), JSON.stringify(clusters), ctx.actor, at).run();
  return { id, createdAt: at, market, clusters };
}

/** An operator moves a phrase to another cluster, renames, merges or excludes. Kept as a new set with the reason. */
export async function editClusterSet(ctx: { workspaceId: string; actor: string }, input: { setId: string; edit: { kind: "move" | "rename" | "merge" | "exclude"; phrase?: string; from?: string; to?: string; label?: string }; reason: string }) {
  const s = await sql("SELECT * FROM keyword_cluster_sets WHERE id=? AND workspace_id=?", input.setId, ctx.workspaceId).first<Row>();
  if (!s) throw new Error("Cluster set not found.");
  const reason = String(input.reason ?? "").trim();
  if (!reason) throw new Error("Say why the clusters are changed.");
  const clusters = JSON.parse(String(s.clusters_json)) as Cluster[];
  const find = (k?: string) => clusters.find((c) => c.key === k) ?? (() => { throw new Error(`No cluster "${k}".`); })();
  const e = input.edit;
  if (e.kind === "rename") find(e.from).label = String(e.label ?? "").slice(0, 120) || find(e.from).label;
  else if (e.kind === "exclude" || e.kind === "move") {
    const src = find(e.from); const p = src.phrases.find((x) => x.keyword === e.phrase);
    if (!p) throw new Error(`"${e.phrase}" is not in "${e.from}".`);
    src.phrases = src.phrases.filter((x) => x !== p);
    if (e.kind === "move") find(e.to).phrases.push(p);
  } else if (e.kind === "merge") {
    const a = find(e.from), b = find(e.to);
    b.phrases.push(...a.phrases); clusters.splice(clusters.indexOf(a), 1);
  } else throw new Error("Unknown edit.");
  for (const c of clusters) { c.totalVolume = sumVol(c.phrases); c.unknownVolume = c.phrases.filter((p) => p.searchVolume === null).length; }
  const kept = clusters.filter((c) => c.phrases.length);
  const id = crypto.randomUUID(), at = new Date().toISOString();
  await sql("INSERT INTO keyword_cluster_sets (id,workspace_id,business_id,algorithm_version,market_json,clusters_json,derived_from,edit_json,reason,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    id, ctx.workspaceId, s.business_id, `${CLUSTER_ALGORITHM}+edit`, s.market_json, JSON.stringify(kept), input.setId, JSON.stringify(e), reason, ctx.actor, at).run();
  return { id, createdAt: at, clusters: kept, derivedFrom: input.setId };
}

export async function latestClusterSets(workspaceId: string, businessId: string, limit = 5) {
  return (await sql("SELECT * FROM keyword_cluster_sets WHERE workspace_id=? AND business_id=? ORDER BY created_at DESC LIMIT ?", workspaceId, businessId, limit).all<Row>()).results
    .map((r) => ({ id: String(r.id), algorithm: String(r.algorithm_version), market: JSON.parse(String(r.market_json)), clusters: JSON.parse(String(r.clusters_json)) as Cluster[], derivedFrom: r.derived_from ? String(r.derived_from) : null, edit: r.edit_json ? JSON.parse(String(r.edit_json)) : null, reason: String(r.reason), by: String(r.created_by), at: String(r.created_at) }));
}
