/**
 * Voice desk store (shadow mode). Business profiles, call cases and staff reviews for one workspace.
 *
 * A case is a transcript, the reading of it (lib/voice-desk-extract.ts) and, when asked for, a second reading by
 * the workspace's AI router. Recordings are never stored: a case keeps only the audio's SHA-256, size and type.
 * Nothing here answers a caller, sends a message or books anything; staff call back and record what happened.
 * Reviews are append-only, and the latest review of each field counts towards the accuracy gate.
 */
import {
  readVoiceTranscript, parseHourRange, VOICE_CRITICAL_FIELDS, VOICE_DAYS, VOICE_FIELDS, VOICE_FIELD_LABELS,
  VOICE_TRANSCRIPT_MAX, VOICE_VERTICALS, foldSameLength,
  type VoiceAiReading, type VoiceComparison, type VoiceDay, type VoiceFieldKey, type VoiceProfile, type VoiceReading, type VoiceVertical,
} from './voice-desk-extract';
import type { IntelligenceResult } from './intelligence-result';
import { voiceCaseResult } from './voice-desk-result';

type Statement = { bind(...values: unknown[]): BoundStatement };
type BoundStatement = {
  all(): Promise<{ results: Record<string, unknown>[] }> | { results: Record<string, unknown>[] };
  first(): Promise<Record<string, unknown> | null> | Record<string, unknown> | null;
  run(): Promise<{ meta?: { changes?: number } }> | { meta?: { changes?: number } };
};
export type VoiceDeskDb = { prepare(sql: string): Statement; batch(statements: BoundStatement[]): Promise<unknown[]> };
export type VoiceDeskContext = { db: VoiceDeskDb; workspaceId: string; actor: string; now?: () => Date };

export class VoiceDeskError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 400, code = '') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Largest recording accepted (the upload limit is 8 MiB including the form around it). */
export const VOICE_AUDIO_MAX = 7 * 1024 * 1024;
export const VOICE_PROFILES_MAX = 20;
export const VOICE_CASES_SHOWN = 50;
/** Before any automatic step: 95% of key fields right (the VoiceOps critical-field pilot gate), judged only once at
 * least 50 calls are reviewed (a minimum chosen here, not taken from VoiceOps). */
export const VOICE_GATE = { threshold: 0.95, minCases: 50 } as const;
export const VOICE_SOURCES = ['recording', 'upload', 'typed'] as const;
export type VoiceSource = typeof VOICE_SOURCES[number];
export const VOICE_STATUSES = ['new', 'called-back', 'closed'] as const;
export type VoiceStatus = typeof VOICE_STATUSES[number];
export type VoiceAiState = 'not-requested' | 'used' | 'unavailable' | 'failed';

const PROFILE_ID = /^vdp_[A-Za-z0-9-]{8,64}$/;
const CASE_ID = /^vdc_[A-Za-z0-9-]{8,64}$/;
const clock = (ctx: VoiceDeskContext) => (ctx.now ? ctx.now() : new Date());
const newId = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;
async function all(statement: BoundStatement) { return (await statement.all()).results; }
async function first(statement: BoundStatement) { return (await statement.first()) ?? null; }
const text = (value: unknown) => (typeof value === 'string' ? value : '');
const parse = <T>(value: unknown, fallback: T): T => { try { return JSON.parse(String(value)) as T; } catch { return fallback; } };

export async function sha256Hex(value: string | Uint8Array): Promise<string> {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.slice().buffer as ArrayBuffer));
  return [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

/* ----------------------------------------------------------------- audio */

const AUDIO_KINDS = [
  { kind: 'webm', mime: 'audio/webm', extension: 'webm', test: (b: Uint8Array) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 },
  { kind: 'ogg', mime: 'audio/ogg', extension: 'ogg', test: (b: Uint8Array) => ascii(b, 0, 4) === 'OggS' },
  { kind: 'wav', mime: 'audio/wav', extension: 'wav', test: (b: Uint8Array) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WAVE' },
  { kind: 'flac', mime: 'audio/flac', extension: 'flac', test: (b: Uint8Array) => ascii(b, 0, 4) === 'fLaC' },
  { kind: 'mp4', mime: 'audio/mp4', extension: 'm4a', test: (b: Uint8Array) => ascii(b, 4, 8) === 'ftyp' },
  { kind: 'mp3', mime: 'audio/mpeg', extension: 'mp3', test: (b: Uint8Array) => ascii(b, 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2) },
  { kind: 'aac', mime: 'audio/aac', extension: 'aac', test: (b: Uint8Array) => b[0] === 0xff && (b[1] & 0xf6) === 0xf0 },
] as const;
function ascii(bytes: Uint8Array, from: number, to: number) { return String.fromCharCode(...bytes.subarray(from, to)); }

/** The recording's real format, from its first bytes. Refuses anything that is not a known audio container. */
export function checkVoiceAudio(bytes: Uint8Array): { mimeType: string; extension: string } {
  if (!bytes.length) throw new VoiceDeskError('The recording is empty.');
  if (bytes.length > VOICE_AUDIO_MAX) throw new VoiceDeskError(`Keep a recording under ${VOICE_AUDIO_MAX / 1024 / 1024} MB.`, 413);
  const found = AUDIO_KINDS.find(item => item.test(bytes));
  if (!found) throw new VoiceDeskError('That file is not a supported recording. Use WebM, Ogg, WAV, MP3, M4A, FLAC or AAC.', 415);
  return { mimeType: found.mime, extension: found.extension };
}

/* -------------------------------------------------------------- profiles */

export type VoiceProfileView = VoiceProfile & { id: string; updatedBy: string; createdAt: string; updatedAt: string };

function profileFromRow(row: Record<string, unknown>): VoiceProfileView {
  return {
    id: text(row.id), name: text(row.name), vertical: text(row.vertical) as VoiceVertical, timezone: text(row.timezone) || 'Europe/Vilnius',
    hours: parse<VoiceProfile['hours']>(row.hours_json, {}), maxParty: Number(row.max_party) || 0,
    vocabulary: parse<string[]>(row.vocabulary_json, []), updatedBy: text(row.updated_by), createdAt: text(row.created_at), updatedAt: text(row.updated_at),
  };
}

/** Validates a profile from the form. Opening hours are "11:00-22:00" per day (several ranges with commas); empty means closed. */
export function normalizeVoiceProfile(raw: unknown): VoiceProfile & { id: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new VoiceDeskError('Send the business profile as an object.');
  const input = raw as Record<string, unknown>;
  const id = text(input.id).trim();
  if (id && !PROFILE_ID.test(id)) throw new VoiceDeskError('Unknown business profile.', 404);
  const name = text(input.name).replace(/\s+/g, ' ').trim();
  if (!name || name.length > 120) throw new VoiceDeskError('Give the business a name of up to 120 characters.');
  const vertical = text(input.vertical) as VoiceVertical;
  if (!VOICE_VERTICALS.includes(vertical)) throw new VoiceDeskError('Choose the kind of business.');
  const timezone = text(input.timezone).trim() || 'Europe/Vilnius';
  try { new Intl.DateTimeFormat('en', { timeZone: timezone }); } catch { throw new VoiceDeskError('Choose a valid time zone, such as Europe/Vilnius.'); }
  const hours: Partial<Record<VoiceDay, string[]>> = {};
  const rawHours = input.hours && typeof input.hours === 'object' && !Array.isArray(input.hours) ? input.hours as Record<string, unknown> : {};
  for (const day of VOICE_DAYS) {
    const value = rawHours[day];
    if (value === undefined || value === null) continue;
    const parts = (Array.isArray(value) ? value.map(text) : text(value).split(',')).map(part => part.trim()).filter(Boolean);
    if (parts.length === 1 && /^(closed|uzdaryta|nedirba\w*|-)$/i.test(foldSameLength(parts[0]))) { hours[day] = []; continue; }
    if (parts.length > 3) throw new VoiceDeskError(`Use at most three opening ranges for ${day}.`);
    hours[day] = parts.map(part => {
      const range = parseHourRange(part);
      if (!range) throw new VoiceDeskError(`Write opening hours like 11:00-22:00 (${day}: "${part.slice(0, 40)}").`);
      const toClock = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
      return `${toClock(range[0])}-${toClock(range[1] % 1440)}`;
    });
  }
  const maxParty = input.maxParty === undefined || input.maxParty === '' ? 0 : Number(input.maxParty);
  if (!Number.isInteger(maxParty) || maxParty < 0 || maxParty > 500) throw new VoiceDeskError('The largest party must be a whole number from 0 to 500.');
  const rawWords = Array.isArray(input.vocabulary) ? input.vocabulary.map(text) : text(input.vocabulary).split('\n');
  const vocabulary: string[] = [];
  const seen = new Set<string>();
  for (const word of rawWords.map(item => item.replace(/\s+/g, ' ').trim()).filter(Boolean)) {
    if (word.length > 80) throw new VoiceDeskError(`Keep each menu item or service under 80 characters ("${word.slice(0, 30)}…").`);
    const key = foldSameLength(word);
    if (seen.has(key)) continue;
    seen.add(key);
    vocabulary.push(word);
  }
  if (vocabulary.length > 200) throw new VoiceDeskError('Save at most 200 menu items or services.');
  return { id, name, vertical, timezone, hours, maxParty, vocabulary };
}

export async function voiceProfiles(ctx: VoiceDeskContext): Promise<VoiceProfileView[]> {
  const rows = await all(ctx.db.prepare('SELECT * FROM voice_desk_profiles WHERE workspace_id = ?1 ORDER BY updated_at DESC, id ASC LIMIT ?2').bind(ctx.workspaceId, VOICE_PROFILES_MAX));
  return rows.map(profileFromRow);
}

export async function voiceProfile(ctx: VoiceDeskContext, id: unknown): Promise<VoiceProfileView> {
  const value = text(id);
  const row = PROFILE_ID.test(value) ? await first(ctx.db.prepare('SELECT * FROM voice_desk_profiles WHERE workspace_id = ?1 AND id = ?2').bind(ctx.workspaceId, value)) : null;
  if (!row) throw new VoiceDeskError('Choose a business profile first.', 404);
  return profileFromRow(row);
}

export async function saveVoiceProfile(ctx: VoiceDeskContext, raw: unknown): Promise<VoiceProfileView> {
  const profile = normalizeVoiceProfile(raw);
  const stamp = clock(ctx).toISOString();
  if (profile.id) {
    await voiceProfile(ctx, profile.id);
    await ctx.db.prepare('UPDATE voice_desk_profiles SET name = ?3, vertical = ?4, timezone = ?5, hours_json = ?6, max_party = ?7, vocabulary_json = ?8, updated_by = ?9, updated_at = ?10 WHERE workspace_id = ?1 AND id = ?2')
      .bind(ctx.workspaceId, profile.id, profile.name, profile.vertical, profile.timezone, JSON.stringify(profile.hours), profile.maxParty, JSON.stringify(profile.vocabulary), ctx.actor, stamp).run();
    return voiceProfile(ctx, profile.id);
  }
  const count = await first(ctx.db.prepare('SELECT COUNT(*) AS n FROM voice_desk_profiles WHERE workspace_id = ?1').bind(ctx.workspaceId));
  if (Number(count?.n ?? 0) >= VOICE_PROFILES_MAX) throw new VoiceDeskError(`A workspace keeps at most ${VOICE_PROFILES_MAX} business profiles.`, 409);
  const id = newId('vdp');
  await ctx.db.prepare('INSERT INTO voice_desk_profiles (id, workspace_id, name, vertical, timezone, hours_json, max_party, vocabulary_json, updated_by, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)')
    .bind(id, ctx.workspaceId, profile.name, profile.vertical, profile.timezone, JSON.stringify(profile.hours), profile.maxParty, JSON.stringify(profile.vocabulary), ctx.actor, stamp).run();
  return voiceProfile(ctx, id);
}

/* ----------------------------------------------------------------- cases */

export type VoiceReview = { verdict: 'correct' | 'wrong' | 'missed'; corrected: string; extracted: string; reviewedBy: string; createdAt: string };
export type VoiceCaseView = {
  id: string; profileId: string; profileName: string; source: VoiceSource; language: string; transcript: string; transcriptSha256: string;
  audio: { sha256: string; bytes: number; type: string } | null;
  stt: { routeId: string; provider: string; model: string } | null;
  reading: VoiceReading;
  ai: { state: VoiceAiState; reading?: VoiceAiReading; comparison?: VoiceComparison[]; note?: string; route?: VoiceAiRoute };
  status: VoiceStatus; statusNote: string; calledBackAt: string | null; createdBy: string; createdAt: string; updatedAt: string;
  reviews: Partial<Record<VoiceFieldKey, VoiceReview>>;
  /** The reading, reviews and AI reading in the shared result format (lib/voice-desk-result.ts); null if it could not be built. */
  result?: IntelligenceResult | null;
};
/** The AI route that read a call a second time, as the AI router recorded it. */
export type VoiceAiRoute = { routeId: string; provider: string; model: string };

function caseFromRow(row: Record<string, unknown>, reviews: Record<string, unknown>[]): VoiceCaseView {
  const latest: Partial<Record<VoiceFieldKey, VoiceReview>> = {};
  for (const review of reviews) {
    latest[text(review.field) as VoiceFieldKey] = {
      verdict: text(review.verdict) as VoiceReview['verdict'], corrected: text(review.corrected), extracted: text(review.extracted),
      reviewedBy: text(review.reviewed_by), createdAt: text(review.created_at),
    };
  }
  const audioBytes = Number(row.audio_bytes) || 0;
  return {
    id: text(row.id), profileId: text(row.profile_id), profileName: text(row.profile_name), source: text(row.source) as VoiceSource,
    language: text(row.language), transcript: text(row.transcript), transcriptSha256: text(row.transcript_sha256),
    audio: audioBytes ? { sha256: text(row.audio_sha256), bytes: audioBytes, type: text(row.audio_type) } : null,
    stt: text(row.stt_provider) ? { routeId: text(row.stt_route_id), provider: text(row.stt_provider), model: text(row.stt_model) } : null,
    reading: parse<VoiceReading>(row.reading_json, { extractor: 'growthfinal-voice-extractor/1', language: 'unknown', intent: 'other', fields: [], checks: [], summary: '' }),
    ai: { state: text(row.ai_state) as VoiceAiState, ...parse<Record<string, unknown>>(row.ai_json || '{}', {}) },
    status: text(row.status) as VoiceStatus, statusNote: text(row.status_note), calledBackAt: row.called_back_at ? text(row.called_back_at) : null,
    createdBy: text(row.created_by), createdAt: text(row.created_at), updatedAt: text(row.updated_at), reviews: latest,
  };
}

const CASE_SELECT = 'SELECT c.*, p.name AS profile_name FROM voice_desk_cases c LEFT JOIN voice_desk_profiles p ON p.id = c.profile_id AND p.workspace_id = c.workspace_id';

/** The case as stored, without the shared-format result. */
async function storedCase(ctx: VoiceDeskContext, id: unknown): Promise<VoiceCaseView> {
  const value = text(id);
  const row = CASE_ID.test(value) ? await first(ctx.db.prepare(`${CASE_SELECT} WHERE c.workspace_id = ?1 AND c.id = ?2`).bind(ctx.workspaceId, value)) : null;
  if (!row) throw new VoiceDeskError('That call is not in this workspace.', 404);
  const reviews = await all(ctx.db.prepare('SELECT * FROM voice_desk_reviews WHERE workspace_id = ?1 AND case_id = ?2 ORDER BY created_at ASC, rowid ASC').bind(ctx.workspaceId, value));
  return caseFromRow(row, reviews);
}

/** Adds the shared-format result. A result that cannot be built is left out (null); the case itself is always shown. */
async function withResult(ctx: VoiceDeskContext, view: VoiceCaseView): Promise<VoiceCaseView> {
  try {
    return { ...view, result: await voiceCaseResult(view, ctx.workspaceId) };
  } catch {
    return { ...view, result: null };
  }
}

export async function voiceCase(ctx: VoiceDeskContext, id: unknown): Promise<VoiceCaseView> {
  return withResult(ctx, await storedCase(ctx, id));
}

export async function listVoiceCases(ctx: VoiceDeskContext, limit = VOICE_CASES_SHOWN): Promise<VoiceCaseView[]> {
  const rows = await all(ctx.db.prepare(`${CASE_SELECT} WHERE c.workspace_id = ?1 ORDER BY c.created_at DESC, c.rowid DESC LIMIT ?2`).bind(ctx.workspaceId, Math.max(1, Math.min(VOICE_CASES_SHOWN, limit))));
  if (!rows.length) return [];
  const reviews = await all(ctx.db.prepare('SELECT * FROM voice_desk_reviews WHERE workspace_id = ?1 AND case_id IN (SELECT value FROM json_each(?2)) ORDER BY created_at ASC, rowid ASC')
    .bind(ctx.workspaceId, JSON.stringify(rows.map(row => text(row.id)))));
  return Promise.all(rows.map(row => withResult(ctx, caseFromRow(row, reviews.filter(review => review.case_id === row.id)))));
}

/** Cleans a transcript as received: control characters removed, length checked. */
export function cleanTranscript(value: unknown): string {
  const cleaned = text(value).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim();
  if (!cleaned) throw new VoiceDeskError('The transcript is empty: nothing was heard or written.');
  if (cleaned.length > VOICE_TRANSCRIPT_MAX) throw new VoiceDeskError(`Keep a transcript under ${VOICE_TRANSCRIPT_MAX} characters.`);
  return cleaned;
}

export type NewVoiceCase = {
  profileId: unknown;
  source: VoiceSource;
  transcript: unknown;
  /** When the call arrived; dates such as "rytoj" count from it. Defaults to now. */
  at?: Date;
  audio?: { sha256: string; bytes: number; type: string };
  stt?: { routeId: string; provider: string; model: string };
  ai?: { state: VoiceAiState; reading?: VoiceAiReading; comparison?: VoiceComparison[]; note?: string; route?: VoiceAiRoute };
};

/** Stores one call as a case. The reading is made here, from the transcript, the profile and the time now. */
export async function createVoiceCase(ctx: VoiceDeskContext, input: NewVoiceCase): Promise<VoiceCaseView> {
  if (!VOICE_SOURCES.includes(input.source)) throw new VoiceDeskError('Unknown call source.');
  const profile = await voiceProfile(ctx, input.profileId);
  const transcript = cleanTranscript(input.transcript);
  const at = input.at ?? clock(ctx);
  const reading = readVoiceTranscript(transcript, profile, at);
  const id = newId('vdc');
  const stamp = at.toISOString();
  const { state = 'not-requested', ...aiRest } = input.ai ?? {};
  await ctx.db.prepare(`INSERT INTO voice_desk_cases (id, workspace_id, profile_id, source, language, transcript, transcript_sha256, audio_sha256, audio_bytes, audio_type,
      stt_route_id, stt_provider, stt_model, reading_json, ai_state, ai_json, status, status_note, called_back_at, created_by, created_at, updated_at)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, 'new', '', NULL, ?17, ?18, ?18)`)
    .bind(id, ctx.workspaceId, profile.id, input.source, reading.language, transcript, await sha256Hex(transcript), input.audio?.sha256 ?? '', input.audio?.bytes ?? 0, input.audio?.type ?? '',
      input.stt?.routeId ?? '', input.stt?.provider ?? '', input.stt?.model ?? '', JSON.stringify(reading), state, Object.keys(aiRest).length ? JSON.stringify(aiRest) : '', ctx.actor, stamp).run();
  return voiceCase(ctx, id);
}

/** Staff mark each field right or wrong (with the right value), or add one the reading missed. Appended, never edited. */
export async function reviewVoiceCase(ctx: VoiceDeskContext, caseId: unknown, raw: unknown): Promise<VoiceCaseView> {
  const current = await storedCase(ctx, caseId);
  if (!Array.isArray(raw) || !raw.length) throw new VoiceDeskError('Mark at least one field.');
  if (raw.length > VOICE_FIELDS.length) throw new VoiceDeskError('Mark each field at most once.');
  const stamp = clock(ctx).toISOString();
  const seen = new Set<string>();
  const rows = raw.map(item => {
    const entry = item && typeof item === 'object' ? item as Record<string, unknown> : {};
    const key = text(entry.field) as VoiceFieldKey;
    const verdict = text(entry.verdict) as VoiceReview['verdict'];
    const corrected = text(entry.corrected).replace(/\s+/g, ' ').trim();
    if (!VOICE_FIELDS.includes(key)) throw new VoiceDeskError('Unknown field.');
    if (seen.has(key)) throw new VoiceDeskError('Mark each field at most once.');
    seen.add(key);
    if (!['correct', 'wrong', 'missed'].includes(verdict)) throw new VoiceDeskError('Mark a field right, wrong or missed.');
    if (corrected.length > 200) throw new VoiceDeskError('Keep a correction under 200 characters.');
    const read = current.reading.fields.find(item => item.key === key);
    const label = VOICE_FIELD_LABELS[key];
    if (verdict !== 'missed' && !read) throw new VoiceDeskError(`Nothing was read for ${label}. Mark it as missed and write what the caller said.`);
    if (verdict === 'missed' && read) throw new VoiceDeskError(`${label} was read. Mark it right or wrong.`);
    if (verdict === 'missed' && !corrected) throw new VoiceDeskError(`Write what the caller said for ${label}.`);
    return ctx.db.prepare('INSERT INTO voice_desk_reviews (id, workspace_id, case_id, field, extracted, verdict, corrected, critical, reviewed_by, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)')
      .bind(newId('vdr'), ctx.workspaceId, current.id, key, read?.value ?? '', verdict, verdict === 'correct' ? '' : corrected, VOICE_CRITICAL_FIELDS.includes(key) ? 1 : 0, ctx.actor, stamp);
  });
  await ctx.db.batch(rows);
  return voiceCase(ctx, current.id);
}

export async function setVoiceCaseStatus(ctx: VoiceDeskContext, caseId: unknown, status: unknown, note: unknown): Promise<VoiceCaseView> {
  const current = await storedCase(ctx, caseId);
  const next = text(status) as VoiceStatus;
  if (!VOICE_STATUSES.includes(next)) throw new VoiceDeskError('Choose new, called back or closed.');
  const statusNote = text(note).replace(/\s+/g, ' ').trim();
  if (statusNote.length > 500) throw new VoiceDeskError('Keep the note under 500 characters.');
  const stamp = clock(ctx).toISOString();
  await ctx.db.prepare('UPDATE voice_desk_cases SET status = ?3, status_note = ?4, called_back_at = CASE WHEN ?3 = \'called-back\' THEN ?5 ELSE called_back_at END, updated_at = ?5 WHERE workspace_id = ?1 AND id = ?2')
    .bind(ctx.workspaceId, current.id, next, statusNote, stamp).run();
  return voiceCase(ctx, current.id);
}

/** Erases a call: its transcript, reading and reviews. */
export async function deleteVoiceCase(ctx: VoiceDeskContext, caseId: unknown): Promise<{ deleted: string }> {
  const current = await storedCase(ctx, caseId);
  await ctx.db.batch([
    ctx.db.prepare('DELETE FROM voice_desk_reviews WHERE workspace_id = ?1 AND case_id = ?2').bind(ctx.workspaceId, current.id),
    ctx.db.prepare('DELETE FROM voice_desk_cases WHERE workspace_id = ?1 AND id = ?2').bind(ctx.workspaceId, current.id),
  ]);
  return { deleted: current.id };
}

/* -------------------------------------------------------------- accuracy */

export type VoiceAccuracy = {
  reviewedCases: number;
  criticalReviewed: number;
  criticalCorrect: number;
  accuracy: number | null;
  byField: Partial<Record<VoiceFieldKey, { correct: number; wrong: number; missed: number }>>;
  gate: { threshold: number; minCases: number; state: 'collecting' | 'below' | 'met' };
};

/** Accuracy over the latest review of each field of each call still kept. Reviews saved in the same instant count
 * in the order they were saved (rowid). */
export async function voiceAccuracy(ctx: VoiceDeskContext): Promise<VoiceAccuracy> {
  const rows = await all(ctx.db.prepare('SELECT case_id, field, verdict, critical FROM voice_desk_reviews WHERE workspace_id = ?1 ORDER BY created_at ASC, rowid ASC').bind(ctx.workspaceId));
  const latest = new Map<string, Record<string, unknown>>();
  for (const row of rows) latest.set(`${text(row.case_id)}\u0000${text(row.field)}`, row);
  const byField: VoiceAccuracy['byField'] = {};
  const cases = new Set<string>();
  let criticalReviewed = 0, criticalCorrect = 0;
  for (const row of latest.values()) {
    const key = text(row.field) as VoiceFieldKey;
    const verdict = text(row.verdict) as VoiceReview['verdict'];
    cases.add(text(row.case_id));
    const counts = byField[key] ?? { correct: 0, wrong: 0, missed: 0 };
    counts[verdict] += 1;
    byField[key] = counts;
    if (Number(row.critical) === 1) { criticalReviewed += 1; if (verdict === 'correct') criticalCorrect += 1; }
  }
  const accuracy = criticalReviewed ? criticalCorrect / criticalReviewed : null;
  const state = cases.size < VOICE_GATE.minCases ? 'collecting' : (accuracy ?? 0) >= VOICE_GATE.threshold ? 'met' : 'below';
  return { reviewedCases: cases.size, criticalReviewed, criticalCorrect, accuracy, byField, gate: { ...VOICE_GATE, state } };
}

export type VoiceTranscriptionRoute = { routeId: string; providerId: string; providerLabel: string; model: string } | null;

export async function voiceDeskOverview(ctx: VoiceDeskContext, transcription: VoiceTranscriptionRoute) {
  const [profiles, cases, accuracy] = await Promise.all([voiceProfiles(ctx), listVoiceCases(ctx), voiceAccuracy(ctx)]);
  const open = await first(ctx.db.prepare("SELECT COUNT(*) AS n FROM voice_desk_cases WHERE workspace_id = ?1 AND status = 'new'").bind(ctx.workspaceId));
  return {
    mode: 'shadow' as const,
    profiles, cases, accuracy, transcription,
    openCases: Number(open?.n ?? 0),
    limits: { audioBytes: VOICE_AUDIO_MAX, transcriptChars: VOICE_TRANSCRIPT_MAX, profiles: VOICE_PROFILES_MAX },
  };
}
