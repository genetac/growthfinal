/**
 * Briefs and QA for Growth Decisions (phase E). A brief turns a decision into a structured instruction for
 * implementation: goal, phrases, structure for the action type, the evidence it rests on (archive observations with
 * dates), competitors seen, assumptions, claims that must be verified, and limitations. QA checks evidence, freshness,
 * duplicates, conflicts and claims; it never approves. Every brief, generated or edited, is a new brief version tied to a
 * new decision version, so approval always covers one exact brief and a later edit returns the decision to review.
 */
import { env } from "cloudflare:workers";
import { editDecision, getDecision, DecisionError, type DecisionContent } from "./growth-decisions";
import { subjectKey, toObservation } from "./market-observations";
import { labsMarket } from "./keyword-discovery";

export interface Brief {
  decisionId: string; actionType: string; language: string; goal: string;
  primaryPhrase: string | null; secondaryPhrases: string[]; intent: string | null;
  structure: Array<{ part: string; guidance: string }>;
  sources: Array<{ observationId: string; kind: string; subject: string; capturedAt: string }>;
  competitorsObserved: Array<{ domain: string; position: number | null; title: string; query: string; capturedAt: string }>;
  assumptions: string[]; claimsToVerify: string[]; limitations: string[]; notes: string;
}
export interface QaResult { status: "pass" | "needs_revision" | "blocked"; checks: Array<{ check: string; result: "ok" | "warning" | "revise" | "block"; detail: string }>; boundary: string }

type Row = Record<string, unknown>;
const sql = (q: string, ...a: unknown[]) => env.DB.prepare(q).bind(...a);

const SUPERLATIVE = /\b(geriausi\w*|pigiausi\w*|greičiausi\w*|nr\.?\s*1|#1|best|cheapest|fastest|number one|nemokam\w*|free|garantuo\w*|guarantee\w*)\b/i;

const STRUCTURE: Record<string, Array<{ part: string; guidance: string }>> = {
  page: [
    { part: "Title and main heading", guidance: "Use the primary phrase naturally, in the business's language; one page answers one intent." },
    { part: "What is offered", guidance: "The concrete offer for this intent (dishes, services), with real names and verified prices." },
    { part: "Where and when", guidance: "Address, service area, opening hours and how to get there; must match the Business Profile." },
    { part: "How to order or book", guidance: "One clear action: order online, call, book; link to the kit's own ordering where it exists." },
    { part: "Questions people ask", guidance: "Answer the secondary phrases as short questions and answers; no keyword lists." },
    { part: "Trust", guidance: "Real reviews or photos only, with permission; no invented testimonials." },
  ],
  listing: [
    { part: "Category and description", guidance: "Primary category matching the intent; description in the business's own words, no keyword stuffing." },
    { part: "Products or services", guidance: "Items that answer the phrases, with verified prices." },
    { part: "Photos and posts", guidance: "Current photos; a post about the offer if it is seasonal." },
    { part: "Opening hours and links", guidance: "Hours, ordering or booking link, website page for this intent." },
  ],
  content: [
    { part: "Question the article answers", guidance: "Phrase the main intent as the reader's question." },
    { part: "Outline", guidance: "Sections that answer the secondary phrases; cite sources for facts." },
    { part: "Link to the offer", guidance: "Where the reader can act (page, order, booking)." },
  ],
  design: [
    { part: "What the design must achieve", guidance: "The intent and the one action to make easy." },
    { part: "Content to include", guidance: "Verified offer, prices, hours, location." },
  ],
  outreach: [
    { part: "Who and why", guidance: "Each site with the reason it would want to link or mention the business; no bulk messages." },
    { part: "Message draft", guidance: "Personal, factual, with what the business offers them; needs separate approval before sending." },
  ],
  other: [{ part: "Steps", guidance: "Describe each step and who does it." }],
};

/** Archive evidence for the brief: SERP results for the phrases (competitors) and the keyword rows the score used. */
async function evidence(workspaceId: string, phrases: string[], scoreInputs: { keywords?: Array<{ keyword: string; observationId: string | null; observedAt: string; searchVolume: number | null; mainIntent: string | null }>; observationIds?: string[] } | null) {
  const keys = phrases.map((p) => subjectKey("query", p)).slice(0, 50);
  const serps = keys.length ? (await sql(`SELECT * FROM market_observations WHERE workspace_id=? AND scope='market' AND capability='serp' AND subject_kind='query' AND subject_key IN (${keys.map(() => "?").join(",")}) ORDER BY captured_at DESC LIMIT 20`, workspaceId, ...keys).all<Row>()).results.map(toObservation) : [];
  const seen = new Set<string>();
  const competitors: Brief["competitorsObserved"] = [];
  for (const o of serps) for (const r of (o.rows as Array<Record<string, unknown>>).slice(0, 10)) {
    const d = subjectKey("domain", String(r?.domain ?? ""));
    if (!d || seen.has(d)) continue;
    seen.add(d);
    competitors.push({ domain: d, position: Number.isFinite(Number(r?.position)) ? Number(r.position) : null, title: String(r?.title ?? "").slice(0, 200), query: o.subjectKey, capturedAt: o.capturedAt });
  }
  const sources: Brief["sources"] = [
    ...(scoreInputs?.keywords ?? []).filter((k) => k.observationId).map((k) => ({ observationId: k.observationId!, kind: "keyword-metrics", subject: k.keyword, capturedAt: k.observedAt })),
    ...serps.map((o) => ({ observationId: o.id, kind: "serp", subject: o.subjectKey, capturedAt: o.capturedAt })),
  ];
  return { competitors: competitors.slice(0, 15), sources };
}

export function buildBrief(d: Awaited<ReturnType<typeof getDecision>>, language: string, ev: { competitors: Brief["competitorsObserved"]; sources: Brief["sources"] }): Brief {
  const c = d.content!;
  const kw = (d.latestScore?.inputs?.keywords ?? []) as Array<{ keyword: string; searchVolume: number | null; mainIntent: string | null }>;
  const known = [...kw].sort((a, b) => (b.searchVolume ?? -1) - (a.searchVolume ?? -1));
  const primary = known.find((k) => k.searchVolume !== null)?.keyword ?? c.phrases[0] ?? null;
  const intents = new Map<string, number>(); for (const k of kw) if (k.mainIntent) intents.set(k.mainIntent, (intents.get(k.mainIntent) ?? 0) + 1);
  const claims = new Set(["Prices", "Opening hours", "Service or delivery area", "Availability of every item named"]);
  const m = [c.proposal, c.target].join(" ").match(new RegExp(SUPERLATIVE.source, "gi")) ?? [];
  for (const w of m) claims.add(`"${w}" needs proof or must be removed`);
  const s = d.latestScore;
  const limitations = [
    "Search volumes, difficulty and intent are provider estimates, not traffic forecasts.",
    "Ranking positions vary by device, location and time; the SERP rows are dated snapshots.",
    ...(s ? (s.provisional ? [`The score is provisional: ${s.coverage}% of the weight was known (missing: ${Object.entries(s.components).filter(([, x]) => (x as { value: number | null }).value === null).map(([k]) => k).join(", ")}).`] : []) : ["The decision has no score for this version."]),
    ...(s && s.confidence === "low" ? ["Confidence is low."] : []),
  ];
  return {
    decisionId: d.id, actionType: d.actionType, language, goal: c.target,
    primaryPhrase: primary, secondaryPhrases: c.phrases.filter((p) => p !== primary), intent: [...intents.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    structure: STRUCTURE[d.actionType] ?? STRUCTURE.other,
    sources: ev.sources, competitorsObserved: ev.competitors,
    assumptions: c.assumptions, claimsToVerify: [...claims], limitations, notes: c.proposal,
  };
}

export async function runQa(workspaceId: string, d: Awaited<ReturnType<typeof getDecision>>, brief: Brief): Promise<QaResult> {
  const checks: QaResult["checks"] = [];
  const s = d.latestScore;
  checks.push(s ? { check: "evidence", result: s.coverage >= 50 ? "ok" : "warning", detail: `Score ${s.score ?? "unknown"} with ${s.coverage}% of the weight known.` } : { check: "evidence", result: "revise", detail: "This version has no score." });
  const ages = brief.sources.map((x) => (Date.now() - Date.parse(x.capturedAt)) / 86_400_000).filter(Number.isFinite);
  checks.push(!ages.length ? { check: "freshness", result: "warning", detail: "No archived evidence linked." } : Math.max(...ages) > 60 ? { check: "freshness", result: "warning", detail: `The oldest evidence is ${Math.round(Math.max(...ages))} days old.` } : { check: "freshness", result: "ok", detail: "Evidence is from the last 60 days." });
  if (s?.risk === "blocked") checks.push({ check: "risk", result: "block", detail: s.riskReasons.join("; ") });
  else if (s?.risk === "review_required") checks.push({ check: "risk", result: "warning", detail: `Review needed: ${s.riskReasons.join("; ")}` });
  else checks.push({ check: "risk", result: "ok", detail: "No risk recorded." });
  const offers = (s?.inputs as { offers?: string } | undefined)?.offers;
  checks.push(offers === "no" ? { check: "conflict", result: "block", detail: "The business does not offer what this brief targets." } : offers === "unknown" || !offers ? { check: "conflict", result: "warning", detail: "Not yet confirmed that the business offers this." } : { check: "conflict", result: "ok", detail: "The offer is confirmed." });
  checks.push(brief.primaryPhrase ? { check: "focus", result: "ok", detail: `Primary phrase: ${brief.primaryPhrase}.` } : { check: "focus", result: "revise", detail: "No phrase to build around." });
  // Duplicates: another open decision for the same business with mostly the same phrases.
  const mine = new Set(d.content?.phrases ?? []);
  const others = (await sql("SELECT d.id, d.title, v.content_json FROM growth_decisions d JOIN growth_decision_versions v ON v.decision_id=d.id AND v.version=d.version WHERE d.workspace_id=? AND d.business_id=? AND d.id<>? AND d.state NOT IN ('rejected','cancelled')", workspaceId, d.businessId, d.id).all<Row>()).results;
  const dup = others.find((o) => { const p = (JSON.parse(String(o.content_json)) as DecisionContent).phrases; const shared = p.filter((x) => mine.has(x)).length; return mine.size > 0 && p.length > 0 && shared / Math.min(mine.size, p.length) >= 0.5; });
  checks.push(dup ? { check: "duplicate", result: "revise", detail: `Overlaps "${String(dup.title)}": merge or split the phrases.` } : { check: "duplicate", result: "ok", detail: "No overlapping open decision." });
  const claims = brief.claimsToVerify.filter((x) => x.includes("needs proof"));
  checks.push(claims.length ? { check: "claims", result: "warning", detail: claims.join("; ") } : { check: "claims", result: "ok", detail: "Standard facts to verify are listed." });
  const status: QaResult["status"] = checks.some((c) => c.result === "block") ? "blocked" : checks.some((c) => c.result === "revise") ? "needs_revision" : "pass";
  return { status, checks, boundary: "QA checks evidence, freshness, conflicts, duplicates and claims. It does not approve anything; a person reviews the decision." };
}

async function store(ctx: { workspaceId: string; actor: string }, decisionId: string, revision: number, brief: Brief, source: "generated" | "edited") {
  const d0 = await getDecision(ctx.workspaceId, decisionId);
  if (d0.revision !== Number(revision)) throw new DecisionError("The decision changed since you opened it. Reload and try again.", 409);
  if (["executing", "completed", "measuring", "cancelled"].includes(d0.state)) throw new DecisionError(`A ${d0.state} decision gets no new brief.`, 409);
  const next = Number((await sql("SELECT COALESCE(MAX(brief_version),0) AS n FROM decision_briefs WHERE decision_id=?", decisionId).first<Row>())?.n ?? 0) + 1;
  // The brief becomes part of the decision: a new decision version (back to review if review had started).
  let d = await editDecision(ctx, { id: decisionId, revision, content: { ...d0.content!, briefVersion: next } });
  // A brief does not change the phrases the score was computed from: the last score is carried to the new version as a
  // new row that names where it came from (scores are never edited).
  const prev = d0.latestScore;
  if (prev && d.version !== d0.version && !d.scores.some((x) => x.version === d.version)) {
    const sid = crypto.randomUUID();
    await env.DB.batch([
      sql("INSERT INTO growth_decision_scores (id,decision_id,version,scoring_version,weights_json,inputs_json,components_json,score,coverage,provisional,confidence,risk,risk_reasons_json,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        sid, decisionId, d.version, prev.scoringVersion, JSON.stringify(prev.weights), JSON.stringify({ ...prev.inputs, carriedFrom: prev.id }), JSON.stringify(prev.components), prev.score, prev.coverage, prev.provisional ? 1 : 0, prev.confidence, prev.risk, JSON.stringify(prev.riskReasons), ctx.actor, new Date().toISOString()),
      sql("UPDATE growth_decisions SET latest_score_id=? WHERE id=?", sid, decisionId),
    ]);
    d = await getDecision(ctx.workspaceId, decisionId);
  }
  const qa = await runQa(ctx.workspaceId, d, brief);
  await sql("INSERT INTO decision_briefs (id,decision_id,decision_version,brief_version,content_json,qa_json,qa_status,source,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    crypto.randomUUID(), decisionId, d.version, next, JSON.stringify(brief), JSON.stringify(qa), qa.status, source, ctx.actor, new Date().toISOString()).run();
  return { decision: await getDecision(ctx.workspaceId, decisionId), brief, qa, briefVersion: next };
}

export async function generateBrief(ctx: { workspaceId: string; actor: string }, input: { id: string; revision: number }) {
  const d = await getDecision(ctx.workspaceId, input.id);
  const b = await sql("SELECT country FROM businesses WHERE id=?", d.businessId).first<Row>();
  const ev = await evidence(ctx.workspaceId, d.content?.phrases ?? [], d.latestScore?.inputs ?? null);
  return store(ctx, input.id, input.revision, buildBrief(d, labsMarket(String(b?.country ?? "")).languageCode, ev), "generated");
}

/** An operator edits the brief text parts; the evidence lists stay as generated. */
export async function editBrief(ctx: { workspaceId: string; actor: string }, input: { id: string; revision: number; changes: Partial<Pick<Brief, "goal" | "primaryPhrase" | "secondaryPhrases" | "structure" | "assumptions" | "claimsToVerify" | "notes">> }) {
  const cur = await latestBrief(input.id);
  if (!cur) throw new DecisionError("Generate a brief first.", 409);
  const c = input.changes;
  const next: Brief = {
    ...cur.brief,
    goal: c.goal === undefined ? cur.brief.goal : String(c.goal).slice(0, 500),
    primaryPhrase: c.primaryPhrase === undefined ? cur.brief.primaryPhrase : String(c.primaryPhrase).slice(0, 80) || null,
    secondaryPhrases: Array.isArray(c.secondaryPhrases) ? c.secondaryPhrases.map((x) => String(x).slice(0, 80)).slice(0, 50) : cur.brief.secondaryPhrases,
    structure: Array.isArray(c.structure) ? c.structure.map((x) => ({ part: String(x.part).slice(0, 120), guidance: String(x.guidance).slice(0, 1000) })).slice(0, 20) : cur.brief.structure,
    assumptions: Array.isArray(c.assumptions) ? c.assumptions.map((x) => String(x).slice(0, 300)).slice(0, 20) : cur.brief.assumptions,
    claimsToVerify: Array.isArray(c.claimsToVerify) ? [...new Set([...cur.brief.claimsToVerify, ...c.claimsToVerify.map((x) => String(x).slice(0, 300))])] : cur.brief.claimsToVerify,
    notes: c.notes === undefined ? cur.brief.notes : String(c.notes).slice(0, 4000),
  };
  return store(ctx, input.id, input.revision, next, "edited");
}

export async function latestBrief(decisionId: string) {
  const r = await sql("SELECT * FROM decision_briefs WHERE decision_id=? ORDER BY brief_version DESC LIMIT 1", decisionId).first<Row>();
  return r ? { briefVersion: Number(r.brief_version), decisionVersion: Number(r.decision_version), brief: JSON.parse(String(r.content_json)) as Brief, qa: JSON.parse(String(r.qa_json)) as QaResult, source: String(r.source), by: String(r.created_by), at: String(r.created_at) } : null;
}

/** The handoff for implementation: only for an approved decision whose approved version carries this brief. */
export async function briefHandoff(workspaceId: string, decisionId: string) {
  const d = await getDecision(workspaceId, decisionId);
  if (!["approved", "executing", "completed", "measuring"].includes(d.state) || d.approvedVersion === null) throw new DecisionError("Only an approved decision is handed to implementation.", 409);
  const approved = d.versions.find((v) => v.version === d.approvedVersion)?.content;
  const r = await sql("SELECT * FROM decision_briefs WHERE decision_id=? AND brief_version=?", decisionId, approved?.briefVersion ?? -1).first<Row>();
  if (!r) throw new DecisionError("The approved version has no brief.", 409);
  const b = JSON.parse(String(r.content_json)) as Brief, qa = JSON.parse(String(r.qa_json)) as QaResult;
  const approval = d.events.filter((e) => e.kind === "approval" && e.version === d.approvedVersion).at(-1);
  const lines = [
    `# ${d.title}`, ``, `Decision ${d.id}, version ${d.approvedVersion}, brief ${b && approved?.briefVersion}. Approved by ${approval?.actor ?? "?"} on ${approval?.at.slice(0, 10) ?? "?"}: ${String(approval?.detail.permittedAction ?? "")}`, ``,
    `## Goal`, b.goal, ``, `Primary phrase: ${b.primaryPhrase ?? "none"}${b.secondaryPhrases.length ? `; also: ${b.secondaryPhrases.join(", ")}` : ""}. Language: ${b.language}. Intent: ${b.intent ?? "unknown"}.`, ``,
    `## Structure`, ...b.structure.map((s) => `- **${s.part}**: ${s.guidance}`), ``,
    `## Verify before publishing`, ...b.claimsToVerify.map((c) => `- ${c}`), ``,
    `## Assumptions`, ...(b.assumptions.length ? b.assumptions.map((a) => `- ${a}`) : ["- none recorded"]), ``,
    `## Evidence`, ...b.sources.map((s) => `- ${s.kind} · ${s.subject} · observed ${s.capturedAt.slice(0, 10)} (${s.observationId})`), ``,
    `## Competitors seen`, ...(b.competitorsObserved.length ? b.competitorsObserved.map((c) => `- ${c.domain}${c.position ? ` (#${c.position} for "${c.query}")` : ""} · ${c.capturedAt.slice(0, 10)}`) : ["- none in the archive"]), ``,
    `## Limitations`, ...b.limitations.map((l) => `- ${l}`), ``,
    `## QA (${qa.status})`, ...qa.checks.map((c) => `- ${c.check}: ${c.result} — ${c.detail}`), ``, qa.boundary,
  ];
  return { markdown: lines.join("\n"), brief: b, qa };
}
