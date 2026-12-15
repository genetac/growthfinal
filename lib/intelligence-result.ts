/**
 * One result format for every skill in Growth OS: phase 1 of the intelligence layer
 * (docs/current/UNIFIED-PLATFORM-PLAN.md, "Intelligence layer (proposed; first slice built)").
 *
 * A skill (the voice desk's call reader, the studio planner, an AI job recipe and, later, a receptionist) keeps its
 * own output and also states it in this format: what it claims, how certain each claim is, what each claim rests on,
 * and what it proposes to do next. Pages, reports and other skills can then read every skill the same way.
 *
 * Certainty has the five states of the design system's line grammar (--gx-line-* in app/design-tokens.css):
 * - observed: read by fixed rules from a text a person wrote or from a stored record, with those words or that record;
 * - confirmed: a named person confirmed or corrected it, with who and when;
 * - suggested: inferred, by rules from other facts or by an AI route, with what it rests on;
 * - example: an illustration, never a fact about the business;
 * - missing: not known, with what would settle it.
 *
 * buildIntelligenceResult() settles every claim by these rules and seals the result with the SHA-256 of its canonical
 * JSON; checkIntelligenceResult() lists every way a result breaks them, including a change after sealing. A result
 * cannot act: its actions are proposals carrying the engine host's risk classes, and a person or the engine host's
 * approvals and budgets decide whether one runs.
 */
import { ADAPTER_RISKS, digestOf, type AdapterRisk } from './engine-host-port';

export const INTELLIGENCE_RESULT_FORMAT = 'growthfinal-result/1';

export const CERTAINTIES = ['observed', 'confirmed', 'suggested', 'example', 'missing'] as const;
export type Certainty = (typeof CERTAINTIES)[number];

/** The design token that draws a claim of this certainty (app/design-tokens.css). */
export const certaintyLine = (certainty: Certainty) => `--gx-line-${certainty}`;

/** Who produced a claim's value: fixed rules, an AI route, or a person. */
export const CLAIM_SOURCES = ['rules', 'ai', 'person'] as const;
export type ClaimSource = (typeof CLAIM_SOURCES)[number];

/** What a claim rests on: words copied exactly from a text the skill read (with their position when known), or a stored record. */
export type EvidenceRef =
  | { kind: 'quote'; source: string; text: string; start?: number; end?: number }
  | { kind: 'record'; ref: string; label: string };

export type ClaimValue = string | number | boolean | null;

export type IntelligenceClaim = {
  /** Unique within the result, such as "field:date" or "suggest:table-reservations". */
  id: string;
  /** What the claim is about, as people read it. */
  label: string;
  /** The machine value; null when missing. */
  value: ClaimValue;
  /** The value as people read it. */
  display: string;
  /** The unit or currency of a quantity or a price. A claim with a unit, or with a number value, is a number. */
  unit?: string;
  certainty: Certainty;
  by: ClaimSource;
  evidence: EvidenceRef[];
  /** Who confirmed, corrected or ruled on it, and when. Every person's claim has one; no other claim does. */
  confirmation?: { by: string; at: string };
  /** How it was settled, or why it is uncertain. */
  note?: string;
  /** For a missing claim: what would settle it. */
  needed?: string;
};

export const ACTION_DECIDERS = ['person', 'engine-host'] as const;
export type ActionDecider = (typeof ACTION_DECIDERS)[number];

export type IntelligenceAction = {
  id: string;
  /** What a person sees before deciding. */
  label: string;
  /** The command it would run, namespaced: "studio.select", "lead-finder.find". */
  command: string;
  input: Record<string, unknown>;
  /** The engine host's risk class for the command. */
  risk: AdapterRisk;
  /** Always "proposed": a skill never runs, approves or records an action. */
  status: 'proposed';
  /** Who decides whether it runs: a person pressing its button, or the engine host's approvals and budgets. */
  decidedBy: ActionDecider;
};

/** An AI route that contributed, as the AI router recorded it. */
export type AiRouteUse = { task: string; routeId: string; provider: string; model: string };

export type ResultCost =
  | { state: 'none' }
  | { state: 'unavailable'; note: string }
  | { state: 'measured'; amount: number; currency: string };

export type IntelligenceResult = {
  format: typeof INTELLIGENCE_RESULT_FORMAT;
  skill: { id: string; version: string };
  /** Where the result belongs, and what it is about ("voice-case:vdc_…", "studio-message", "ai-job:…"). */
  scope: { workspaceId: string | null; businessId: string | null; subject: string };
  /** The SHA-256 of what the skill read. */
  inputSha256: string;
  /** Every AI route that contributed; empty when fixed rules produced everything. */
  routes: AiRouteUse[];
  cost: ResultCost;
  summary: string;
  notes: string[];
  claims: IntelligenceClaim[];
  actions: IntelligenceAction[];
  createdAt: string;
  /** The SHA-256 of the canonical JSON of every other member, so a later change shows. */
  sha256: string;
};

export type IntelligenceClaimDraft = Omit<IntelligenceClaim, 'display' | 'evidence'> & { display?: string; evidence?: EvidenceRef[] };
/** A skill states what it proposes; the builder marks it proposed. */
export type IntelligenceActionDraft = Omit<IntelligenceAction, 'status'>;
export type IntelligenceResultDraft = Pick<IntelligenceResult, 'skill' | 'scope' | 'inputSha256' | 'summary' | 'createdAt'> & {
  routes?: AiRouteUse[];
  cost?: ResultCost;
  notes?: string[];
  claims: IntelligenceClaimDraft[];
  actions?: IntelligenceActionDraft[];
};

export class IntelligenceResultError extends Error {
  readonly problems: readonly string[];
  constructor(problems: readonly string[]) {
    super(`The result does not meet the result format: ${problems.join(' ')}`);
    this.name = 'IntelligenceResultError';
    this.problems = problems;
  }
}

const HEX64 = /^[0-9a-f]{64}$/;
const COMMAND = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
const RESULT_KEYS = ['format', 'skill', 'scope', 'inputSha256', 'routes', 'cost', 'summary', 'notes', 'claims', 'actions', 'createdAt', 'sha256'];
const CLAIM_KEYS = ['id', 'label', 'value', 'display', 'unit', 'certainty', 'by', 'evidence', 'confirmation', 'note', 'needed'];
const ACTION_KEYS = ['id', 'label', 'command', 'input', 'risk', 'status', 'decidedBy'];
/** Risks that never run from a button: they go through the engine host's approvals and budgets. */
const ENGINE_HOST_RISKS: readonly AdapterRisk[] = ['external-cost', 'publishes', 'destructive'];

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const isTime = (value: unknown) => typeof value === 'string' && ISO_TIME.test(value) && !Number.isNaN(Date.parse(value));
const unknownKeys = (value: Record<string, unknown>, allowed: readonly string[]) => Object.keys(value).filter(key => !allowed.includes(key));
const displayOf = (value: ClaimValue) => (value === null ? '' : typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value));
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** A number is a claim with a number value or a unit: it needs evidence to be observed or suggested. */
export const isNumberClaim = (claim: { value?: unknown; unit?: unknown }) => typeof claim.value === 'number' || isText(claim.unit);

function evidenceProblems(ref: unknown, at: string): string[] {
  if (!isRecord(ref)) return [`${at} is not an evidence object.`];
  if (ref.kind === 'quote') {
    const problems = unknownKeys(ref, ['kind', 'source', 'text', 'start', 'end']).map(key => `${at} has an unknown member "${key}".`);
    if (!isText(ref.source)) problems.push(`${at} needs the text it quotes from (source).`);
    if (!isText(ref.text)) problems.push(`${at} quotes nothing.`);
    if (ref.start !== undefined || ref.end !== undefined) {
      const start = ref.start as number, end = ref.end as number;
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start) problems.push(`${at} has an invalid position.`);
      else if (typeof ref.text === 'string' && end - start !== ref.text.length) problems.push(`${at}: the position does not span the quoted words.`);
    }
    return problems;
  }
  if (ref.kind === 'record') {
    const problems = unknownKeys(ref, ['kind', 'ref', 'label']).map(key => `${at} has an unknown member "${key}".`);
    if (!isText(ref.ref)) problems.push(`${at} names no record.`);
    if (typeof ref.label !== 'string') problems.push(`${at} needs a label.`);
    return problems;
  }
  return [`${at} is neither a quote nor a record.`];
}

function claimProblems(claim: unknown, at: string): string[] {
  if (!isRecord(claim)) return [`${at} is not a claim object.`];
  const name = isText(claim.id) ? `${at} "${claim.id}"` : at;
  const problems = unknownKeys(claim, CLAIM_KEYS).map(key => `${name} has an unknown member "${key}".`);
  if (!isText(claim.id)) problems.push(`${at} needs an id.`);
  if (!isText(claim.label)) problems.push(`${name} needs a label.`);
  if (typeof claim.display !== 'string') problems.push(`${name} needs a display text.`);
  const value = claim.value;
  if (!(value === null || typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)))) {
    problems.push(`${name} has a value that is not text, a number, yes or no, or empty.`);
  }
  for (const key of ['unit', 'note', 'needed']) if (claim[key] !== undefined && typeof claim[key] !== 'string') problems.push(`${name}: ${key} must be text.`);

  const certainty = claim.certainty as Certainty, by = claim.by as ClaimSource;
  if (!CERTAINTIES.includes(certainty)) problems.push(`${name} has an unknown certainty.`);
  if (!CLAIM_SOURCES.includes(by)) problems.push(`${name} does not say who produced it (rules, ai or person).`);
  const evidence = Array.isArray(claim.evidence) ? claim.evidence : null;
  if (!evidence) problems.push(`${name} needs an evidence list, even an empty one.`);
  else evidence.forEach((ref, index) => problems.push(...evidenceProblems(ref, `${name} evidence[${index}]`)));
  const hasEvidence = Boolean(evidence?.length);

  const confirmation = claim.confirmation;
  if (confirmation !== undefined) {
    if (!isRecord(confirmation) || !isText(confirmation.by) || !isTime(confirmation.at) || unknownKeys(confirmation, ['by', 'at']).length) {
      problems.push(`${name} has a confirmation without who and when.`);
    }
    if (by !== 'person') problems.push(`${name}: only a person's claim carries a confirmation.`);
  } else if (by === 'person') problems.push(`${name}: a person's claim records who made it and when.`);

  if (by === 'ai' && (certainty === 'observed' || certainty === 'confirmed')) {
    problems.push(`${name}: an AI route can suggest; it cannot ${certainty === 'observed' ? 'observe' : 'confirm'}.`);
  }
  if (by === 'person' && certainty !== 'confirmed' && certainty !== 'missing') problems.push(`${name}: a person's claim is confirmed or missing.`);
  if (by === 'rules' && certainty === 'confirmed') problems.push(`${name}: only a person can confirm.`);
  if (certainty === 'observed' && !hasEvidence) problems.push(`${name}: an observed claim needs the words or the record it was read from.`);
  if (certainty === 'suggested' && !hasEvidence && !isText(claim.note)) problems.push(`${name}: a suggestion needs evidence or a note on what it rests on.`);
  if ((certainty === 'observed' || certainty === 'suggested') && !hasEvidence && isNumberClaim(claim)) {
    problems.push(`${name}: a number needs evidence; without it the claim is missing.`);
  }
  if (certainty === 'missing') {
    if (value !== null) problems.push(`${name}: a missing claim has no value.`);
    if (!isText(claim.needed)) problems.push(`${name}: a missing claim says what would settle it (needed).`);
  }
  return problems;
}

function actionProblems(action: unknown, at: string): string[] {
  if (!isRecord(action)) return [`${at} is not an action object.`];
  const name = isText(action.id) ? `${at} "${action.id}"` : at;
  const problems = unknownKeys(action, ACTION_KEYS).map(key => `${name} has an unknown member "${key}": a skill proposes actions; it does not record running them.`);
  if (!isText(action.id)) problems.push(`${at} needs an id.`);
  if (!isText(action.label)) problems.push(`${name} needs a label a person can read.`);
  if (typeof action.command !== 'string' || !COMMAND.test(action.command)) problems.push(`${name} needs a namespaced command such as "studio.select".`);
  if (!isRecord(action.input)) problems.push(`${name} needs an input object.`);
  const risk = action.risk as AdapterRisk;
  if (!ADAPTER_RISKS.includes(risk)) problems.push(`${name} needs one of the engine host's risk classes.`);
  if (action.status !== 'proposed') problems.push(`${name} is ${JSON.stringify(action.status)}: a skill can only propose an action, never run or approve it.`);
  if (!ACTION_DECIDERS.includes(action.decidedBy as ActionDecider)) problems.push(`${name} must say who decides: a person or the engine host.`);
  else if (ENGINE_HOST_RISKS.includes(risk) && action.decidedBy !== 'engine-host') {
    problems.push(`${name}: a command that is ${risk} goes through the engine host's approvals and budgets, not a button.`);
  }
  return problems;
}

function duplicateIds(items: unknown[], kind: string): string[] {
  const seen = new Set<string>(), problems: string[] = [];
  for (const item of items) {
    if (!isRecord(item) || typeof item.id !== 'string') continue;
    if (seen.has(item.id)) problems.push(`Two ${kind}s share the id "${item.id}".`);
    seen.add(item.id);
  }
  return problems;
}

/** Every rule except the seal. */
function bodyProblems(body: Record<string, unknown>): string[] {
  const problems: string[] = [];
  if (body.format !== INTELLIGENCE_RESULT_FORMAT) problems.push(`format must be ${INTELLIGENCE_RESULT_FORMAT}.`);
  const skill = body.skill;
  if (!isRecord(skill) || !isText(skill.id) || !isText(skill.version) || unknownKeys(skill, ['id', 'version']).length) {
    problems.push('skill needs an id and a version, and nothing else.');
  }
  const scope = body.scope;
  if (!isRecord(scope) || !(scope.workspaceId === null || isText(scope.workspaceId)) || !(scope.businessId === null || isText(scope.businessId))
    || !isText(scope.subject) || unknownKeys(scope, ['workspaceId', 'businessId', 'subject']).length) {
    problems.push('scope needs a workspace id or null, a business id or null, and a subject.');
  }
  if (typeof body.inputSha256 !== 'string' || !HEX64.test(body.inputSha256)) problems.push('inputSha256 must be the SHA-256 of what the skill read.');

  const routes = Array.isArray(body.routes) ? body.routes : null;
  if (!routes) problems.push('routes must be a list, even an empty one.');
  else routes.forEach((route, index) => {
    if (!isRecord(route) || !isText(route.task) || typeof route.routeId !== 'string' || typeof route.provider !== 'string' || typeof route.model !== 'string'
      || unknownKeys(route, ['task', 'routeId', 'provider', 'model']).length) {
      problems.push(`routes[${index}] needs a task, a route id, a provider and a model.`);
    }
  });
  const cost = body.cost;
  const costValid = isRecord(cost) && (
    (cost.state === 'none' && !unknownKeys(cost, ['state']).length)
    || (cost.state === 'unavailable' && isText(cost.note) && !unknownKeys(cost, ['state', 'note']).length)
    || (cost.state === 'measured' && typeof cost.amount === 'number' && Number.isFinite(cost.amount) && cost.amount >= 0 && isText(cost.currency)
      && !unknownKeys(cost, ['state', 'amount', 'currency']).length));
  if (!costValid) problems.push('cost must be none, unavailable with a note, or measured with an amount and a currency.');
  else if (routes?.length && cost.state === 'none') problems.push('An AI route was used, so the cost is not none: give it, or say it is unavailable.');

  if (typeof body.summary !== 'string') problems.push('summary must be text.');
  if (!Array.isArray(body.notes) || body.notes.some(note => typeof note !== 'string')) problems.push('notes must be a list of texts.');
  if (!Array.isArray(body.claims)) problems.push('claims must be a list.');
  else {
    body.claims.forEach((claim, index) => problems.push(...claimProblems(claim, `claims[${index}]`)));
    problems.push(...duplicateIds(body.claims, 'claim'));
  }
  if (!Array.isArray(body.actions)) problems.push('actions must be a list.');
  else {
    body.actions.forEach((action, index) => problems.push(...actionProblems(action, `actions[${index}]`)));
    problems.push(...duplicateIds(body.actions, 'action'));
  }
  if (!isTime(body.createdAt)) problems.push('createdAt must be an ISO time.');
  return problems;
}

/**
 * Every way a result breaks the format, in plain words; an empty list means it holds. It also recomputes the seal,
 * so a result changed after it was built (a claim upgraded, an action marked done) is caught.
 */
export async function checkIntelligenceResult(value: unknown): Promise<string[]> {
  if (!isRecord(value)) return ['A result is one JSON object.'];
  const { sha256, ...body } = value;
  const problems = [...unknownKeys(value, RESULT_KEYS).map(key => `The result has an unknown member "${key}".`), ...bodyProblems(body)];
  if (typeof sha256 !== 'string' || !HEX64.test(sha256)) problems.push('sha256 must seal the result.');
  else if ((await digestOf(body)) !== sha256) problems.push('sha256 does not match: the result changed after it was sealed.');
  return problems;
}

/**
 * Settles one claim by the rules, before the strict check:
 * - an AI route's claim is at most a suggestion;
 * - a rules claim marked confirmed is not: only a person confirms;
 * - an observed claim without the words or record it came from is a suggestion;
 * - a number without evidence is missing, and its value is not kept.
 */
function settleClaim(draft: IntelligenceClaimDraft): IntelligenceClaim {
  const claim: IntelligenceClaim = { ...draft, display: draft.display ?? displayOf(draft.value), evidence: [...(draft.evidence ?? [])] };
  const added: string[] = [];
  if (claim.by === 'ai' && (claim.certainty === 'observed' || claim.certainty === 'confirmed')) {
    claim.certainty = 'suggested';
    added.push('An AI route read this, so it stays a suggestion until a person confirms it.');
  }
  if (claim.by === 'rules' && claim.certainty === 'confirmed') {
    claim.certainty = claim.evidence.length ? 'observed' : 'suggested';
    added.push('No person has confirmed it.');
  }
  if (claim.by === 'rules' && claim.certainty === 'observed' && !claim.evidence.length) {
    claim.certainty = 'suggested';
    added.push('What it was read from is not recorded.');
  }
  if ((claim.certainty === 'observed' || claim.certainty === 'suggested') && !claim.evidence.length && isNumberClaim(claim)) {
    claim.certainty = 'missing';
    claim.value = null;
    claim.display = '';
    claim.needed ||= `Evidence for ${lowerFirst(claim.label)}.`;
    added.push('A number came without evidence, so it is not shown.');
  }
  if (claim.certainty === 'missing' && claim.value !== null) {
    claim.value = null;
    claim.display = '';
  }
  if (added.length) claim.note = [claim.note, ...added].filter(Boolean).join(' ');
  return claim;
}

/**
 * Builds a result from a skill's draft: settles each claim, marks each action proposed, and seals the result.
 * Throws IntelligenceResultError, listing every problem, when the draft still breaks a rule (a person's claim with no
 * one named, an action a skill reports as done, an unknown risk class).
 */
export async function buildIntelligenceResult(draft: IntelligenceResultDraft): Promise<IntelligenceResult> {
  const problems: string[] = [];
  const actions = (draft.actions ?? []).map((action, index) => {
    const status = (action as { status?: unknown }).status;
    if (status !== undefined && status !== 'proposed') {
      problems.push(`actions[${index}]: a skill cannot report an action as ${JSON.stringify(status)}; it can only propose it.`);
    }
    return { ...action, status: 'proposed' as const };
  });
  const routes = draft.routes ?? [];
  const body: Omit<IntelligenceResult, 'sha256'> = {
    format: INTELLIGENCE_RESULT_FORMAT,
    skill: draft.skill,
    scope: draft.scope,
    inputSha256: draft.inputSha256,
    routes,
    cost: draft.cost ?? (routes.length ? { state: 'unavailable', note: 'The AI router records which route answered, not what the call cost.' } : { state: 'none' }),
    summary: draft.summary,
    notes: draft.notes ?? [],
    claims: draft.claims.map(settleClaim),
    actions,
    createdAt: draft.createdAt,
  };
  problems.push(...bodyProblems(body));
  if (problems.length) throw new IntelligenceResultError(problems);
  return { ...body, sha256: await digestOf(body) };
}
