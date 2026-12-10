/**
 * Optional AI interpretation for the studio. When the owner turns it on, a free-form request goes through the
 * workspace's AI router (task class "classification") and comes back as a small JSON hint. The hint is checked
 * against the catalog; the built-in planner still decides every suggestion and action.
 */
import { industryStarters, solutions } from './solution-catalog';
import { leadTypes } from './lead-finder-types';
import { planStudioMessage, type StudioAiHint, type StudioContext, type StudioIntent, type StudioPlan } from './studio-intelligence';

export const STUDIO_AI_TASK = 'classification' as const;
const INTENTS: StudioIntent[] = ['plan', 'find-leads', 'explain', 'price', 'add', 'remove', 'help'];

export function studioAiPrompt(message: string) {
  const system = [
    'You map one request from a business owner to a fixed catalog. Return JSON only, with exactly these keys:',
    '{"intent": one of ' + JSON.stringify(INTENTS) + ', "modules": [module ids], "industry": industry id or null, "leadType": lead type id or null, "area": town name or null}.',
    'Use only ids from the lists below. Leave out anything you are unsure of. Do not add text outside the JSON.',
    'Modules: ' + solutions.map(solution => `${solution.id} (${solution.title})`).join('; '),
    'Industries: ' + industryStarters.map(row => `${row.id} (${row.label})`).join('; '),
    'Lead types: ' + leadTypes.map(type => `${type.id} (${type.label})`).join('; '),
  ].join('\n');
  return { system, prompt: 'Request:\n' + message.slice(0, 2000) };
}

/** Strict parse: unknown keys are ignored, ids the catalog does not know are dropped later by the planner. */
export function parseStudioAiHint(text: string): StudioAiHint {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  let value: unknown;
  try { value = JSON.parse(trimmed); } catch { throw new Error('The AI route did not return JSON.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('The AI route returned something other than one JSON object.');
  const row = value as Record<string, unknown>;
  const text80 = (item: unknown) => typeof item === 'string' && item.trim() ? item.trim().slice(0, 80) : null;
  return {
    intent: INTENTS.includes(row.intent as StudioIntent) ? row.intent as StudioIntent : null,
    modules: Array.isArray(row.modules) ? row.modules.filter((item): item is string => typeof item === 'string').slice(0, 12) : [],
    industry: text80(row.industry),
    leadType: text80(row.leadType),
    area: text80(row.area),
  };
}

export type StudioAiRunner = (input: { system: string; prompt: string }) => Promise<string>;
export type StudioAiOutcome = { plan: StudioPlan; ai: 'not-requested' | 'used' | 'unavailable' | 'failed'; aiNote: string };

/**
 * The planner first; the AI only when it was asked for and the planner understood nothing on its own.
 * Any AI failure falls back to the planner's answer and says so.
 */
export async function studioAnswer(message: string, context: StudioContext, useAi: boolean, runAi: StudioAiRunner): Promise<StudioAiOutcome> {
  const plan = planStudioMessage(message, context);
  if (!useAi) return { plan, ai: 'not-requested', aiNote: '' };
  if (plan.understood.intent !== 'help') return { plan, ai: 'not-requested', aiNote: 'The built-in planner understood this request, so the AI route was not called.' };
  try {
    const hint = parseStudioAiHint(await runAi(studioAiPrompt(message)));
    const assisted = planStudioMessage(message, context, hint);
    return { plan: assisted, ai: 'used', aiNote: 'Interpreted with your AI router; every suggestion was checked against the catalog.' };
  } catch (error) {
    const missing = error instanceof Error && error.name === 'AiRouteRequiredError';
    return {
      plan,
      ai: missing ? 'unavailable' : 'failed',
      aiNote: missing ? 'No AI route is connected for classification, so the built-in planner answered. Connect one in AI Router.' : 'The AI route did not answer usefully, so the built-in planner answered.',
    };
  }
}
