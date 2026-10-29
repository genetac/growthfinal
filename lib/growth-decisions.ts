/**
 * Growth Decisions (phase D): a traceable record per proposed action for one business — what is proposed, why (score
 * with its version, weights and input snapshot from the scan archive), who approved which exact version, what was done
 * and, later, what happened. Content changes create a new version; a material change after review or approval sends the
 * decision back to review. Events are append-only. Execution is idempotent per key.
 *
 *   draft → researching → proposed → in_review → approved | rejected | needs_revision → executing → completed → measuring
 *   plus blocked, failed, cancelled.
 */
import { env } from "cloudflare:workers";
import { canonicalJson, subjectKey, toObservation, type StoredObservation } from "./market-observations";
import { labsMarket, KEYWORD_METRICS, type KeywordMetric } from "./keyword-discovery";
import { scoreDecision, SCORING_VERSIONS, type ScoreInputs, type ScoreResult, type ScoringVersion } from "./decision-scoring";

export const DECISION_STATES = ["draft", "researching", "proposed", "in_review", "approved", "rejected", "needs_revision", "executing", "completed", "measuring", "blocked", "failed", "cancelled"] as const;
export type DecisionState = (typeof DECISION_STATES)[number];
export const ACTION_TYPES = ["page", "listing", "content", "design", "outreach", "other"] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

/** Moves an operator may make with `transition`. Approval, execution and completion have their own commands. */
const MOVES: Record<DecisionState, DecisionState[]> = {
  draft: ["researching", "proposed", "cancelled"],
  researching: ["proposed", "blocked", "failed", "cancelled"],
  proposed: ["in_review", "researching", "blocked", "cancelled"],
  in_review: ["needs_revision", "rejected", "cancelled"],
  needs_revision: ["proposed", "cancelled"],
  approved: ["needs_revision", "cancelled"],
  rejected: ["proposed"],
  executing: [],
  completed: ["measuring"],
  measuring: [],
  blocked: ["proposed", "cancelled"],
  failed: ["proposed", "cancelled"],
  cancelled: [],
};

export interface DecisionContent {
  /** The customer intent or opportunity, in words. */
  target: string;
  /** Search phrases this decision is about (scored against the archive). */
  phrases: string[];
  /** What would be built or done: page, listing, outreach… */
  proposal: string;
  /** Things believed but not verified; shown with the decision. */
  assumptions: string[];
  channel: string;
  /** The brief this version carries (phase E); approving the version approves this brief. */
  briefVersion?: number;
}

export class DecisionError extends Error { status: number; constructor(m: string, status = 400) { super(m); this.status = status; } }
type Row = Record<string, unknown>;
const sql = (q: string, ...a: unknown[]) => env.DB.prepare(q).bind(...a);
const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
async function hash(text: string) { const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))); return [...d].map((x) => x.toString(16).padStart(2, "0")).join(""); }

function cleanContent(c: Partial<DecisionContent>): DecisionContent {
  const str = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
  const list = (v: unknown, n: number, each: number) => (Array.isArray(v) ? v : []).map((x) => str(x, each)).filter(Boolean).slice(0, n);
  const out: DecisionContent = { target: str(c.target, 300), phrases: [...new Set(list(c.phrases, 50, 80).map((p) => p.toLowerCase().replace(/\s+/g, " ")))], proposal: str(c.proposal, 4000), assumptions: list(c.assumptions, 20, 300), channel: str(c.channel, 80) };
  if (Number.isInteger(c.briefVersion) && Number(c.briefVersion) > 0) out.briefVersion = Number(c.briefVersion);
  if (!out.target) throw new DecisionError("Describe the opportunity (target).");
  return out;
}

const event = (decisionId: string, version: number, kind: string, from: string, to: string, actor: string, reason = "", detail: unknown = {}) =>
  sql("INSERT INTO growth_decision_events (id,decision_id,version,kind,from_state,to_state,actor,reason,detail_json,at) VALUES (?,?,?,?,?,?,?,?,?,?)", uid(), decisionId, version, kind, from, to, actor, reason.slice(0, 2000), JSON.stringify(detail), now());

async function row(workspaceId: string, id: string) {
  const r = await sql("SELECT * FROM growth_decisions WHERE id=? AND workspace_id=?", id, workspaceId).first<Row>();
  if (!r) throw new DecisionError("Decision not found.", 404);
  return r;
}
function guard(r: Row, revision: number) {
  if (Number(r.revision) !== Number(revision)) throw new DecisionError("The decision changed since you opened it. Reload and try again.", 409);
}

export async function createDecision(ctx: { workspaceId: string; actor: string }, input: { businessId: string; actionType: string; title: string; content: Partial<DecisionContent>; opportunityIds?: string[]; clusterId?: string }) {
  const b = await sql("SELECT id FROM businesses WHERE id=? AND workspace_id=?", input.businessId, ctx.workspaceId).first<Row>();
  if (!b) throw new DecisionError("Business not found in this workspace.", 404);
  if (!(ACTION_TYPES as readonly string[]).includes(input.actionType)) throw new DecisionError(`Action type is one of ${ACTION_TYPES.join(", ")}.`);
  const title = String(input.title || "").trim().slice(0, 200);
  if (!title) throw new DecisionError("Give the decision a title.");
  const content = cleanContent(input.content);
  const id = uid(), at = now(), text = canonicalJson(content);
  await env.DB.batch([
    sql("INSERT INTO growth_decisions (id,workspace_id,business_id,state,version,revision,action_type,title,opportunity_ids_json,cluster_id,created_by,created_at,updated_by,updated_at) VALUES (?,?,?,'draft',1,1,?,?,?,?,?,?,?,?)",
      id, ctx.workspaceId, input.businessId, input.actionType, title, JSON.stringify((input.opportunityIds ?? []).map(String).slice(0, 20)), input.clusterId ? String(input.clusterId).slice(0, 200) : null, ctx.actor, at, ctx.actor, at),
    sql("INSERT INTO growth_decision_versions (id,decision_id,version,content_json,content_hash,created_by,created_at) VALUES (?,?,1,?,?,?,?)", uid(), id, text, await hash(text), ctx.actor, at),
    event(id, 1, "created", "", "draft", ctx.actor),
  ]);
  return getDecision(ctx.workspaceId, id);
}

/** A content change makes a new version. After review started or approval, it goes back to review (needs_revision). */
export async function editDecision(ctx: { workspaceId: string; actor: string }, input: { id: string; revision: number; content: Partial<DecisionContent>; title?: string }) {
  const r = await row(ctx.workspaceId, input.id);
  guard(r, input.revision);
  if (["executing", "completed", "measuring", "cancelled"].includes(String(r.state))) throw new DecisionError(`A ${r.state} decision cannot be edited; create a new decision instead.`, 409);
  const content = cleanContent(input.content), text = canonicalJson(content), h = await hash(text);
  const cur = await sql("SELECT content_hash FROM growth_decision_versions WHERE decision_id=? AND version=?", input.id, r.version).first<Row>();
  const title = input.title === undefined ? String(r.title) : String(input.title).trim().slice(0, 200) || String(r.title);
  if (cur?.content_hash === h && title === r.title) return getDecision(ctx.workspaceId, input.id);
  const version = Number(r.version) + (cur?.content_hash === h ? 0 : 1);
  const material = version !== Number(r.version);
  const to: DecisionState = material && ["in_review", "approved"].includes(String(r.state)) ? "needs_revision" : (String(r.state) as DecisionState);
  const at = now();
  await env.DB.batch([
    ...(material ? [sql("INSERT INTO growth_decision_versions (id,decision_id,version,content_json,content_hash,created_by,created_at) VALUES (?,?,?,?,?,?,?)", uid(), input.id, version, text, h, ctx.actor, at)] : []),
    sql("UPDATE growth_decisions SET version=?, title=?, state=?, approved_version=CASE WHEN ? THEN NULL ELSE approved_version END, revision=revision+1, updated_by=?, updated_at=? WHERE id=? AND revision=?", version, title, to, material ? 1 : 0, ctx.actor, at, input.id, input.revision),
    event(input.id, version, material ? "material-edit" : "title-edit", String(r.state), to, ctx.actor, material && to !== r.state ? "Content changed after review started: the new version needs review." : ""),
  ]);
  return getDecision(ctx.workspaceId, input.id);
}

/** Latest archived metrics (any age; the age lowers confidence) for the phrases, and the business's best observed SERP position. */
export async function archiveInputs(workspaceId: string, business: { country: string; website: string }, phrases: string[]) {
  const market = labsMarket(business.country);
  const keys = phrases.map((p) => subjectKey("query", p));
  const keywords: ScoreInputs["keywords"] = [];
  const used: string[] = [];
  for (let i = 0; i < keys.length; i += 80) {
    const chunk = keys.slice(i, i + 80);
    const rows = (await sql(`SELECT * FROM market_observations WHERE workspace_id=? AND scope='market' AND capability=? AND subject_kind='query' AND location_code=? AND language=? AND subject_key IN (${chunk.map(() => "?").join(",")}) ORDER BY captured_at DESC`,
      workspaceId, KEYWORD_METRICS, market.locationName, market.languageCode, ...chunk).all<Row>()).results.map(toObservation);
    const latest = new Map<string, StoredObservation>();
    for (const o of rows) if (!latest.has(o.subjectKey)) latest.set(o.subjectKey, o);
    for (const k of chunk) {
      const o = latest.get(k);
      const m = (o?.rows[0] ?? null) as KeywordMetric | null;
      if (o) used.push(o.id);
      keywords.push({ keyword: k, searchVolume: m?.searchVolume ?? null, keywordDifficulty: m?.keywordDifficulty ?? null, mainIntent: m?.mainIntent ?? null, monthly: m?.monthly ?? [], observedAt: o?.capturedAt ?? "", observationId: o?.id ?? null });
    }
  }
  const domain = subjectKey("domain", business.website || "");
  let ownPosition: number | null = null;
  if (domain && keys.length) {
    const serps = (await sql(`SELECT * FROM market_observations WHERE workspace_id=? AND scope='market' AND subject_kind='query' AND capability='serp' AND subject_key IN (${keys.slice(0, 80).map(() => "?").join(",")}) ORDER BY captured_at DESC LIMIT 40`, workspaceId, ...keys.slice(0, 80)).all<Row>()).results.map(toObservation);
    for (const o of serps) for (const r of o.rows as Array<Record<string, unknown>>) {
      const d = subjectKey("domain", String(r?.domain ?? ""));
      const p = Number(r?.position ?? r?.rank_absolute);
      if (d && (d === domain || d.endsWith("." + domain)) && Number.isFinite(p) && (ownPosition === null || p < ownPosition)) { ownPosition = p; used.push(o.id); }
    }
  }
  return { keywords, ownPosition, observationIds: [...new Set(used)], market };
}

/** The version new scores use: a workspace version approved from the calibration report (phase F), otherwise the built-in active one. */
export async function activeVersionFor(workspaceId: string): Promise<ScoringVersion> {
  const r = await sql("SELECT * FROM scoring_versions WHERE workspace_id=? AND status='active' LIMIT 1", workspaceId).first<Row>();
  if (!r) return SCORING_VERSIONS.find((v) => v.status === "active")!;
  return { id: String(r.id), weights: JSON.parse(String(r.weights_json)), status: "active", note: String(r.note) };
}

export type OperatorInputs = Pick<ScoreInputs, "offers" | "margin" | "marginIsAssumption" | "strategicFit" | "riskFlags" | "providerDifficulty">;

/** Score the current version from the archive plus the operator's inputs. Stores the full input snapshot. */
export async function scoreDecisionRecord(ctx: { workspaceId: string; actor: string }, input: { id: string; revision: number; operator: Partial<OperatorInputs> }) {
  const r = await row(ctx.workspaceId, input.id);
  guard(r, input.revision);
  const b = await sql("SELECT country, website FROM businesses WHERE id=?", r.business_id).first<Row>();
  const v = await sql("SELECT content_json FROM growth_decision_versions WHERE decision_id=? AND version=?", input.id, r.version).first<Row>();
  const content = JSON.parse(String(v!.content_json)) as DecisionContent;
  const archive = await archiveInputs(ctx.workspaceId, { country: String(b?.country ?? ""), website: String(b?.website ?? "") }, content.phrases);
  const op = input.operator;
  const num = (x: unknown) => (x === null || x === undefined || x === "" ? null : Number.isFinite(Number(x)) ? Number(x) : null);
  const inputs: ScoreInputs = {
    keywords: archive.keywords, ownPosition: archive.ownPosition,
    offers: op.offers === "yes" || op.offers === "no" ? op.offers : "unknown",
    margin: num(op.margin), marginIsAssumption: op.marginIsAssumption !== false,
    strategicFit: num(op.strategicFit),
    riskFlags: (Array.isArray(op.riskFlags) ? op.riskFlags : []).filter((f) => f && ["review", "block"].includes(f.level)).map((f) => ({ kind: (["trademark", "claims", "privacy", "policy"].includes(f.kind) ? f.kind : "other") as ScoreInputs["riskFlags"][number]["kind"], level: f.level, note: String(f.note ?? "").slice(0, 300) })).slice(0, 20),
    providerDifficulty: op.providerDifficulty && typeof op.providerDifficulty === "object" ? Object.fromEntries(Object.entries(op.providerDifficulty).filter(([, x]) => Number.isFinite(Number(x))).map(([k, x]) => [k.slice(0, 40), Number(x)])) : undefined,
    now: now(),
  };
  const result: ScoreResult = scoreDecision(inputs, await activeVersionFor(ctx.workspaceId));
  const id = uid(), at = now();
  const blockNow = result.risk === "blocked" && ["proposed", "in_review", "researching"].includes(String(r.state));
  await env.DB.batch([
    sql("INSERT INTO growth_decision_scores (id,decision_id,version,scoring_version,weights_json,inputs_json,components_json,score,coverage,provisional,confidence,risk,risk_reasons_json,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      id, input.id, r.version, result.scoringVersion, JSON.stringify(result.weights), JSON.stringify({ ...inputs, observationIds: archive.observationIds, market: archive.market }), JSON.stringify(result.components), result.score, result.coverage, result.provisional ? 1 : 0, result.confidence, result.risk, JSON.stringify(result.riskReasons), ctx.actor, at),
    sql("UPDATE growth_decisions SET latest_score_id=?, state=?, revision=revision+1, updated_by=?, updated_at=? WHERE id=? AND revision=?", id, blockNow ? "blocked" : r.state, ctx.actor, at, input.id, input.revision),
    event(input.id, Number(r.version), "scored", String(r.state), blockNow ? "blocked" : String(r.state), ctx.actor, blockNow ? "A blocking risk was recorded." : "", { scoreId: id, score: result.score, confidence: result.confidence, risk: result.risk }),
  ]);
  return getDecision(ctx.workspaceId, input.id);
}

export async function transitionDecision(ctx: { workspaceId: string; actor: string }, input: { id: string; revision: number; to: string; reason?: string }) {
  const r = await row(ctx.workspaceId, input.id);
  guard(r, input.revision);
  const from = String(r.state) as DecisionState, to = input.to as DecisionState;
  if (!MOVES[from]?.includes(to)) throw new DecisionError(`A ${from} decision cannot move to ${to}.`, 409);
  const reason = String(input.reason ?? "").trim();
  if (["rejected", "needs_revision", "cancelled", "blocked", "failed"].includes(to) && !reason) throw new DecisionError("Say why.");
  if (to === "in_review") {
    const s = await sql("SELECT risk FROM growth_decision_scores WHERE decision_id=? AND version=? ORDER BY created_at DESC LIMIT 1", input.id, r.version).first<Row>();
    if (!s) throw new DecisionError("Score this version before review.", 409);
    if (s.risk === "blocked") throw new DecisionError("A blocking risk is recorded; clear it before review.", 409);
  }
  const at = now();
  await env.DB.batch([
    sql("UPDATE growth_decisions SET state=?, revision=revision+1, updated_by=?, updated_at=? WHERE id=? AND revision=?", to, ctx.actor, at, input.id, input.revision),
    event(input.id, Number(r.version), "transition", from, to, ctx.actor, reason),
  ]);
  return getDecision(ctx.workspaceId, input.id);
}

/** Approve exactly the version under review, for one permitted action, with a reason. */
export async function approveDecision(ctx: { workspaceId: string; actor: string }, input: { id: string; revision: number; version: number; reason: string; permittedAction: string }) {
  const r = await row(ctx.workspaceId, input.id);
  guard(r, input.revision);
  if (r.state !== "in_review") throw new DecisionError("Only a decision in review can be approved.", 409);
  if (Number(input.version) !== Number(r.version)) throw new DecisionError(`Version ${input.version} is not the current version (${r.version}). Review the current version.`, 409);
  const reason = String(input.reason ?? "").trim(), action = String(input.permittedAction ?? "").trim().slice(0, 300);
  if (!reason) throw new DecisionError("Give the reason for approving.");
  if (!action) throw new DecisionError("Say which action is approved (for example: draft the landing page brief and hand it to implementation).");
  const s = await sql("SELECT id, risk FROM growth_decision_scores WHERE decision_id=? AND version=? ORDER BY created_at DESC LIMIT 1", input.id, r.version).first<Row>();
  if (!s) throw new DecisionError("This version has no score.", 409);
  if (s.risk === "blocked") throw new DecisionError("A blocking risk is recorded.", 409);
  const author = await sql("SELECT created_by FROM growth_decision_versions WHERE decision_id=? AND version=?", input.id, r.version).first<Row>();
  const at = now();
  await env.DB.batch([
    sql("UPDATE growth_decisions SET state='approved', approved_version=?, revision=revision+1, updated_by=?, updated_at=? WHERE id=? AND revision=?", r.version, ctx.actor, at, input.id, input.revision),
    event(input.id, Number(r.version), "approval", "in_review", "approved", ctx.actor, reason, { approvedVersion: Number(r.version), permittedAction: action, scoreId: s.id, risk: s.risk, selfApproved: author?.created_by === ctx.actor }),
  ]);
  return getDecision(ctx.workspaceId, input.id);
}

/** Start the approved action. The same key returns the same receipt; approval is checked again here. */
export async function executeDecision(ctx: { workspaceId: string; actor: string }, input: { id: string; idempotencyKey: string; action: string }) {
  const key = String(input.idempotencyKey ?? "").trim().slice(0, 120);
  if (!/^[A-Za-z0-9:_.-]{8,120}$/.test(key)) throw new DecisionError("An idempotency key of 8-120 letters, digits or :_.- is required.");
  const r = await row(ctx.workspaceId, input.id);
  const prior = await sql("SELECT * FROM growth_decision_receipts WHERE decision_id=? AND idempotency_key=?", input.id, key).first<Row>();
  if (prior) return { replayed: true, decision: await getDecision(ctx.workspaceId, input.id) };
  if (r.state !== "approved") throw new DecisionError("Only an approved decision can be executed.", 409);
  if (Number(r.approved_version) !== Number(r.version)) throw new DecisionError("The approval does not cover the current version.", 409);
  const approval = await sql("SELECT detail_json FROM growth_decision_events WHERE decision_id=? AND kind='approval' AND version=? ORDER BY at DESC LIMIT 1", input.id, r.version).first<Row>();
  const permitted = String((JSON.parse(String(approval?.detail_json ?? "{}")) as { permittedAction?: string }).permittedAction ?? "");
  const at = now();
  await env.DB.batch([
    sql("INSERT INTO growth_decision_receipts (id,decision_id,version,idempotency_key,action,status,actor,at) VALUES (?,?,?,?,?,'started',?,?)", uid(), input.id, r.version, key, String(input.action || permitted).slice(0, 300), ctx.actor, at),
    sql("UPDATE growth_decisions SET state='executing', revision=revision+1, updated_by=?, updated_at=? WHERE id=? AND state='approved'", ctx.actor, at, input.id),
    event(input.id, Number(r.version), "execution-started", "approved", "executing", ctx.actor, "", { idempotencyKey: key, permittedAction: permitted }),
  ]);
  return { replayed: false, decision: await getDecision(ctx.workspaceId, input.id) };
}

/** Record how the execution ended: a published URL or external reference, or the error. */
export async function completeExecution(ctx: { workspaceId: string; actor: string }, input: { id: string; idempotencyKey: string; ok: boolean; externalRef?: string; error?: string }) {
  const r = await row(ctx.workspaceId, input.id);
  const receipt = await sql("SELECT * FROM growth_decision_receipts WHERE decision_id=? AND idempotency_key=?", input.id, input.idempotencyKey).first<Row>();
  if (!receipt) throw new DecisionError("No execution with this key.", 404);
  if (receipt.status !== "started") return getDecision(ctx.workspaceId, input.id);
  if (r.state !== "executing") throw new DecisionError("The decision is not executing.", 409);
  const at = now(), to = input.ok ? "completed" : "failed";
  if (input.ok && !String(input.externalRef ?? "").trim()) throw new DecisionError("Give the published URL or external reference.");
  await env.DB.batch([
    sql("UPDATE growth_decision_receipts SET status=?, external_ref=?, error=?, completed_at=? WHERE id=?", input.ok ? "done" : "failed", String(input.externalRef ?? "").slice(0, 2000), String(input.error ?? "").slice(0, 2000), at, receipt.id),
    sql("UPDATE growth_decisions SET state=?, revision=revision+1, updated_by=?, updated_at=? WHERE id=?", to, ctx.actor, at, input.id),
    event(input.id, Number(r.version), "execution-finished", "executing", to, ctx.actor, input.ok ? "" : String(input.error ?? ""), { idempotencyKey: input.idempotencyKey, externalRef: input.externalRef ?? "" }),
  ]);
  return getDecision(ctx.workspaceId, input.id);
}

export async function getDecision(workspaceId: string, id: string) {
  const r = await row(workspaceId, id);
  const versions = (await sql("SELECT version, content_json, content_hash, created_by, created_at FROM growth_decision_versions WHERE decision_id=? ORDER BY version", id).all<Row>()).results
    .map((v) => ({ version: Number(v.version), content: JSON.parse(String(v.content_json)) as DecisionContent, hash: String(v.content_hash), by: String(v.created_by), at: String(v.created_at) }));
  const scores = (await sql("SELECT * FROM growth_decision_scores WHERE decision_id=? ORDER BY created_at", id).all<Row>()).results.map((s) => ({
    id: String(s.id), version: Number(s.version), scoringVersion: String(s.scoring_version), weights: JSON.parse(String(s.weights_json)), inputs: JSON.parse(String(s.inputs_json)),
    components: JSON.parse(String(s.components_json)), score: s.score === null ? null : Number(s.score), coverage: Number(s.coverage), provisional: Number(s.provisional) === 1,
    confidence: String(s.confidence), risk: String(s.risk), riskReasons: JSON.parse(String(s.risk_reasons_json)) as string[], by: String(s.created_by), at: String(s.created_at),
  }));
  const events = (await sql("SELECT * FROM growth_decision_events WHERE decision_id=? ORDER BY at, rowid", id).all<Row>()).results.map((e) => ({ version: Number(e.version), kind: String(e.kind), from: String(e.from_state), to: String(e.to_state), actor: String(e.actor), reason: String(e.reason), detail: JSON.parse(String(e.detail_json)), at: String(e.at) }));
  const receipts = (await sql("SELECT * FROM growth_decision_receipts WHERE decision_id=? ORDER BY at", id).all<Row>()).results.map((x) => ({ version: Number(x.version), key: String(x.idempotency_key), action: String(x.action), status: String(x.status), externalRef: String(x.external_ref), error: String(x.error), by: String(x.actor), at: String(x.at), completedAt: x.completed_at === null ? null : String(x.completed_at) }));
  const latest = scores.filter((s) => s.version === Number(r.version)).at(-1) ?? null;
  return {
    id, businessId: String(r.business_id), state: String(r.state) as DecisionState, version: Number(r.version), revision: Number(r.revision), actionType: String(r.action_type), title: String(r.title),
    approvedVersion: r.approved_version === null ? null : Number(r.approved_version), opportunityIds: JSON.parse(String(r.opportunity_ids_json)) as string[], clusterId: r.cluster_id === null ? null : String(r.cluster_id),
    content: versions.at(-1)?.content ?? null, versions, scores, latestScore: latest, events, receipts, moves: MOVES[String(r.state) as DecisionState] ?? [],
    createdBy: String(r.created_by), createdAt: String(r.created_at), updatedBy: String(r.updated_by), updatedAt: String(r.updated_at),
  };
}

/** The Opportunity Inbox: decisions for a business (or the whole workspace), newest change first, with their latest score. */
export async function decisionInbox(workspaceId: string, businessId?: string) {
  const rows = (await sql(`SELECT d.*, s.score, s.confidence, s.risk, s.provisional, s.coverage, s.inputs_json FROM growth_decisions d LEFT JOIN growth_decision_scores s ON s.id = d.latest_score_id
    WHERE d.workspace_id=? ${businessId ? "AND d.business_id=?" : ""} ORDER BY d.updated_at DESC LIMIT 200`, ...(businessId ? [workspaceId, businessId] : [workspaceId])).all<Row>()).results;
  return rows.map((d) => {
    let freshest: string | null = null;
    try { const k = (JSON.parse(String(d.inputs_json ?? "{}")) as { keywords?: Array<{ observedAt: string }> }).keywords ?? []; freshest = k.map((x) => x.observedAt).filter(Boolean).sort().at(-1) ?? null; } catch { freshest = null; }
    return { id: String(d.id), businessId: String(d.business_id), title: String(d.title), actionType: String(d.action_type), state: String(d.state), version: Number(d.version), approvedVersion: d.approved_version === null ? null : Number(d.approved_version),
      score: d.score === null || d.score === undefined ? null : Number(d.score), confidence: d.confidence ? String(d.confidence) : null, risk: d.risk ? String(d.risk) : null, provisional: Number(d.provisional) === 1, coverage: d.coverage === null || d.coverage === undefined ? null : Number(d.coverage), evidenceObservedAt: freshest, updatedAt: String(d.updated_at) };
  });
}
