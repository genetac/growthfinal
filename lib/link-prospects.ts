/**
 * Growth Decisions phase G: link-gap prospects from the scan archive.
 *
 * Reads the latest archived backlink intersection (`link-gap`: domains linking to two or more measured competitors but
 * not to the business) and turns each candidate into a prospect with a stated reason and flags. Nothing is fetched or
 * paid for here. A prospect is only a lead: the operator shortlists or rejects it, then hands a shortlisted one to the
 * existing authority pipeline (authority target → qualification → outreach draft → approval), where a message is sent
 * by a person and marked sent manually. Growth OS never sends outreach.
 */
import { env } from "cloudflare:workers";
import { subjectKey, toObservation, type StoredObservation } from "./market-observations";
import { DecisionError } from "./growth-decisions";

type Row = Record<string, unknown>;
const sql = (q: string, ...a: unknown[]) => env.DB.prepare(q).bind(...a);
const nowIso = () => new Date().toISOString();
const uid = () => crypto.randomUUID();

export const PROSPECT_STATES = ["new", "shortlisted", "rejected", "handed_over"] as const;
export type ProspectState = (typeof PROSPECT_STATES)[number];
/** Large platforms: links there usually come from profiles or user posts, not editorial placement. */
const PLATFORMS = /(^|\.)(facebook|instagram|youtube|google|linkedin|twitter|x|tiktok|pinterest|reddit|wikipedia|tripadvisor|yelp|wolt|bolt|apple|microsoft|amazon|medium|blogspot|wordpress)\.[a-z.]+$/;
const LOW_RANK = 10;

export interface ProspectEvidence { rank: number | null; competitorsLinked: string[]; competitorsCompared: string[]; backlinks: number | null; observedAt: string; observationId: string }

/** One candidate from an archived domain-intersection item. Item shape follows the DataForSEO adapter (lib/provider-orchestration.ts). */
export function readIntersectionItem(item: unknown, targets: Record<string, string>) {
  const rec = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
  const inter = rec(rec(item).domain_intersection);
  const entries = Object.entries(inter).map(([k, v]) => [k, rec(v)] as const);
  const first = entries[0]?.[1] ?? {};
  const domain = subjectKey("domain", String(first.target ?? ""));
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : null);
  const linked = entries.filter(([, v]) => (num(v.backlinks) ?? 1) > 0).map(([k]) => subjectKey("domain", targets[k] ?? "")).filter(Boolean);
  const backlinks = entries.reduce((n, [, v]) => n + (num(v.backlinks) ?? 0), 0);
  return { domain, rank: num(first.rank), competitorsLinked: [...new Set(linked)], backlinks: entries.length ? backlinks : null };
}

export function prospectFlags(domain: string, ev: Pick<ProspectEvidence, "rank" | "competitorsLinked">, businessTld: string) {
  const flags: string[] = [];
  if (PLATFORMS.test(domain)) flags.push("Large platform: links there usually come from profiles or posts, not editorial placement.");
  if (ev.rank !== null && ev.rank < LOW_RANK) flags.push(`Low provider rank (${ev.rank} of 100).`);
  if (ev.competitorsLinked.length < 2) flags.push("Links to only one compared competitor.");
  const tld = domain.split(".").at(-1) ?? "";
  if (businessTld && businessTld !== "com" && tld !== businessTld && !["com", "eu", "org", "net"].includes(tld)) flags.push(`Foreign country domain (.${tld}); check that its audience matters to the business.`);
  return flags;
}

export function prospectReason(domain: string, ev: ProspectEvidence, business: string) {
  return `${domain} links to ${ev.competitorsLinked.join(" and ") || "the compared competitors"} but not to ${business}` +
    `${ev.backlinks !== null ? ` (${ev.backlinks} links across them)` : ""}${ev.rank !== null ? `; provider rank ${ev.rank}/100` : ""}. Observed ${ev.observedAt.slice(0, 10)} in the link-gap scan.`;
}

async function latest(workspaceId: string, capability: string, domain: string): Promise<StoredObservation | null> {
  const r = await sql("SELECT * FROM market_observations WHERE workspace_id=? AND scope='market' AND capability=? AND subject_kind='domain' AND subject_key=? ORDER BY captured_at DESC LIMIT 1", workspaceId, capability, domain).first<Row>();
  return r ? toObservation(r) : null;
}

/**
 * Turn the latest archived link-gap answer for the business into prospects. New domains are added as `new`; a domain
 * already decided on keeps its status and is not rewritten. Competitors, the business itself and domains already
 * linking to the business (from the latest referring-domains answer) are skipped.
 */
export async function refreshLinkProspects(ctx: { workspaceId: string; actor: string }, businessId: string) {
  const b = await sql("SELECT id, name, website FROM businesses WHERE id=? AND workspace_id=?", businessId, ctx.workspaceId).first<Row>();
  if (!b) throw new DecisionError("Business not found.", 404);
  const domain = subjectKey("domain", String(b.website ?? ""));
  if (!domain) throw new DecisionError("The business has no website domain to compare.", 409);
  const gap = await latest(ctx.workspaceId, "link-gap", domain);
  if (!gap) return { observation: null, created: 0, refreshed: 0, kept: 0, skipped: [] as Array<{ domain: string; why: string }>, note: "No link-gap scan is archived for this domain yet. Run the backlink scan with at least two measured competitors." };
  let request: Record<string, unknown> = {};
  try { request = JSON.parse(String((await sql("SELECT request_json FROM market_observations WHERE id=?", gap.id).first<Row>())?.request_json ?? "{}")); } catch { request = {}; }
  const targets = Object.fromEntries(Object.entries((request.targets ?? {}) as Record<string, unknown>).map(([k, v]) => [k, String(v)]));
  const compared = Object.values(targets).map((t) => subjectKey("domain", t)).filter(Boolean);
  const refs = await latest(ctx.workspaceId, "referring-domains", domain);
  const alreadyLinking = new Set((refs?.rows ?? []).map((r) => subjectKey("domain", String((r as Row)?.domain ?? ""))).filter(Boolean));
  const tld = domain.split(".").at(-1) ?? "";
  const existing = new Map((await sql("SELECT id, domain, status FROM link_prospects WHERE business_id=?", businessId).all<Row>()).results.map((r) => [String(r.domain), r]));
  const skipped: Array<{ domain: string; why: string }> = [];
  let created = 0, refreshed = 0, kept = 0;
  const at = nowIso();
  const writes: D1PreparedStatement[] = [];
  for (const item of gap.rows) {
    const c = readIntersectionItem(item, targets);
    if (!c.domain) continue;
    if (c.domain === domain || c.domain.endsWith("." + domain)) { skipped.push({ domain: c.domain, why: "the business itself" }); continue; }
    if (compared.includes(c.domain)) { skipped.push({ domain: c.domain, why: "a compared competitor" }); continue; }
    if (alreadyLinking.has(c.domain)) { skipped.push({ domain: c.domain, why: `already links to the business (referring domains observed ${refs!.capturedAt.slice(0, 10)})` }); continue; }
    const ev: ProspectEvidence = { rank: c.rank, competitorsLinked: c.competitorsLinked, competitorsCompared: compared, backlinks: c.backlinks, observedAt: gap.capturedAt, observationId: gap.id };
    const reason = prospectReason(c.domain, ev, domain), flags = prospectFlags(c.domain, ev, tld);
    const prior = existing.get(c.domain);
    if (!prior) {
      created++;
      writes.push(sql("INSERT INTO link_prospects (id,workspace_id,business_id,domain,reason,evidence_json,flags_json,observation_id,status,status_reason,revision,created_at,updated_by,updated_at) VALUES (?,?,?,?,?,?,?,?,'new','',1,?,?,?)",
        uid(), ctx.workspaceId, businessId, c.domain, reason, JSON.stringify(ev), JSON.stringify(flags), gap.id, at, ctx.actor, at));
    } else if (prior.status === "new") {
      refreshed++;
      writes.push(sql("UPDATE link_prospects SET reason=?, evidence_json=?, flags_json=?, observation_id=?, revision=revision+1, updated_by=?, updated_at=? WHERE id=? AND status='new'", reason, JSON.stringify(ev), JSON.stringify(flags), gap.id, ctx.actor, at, prior.id));
    } else kept++;
  }
  for (let i = 0; i < writes.length; i += 50) await env.DB.batch(writes.slice(i, i + 50));
  return { observation: { id: gap.id, capturedAt: gap.capturedAt, compared }, created, refreshed, kept, skipped, note: "Prospects are leads from a provider's index, not approved targets. Check relevance, editorial standards and contact route by hand." };
}

const toProspect = (r: Row) => ({
  id: String(r.id), businessId: String(r.business_id), domain: String(r.domain), reason: String(r.reason), evidence: JSON.parse(String(r.evidence_json)) as ProspectEvidence,
  flags: JSON.parse(String(r.flags_json)) as string[], observationId: String(r.observation_id), status: String(r.status) as ProspectState, statusReason: String(r.status_reason),
  authorityTargetId: r.authority_target_id === null ? null : String(r.authority_target_id), revision: Number(r.revision), updatedBy: String(r.updated_by), updatedAt: String(r.updated_at),
});

/** The business's authority research briefs, which a hand-over must name (the existing pipeline requires one). */
export async function authorityBriefs(workspaceId: string, businessId: string) {
  const rows = (await sql("SELECT p.id, p.name, p.opportunity_type FROM authority_prospects p JOIN businesses b ON b.id=p.business_id WHERE b.workspace_id=? AND p.business_id=? ORDER BY p.created_at", workspaceId, businessId).all<Row>()).results;
  return rows.map((r) => ({ id: String(r.id), name: String(r.name), opportunityType: String(r.opportunity_type) }));
}

export async function listLinkProspects(workspaceId: string, businessId: string) {
  const rows = (await sql("SELECT * FROM link_prospects WHERE workspace_id=? AND business_id=? ORDER BY CASE status WHEN 'shortlisted' THEN 0 WHEN 'new' THEN 1 WHEN 'handed_over' THEN 2 ELSE 3 END, updated_at DESC LIMIT 300", workspaceId, businessId).all<Row>()).results;
  return rows.map(toProspect);
}

async function prospect(workspaceId: string, id: string, revision: number) {
  const r = await sql("SELECT * FROM link_prospects WHERE id=? AND workspace_id=?", id, workspaceId).first<Row>();
  if (!r) throw new DecisionError("Prospect not found.", 404);
  if (Number(r.revision) !== Number(revision)) throw new DecisionError("The prospect changed since you opened it. Reload and try again.", 409);
  return toProspect(r);
}

const REVIEW: Record<string, { from: ProspectState[]; to: ProspectState; needsReason: boolean }> = {
  shortlist: { from: ["new", "rejected"], to: "shortlisted", needsReason: false },
  reject: { from: ["new", "shortlisted"], to: "rejected", needsReason: true },
  reopen: { from: ["rejected", "shortlisted"], to: "new", needsReason: false },
};

export async function reviewLinkProspect(ctx: { workspaceId: string; actor: string }, input: { id: string; revision: number; action: string; reason?: string }) {
  const move = REVIEW[input.action];
  if (!move) throw new DecisionError("Unknown review action.");
  const p = await prospect(ctx.workspaceId, input.id, input.revision);
  if (!move.from.includes(p.status)) throw new DecisionError(`A ${p.status.replace("_", " ")} prospect cannot be ${input.action}ed.`, 409);
  const reason = String(input.reason ?? "").trim().slice(0, 1000);
  if (move.needsReason && !reason) throw new DecisionError("Say why.");
  await sql("UPDATE link_prospects SET status=?, status_reason=?, revision=revision+1, updated_by=?, updated_at=? WHERE id=? AND revision=?", move.to, reason, ctx.actor, nowIso(), p.id, p.revision).run();
  return listLinkProspects(ctx.workspaceId, p.businessId);
}

export interface HandOver { authorityProspectId: string; publisherName: string; contactChannel: string; contactValue: string }
type CreateTarget = (input: { businessId: string; authorityProspectId: string; publisherName: string; publisherUrl: string; contactChannel: string; contactValue: string; discoverySource: string; evidenceNote: string }) => Promise<string>;

/**
 * Hand a shortlisted prospect to the existing authority pipeline as an unqualified candidate. The contact is found by a
 * person; qualification, the outreach draft and its approval happen there, and sending is a manual act recorded there.
 */
export async function handOverLinkProspect(ctx: { workspaceId: string; actor: string }, input: { id: string; revision: number } & HandOver, createTarget: CreateTarget) {
  const p = await prospect(ctx.workspaceId, input.id, input.revision);
  if (p.status !== "shortlisted") throw new DecisionError("Shortlist the prospect before handing it over.", 409);
  const targetId = await createTarget({
    businessId: p.businessId, authorityProspectId: input.authorityProspectId, publisherName: input.publisherName || p.domain, publisherUrl: `https://${p.domain}`,
    contactChannel: input.contactChannel, contactValue: input.contactValue, discoverySource: "link-gap archive",
    evidenceNote: `${p.reason}${p.flags.length ? ` Flags: ${p.flags.join(" ")}` : ""}`.slice(0, 1200),
  });
  await sql("UPDATE link_prospects SET status='handed_over', authority_target_id=?, revision=revision+1, updated_by=?, updated_at=? WHERE id=? AND revision=?", targetId, ctx.actor, nowIso(), p.id, p.revision).run();
  return { authorityTargetId: targetId, prospects: await listLinkProspects(ctx.workspaceId, p.businessId) };
}
