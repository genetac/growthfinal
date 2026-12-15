/**
 * The studio planner in the shared result format (lib/intelligence-result.ts).
 *
 * What the planner understood from a message, and the modules it suggests, are suggestions: each quotes the owner's
 * words where the planner matched them, or names the catalog's usual set it came from. Prices are observed from the
 * catalog; a module without a starting price is missing a personal quote; totals are suggested sums that list the
 * catalog entries they add up. A request the planner could not read is missing. The planner's buttons become proposed
 * actions with the engine host's risk classes, and a person presses each one. Nothing is stored.
 */
import { digestOf } from './engine-host-port';
import {
  buildIntelligenceResult, type AiRouteUse, type EvidenceRef, type IntelligenceActionDraft, type IntelligenceClaimDraft, type IntelligenceResult,
} from './intelligence-result';
import { leadType } from './lead-finder-types';
import { industryStarters, solutions } from './solution-catalog';
import { STUDIO_AI_TASK, type StudioAiOutcome } from './studio-agent';
import {
  STUDIO_AI_REASON, STUDIO_PLANNER, type StudioAction, type StudioCard, type StudioContext, type StudioIntent, type StudioModuleLine, type StudioPanel,
} from './studio-intelligence';
import { foldedWords } from './text-fold';
import { welcomeProposalOffers } from './welcome-catalog';

export const STUDIO_RESULT_SKILL = 'studio.planner';

const INTENT_LABELS: Record<StudioIntent, string> = {
  plan: 'Plan a solution', 'find-leads': 'Find businesses', 'try-calls': 'Try the call desk', explain: 'Explain a module',
  price: 'Prices', add: 'Add modules', remove: 'Remove modules', help: 'Not understood',
};
const PANEL_LABELS: Record<StudioPanel, string> = { map: 'module map', solution: 'solution', leads: 'leads', calls: 'calls', work: 'work' };
const MENTIONED = /^You mentioned “(.+)”$/;

const titleOf = (id: string) => solutions.find(solution => solution.id === id)?.title ?? id;
const offerOf = (id: string) => welcomeProposalOffers.find(offer => offer.key === id);
const catalogRecord = (id: string): EvidenceRef => ({ kind: 'record', ref: `catalog:${id}`, label: `Catalog entry: ${titleOf(id)}` });

/**
 * The owner's own words for a phrase the planner matched in folded form ("table bookings" for "Table Bookings"),
 * with their position in the message; null when they cannot be found word for word.
 */
export function messageQuote(message: string, phrase: string): Extract<EvidenceRef, { kind: 'quote' }> | null {
  const words: Array<{ word: string; start: number; end: number }> = [];
  for (const match of message.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
    const start = match.index ?? 0;
    for (const word of foldedWords(match[0])) words.push({ word, start, end: start + match[0].length });
  }
  const wanted = phrase.split(' ');
  for (let index = 0; index + wanted.length <= words.length; index += 1) {
    if (!wanted.every((word, offset) => words[index + offset].word === word)) continue;
    const start = words[index].start, end = words[index + wanted.length - 1].end;
    return { kind: 'quote', source: 'message', text: message.slice(start, end), start, end };
  }
  return null;
}

/** A quote of the exact text, if the message has it. */
function exactQuote(message: string, text: string): Extract<EvidenceRef, { kind: 'quote' }> | null {
  const start = text ? message.indexOf(text) : -1;
  return start < 0 ? null : { kind: 'quote', source: 'message', text, start, end: start + text.length };
}

function suggestion(line: StudioModuleLine, prefix: 'suggest' | 'auto', message: string, industry: string | null): IntelligenceClaimDraft {
  const phrase = MENTIONED.exec(line.reason)?.[1];
  const quote = phrase ? messageQuote(message, phrase) : null;
  const evidence: EvidenceRef[] = quote ? [quote]
    : line.reason.startsWith('Usual for ') && industry ? [{ kind: 'record', ref: `catalog:industry-starter:${industry}`, label: line.reason }]
    : prefix === 'auto' ? [catalogRecord(line.id)]
    : [];
  return {
    id: `${prefix}:${line.id}`, label: prefix === 'suggest' ? 'Suggested module' : 'Added with the suggestions', value: line.id, display: line.title,
    certainty: 'suggested', by: line.reason === STUDIO_AI_REASON ? 'ai' : 'rules', evidence, note: line.reason,
  };
}

function priceClaim(line: StudioModuleLine): IntelligenceClaimDraft {
  const offer = offerOf(line.id);
  const label = `Price of ${line.title}`;
  if (!offer || offer.amount === null) {
    return { id: `price:${line.id}`, label, value: null, certainty: 'missing', by: 'rules', needed: 'A personal quote after a consultation.', note: 'The catalog has no starting price for it.' };
  }
  return {
    id: `price:${line.id}`, label, value: offer.amount, display: line.price, unit: offer.currency, certainty: 'observed', by: 'rules',
    evidence: [catalogRecord(line.id)],
    note: offer.availability === 'consultation' ? 'A starting price; the final price follows a consultation.' : 'A starting price from the catalog.',
  };
}

function cardClaims(card: StudioCard, message: string, industry: string | null): IntelligenceClaimDraft[] {
  switch (card.kind) {
    case 'modules':
      return [...card.modules.map(line => suggestion(line, 'suggest', message, industry)), ...card.automatic.map(line => suggestion(line, 'auto', message, industry))];
    case 'module':
      return [
        { id: `module:${card.id}`, label: card.title, value: card.id, display: card.outcome, certainty: 'observed', by: 'rules', evidence: [catalogRecord(card.id)], note: `Done when: ${card.acceptance}` },
        priceClaim({ id: card.id, title: card.title, group: card.group, reason: '', price: card.price, selected: card.selected }),
      ];
    case 'price': {
      const lines = [...card.lines, ...card.automatic];
      const totals = card.totals.map((total): IntelligenceClaimDraft => {
        const parts = lines.filter(line => { const offer = offerOf(line.id); return offer && offer.amount !== null && offer.currency === total.currency && offer.cadence === total.cadence; });
        return {
          id: `total:${total.currency}:${total.cadence}`, label: total.cadence === 'monthly' ? 'Monthly total' : 'One-time total', value: total.amount, display: total.label,
          unit: total.currency, certainty: 'suggested', by: 'rules', evidence: parts.map(line => catalogRecord(line.id)),
          note: 'The sum of starting prices: a proposal for a scope review, not a binding offer.',
        };
      });
      return [...lines.map(priceClaim), ...totals];
    }
    case 'lead-search': {
      const quote = exactQuote(message, card.area);
      return [{
        id: 'lead-search', label: 'Business search', value: card.typeId, display: `${card.typeLabel} in ${card.area}`, certainty: 'suggested', by: 'rules',
        evidence: quote ? [quote] : [], note: card.note || 'Read from the message.',
      }];
    }
  }
}

function actionDraft(action: StudioAction, index: number): IntelligenceActionDraft {
  const id = `action:${index + 1}`;
  switch (action.type) {
    case 'select':
      return { id, label: `Add ${action.ids.map(titleOf).join(', ')} to the solution`, command: 'studio.select', input: { ids: action.ids }, risk: 'read-only', decidedBy: 'person' };
    case 'deselect':
      return { id, label: `Remove ${action.ids.map(titleOf).join(', ')} from the solution`, command: 'studio.deselect', input: { ids: action.ids }, risk: 'read-only', decidedBy: 'person' };
    case 'focus':
      return { id, label: `Show ${titleOf(action.id)} on the module map`, command: 'studio.focus', input: { id: action.id }, risk: 'read-only', decidedBy: 'person' };
    case 'panel':
      return { id, label: `Open the ${PANEL_LABELS[action.panel]} panel`, command: 'studio.panel', input: { panel: action.panel }, risk: 'read-only', decidedBy: 'person' };
    case 'lead-search':
      // The planner fills in the search form; the search itself stores the businesses it finds when a person runs it.
      return {
        id, label: `Search for ${leadType(action.typeId)?.label ?? action.typeId} in ${action.area}`, command: 'lead-finder.find',
        input: { typeId: action.typeId, area: action.area, country: action.country }, risk: 'writes-data', decidedBy: 'person',
      };
  }
}

/** One planner answer in the shared format. The route is the AI route that read the request, when one did. */
export async function studioPlanResult(input: {
  message: string;
  context: StudioContext;
  outcome: StudioAiOutcome;
  route?: AiRouteUse | null;
  workspaceId?: string | null;
  createdAt: string;
}): Promise<IntelligenceResult> {
  const { message, context, outcome } = input;
  const { plan } = outcome;
  const understood = plan.understood;
  const byAi = plan.source === 'planner+ai';
  const by = byAi ? 'ai' as const : 'rules' as const;
  const readFrom = byAi ? 'Read by your AI route; the planner checked it against the catalog.' : 'Read from the words of the message.';
  const claims: IntelligenceClaimDraft[] = [];

  claims.push(understood.intent === 'help'
    ? { id: 'understood:intent', label: 'What you asked', value: null, certainty: 'missing', by: 'rules', needed: 'A message that names a business, a module, a price question or a search.' }
    : { id: 'understood:intent', label: 'What you asked', value: understood.intent, display: INTENT_LABELS[understood.intent], certainty: 'suggested', by, note: readFrom });
  if (understood.industry) {
    const remembered = context.industry === understood.industry;
    claims.push({
      id: 'understood:industry', label: 'Kind of business', value: understood.industry,
      display: industryStarters.find(row => row.id === understood.industry)?.label ?? understood.industry, certainty: 'suggested', by,
      note: remembered ? 'Remembered from earlier in the conversation.' : readFrom,
    });
  }
  if (understood.area) {
    const quote = exactQuote(message, understood.area);
    claims.push({
      id: 'understood:area', label: 'Place', value: understood.area, display: understood.area, certainty: 'suggested', by, evidence: quote ? [quote] : [],
      note: quote ? readFrom : 'Read from a form of the place name in the message.',
    });
  }
  if (understood.leadType) {
    claims.push({
      id: 'understood:lead-type', label: 'Businesses to find', value: understood.leadType, display: leadType(understood.leadType)?.label ?? understood.leadType,
      certainty: 'suggested', by, note: readFrom,
    });
  }
  for (const card of plan.cards) claims.push(...cardClaims(card, message, understood.industry));

  const routes: AiRouteUse[] = outcome.ai === 'used' ? [input.route ?? { task: STUDIO_AI_TASK, routeId: '', provider: '', model: '' }] : [];
  return buildIntelligenceResult({
    skill: { id: STUDIO_RESULT_SKILL, version: STUDIO_PLANNER },
    scope: { workspaceId: input.workspaceId ?? null, businessId: null, subject: 'studio-message' },
    inputSha256: await digestOf({ message, selection: [...context.selection], industry: context.industry ?? null }),
    routes,
    notes: outcome.aiNote ? [outcome.aiNote] : [],
    summary: plan.reply,
    claims,
    actions: plan.actions.map(actionDraft),
    createdAt: input.createdAt,
  });
}
