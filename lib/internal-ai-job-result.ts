/**
 * AI job drafts in the shared result format (lib/intelligence-result.ts). Phase 1 maps one recipe: Technical QA.
 *
 * The issues the job lists are suggestions, even though the recipe calls them confirmed: an AI route cannot confirm, so
 * each stays a suggestion until a person checks it. An issue carries the evidence it names when the job was given that
 * evidence; references the job was not given are left out, and the note says so. What the job lists as missing evidence
 * is missing; its severity ratings are suggestions, and a numeric rating without evidence is missing; its recommended
 * checks are proposed read-only actions for a person. The other nine recipes keep only their own output until mapped.
 */
import {
  buildIntelligenceResult, type AiRouteUse, type EvidenceRef, type IntelligenceActionDraft, type IntelligenceClaimDraft, type IntelligenceResult,
} from './intelligence-result';
import type { InternalAIJobDraftReceipt, InternalAIJobRecipeId } from './types';

export const AI_JOB_RESULT_RECIPES: readonly InternalAIJobRecipeId[] = ['technical_qa'];
export const aiJobResultSkill = (recipeId: InternalAIJobRecipeId) => `ai-job.${recipeId}`;

/** Where the AI may have put an item's words, and its references, when it answered with objects instead of text. */
const TEXT_KEYS = ['issue', 'title', 'summary', 'description', 'finding', 'check', 'name', 'text', 'label', 'reason'];
const REF_KEYS = ['evidenceRefs', 'evidence', 'refs', 'sourceRefs', 'evidenceClaimIds'];
const CONFIRMED_BY_AI = 'The recipe lists it as confirmed; an AI route cannot confirm, so it stays a suggestion until a person checks it.';

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function itemText(item: unknown): string {
  if (typeof item === 'string') return item.trim();
  if (typeof item === 'number' || typeof item === 'boolean') return String(item);
  if (isRecord(item)) {
    for (const key of TEXT_KEYS) {
      const value = item[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return JSON.stringify(item).slice(0, 300);
  }
  return '';
}

function itemRefs(item: unknown): string[] {
  if (!isRecord(item)) return [];
  for (const key of REF_KEYS) {
    const value = item[key];
    if (typeof value === 'string' && value.trim()) return [value.trim()];
    if (Array.isArray(value)) return value.filter((ref): ref is string => typeof ref === 'string' && Boolean(ref.trim())).map(ref => ref.trim());
  }
  return [];
}

/** The references the job was given, by kind, so an item's evidence can only be evidence the job actually had. */
function givenRefs(receipt: InternalAIJobDraftReceipt) {
  const given = new Map<string, string>();
  for (const ref of receipt.provenance.sourceRefs) given.set(ref, 'Source');
  for (const ref of receipt.provenance.evidenceClaimIds) given.set(ref, 'Evidence claim');
  for (const ref of receipt.provenance.approvedFactRefs) given.set(ref, 'Approved fact');
  return given;
}

function evidenceFor(item: unknown, given: Map<string, string>): { evidence: EvidenceRef[]; note?: string } {
  const refs = [...new Set(itemRefs(item))];
  const kept = refs.filter(ref => given.has(ref));
  const dropped = refs.filter(ref => !given.has(ref));
  return {
    evidence: kept.map(ref => ({ kind: 'record' as const, ref, label: `${given.get(ref)}: ${ref}` })),
    note: [kept.length ? undefined : 'It names no evidence the job was given.', dropped.length ? `It also named references the job was not given (${dropped.join(', ')}); those are left out.` : undefined]
      .filter(Boolean).join(' ') || undefined,
  };
}

/** A Technical QA draft receipt in the shared format. Throws for a recipe that is not mapped yet. */
export async function internalAIJobResult(receipt: InternalAIJobDraftReceipt): Promise<IntelligenceResult> {
  if (!AI_JOB_RESULT_RECIPES.includes(receipt.recipeId)) throw new Error(`The ${receipt.recipeId} recipe is not mapped to the shared result format yet.`);
  const scope = { workspaceId: receipt.workspaceId || null, businessId: receipt.businessId || null, subject: `ai-job:${receipt.id}` };
  const skill = { id: aiJobResultSkill(receipt.recipeId), version: String(receipt.recipeVersion) };
  const notes = ['A draft for review: the job changed nothing and published nothing.'];

  if (receipt.status !== 'succeeded' || !receipt.output) {
    const routes: AiRouteUse[] = receipt.attempts.map(attempt => ({ task: receipt.taskClass, routeId: attempt.routeId, provider: attempt.providerId, model: attempt.model }));
    return buildIntelligenceResult({
      skill, scope, inputSha256: receipt.requestHash, routes, notes, createdAt: receipt.completedAt,
      summary: 'The Technical QA job did not produce a validated answer.',
      claims: [{ id: 'answer', label: 'Answer', value: null, certainty: 'missing', by: 'rules', needed: 'A validated answer from the AI route.', note: receipt.error || undefined }],
    });
  }

  const output = receipt.output;
  const given = givenRefs(receipt);
  const claims: IntelligenceClaimDraft[] = [];
  const issues = list(output.confirmedIssues), nonIssues = list(output.nonIssues), missing = list(output.missingEvidence), checks = list(output.recommendedChecks);

  issues.forEach((item, index) => {
    const { evidence, note } = evidenceFor(item, given);
    const text = itemText(item);
    claims.push({ id: `issue:${index + 1}`, label: 'Issue', value: text, display: text, certainty: 'suggested', by: 'ai', evidence, note: [CONFIRMED_BY_AI, note].filter(Boolean).join(' ') });
  });
  nonIssues.forEach((item, index) => {
    const { evidence, note } = evidenceFor(item, given);
    const text = itemText(item);
    claims.push({ id: `non-issue:${index + 1}`, label: 'Not an issue', value: text, display: text, certainty: 'suggested', by: 'ai', evidence, note: ['The AI judged this not to be an issue.', note].filter(Boolean).join(' ') });
  });
  Object.entries(isRecord(output.severity) ? output.severity : {}).forEach(([key, rating], index) => {
    const value = typeof rating === 'number' || typeof rating === 'string' || typeof rating === 'boolean' ? rating : JSON.stringify(rating);
    claims.push({ id: `severity:${index + 1}`, label: `Severity: ${key}`, value, certainty: 'suggested', by: 'ai', note: 'As the AI rated it.' });
  });
  missing.forEach((item, index) => {
    claims.push({ id: `missing:${index + 1}`, label: 'Evidence needed', value: null, certainty: 'missing', by: 'ai', needed: itemText(item) || 'Evidence the job did not have.' });
  });
  const actions: IntelligenceActionDraft[] = checks.map((item, index) => ({
    id: `check:${index + 1}`, label: itemText(item) || 'A check the job recommends', command: 'technical-qa.check',
    input: { receiptId: receipt.id, check: itemText(item) }, risk: 'read-only', decidedBy: 'person',
  }));

  if (receipt.independentVerification.required) notes.push(`Independent verification: ${receipt.independentVerification.state}.`);
  const tier = receipt.provider.costTier;
  return buildIntelligenceResult({
    skill, scope, inputSha256: receipt.requestHash, notes, createdAt: receipt.completedAt,
    routes: [{ task: receipt.taskClass, routeId: receipt.provider.routeId, provider: receipt.provider.providerId, model: receipt.provider.model }],
    cost: { state: 'unavailable', note: `The AI router has no measured cost for this call${tier === null ? '' : ` (cost tier ${tier})`}.` },
    summary: `Technical QA: ${count(issues.length, 'possible issue', 'possible issues')}, ${count(nonIssues.length, 'non-issue', 'non-issues')}, `
      + `${count(checks.length, 'check', 'checks')} to run and ${count(missing.length, 'piece', 'pieces')} of evidence missing.`,
    claims, actions,
  });
}
