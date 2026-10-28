/**
 * Customer value blueprints (the agency side of the engagement engine).
 *
 * A confirmed business type becomes a draft program configuration: the type's blueprint, the approval
 * thresholds converted from euros to the program's own unit, and the sector restrictions. An operator edits
 * the draft (every save is validated), a second operator approves it, and approval allows a signed export
 * that the client's offline kit imports. Growth OS stores configurations only, never ledgers or customers.
 */
import { env } from 'cloudflare:workers';
import { assertRequestPermission, type RequestWorkspaceAccess } from './access';
import { ensureWorkspaceIdentity } from './product-data';
import { actorFromRequest, runtimeValue } from './runtime';
import { suggestedIndustry } from './solution-catalog';
import { engagementUnits, restrictionsFor, unitFit } from './engagement-units';
import { coverageByKit, fileCoverage } from './engagement-coverage';
import { WORDING_LOCALES, rewardWordingErrors, suggestRewards, type RewardWording, type WordingLocale } from './engagement-rewards';
import { defaultOnboarding, planOnboarding, templateText, validateOnboarding, type OnboardingProfile } from './engagement-onboarding';
import {
  BUSINESS_TYPES, NO_BLUEPRINT_SECTORS, approvalsFromEuro, blueprintFor, canonicalJson, keypairFromSeed, signEnvelope, validateConfigPayload, validateProgram, validateThresholds, FIXED_TERMS,
  type ApprovalSettings, type BusinessType, type EngagementConfigPayload, type ProgramConfig, type RegulatedConfirmation, type SegmentThresholds, type SignedEnvelope,
} from '../engagement/packages/engagement-core/src/index.ts';

type Row = Record<string, unknown>;
export class BlueprintError extends Error {
  status: number; errors: string[];
  constructor(message: string, status = 400, errors: string[] = []) { super(message); this.status = status; this.errors = errors; }
}
/** With arguments: a bound statement. Without: the prepared statement, to bind afterwards. */
const sql = (query: string, ...args: unknown[]) => (args.length ? env.DB.prepare(query).bind(...args) : env.DB.prepare(query));
const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();

export interface BlueprintConfig {
  businessType: BusinessType;
  programs: ProgramConfig[];
  segments: SegmentThresholds;
  restrictedKeywords: string[];
  /** Euro limits the approval thresholds were converted from, kept so a rate change can be re-converted. */
  thresholds: { mode: ApprovalSettings['mode']; adjustEuro: number; redemptionEuro: number; coolOffHours: number };
  /** Where the reward names came from: the business type (entered or detected), or an operator's edit. Older drafts have none. */
  wording?: RewardWording;
  /** How this business earns (plan Phase 10). When present, the programs were built from it; older drafts have none. */
  onboarding?: OnboardingProfile;
}

/** Reward names and stamp-card wording for the type, in the business's language; recorded as coming from the business type. */
function withSuggestedRewards(c: BlueprintConfig, locale: WordingLocale, by: string, at: string): BlueprintConfig {
  return { ...c, programs: suggestRewards(c.programs, c.businessType, locale), wording: { source: 'business-type', businessType: c.businessType, locale, at, by } };
}

const NO_BLUEPRINT_PATTERNS: Record<(typeof NO_BLUEPRINT_SECTORS)[number], RegExp> = {
  financial: /\b(bank|loan|credit|insurance|insurer|broker|forex|crypto|mortgage|lending)\b/i,
  gambling: /\b(casino|gambl|betting|bookmaker|lotter|poker)\b/i,
  weapons: /\b(weapon|firearm|ammunition|gun shop|arms dealer)\b/i,
};
export function noBlueprintSector(category: string): (typeof NO_BLUEPRINT_SECTORS)[number] | null {
  for (const s of NO_BLUEPRINT_SECTORS) if (NO_BLUEPRINT_PATTERNS[s].test(category)) return s;
  return null;
}

const isType = (t: string): t is BusinessType => (BUSINESS_TYPES as readonly string[]).includes(t);
const localeOf = (l: unknown): WordingLocale => (WORDING_LOCALES as readonly unknown[]).includes(l) ? (l as WordingLocale) : 'lt';

/** The programs a type starts with. Health starts as one draft stamp program: nothing earns until an adviser has confirmed. */
export function initialConfig(type: BusinessType, opts: { mode?: ApprovalSettings['mode']; adjustEuro?: number; redemptionEuro?: number; coolOffHours?: number } = {}): BlueprintConfig {
  const mode = opts.mode ?? 'solo';
  const bp = blueprintFor(type, { mode });
  let programs = bp.programs;
  if (type === 'health') {
    const stamps = blueprintFor('nonprofit', { mode }).programs.find((p) => p.key === 'stamps')!;
    programs = [{ ...structuredClone(stamps), businessType: 'health', status: 'draft', name: 'Visit card', rules: [{ id: 'visit-stamp', version: 1, status: 'active', kind: 'visit', when: [], award: { type: 'fixed', amount: 1 } }], rewards: [] }];
  }
  const thresholds = { mode, adjustEuro: opts.adjustEuro ?? 20, redemptionEuro: opts.redemptionEuro ?? 100, coolOffHours: opts.coolOffHours ?? (mode === 'solo' ? 24 : 0) };
  programs = programs.map((p) => ({ ...p, approvals: approvalsFromEuro(p, thresholds) }));
  return { businessType: type, programs, segments: bp.segments, restrictedKeywords: [], thresholds };
}

/** Every problem with a draft, as "path: message". */
export function validateBlueprint(c: BlueprintConfig, regulated: RegulatedConfirmation | null): string[] {
  const out: string[] = [];
  if (!isType(c.businessType)) out.push('businessType: unknown business type');
  if (!Array.isArray(c.programs) || c.programs.length === 0) out.push('programs: at least one program is needed');
  (c.programs ?? []).forEach((p, i) => { for (const m of validateProgram(p)) out.push(`programs[${i}].${m}`); });
  if (new Set((c.programs ?? []).map((p) => p.key)).size !== (c.programs ?? []).length) out.push('programs: keys must be unique');
  for (const m of validateThresholds(c.segments ?? ({} as SegmentThresholds))) out.push(`segments: ${m}`);
  const t = c.thresholds;
  if (!t || !['team', 'solo'].includes(t.mode) || !(t.adjustEuro >= 0) || !(t.redemptionEuro > 0)) out.push('thresholds: mode, adjustEuro ≥ 0 and redemptionEuro > 0 are required');
  for (const m of rewardWordingErrors(c.programs ?? [], c.restrictedKeywords ?? [])) out.push(m);
  if (c.restrictedKeywords.length > 100 || c.restrictedKeywords.some((k) => typeof k !== 'string' || k.trim().length < 2 || k.length > 40)) out.push('restrictedKeywords: up to 100 words of 2-40 characters');
  if (c.onboarding) out.push(...validateOnboarding(c.onboarding).map((e) => `onboarding.${e}`));
  if (c.businessType === 'health') {
    if (!regulated || !regulated.confirmedBy?.trim() || !regulated.role?.trim() || !regulated.scope?.trim() || Number.isNaN(Date.parse(regulated.at))) out.push('regulatedConfirmation: a health program needs the adviser\'s written confirmation (who, role, when, scope)');
  }
  return out;
}

type Saved = { id: string; workspaceId: string; intakeId: string; businessType: string; typeConfirmed: boolean; version: number; revision: number; config: BlueprintConfig; status: 'draft' | 'approved' | 'exported'; regulated: RegulatedConfirmation | null; createdBy: string; createdAt: string; updatedBy: string; updatedAt: string; approvedBy: string | null; approvedAt: string | null; exportedAt: string | null; exportHash: string | null };
const parse = <T,>(v: unknown, fallback: T): T => { try { return JSON.parse(String(v)) as T; } catch { return fallback; } };
const toSaved = (r: Row): Saved => ({
  id: String(r.id), workspaceId: String(r.workspace_id), intakeId: String(r.intake_id), businessType: String(r.business_type), typeConfirmed: Number(r.type_confirmed) === 1, version: Number(r.version), revision: Number(r.revision),
  config: parse<BlueprintConfig>(r.config_json, {} as BlueprintConfig), status: String(r.status) as Saved['status'], regulated: r.regulated_confirmation_json ? parse<RegulatedConfirmation | null>(r.regulated_confirmation_json, null) : null,
  createdBy: String(r.created_by), createdAt: String(r.created_at), updatedBy: String(r.updated_by), updatedAt: String(r.updated_at), approvedBy: r.approved_by ? String(r.approved_by) : null, approvedAt: r.approved_at ? String(r.approved_at) : null,
  exportedAt: r.exported_at ? String(r.exported_at) : null, exportHash: r.export_hash ? String(r.export_hash) : null,
});

async function context(request: Request, permission: 'read' | 'operate' | 'approve') {
  const access = await assertRequestPermission(request, permission);
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  return { access, workspace, actor: access.memberEmail || actorFromRequest(request) };
}

async function intakeFor(workspaceId: string, access: RequestWorkspaceAccess, intakeId: string) {
  const r = await sql('SELECT id, business_name, category, linked_business_id FROM agency_order_requests WHERE workspace_id=? AND id=?', workspaceId, intakeId).first<Row>();
  if (!r) throw new BlueprintError('This request is not in your workspace.', 404);
  const businessId = r.linked_business_id ? String(r.linked_business_id) : '';
  if (access.businessIds !== null && (!businessId || !access.businessIds.includes(businessId))) throw new BlueprintError('This request is outside your assigned access scope.', 403);
  return { id: String(r.id), name: String(r.business_name), category: String(r.category), businessId };
}

async function blueprintRow(workspaceId: string, id: string): Promise<Saved> {
  const r = await sql('SELECT * FROM engagement_blueprints WHERE workspace_id=? AND id=?', workspaceId, id).first<Row>();
  if (!r) throw new BlueprintError('Blueprint not found in this workspace.', 404);
  return toSaved(r);
}

async function audit(workspaceId: string, businessId: string, actor: string, action: string, detail: Record<string, unknown>) {
  await sql('INSERT INTO activity_events (id, workspace_id, business_id, actor, action, detail, created_at) VALUES (?,?,?,?,?,?,?)', uid(), workspaceId, businessId || null, actor, action, JSON.stringify(detail), now()).run();
}

/** A one-line description of what changed between two configurations: ids and numbers, no customer data. */
export function diffSummary(before: BlueprintConfig | null, after: BlueprintConfig): string[] {
  if (!before) return [`created for ${after.businessType} with programs: ${after.programs.map((p) => p.key).join(', ')}`];
  const out: string[] = [];
  if (before.businessType !== after.businessType) out.push(`business type ${before.businessType} → ${after.businessType}`);
  for (const p of after.programs) {
    const b = before.programs.find((x) => x.key === p.key);
    if (!b) { out.push(`program ${p.key} added`); continue; }
    if (b.status !== p.status) out.push(`${p.key}: status ${b.status} → ${p.status}`);
    if (b.expiry.mode !== p.expiry.mode || JSON.stringify(b.expiry) !== JSON.stringify(p.expiry)) out.push(`${p.key}: expiry changed`);
    if (JSON.stringify(b.rules) !== JSON.stringify(p.rules)) out.push(`${p.key}: earning rules changed (${b.rules.length} → ${p.rules.length})`);
    if (JSON.stringify(b.rewards) !== JSON.stringify(p.rewards)) out.push(`${p.key}: rewards changed (${b.rewards.length} → ${p.rewards.length})`);
    if (JSON.stringify(b.approvals) !== JSON.stringify(p.approvals)) out.push(`${p.key}: approval limits changed`);
    if (b.shortfall !== p.shortfall) out.push(`${p.key}: shortfall ${b.shortfall} → ${p.shortfall}`);
  }
  for (const b of before.programs) if (!after.programs.some((p) => p.key === b.key)) out.push(`program ${b.key} removed`);
  if (JSON.stringify(before.segments) !== JSON.stringify(after.segments)) out.push('segment thresholds changed');
  if (JSON.stringify(before.restrictedKeywords) !== JSON.stringify(after.restrictedKeywords)) out.push('restricted words changed');
  if (JSON.stringify(before.onboarding ?? null) !== JSON.stringify(after.onboarding ?? null)) out.push('onboarding choices changed');
  return out.length ? out : ['no change in content'];
}

function view(b: Saved) {
  const errors = validateBlueprint(b.config, b.regulated);
  return {
    id: b.id, intakeId: b.intakeId, version: b.version, revision: b.revision, status: b.status, businessType: b.businessType, typeConfirmed: b.typeConfirmed,
    config: b.config, regulatedConfirmation: b.regulated, errors, createdBy: b.createdBy, updatedBy: b.updatedBy, updatedAt: b.updatedAt,
    approvedBy: b.approvedBy, approvedAt: b.approvedAt, exportedAt: b.exportedAt, exportHash: b.exportHash,
    // The starting point for onboarding (or the recorded choices), what each activity will really be, and suggested text.
    onboarding: b.config.onboarding ?? defaultOnboarding(b.config.businessType, b.config.wording?.locale ?? 'lt'),
    onboardingRecorded: Boolean(b.config.onboarding),
    onboardingPlan: b.config.onboarding ? (({ providerTasks, intake }) => ({ providerTasks, intake }))(planOnboarding(b.config.onboarding)) : null,
    templateText: templateText(b.config.businessType, b.config.onboarding?.locale ?? b.config.wording?.locale ?? 'lt'),
  };
}
export type BlueprintView = ReturnType<typeof view>;

export async function engagementState(request: Request, intakeId: string) {
  const { access, workspace } = await context(request, 'read');
  const intake = await intakeFor(workspace.id, access, intakeId);
  const rows = (await sql('SELECT * FROM engagement_blueprints WHERE workspace_id=? AND intake_id=? ORDER BY version DESC', workspace.id, intakeId).all<Row>()).results.map(toSaved);
  const suggested = suggestedIndustry(intake.category);
  const sector = noBlueprintSector(intake.category);
  return {
    intake: { id: intake.id, name: intake.name, category: intake.category },
    suggestedType: sector ? null : suggested,
    noBlueprintSector: sector,
    restrictions: restrictionsFor(sector ?? suggested),
    units: engagementUnits.map((u) => ({ ...u, fit: unitFit(u.id, sector ?? suggested) })),
    blueprints: rows.map(view),
    // What the client can use per kit for the latest blueprint's type (or the detected type): ready, owner setup, provider work, not offered.
    coverage: coverageByKit({ businessType: rows[0]?.config.businessType ?? sector ?? suggested, programs: rows[0]?.config.programs ?? [], regulatedConfirmation: rows[0]?.regulated ?? null }),
    boundary: 'Drafts, approvals and exports are configuration records. Nothing here installs software, starts a program for a client or proves live acceptance.',
  };
}

export async function createDraft(request: Request, input: { intakeId: string; businessType?: string; mode?: ApprovalSettings['mode']; locale?: string }) {
  const { access, workspace, actor } = await context(request, 'operate');
  const intake = await intakeFor(workspace.id, access, input.intakeId);
  const sector = noBlueprintSector(intake.category);
  if (sector) throw new BlueprintError(`"${intake.category}" has no blueprint (${sector}). An operator reviews the business before any program is offered.`, 422);
  const type = input.businessType ?? suggestedIndustry(intake.category);
  if (!isType(type)) throw new BlueprintError('Unknown business type.', 400);
  const open = await sql("SELECT id FROM engagement_blueprints WHERE workspace_id=? AND intake_id=? AND status='draft'", workspace.id, intake.id).first<Row>();
  if (open) throw new BlueprintError('This request already has an open draft. Edit it or approve it first.', 409);
  const last = await sql('SELECT MAX(version) AS v FROM engagement_blueprints WHERE workspace_id=? AND intake_id=?', workspace.id, intake.id).first<Row>();
  const version = Number(last?.v ?? 0) + 1;
  const id = uid(), at = now();
  const config = withSuggestedRewards(initialConfig(type, { mode: input.mode }), localeOf(input.locale), actor, at);
  await sql(`INSERT INTO engagement_blueprints (id, workspace_id, intake_id, business_type, type_confirmed, version, revision, config_json, status, created_by, created_at, updated_by, updated_at)
    VALUES (?,?,?,?,0,?,1,?,'draft',?,?,?,?)`).bind(id, workspace.id, intake.id, type, version, JSON.stringify(config), actor, at, actor, at).run();
  await audit(workspace.id, intake.businessId, actor, 'engagement.blueprint.created', { blueprint: id, intake: intake.id, version, businessType: type, changes: diffSummary(null, config) });
  return view(await blueprintRow(workspace.id, id));
}

export interface SaveInput {
  id: string; revision: number;
  businessType?: string; confirmType?: boolean;
  mode?: ApprovalSettings['mode']; adjustEuro?: number; redemptionEuro?: number; coolOffHours?: number;
  programs?: ProgramConfig[]; segments?: SegmentThresholds; restrictedKeywords?: string[];
  regulatedConfirmation?: RegulatedConfirmation | null;
  /** Replace the reward names with the business type's suggestions (optionally in another language). */
  suggestRewards?: boolean; locale?: string;
  /** This business's own earning choices; rebuilds the programs from the business type's template. */
  onboarding?: OnboardingProfile;
}

/** Edit an open draft. Every save is validated; invalid input is rejected with paths and nothing is stored. */
export async function saveDraft(request: Request, input: SaveInput) {
  const { access, workspace, actor } = await context(request, 'operate');
  const cur = await blueprintRow(workspace.id, input.id);
  const intake = await intakeFor(workspace.id, access, cur.intakeId);
  if (cur.status !== 'draft') throw new BlueprintError('An approved blueprint cannot be edited. Start a new version instead.', 409);
  if (cur.revision !== input.revision) throw new BlueprintError('The draft changed since you opened it. Reload and try again.', 409);

  let config: BlueprintConfig = structuredClone(cur.config);
  let type = cur.businessType;
  if (input.businessType && input.businessType !== cur.businessType) {
    if (!isType(input.businessType)) throw new BlueprintError('Unknown business type.', 400);
    // A different type starts from that type's blueprint; the operator's earlier edits to programs do not carry over.
    config = withSuggestedRewards(initialConfig(input.businessType, config.thresholds), localeOf(input.locale ?? cur.config.wording?.locale), actor, now());
    type = input.businessType;
  }
  if (input.programs) {
    const before = JSON.stringify(config.programs.map((p) => p.rewards));
    config.programs = input.programs.map((p) => ({ ...p, businessType: config.businessType }));
    if (JSON.stringify(config.programs.map((p) => p.rewards)) !== before) config.wording = { source: 'edited', businessType: config.businessType, locale: localeOf(input.locale ?? config.wording?.locale), at: now(), by: actor };
  }
  if (input.onboarding) {
    const problems = validateOnboarding(input.onboarding);
    if (input.onboarding.businessType !== config.businessType) problems.push(`onboarding.businessType: must be ${config.businessType}`);
    if (problems.length) throw new BlueprintError('The onboarding choices are not valid.', 422, problems.map((e) => `onboarding.${e}`));
    config.onboarding = structuredClone(input.onboarding);
    config.programs = planOnboarding(config.onboarding).programs;
    config = withSuggestedRewards(config, config.onboarding.locale, actor, now());
  }
  if (input.suggestRewards) config = withSuggestedRewards(config, localeOf(input.locale ?? config.wording?.locale), actor, now());
  if (input.segments) config.segments = input.segments;
  if (input.restrictedKeywords) config.restrictedKeywords = input.restrictedKeywords.map((k) => String(k).trim().toLowerCase());
  const t = config.thresholds;
  const early: string[] = [];
  if (input.mode !== undefined && !['team', 'solo'].includes(input.mode)) early.push('thresholds: mode must be team or solo');
  if (input.adjustEuro !== undefined && !(Number.isFinite(input.adjustEuro) && input.adjustEuro >= 0 && input.adjustEuro <= 100_000)) early.push('thresholds: adjustEuro must be between 0 and 100000');
  if (input.redemptionEuro !== undefined && !(Number.isFinite(input.redemptionEuro) && input.redemptionEuro > 0 && input.redemptionEuro <= 100_000)) early.push('thresholds: redemptionEuro must be between 0 and 100000, above 0');
  if (input.coolOffHours !== undefined && !(Number.isInteger(input.coolOffHours) && input.coolOffHours >= 0 && input.coolOffHours <= 168)) early.push('thresholds: coolOffHours must be a whole number from 0 to 168');
  if (early.length) throw new BlueprintError('The configuration is not valid.', 422, early);
  if (input.mode) t.mode = input.mode;
  if (input.adjustEuro !== undefined) t.adjustEuro = input.adjustEuro;
  if (input.redemptionEuro !== undefined) t.redemptionEuro = input.redemptionEuro;
  if (input.coolOffHours !== undefined) t.coolOffHours = input.coolOffHours;
  else if (input.mode) t.coolOffHours = input.mode === 'solo' ? Math.max(24, t.coolOffHours) : 0;
  if (input.mode || input.adjustEuro !== undefined || input.redemptionEuro !== undefined || input.coolOffHours !== undefined || input.businessType || input.programs || input.suggestRewards || input.onboarding) {
    // Approval limits are always derived from the euro limits and the program's earn rate.
    config.programs = config.programs.map((p) => ({ ...p, approvals: approvalsFromEuro(p, t) }));
  }
  config.businessType = type as BusinessType;
  const regulated = input.regulatedConfirmation === undefined ? cur.regulated : input.regulatedConfirmation;
  config.programs = config.programs.map((p) => ({ ...p, businessType: config.businessType, terms: { ...FIXED_TERMS }, regulatedConfirmation: regulated }));
  const errors = validateBlueprint(config, regulated).filter((e) => !e.startsWith('regulatedConfirmation')); // a missing confirmation blocks approval, not saving
  if (errors.length) throw new BlueprintError('The configuration is not valid.', 422, errors);
  // The suggestion from the intake only becomes the business type when an operator says so.
  const confirmed = cur.typeConfirmed || input.confirmType === true;
  const at = now();
  const res = await sql(`UPDATE engagement_blueprints SET business_type=?, type_confirmed=?, config_json=?, regulated_confirmation_json=?, revision=revision+1, updated_by=?, updated_at=? WHERE workspace_id=? AND id=? AND revision=? AND status='draft'`)
    .bind(type, confirmed ? 1 : 0, JSON.stringify(config), regulated ? JSON.stringify(regulated) : null, actor, at, workspace.id, cur.id, cur.revision).run();
  if (!res.meta.changes) throw new BlueprintError('The draft changed while you were saving. Reload and try again.', 409);
  await audit(workspace.id, intake.businessId, actor, 'engagement.blueprint.saved', { blueprint: cur.id, version: cur.version, changes: diffSummary(cur.config, config), typeConfirmed: confirmed });
  return view(await blueprintRow(workspace.id, cur.id));
}

/** A second operator approves. The last editor can never approve. */
export async function approveBlueprint(request: Request, input: { id: string; revision: number }) {
  const { access, workspace, actor } = await context(request, 'approve');
  const cur = await blueprintRow(workspace.id, input.id);
  const intake = await intakeFor(workspace.id, access, cur.intakeId);
  if (cur.status !== 'draft') throw new BlueprintError('Only an open draft can be approved.', 409);
  if (cur.revision !== input.revision) throw new BlueprintError('The draft changed since you reviewed it. Review it again.', 409);
  if (actor === cur.updatedBy) throw new BlueprintError('Another operator must approve: the person who last changed the draft cannot approve it.', 403);
  if (!cur.typeConfirmed) throw new BlueprintError('Confirm the business type before approving.', 422);
  const errors = validateBlueprint(cur.config, cur.regulated);
  if (errors.length) throw new BlueprintError(cur.config.businessType === 'health' && errors.some((e) => e.startsWith('regulatedConfirmation')) ? 'A health program cannot be approved without the adviser\'s written confirmation.' : 'The configuration is not valid.', 422, errors);
  const at = now();
  const res = await sql(`UPDATE engagement_blueprints SET status='approved', approved_by=?, approved_at=?, revision=revision+1 WHERE workspace_id=? AND id=? AND revision=? AND status='draft'`).bind(actor, at, workspace.id, cur.id, cur.revision).run();
  if (!res.meta.changes) throw new BlueprintError('The draft changed while approving. Review it again.', 409);
  await audit(workspace.id, intake.businessId, actor, 'engagement.blueprint.approved', { blueprint: cur.id, version: cur.version, lastEditor: cur.updatedBy, programs: cur.config.programs.map((p) => `${p.key}:${p.status}`) });
  return view(await blueprintRow(workspace.id, cur.id));
}

/** Start a new draft from an approved version. The approved version stays as it was. */
export async function newVersion(request: Request, input: { id: string }) {
  const { access, workspace, actor } = await context(request, 'operate');
  const cur = await blueprintRow(workspace.id, input.id);
  const intake = await intakeFor(workspace.id, access, cur.intakeId);
  if (cur.status === 'draft') throw new BlueprintError('This version is still a draft.', 409);
  if (await sql("SELECT id FROM engagement_blueprints WHERE workspace_id=? AND intake_id=? AND status='draft'", workspace.id, cur.intakeId).first()) throw new BlueprintError('This request already has an open draft.', 409);
  const last = await sql('SELECT MAX(version) AS v FROM engagement_blueprints WHERE workspace_id=? AND intake_id=?', workspace.id, cur.intakeId).first<Row>();
  const version = Number(last?.v ?? 0) + 1, id = uid(), at = now();
  await sql(`INSERT INTO engagement_blueprints (id, workspace_id, intake_id, business_type, type_confirmed, version, revision, config_json, status, regulated_confirmation_json, created_by, created_at, updated_by, updated_at)
    VALUES (?,?,?,?,?,?,1,?,'draft',?,?,?,?,?)`).bind(id, workspace.id, cur.intakeId, cur.businessType, cur.typeConfirmed ? 1 : 0, version, JSON.stringify(cur.config), cur.regulated ? JSON.stringify(cur.regulated) : null, actor, at, actor, at).run();
  await audit(workspace.id, intake.businessId, actor, 'engagement.blueprint.created', { blueprint: id, intake: cur.intakeId, version, from: cur.id, changes: [`new version from v${cur.version}`] });
  return view(await blueprintRow(workspace.id, id));
}

// ---------------------------------------------------------------------------------------------
// Signing

function b64urlToBytes(v: string) {
  const n = v.replaceAll('-', '+').replaceAll('_', '/');
  return Uint8Array.from(atob(n.padEnd(Math.ceil(n.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
}
/** A per-workspace Ed25519 seed derived from the credential encryption key. It never leaves the server. */
async function signingSeed(workspaceId: string): Promise<Uint8Array> {
  const encoded = runtimeValue('GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY');
  if (!encoded) throw new BlueprintError('The credential encryption key is not configured, so exports cannot be signed.', 503);
  const ikm = await crypto.subtle.importKey('raw', new Uint8Array(b64urlToBytes(encoded)), 'HKDF', false, ['deriveBits']);
  const enc = new TextEncoder();
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode(workspaceId), info: enc.encode('growth-os/engagement-config-signing/v1') }, ikm, 256));
}

/** The public key a client kit is configured with (ENGAGEMENT_CONFIG_PUBLIC_KEY). It is not secret. */
export async function kitVerificationKey(request: Request) {
  const { workspace } = await context(request, 'approve');
  const { publicKeyRaw, keyId } = await keypairFromSeed(await signingSeed(workspace.id));
  let s = ''; for (const b of publicKeyRaw) s += String.fromCharCode(b);
  return { keyId, publicKey: btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, ''), algorithm: 'Ed25519', use: 'Set ENGAGEMENT_CONFIG_PUBLIC_KEY in the client kit. It verifies configurations; it cannot create them.' };
}

/**
 * The file a version signs. New exports carry the coverage map version and provider tasks; a version exported before
 * coverage existed (or under an older map) is re-exported byte for byte as it was first signed: exportBlueprint picks the
 * variant whose hash matches the recorded export hash, so an old decision is never silently rewritten.
 */
export function payloadFor(b: Saved, issuedAt: string, withCoverage = true): EngagementConfigPayload {
  const p: EngagementConfigPayload = {
    schema: 1, kind: 'engagement-config', issuedAt, source: { intakeId: b.intakeId, blueprintId: b.id, version: b.version }, businessType: b.config.businessType,
    programs: b.config.programs, segments: b.config.segments, restrictedKeywords: b.config.restrictedKeywords, regulatedConfirmation: b.regulated,
  };
  if (withCoverage) p.coverage = fileCoverage({ businessType: b.config.businessType, programs: b.config.programs, regulatedConfirmation: b.regulated, extraTasks: b.config.onboarding ? planOnboarding(b.config.onboarding).providerTasks : [] });
  return p;
}

async function sha256Hex(text: string) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...d].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Sign an approved blueprint. The payload carries ids and configuration only, never a customer or contact. */
export async function exportBlueprint(request: Request, input: { id: string }): Promise<{ envelope: SignedEnvelope; filename: string }> {
  const { access, workspace, actor } = await context(request, 'approve');
  const cur = await blueprintRow(workspace.id, input.id);
  const intake = await intakeFor(workspace.id, access, cur.intakeId);
  if (cur.status === 'draft') throw new BlueprintError('Only an approved blueprint can be exported.', 409);
  // issuedAt is the approval time, so exporting the same version again yields the same signed file.
  let payload = payloadFor(cur, cur.approvedAt ?? now());
  if (cur.exportHash) {
    const candidates = [payload, payloadFor(cur, cur.approvedAt ?? now(), false)];
    const hashes = await Promise.all(candidates.map((c) => sha256Hex(canonicalJson(c))));
    const i = hashes.indexOf(cur.exportHash);
    if (i < 0) throw new BlueprintError('This version\'s signed file can no longer be reproduced exactly. Start a new version instead of re-exporting it.', 409);
    payload = candidates[i];
  }
  const errors = validateConfigPayload(payload);
  if (errors.length) throw new BlueprintError('The approved configuration no longer passes validation.', 422, errors);
  const envelope = await signEnvelope(payload, await signingSeed(workspace.id));
  if (cur.status === 'approved') {
    const res = await sql(`UPDATE engagement_blueprints SET status='exported', exported_at=?, export_hash=? WHERE workspace_id=? AND id=? AND status='approved'`).bind(now(), envelope.payloadSha256, workspace.id, cur.id).run();
    if (!res.meta.changes) throw new BlueprintError('The blueprint changed while exporting. Try again.', 409);
  }
  await audit(workspace.id, intake.businessId, actor, 'engagement.blueprint.exported', { blueprint: cur.id, version: cur.version, payloadSha256: envelope.payloadSha256, keyId: envelope.keyId, repeat: cur.status === 'exported' });
  return { envelope, filename: `engagement-config-v${cur.version}.json` };
}
