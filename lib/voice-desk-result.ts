/**
 * The voice desk in the shared result format (lib/intelligence-result.ts).
 *
 * Every value the call reader found is a claim that quotes the caller's words. It is observed when the reader took it
 * straight from a transcript staff typed; it is a suggestion when the reader had to assume something ("Next week
 * assumed."), had no words of its own for it, was unsure which item was meant, or read a transcript made by speech to
 * text. A staff review turns a value into a person's claim: confirmed, corrected, or added where the reader missed it.
 * The optional AI reading adds a suggestion wherever it read something else. What the call still needs is missing.
 *
 * The result is derived from the stored case each time the case is shown, so it always matches the case; it is never
 * stored on its own. Its one proposed action is the desk's own next step, and staff decide it.
 */
import { sha256Hex } from './engine-host-port';
import {
  buildIntelligenceResult, type AiRouteUse, type Certainty, type EvidenceRef, type IntelligenceActionDraft, type IntelligenceClaimDraft,
  type IntelligenceResult,
} from './intelligence-result';
import {
  compareVoiceReadings, VOICE_AI_TASK, VOICE_FIELD_LABELS, VOICE_INTENT_LABELS, VOICE_INTENTS, type VoiceAiReading, type VoiceComparison,
  type VoiceFieldKey, type VoiceIntent, type VoiceReading,
} from './voice-desk-extract';
import type { VoiceAiState, VoiceCaseView, VoiceReview, VoiceStatus } from './voice-desk';

export const VOICE_RESULT_SKILL = 'voice-desk.reading';
export const VOICE_SPEECH_TASK = 'transcription';

/** The reader's notes when it had to choose ("Next week assumed.", "Morning or evening was not said."). */
const ASSUMPTION = /\bassumed\b|\bwas not said\b/i;
/** What settles each gap the reader reports. */
const NEEDED: Partial<Record<string, string>> = {
  'no-phone': 'A phone number: the caller ID, if the call has one, or ask when calling back.',
  'no-date': 'The date, from the caller.',
  'no-time': 'The time, from the caller.',
  'no-party': 'The number of people, from the caller.',
  'no-items': 'What the caller wants, from the caller or the saved menu.',
};
/** Checks that leave the value itself in doubt. */
const DOUBTS = new Set(['item-unclear']);

export type VoiceResultInput = {
  reading: VoiceReading;
  transcript: string;
  /** Who wrote the transcript down: staff, or a speech-to-text route. */
  heardBy: 'staff' | AiRouteUse;
  ai?: { state: VoiceAiState; reading?: VoiceAiReading; comparison?: VoiceComparison[]; note?: string; route?: AiRouteUse };
  reviews?: Partial<Record<VoiceFieldKey, VoiceReview>>;
  caseId?: string;
  status?: VoiceStatus;
  workspaceId?: string | null;
  createdAt: string;
};

const valueOf = (key: VoiceFieldKey, value: string): string | number => (key === 'partySize' && /^\d{1,3}$/.test(value) ? Number(value) : value);
const displayOf = (key: VoiceFieldKey, value: string) => (key === 'intent' && VOICE_INTENTS.includes(value as VoiceIntent) ? VOICE_INTENT_LABELS[value as VoiceIntent] : value);
const unitOf = (key: VoiceFieldKey) => (key === 'partySize' ? 'people' : undefined);
const joined = (...notes: Array<string | undefined>) => notes.filter(Boolean).join(' ') || undefined;

/** The reading of one call, with any reviews and AI reading, in the shared format. */
export async function voiceReadingResult(input: VoiceResultInput): Promise<IntelligenceResult> {
  const { reading, transcript } = input;
  const heardByMachine = input.heardBy !== 'staff';
  const checks = reading.checks;
  // One claim per field key, in the reader's order; a review replaces the claim it rules on.
  const claims = new Map<string, IntelligenceClaimDraft>();

  // The reader lists what the caller wants as a field too; that field, with its cue words, replaces this one.
  claims.set('intent', {
    id: 'field:intent', label: VOICE_FIELD_LABELS.intent, value: reading.intent, display: VOICE_INTENT_LABELS[reading.intent],
    certainty: 'suggested', by: 'rules', note: 'Read from the call as a whole.',
  });
  for (const field of reading.fields) {
    const quoted = Boolean(field.evidence) && transcript.slice(field.start, field.end) === field.evidence;
    const evidence: EvidenceRef[] = quoted ? [{ kind: 'quote', source: 'transcript', text: field.evidence, start: field.start, end: field.end }] : [];
    const doubts = checks.filter(check => check.field === field.key && DOUBTS.has(check.code)).map(check => check.message);
    const conflicts = checks.filter(check => check.field === field.key && !DOUBTS.has(check.code) && !NEEDED[check.code] && check.message !== field.note)
      .map(check => check.message);
    const assumed = Boolean(field.note && ASSUMPTION.test(field.note));
    const certainty: Certainty = quoted && !assumed && !heardByMachine && !doubts.length ? 'observed' : 'suggested';
    claims.set(field.key, {
      id: `field:${field.key}`, label: VOICE_FIELD_LABELS[field.key], value: valueOf(field.key, field.value), display: field.display, unit: unitOf(field.key),
      certainty, by: 'rules', evidence,
      note: joined(field.note, ...doubts, ...conflicts, quoted ? undefined : 'Inferred from the rest of the call.',
        heardByMachine && quoted ? 'Heard by speech to text: check the recording.' : undefined),
    });
  }
  for (const check of checks) {
    const needed = NEEDED[check.code];
    if (!check.field || !needed || claims.has(check.field)) continue;
    claims.set(check.field, {
      id: `field:${check.field}`, label: VOICE_FIELD_LABELS[check.field], value: null, certainty: 'missing', by: 'rules', note: check.message, needed,
    });
  }

  for (const [key, review] of Object.entries(input.reviews ?? {}) as Array<[VoiceFieldKey, VoiceReview | undefined]>) {
    if (!review || !(key in VOICE_FIELD_LABELS)) continue;
    const before = claims.get(key);
    const ruled = { id: `field:${key}`, label: VOICE_FIELD_LABELS[key], by: 'person' as const, confirmation: { by: review.reviewedBy, at: review.createdAt } };
    const corrected = review.corrected.trim();
    if (review.verdict === 'correct' && before && before.value !== null) {
      claims.set(key, { ...ruled, value: before.value, display: before.display, unit: before.unit, certainty: 'confirmed', evidence: before.evidence, note: 'Confirmed in review.' });
    } else if (review.verdict !== 'correct' && corrected) {
      claims.set(key, {
        ...ruled, value: valueOf(key, corrected), display: displayOf(key, corrected), unit: unitOf(key), certainty: 'confirmed',
        note: review.verdict === 'missed' ? 'The reader missed it; added in review.' : `Corrected in review; the reader had “${displayOf(key, review.extracted)}”.`,
      });
    } else {
      claims.set(key, {
        ...ruled, value: null, certainty: 'missing',
        note: review.verdict === 'correct' ? 'Confirmed in review: the caller did not say it.' : review.verdict === 'wrong' ? 'Marked wrong in review.' : 'Marked missed in review.',
        needed: before?.needed ?? `The ${VOICE_FIELD_LABELS[key].toLowerCase()}, from the caller.`,
      });
    }
  }

  const routes: AiRouteUse[] = input.heardBy === 'staff' ? [] : [input.heardBy];
  const notes: string[] = [];
  const ai = input.ai;
  if (ai?.note) notes.push(ai.note);
  if (ai?.state === 'used' && ai.reading) {
    routes.push(ai.route ?? { task: VOICE_AI_TASK, routeId: '', provider: '', model: '' });
    for (const row of ai.comparison ?? compareVoiceReadings(reading, ai.reading)) {
      // A person's ruling stands; agreement adds nothing but a note.
      if (row.ai === null || input.reviews?.[row.key]) continue;
      if (row.agree) {
        const current = claims.get(row.key);
        if (current) current.note = joined(current.note, 'The AI reading agrees.');
        continue;
      }
      const quote = row.key === 'intent' ? undefined : ai.reading.fields.find(field => field.key === row.key)?.quote;
      const at = quote ? transcript.indexOf(quote) : -1;
      claims.set(`ai:${row.key}`, {
        id: `ai:${row.key}`, label: VOICE_FIELD_LABELS[row.key], value: valueOf(row.key, row.ai), display: displayOf(row.key, row.ai), unit: unitOf(row.key),
        certainty: 'suggested', by: 'ai',
        evidence: quote ? [at >= 0 ? { kind: 'quote', source: 'transcript', text: quote, start: at, end: at + quote.length } : { kind: 'quote', source: 'transcript', text: quote }] : [],
        note: row.rules === null ? 'The AI reading found this; the built-in reader did not.' : `The AI reading differs from the built-in reader (“${displayOf(row.key, row.rules)}”).`,
      });
    }
  }

  const actions: IntelligenceActionDraft[] = input.caseId && input.status === 'new' ? [{
    id: 'call-back', label: 'Call the caller back, then mark the call called back', command: 'voice-desk.set-status',
    input: { caseId: input.caseId, status: 'called-back' }, risk: 'writes-data', decidedBy: 'person',
  }] : [];

  return buildIntelligenceResult({
    skill: { id: VOICE_RESULT_SKILL, version: reading.extractor },
    scope: { workspaceId: input.workspaceId ?? null, businessId: null, subject: input.caseId ? `voice-case:${input.caseId}` : 'voice-call' },
    inputSha256: await sha256Hex(transcript),
    routes, notes, summary: reading.summary,
    claims: [...claims.values()], actions, createdAt: input.createdAt,
  });
}

/** A stored case in the shared format, as of its latest change or review. */
export function voiceCaseResult(view: VoiceCaseView, workspaceId: string | null): Promise<IntelligenceResult> {
  const reviewed = Object.values(view.reviews).map(review => review?.createdAt ?? '');
  const latest = [view.updatedAt, ...reviewed].filter(Boolean).sort().at(-1) ?? view.createdAt;
  return voiceReadingResult({
    reading: view.reading, transcript: view.transcript,
    heardBy: view.source === 'typed' ? 'staff' : { task: VOICE_SPEECH_TASK, routeId: view.stt?.routeId ?? '', provider: view.stt?.provider ?? '', model: view.stt?.model ?? '' },
    ai: { ...view.ai, route: view.ai.route ? { task: VOICE_AI_TASK, ...view.ai.route } : undefined },
    reviews: view.reviews, caseId: view.id, status: view.status, workspaceId, createdAt: latest,
  });
}
