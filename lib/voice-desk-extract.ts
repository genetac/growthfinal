/**
 * Voice desk reading (shadow mode). Reads one call transcript, in Lithuanian or English, and lists what the
 * caller asked for: the kind of request, name, phone, date, time, party size, menu items or service, and notes.
 * Every value keeps the words it came from, so staff can see why it was read that way.
 *
 * Pure and deterministic: no network, no storage, and the same transcript, profile and call time always give the
 * same reading. It decides nothing. Staff call the person back and confirm; their review measures the accuracy.
 */

export const VOICE_EXTRACTOR = 'growthfinal-voice-extractor/1';
export const VOICE_TRANSCRIPT_MAX = 6000;

export const VOICE_VERTICALS = ['restaurant', 'beauty', 'trades', 'automotive', 'professional', 'other'] as const;
export type VoiceVertical = typeof VOICE_VERTICALS[number];
export const VOICE_VERTICAL_LABELS: Record<VoiceVertical, string> = {
  restaurant: 'Restaurant or café', beauty: 'Beauty or hair salon', trades: 'Trades and repairs',
  automotive: 'Car service', professional: 'Professional services', other: 'Other business',
};
export const VOICE_INTENTS = ['reservation', 'order', 'appointment', 'change', 'cancel', 'question', 'complaint', 'callback', 'other'] as const;
export type VoiceIntent = typeof VOICE_INTENTS[number];
export const VOICE_INTENT_LABELS: Record<VoiceIntent, string> = {
  reservation: 'Table reservation', order: 'Order', appointment: 'Appointment', change: 'Change a booking',
  cancel: 'Cancel a booking', question: 'Question', complaint: 'Complaint', callback: 'Call back', other: 'Other',
};
export const VOICE_FIELDS = ['intent', 'name', 'phone', 'date', 'time', 'partySize', 'items', 'service', 'notes'] as const;
export type VoiceFieldKey = typeof VOICE_FIELDS[number];
export const VOICE_FIELD_LABELS: Record<VoiceFieldKey, string> = {
  intent: 'Request', name: 'Name', phone: 'Phone', date: 'Date', time: 'Time', partySize: 'People',
  items: 'Items', service: 'Service', notes: 'Notes',
};
/** Fields that would send staff the wrong way if misread. The accuracy gate counts these. */
export const VOICE_CRITICAL_FIELDS: readonly VoiceFieldKey[] = ['intent', 'name', 'phone', 'date', 'time', 'partySize', 'items', 'service'];
export const VOICE_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type VoiceDay = typeof VOICE_DAYS[number];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export type VoiceProfile = {
  name: string;
  vertical: VoiceVertical;
  timezone: string;
  /** Opening hours per day as 'HH:MM-HH:MM' ranges. An empty list means closed; a missing day means not saved. */
  hours: Partial<Record<VoiceDay, string[]>>;
  /** The largest party taken by phone; 0 means no limit is saved. */
  maxParty: number;
  /** Menu items or services, as the business writes them. */
  vocabulary: string[];
};

export type VoiceField = {
  key: VoiceFieldKey;
  /** Machine value: intent id, +370… phone, YYYY-MM-DD, HH:MM, a number, or "2 × Item; 1 × Item". */
  value: string;
  /** What staff read. */
  display: string;
  /** The words it came from, exactly as written in the transcript ('' when it was inferred from other fields). */
  evidence: string;
  start: number;
  end: number;
  /** How an unclear value was settled, when it was. */
  note?: string;
};
export type VoiceCheck = { code: string; message: string; field?: VoiceFieldKey };
export type VoiceReading = {
  extractor: typeof VOICE_EXTRACTOR;
  language: 'lt' | 'en' | 'mixed' | 'unknown';
  intent: VoiceIntent;
  fields: VoiceField[];
  checks: VoiceCheck[];
  summary: string;
};

/* ------------------------------------------------------------------ text */

const SPECIAL: Record<string, string> = { ß: 's', æ: 'a', œ: 'o', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 't', ı: 'i' };

/** Lower case without accents, one character for one character, so positions in the result are positions in the input. */
export function foldSameLength(text: string): string {
  let out = '';
  for (const char of text) {
    const lower = char.toLowerCase();
    if (SPECIAL[lower]) { out += SPECIAL[lower] + (char.length > 1 ? ' ' : ''); continue; }
    const folded = lower.normalize('NFKD').replace(/\p{M}/gu, '');
    out += folded.length === char.length ? folded : char.length === 1 ? (folded[0] ?? ' ') : char;
  }
  return out;
}

type Token = { word: string; start: number; end: number; upper: boolean };

function tokenize(original: string, folded: string): Token[] {
  const out: Token[] = [];
  for (const match of folded.matchAll(/[\p{L}\p{N}]+/gu)) {
    const start = match.index ?? 0;
    const first = original[start] ?? '';
    out.push({ word: match[0], start, end: start + match[0].length, upper: first !== first.toLowerCase() });
  }
  return out;
}

/** Cue lists: "word", "prefix*", or a phrase of several words ("book a table"). */
type CueMatch = { index: number; length: number };
function cueAt(tokens: Token[], index: number, cue: string): number {
  const parts = cue.split(' ');
  for (let offset = 0; offset < parts.length; offset += 1) {
    const token = tokens[index + offset];
    if (!token) return 0;
    const part = parts[offset];
    const ok = part.endsWith('*') ? token.word.startsWith(part.slice(0, -1)) : token.word === part;
    if (!ok) return 0;
  }
  return parts.length;
}
function findCue(tokens: Token[], cues: readonly string[], from = 0): CueMatch | null {
  for (let index = from; index < tokens.length; index += 1) {
    for (const cue of cues) {
      const length = cueAt(tokens, index, cue);
      if (length) return { index, length };
    }
  }
  return null;
}
const isCue = (token: Token | undefined, cues: readonly string[]) => Boolean(token) && cues.some(cue => !cue.includes(' ') && (cue.endsWith('*') ? token!.word.startsWith(cue.slice(0, -1)) : token!.word === cue));
const spanText = (original: string, start: number, end: number) => original.slice(start, end);

/* --------------------------------------------------------------- numbers */

const LT_NUMBERS: Record<string, number> = {
  nulis: 0,
  vienas: 1, viena: 1, vieno: 1, vienam: 1, vienos: 1, vienai: 1, vienu: 1,
  du: 2, dvi: 2, dvieju: 2, dviem: 2,
  trys: 3, tris: 3, triju: 3, trims: 3,
  keturi: 4, keturis: 4, keturios: 4, keturias: 4, keturiu: 4, keturiems: 4, keturioms: 4,
  penki: 5, penkis: 5, penkios: 5, penkias: 5, penkiu: 5, penkiems: 5, penkioms: 5,
  sesi: 6, sesis: 6, sesios: 6, sesias: 6, sesiu: 6, sesiems: 6, sesioms: 6,
  septyni: 7, septynis: 7, septynios: 7, septynias: 7, septyniu: 7, septyniems: 7, septynioms: 7,
  astuoni: 8, astuonis: 8, astuonios: 8, astuonias: 8, astuoniu: 8, astuoniems: 8, astuonioms: 8,
  devyni: 9, devynis: 9, devynios: 9, devynias: 9, devyniu: 9, devyniems: 9, devynioms: 9,
  desimt: 10, desimties: 10, desimciai: 10,
  vienuolika: 11, vienuolikos: 11, vienuolikai: 11, dvylika: 12, dvylikos: 12, dvylikai: 12,
  trylika: 13, trylikos: 13, trylikai: 13, keturiolika: 14, keturiolikos: 14, keturiolikai: 14,
  penkiolika: 15, penkiolikos: 15, penkiolikai: 15, sesiolika: 16, sesiolikos: 16, sesiolikai: 16,
  septyniolika: 17, septyniolikos: 17, septyniolikai: 17, astuoniolika: 18, astuoniolikos: 18, astuoniolikai: 18,
  devyniolika: 19, devyniolikos: 19, devyniolikai: 19, dvidesimt: 20, dvidesimties: 20, dvidesimciai: 20,
  trisdesimt: 30, trisdesimties: 30,
};
const EN_NUMBERS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30,
};
/** Lithuanian ordinals, as said for an hour ("septintą") or a day ("dvidešimt ketvirtą"). */
const LT_ORDINALS: Record<string, number> = {};
for (const [stem, value] of [['pirm', 1], ['antr', 2], ['treci', 3], ['ketvirt', 4], ['penkt', 5], ['sest', 6], ['septint', 7], ['astunt', 8], ['devint', 9],
  ['desimt', 10], ['vienuolikt', 11], ['dvylikt', 12], ['trylikt', 13], ['keturiolikt', 14], ['penkiolikt', 15], ['sesiolikt', 16],
  ['septyniolikt', 17], ['astuoniolikt', 18], ['devyniolikt', 19], ['dvidesimt', 20], ['trisdesimt', 30]] as const) {
  for (const ending of ['a', 'os', 'ai', 'oji', 'aja', 'as', 'o', 'ojo']) LT_ORDINALS[stem + ending] = value;
}
delete LT_ORDINALS.desimt; delete LT_ORDINALS.dvidesimt; delete LT_ORDINALS.trisdesimt;
/** Hour words after "pusė" ("pusė aštuonių" is 7:30): the genitive of the next hour. */
const LT_HALF_HOURS: Record<string, number> = {
  pirmos: 1, antros: 2, trecios: 3, ketvirtos: 4, penktos: 5, sestos: 6, septintos: 7, astuntos: 8, devintos: 9, desimtos: 10, vienuoliktos: 11, dvyliktos: 12,
  dvieju: 2, triju: 3, keturiu: 4, penkiu: 5, sesiu: 6, septyniu: 7, astuoniu: 8, devyniu: 9, desimties: 10, vienuolikos: 11, dvylikos: 12,
};
const LT_COLLECTIVE: Record<string, number> = { dviese: 2, trise: 3, keturiese: 4, penkiese: 5, sesiese: 6, septyniese: 7, astuoniese: 8, devyniese: 9 };
const DIGIT_WORDS: Record<string, string> = {
  nulis: '0', vienas: '1', du: '2', trys: '3', keturi: '4', penki: '5', sesi: '6', septyni: '7', astuoni: '8', devyni: '9',
  zero: '0', oh: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
};

function plainNumber(token: Token | undefined): number | null {
  if (!token) return null;
  if (/^\d{1,3}$/.test(token.word)) return Number(token.word);
  return LT_NUMBERS[token.word] ?? EN_NUMBERS[token.word] ?? null;
}
/** A number said as one or two words ("dvidešimt keturi", "twenty four") or digits; returns value and tokens used. */
function numberAt(tokens: Token[], index: number): { value: number; used: number } | null {
  const first = plainNumber(tokens[index]);
  if (first === null) return null;
  if ((first === 20 || first === 30) && !/^\d/.test(tokens[index].word)) {
    const second = plainNumber(tokens[index + 1]);
    if (second !== null && second >= 1 && second <= 9) return { value: first + second, used: 2 };
  }
  return { value: first, used: 1 };
}
/** A day or hour said as an ordinal ("septintą", "dvidešimt ketvirtą"), with its tokens used. */
function ordinalAt(tokens: Token[], index: number): { value: number; used: number } | null {
  const token = tokens[index];
  if (!token) return null;
  if ((token.word === 'dvidesimt' || token.word === 'trisdesimt') && LT_ORDINALS[tokens[index + 1]?.word ?? '']) {
    const second = LT_ORDINALS[tokens[index + 1].word];
    if (second >= 1 && second <= 9) return { value: (token.word === 'dvidesimt' ? 20 : 30) + second, used: 2 };
  }
  const value = LT_ORDINALS[token.word];
  if (value) return { value, used: 1 };
  const english = /^(\d{1,2})(st|nd|rd|th)$/.exec(token.word);
  if (english) return { value: Number(english[1]), used: 1 };
  return null;
}

/* ------------------------------------------------------------ calendar */

type LocalNow = { year: number; month: number; day: number; weekday: number; minutes: number };
function localNow(at: Date, timeZone: string): LocalNow {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
  }).formatToParts(at).map(part => [part.type, part.value]));
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(String(parts.weekday));
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), weekday, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}
const dateUtc = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day));
const isoDate = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);
const validDay = (year: number, month: number, day: number) => {
  const date = dateUtc(year, month, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};
export function voiceDateLabel(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return `${DAY_NAMES[date.getUTCDay()]} ${date.getUTCDate()} ${MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}
const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const dayKey = (weekday: number): VoiceDay => VOICE_DAYS[(weekday + 6) % 7];

/** Parses "11:00-22:00" or "11-22"; null when the text is not a time range. */
export function parseHourRange(text: string): [number, number] | null {
  const match = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*[-–—]\s*(\d{1,2})(?:[:.](\d{2}))?\s*$/.exec(text);
  if (!match) return null;
  const from = Number(match[1]) * 60 + Number(match[2] ?? 0), to = Number(match[3]) * 60 + Number(match[4] ?? 0);
  if (Number(match[1]) > 24 || Number(match[3]) > 24 || Number(match[2] ?? 0) > 59 || Number(match[4] ?? 0) > 59 || from === to) return null;
  return [from % 1440, to % 1440 || 1440];
}
/** Whether the business is open at that minute of that weekday; null when hours for the day are not saved. */
function openAt(profile: VoiceProfile, weekday: number, minutes: number): boolean | null {
  const ranges = profile.hours[dayKey(weekday)];
  if (!ranges) return null;
  return ranges.some(range => {
    const parsed = parseHourRange(range);
    if (!parsed) return false;
    const [from, to] = parsed;
    return from < to ? minutes >= from && minutes < to : minutes >= from || minutes < to;
  });
}
const hoursSaved = (profile: VoiceProfile) => VOICE_DAYS.some(day => profile.hours[day] !== undefined);

/* --------------------------------------------------------------- readers */

const LT_MONTHS: Record<string, number> = {
  sausio: 1, vasario: 2, kovo: 3, balandzio: 4, geguzes: 5, birzelio: 6, liepos: 7, rugpjucio: 8, rugsejo: 9, spalio: 10, lapkricio: 11, gruodzio: 12,
  sausis: 1, vasaris: 2, kovas: 3, balandis: 4, geguze: 5, birzelis: 6, liepa: 7, rugpjutis: 8, rugsejis: 9, spalis: 10, lapkritis: 11, gruodis: 12,
};
const EN_MONTHS: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};
const LT_WEEKDAYS: Array<[string, number]> = [['pirmadien', 1], ['antradien', 2], ['treciadien', 3], ['ketvirtadien', 4], ['penktadien', 5], ['sestadien', 6], ['sekmadien', 0]];
const EN_WEEKDAYS: Record<string, number> = { monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6, sunday: 0 };
const RELATIVE_DAYS: Array<[string, number, boolean]> = [
  ['siandien*', 0, false], ['sianakt', 0, true], ['sivakar', 0, true], ['poryt*', 2, false], ['rytoj*', 1, false],
  ['today', 0, false], ['tonight', 0, true], ['tomorrow', 1, false],
];
const NEXT_WORDS = ['kita', 'kitas', 'kitos', 'kitam', 'kitame', 'next'];
const NEGATIONS = ['ne', 'not', 'nebe'];
const MERIDIEM: Record<string, 'pm' | 'am' | 'afternoon' | 'night'> = {
  vakaro: 'pm', vakare: 'pm', vak: 'pm', pm: 'pm', evening: 'pm', tonight: 'pm',
  ryto: 'am', ryte: 'am', am: 'am', morning: 'am',
  dienos: 'afternoon', afternoon: 'afternoon',
  nakties: 'night', nakti: 'night', night: 'night',
};
const HOUR_WORDS = ['val', 'valanda', 'valandai', 'valandos', 'h', 'oclock'];
/** Words after a number that make it a count, not an hour ("apie 5 žmones", "about 5 euros"). */
const NOT_HOUR_AFTER = ['zmon*', 'zmogu*', 'asmen*', 'svec*', 'people', 'persons', 'guests', 'eur*', 'kart*', 'vnt', 'porcij*', 'times', 'portion*', 'pieces', 'min*'];
const PEOPLE_WORDS = ['zmon*', 'zmogu*', 'zmoniu', 'asmen*', 'svec*', 'svecia*', 'people', 'persons', 'person', 'guests', 'guest', 'pax'];
const TABLE_WORDS = ['staliuk*', 'stala', 'stalo', 'stalas', 'stalui', 'rezerv*', 'vietu', 'vietas', 'vietai', 'table', 'reserv*'];

type Candidate = { value: string; display: string; start: number; end: number; note?: string; negated?: boolean; evening?: boolean };

function negatedAt(tokens: Token[], index: number) {
  return NEGATIONS.includes(tokens[index - 1]?.word ?? '') || NEGATIONS.includes(tokens[index - 2]?.word ?? '') && NEXT_WORDS.includes(tokens[index - 1]?.word ?? '');
}

function readPhones(original: string, folded: string, tokens: Token[]): Candidate[] {
  const out: Candidate[] = [];
  const normalize = (digits: string, plus: boolean): string | null => {
    if (digits.startsWith('370') && digits.length === 11) return `+${digits}`;
    if (digits.startsWith('8') && digits.length === 9) return `+370${digits.slice(1)}`;
    if (digits.startsWith('6') && digits.length === 8) return `+370${digits}`;
    if (digits.startsWith('00') && digits.length >= 11 && digits.length <= 17) return `+${digits.slice(2)}`;
    if (plus && digits.length >= 9 && digits.length <= 15) return `+${digits}`;
    return null;
  };
  // Digits, possibly in groups ("8 612 34567", "+370 (612) 345 67"). Every window of groups is tried, longest first,
  // so a time said just before the number ("19:30 861234567") does not spoil it.
  const groups = [...folded.matchAll(/\d+/g)].map(match => ({ digits: match[0], start: match.index ?? 0, end: (match.index ?? 0) + match[0].length }));
  let index = 0;
  while (index < groups.length) {
    let found: Candidate | null = null, last = index;
    for (let end = Math.min(groups.length - 1, index + 6); end >= index && !found; end -= 1) {
      const joined = groups.slice(index, end + 1);
      const between = joined.slice(1).every((group, at) => /^[\s\-().]{0,3}$/.test(folded.slice(joined[at].end, group.start)));
      if (!between) continue;
      if (folded.slice(joined[0].end, joined.at(-1)!.start).includes(':')) continue;
      const before = folded.slice(Math.max(0, joined[0].start - 2), joined[0].start);
      const plus = before.includes('+');
      const phone = normalize(joined.map(group => group.digits).join(''), plus);
      if (phone) {
        const start = plus ? joined[0].start - (before.endsWith('+') ? 1 : 2) : joined[0].start;
        found = { value: phone, display: phone.replace(/^\+370(\d{3})(\d{5})$/, '+370 $1 $2'), start, end: joined.at(-1)!.end };
        last = end;
      }
    }
    if (found) { out.push(found); index = last + 1; } else index += 1;
  }
  // Digits said as words ("aštuoni šeši vienas du …").
  let run: Token[] = [];
  const flush = () => {
    const digits = run.map(token => DIGIT_WORDS[token.word] ?? token.word).join('');
    const plus = ['plius', 'plus'].includes(tokens[tokens.indexOf(run[0]) - 1]?.word ?? '');
    const phone = run.length >= 3 && digits.length >= 8 ? normalize(digits, plus) : null;
    if (phone && !out.some(item => item.start < run.at(-1)!.end && run[0].start < item.end)) {
      out.push({ value: phone, display: phone.replace(/^\+370(\d{3})(\d{5})$/, '+370 $1 $2'), start: run[0].start, end: run.at(-1)!.end, note: 'Said as words.' });
    }
    run = [];
  };
  for (const token of tokens) {
    if (DIGIT_WORDS[token.word] !== undefined || /^\d{1,4}$/.test(token.word)) run.push(token);
    else flush();
  }
  flush();
  return out.sort((a, b) => a.start - b.start);
}

function readDates(original: string, folded: string, tokens: Token[], now: LocalNow, used: Array<[number, number]>): Candidate[] {
  const out: Candidate[] = [];
  const today = dateUtc(now.year, now.month, now.day);
  const free = (token: Token) => !used.some(([start, end]) => token.start < end && start < token.end);
  const push = (date: Date, start: number, end: number, index: number, note?: string, explicitYear = false) => {
    const iso = isoDate(date);
    out.push({ value: iso, display: voiceDateLabel(iso), start, end, note, negated: negatedAt(tokens, index) || undefined, ...(explicitYear && date < today ? { note: 'That date has passed.' } : {}) });
  };
  // Written dates with a year: 2026-12-24, 24.12.2026.
  for (const match of folded.matchAll(/\b(20\d{2})[-.](\d{1,2})[-.](\d{1,2})\b|\b(\d{1,2})\.(\d{1,2})\.(20\d{2})\b/g)) {
    const [year, month, day] = match[1] ? [Number(match[1]), Number(match[2]), Number(match[3])] : [Number(match[6]), Number(match[5]), Number(match[4])];
    if (!validDay(year, month, day)) continue;
    const start = match.index ?? 0;
    const index = tokens.findIndex(token => token.start >= start);
    push(dateUtc(year, month, day), start, start + match[0].length, Math.max(0, index), undefined, true);
  }
  tokens.forEach((token, index) => {
    if (!free(token)) return;
    for (const [cue, offset, evening] of RELATIVE_DAYS) {
      if (cueAt(tokens, index, cue)) {
        // "day after tomorrow" is two days, not one.
        const dayAfter = token.word === 'tomorrow' && tokens[index - 1]?.word === 'after' && tokens[index - 2]?.word === 'day';
        const start = dayAfter ? tokens[index - 2].start : token.start;
        push(addDays(today, dayAfter ? 2 : offset), start, token.end, dayAfter ? index - 2 : index);
        if (evening) out[out.length - 1].evening = true;
        return;
      }
    }
    const weekday = LT_WEEKDAYS.find(([stem]) => token.word.startsWith(stem))?.[1] ?? EN_WEEKDAYS[token.word];
    if (weekday !== undefined) {
      const next = NEXT_WORDS.includes(tokens[index - 1]?.word ?? '');
      let days = (weekday - now.weekday + 7) % 7;
      let note: string | undefined = days === 0 ? 'Today assumed; it may mean the same day next week.' : undefined;
      if (next) {
        if (days === 0) days = 7;
        // "Next Friday" said early in the week means the Friday after this week's.
        const daysToSunday = (7 - now.weekday) % 7;
        if (days <= daysToSunday) { days += 7; note = 'Next week assumed.'; }
      }
      push(addDays(today, days), next ? tokens[index - 1].start : token.start, token.end, next ? index - 1 : index, note);
      return;
    }
    const month = LT_MONTHS[token.word] ?? EN_MONTHS[token.word];
    if (month === undefined) return;
    // A month counts only next to a day ("gruodžio 24", "24th of December"), so "may I book" is not May.
    let day: { value: number; used: number } | null = null, start = token.start, end = token.end;
    const after = ordinalAt(tokens, index + 1) ?? (/^\d{1,2}$/.test(tokens[index + 1]?.word ?? '') ? { value: Number(tokens[index + 1].word), used: 1 } : null);
    if (after && after.value >= 1 && after.value <= 31) { day = after; end = tokens[index + after.used].end; if (tokens[index + after.used + 1]?.word === 'd') end = tokens[index + after.used + 1].end; }
    else {
      const back = tokens[index - 1]?.word === 'of' ? 2 : 1;
      const before = (/^\d{1,2}$/.test(tokens[index - back]?.word ?? '') ? { value: Number(tokens[index - back].word), used: 1 } : null) ?? ordinalAt(tokens, index - back);
      if (before && before.value >= 1 && before.value <= 31) { day = before; start = tokens[index - back].start; }
    }
    if (!day) return;
    let year = now.year;
    if (!validDay(year, month, day.value)) return;
    let note: string | undefined;
    if (dateUtc(year, month, day.value) < today) { year += 1; note = 'Next year assumed: that day has passed this year.'; }
    if (!validDay(year, month, day.value)) return;
    push(dateUtc(year, month, day.value), start, end, index, note);
  });
  return out.sort((a, b) => a.start - b.start);
}

type MeridiemCue = 'pm' | 'am' | 'afternoon' | 'night';
type RawTime = { hour: number; minute: number; start: number; end: number; index: number; cue?: MeridiemCue };

function meridiemAfter(tokens: Token[], index: number): RawTime['cue'] | undefined {
  for (let offset = 0; offset < 3; offset += 1) {
    const word = tokens[index + offset]?.word ?? '';
    if (word === 'po' && tokens[index + offset + 1]?.word.startsWith('piet')) return 'afternoon';
    if (MERIDIEM[word]) return MERIDIEM[word];
    if (!HOUR_WORDS.includes(word) && !['min', 'minuciu', 'minutes'].includes(word) && !/^\d+$/.test(word)) break;
  }
  return undefined;
}

function readTimes(original: string, folded: string, tokens: Token[], used: Array<[number, number]>, dateTokens: Set<number>): RawTime[] {
  const out: RawTime[] = [];
  const taken = (start: number, end: number) => used.some(([a, b]) => start < b && a < end) || out.some(item => start < item.end && item.start < end);
  const tokenIndexAt = (position: number) => Math.max(0, tokens.findIndex(token => token.start >= position));
  // 19:30, 19.30, 7:30 pm.
  for (const match of folded.matchAll(/(?<!\d|\d[.:])([01]?\d|2[0-3])[:.]([0-5]\d)(?!\d|[.:]\d)(?:\s*(am|pm|a\.m\.|p\.m\.))?/g)) {
    const start = match.index ?? 0, end = start + match[0].length;
    if (taken(start, end)) continue;
    const index = tokenIndexAt(start);
    const cue = match[3] ? (match[3].startsWith('p') ? 'pm' : 'am') : meridiemAfter(tokens, index + 2);
    out.push({ hour: Number(match[1]), minute: Number(match[2]), start, end, index, cue });
  }
  tokens.forEach((token, index) => {
    if (taken(token.start, token.end)) return;
    // 7pm, 7am.
    const compact = /^(\d{1,2})(am|pm)$/.exec(token.word);
    if (compact && Number(compact[1]) <= 12) { out.push({ hour: Number(compact[1]), minute: 0, start: token.start, end: token.end, index, cue: compact[2] as 'am' | 'pm' }); return; }
    // pusė aštuonių / pusę aštuntos = 7:30.
    if (['puse', 'pusei', 'pusele'].includes(token.word) && LT_HALF_HOURS[tokens[index + 1]?.word ?? '']) {
      const next = LT_HALF_HOURS[tokens[index + 1].word];
      out.push({ hour: next === 1 ? 12 : next - 1, minute: 30, start: token.start, end: tokens[index + 1].end, index, cue: meridiemAfter(tokens, index + 2) });
      return;
    }
    // half past seven, quarter past seven, quarter to eight.
    if ((token.word === 'half' || token.word === 'quarter') && ['past', 'to'].includes(tokens[index + 1]?.word ?? '')) {
      const hour = plainNumber(tokens[index + 2]);
      if (hour !== null && hour >= 1 && hour <= 12) {
        const minute = token.word === 'half' ? 30 : tokens[index + 1].word === 'past' ? 15 : 45;
        const base = token.word === 'quarter' && tokens[index + 1].word === 'to' ? (hour === 1 ? 12 : hour - 1) : hour;
        out.push({ hour: base, minute, start: token.start, end: tokens[index + 2].end, index, cue: meridiemAfter(tokens, index + 3) });
        return;
      }
    }
    // A number or ordinal with an hour word or morning/evening ("19 val.", "septintą vakaro", "seven thirty pm"),
    // or after "apie"/"at"/a day ("rytoj septintą", "at seven").
    const ordinal = ordinalAt(tokens, index);
    const number = numberAt(tokens, index);
    const reading = ordinal && !number ? ordinal : number;
    if (!reading || reading.value > 23 || dateTokens.has(index)) return;
    if (/^\d{3,}$/.test(token.word)) return;
    const afterIndex = index + reading.used;
    if (isCue(tokens[afterIndex], NOT_HOUR_AFTER) || (tokens[afterIndex]?.word === 'of' && tokens[afterIndex + 1]?.word === 'us')) return;
    const hourWord = HOUR_WORDS.includes(tokens[afterIndex]?.word ?? '') || (tokens[afterIndex]?.word === 'o' && tokens[afterIndex + 1]?.word === 'clock');
    const cue = meridiemAfter(tokens, afterIndex);
    const previous = tokens[index - 1]?.word ?? '';
    const afterDay = dateTokens.has(index - 1) || dateTokens.has(index - 2);
    const lead = ['apie', 'at', 'around', 'about', 'iki', 'nuo', 'by'].includes(previous);
    if (!hourWord && !cue && !(lead && (ordinal || reading.value <= 12)) && !(afterDay && (ordinal || /^\d{1,2}$/.test(token.word)))) return;
    if (ordinal && !hourWord && !cue && !lead && !afterDay) return;
    if (!ordinal && !hourWord && !cue && !/^\d/.test(token.word) && !lead) return;
    let minute = 0, end = tokens[afterIndex - 1].end;
    const minuteToken = tokens[afterIndex + (hourWord ? 1 : 0)];
    const minuteValue = minuteToken && /^\d{2}$/.test(minuteToken.word) ? Number(minuteToken.word) : (minuteToken && ['thirty', 'trisdesimt'].includes(minuteToken.word) ? 30 : null);
    if (minuteValue !== null && minuteValue < 60) { minute = minuteValue; end = minuteToken!.end; }
    if (hourWord) end = Math.max(end, tokens[afterIndex].word === 'o' ? tokens[afterIndex + 1].end : tokens[afterIndex].end);
    out.push({ hour: reading.value, minute, start: (lead ? tokens[index - 1] : token).start, end, index, cue: cue ?? meridiemAfter(tokens, afterIndex + 1) });
  });
  return out.sort((a, b) => a.start - b.start);
}

function settleTime(raw: RawTime, profile: VoiceProfile, weekday: number | null): { minutes: number; note?: string } {
  let hour = raw.hour;
  const minute = raw.minute;
  if (raw.cue === 'pm' && hour < 12) hour += 12;
  else if (raw.cue === 'afternoon' && hour >= 1 && hour <= 7) hour += 12;
  else if (raw.cue === 'night' && hour >= 8 && hour < 12) hour += 12;
  else if (raw.cue === 'night' && hour === 12) hour = 0;
  else if (raw.cue === 'am' && hour === 12) hour = 0;
  if (raw.cue || hour >= 13 || hour === 0) return { minutes: hour * 60 + minute };
  const days = weekday === null ? [0, 1, 2, 3, 4, 5, 6] : [weekday];
  const morning = days.some(day => openAt(profile, day, hour * 60 + minute) === true);
  const evening = hour < 12 && days.some(day => openAt(profile, day, (hour + 12) * 60 + minute) === true);
  if (evening && !morning) return { minutes: (hour + 12) * 60 + minute, note: `Afternoon or evening assumed: ${hhmm(hour * 60 + minute)} is outside the opening hours.` };
  if (morning && !evening) return { minutes: hour * 60 + minute };
  if (!hoursSaved(profile) && profile.vertical === 'restaurant' && hour >= 1 && hour <= 10) {
    return { minutes: (hour + 12) * 60 + minute, note: 'Evening assumed: morning or evening was not said and no opening hours are saved.' };
  }
  return { minutes: hour * 60 + minute, note: hour < 12 ? 'Morning or evening was not said.' : undefined };
}

function readPartySize(tokens: Token[], used: Array<[number, number]>): Candidate | null {
  const free = (token: Token | undefined) => Boolean(token) && !used.some(([start, end]) => token!.start < end && start < token!.end);
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!free(token)) continue;
    const collective = LT_COLLECTIVE[token.word];
    if (collective) return { value: String(collective), display: `${collective} people`, start: token.start, end: token.end };
    const number = numberAt(tokens, index);
    if (!number || number.value < 1 || number.value > 500) continue;
    const after = tokens[index + number.used];
    const last = tokens[index + number.used - 1];
    const people = isCue(after, PEOPLE_WORDS) || (after?.word === 'of' && tokens[index + number.used + 1]?.word === 'us');
    const tableBefore = [1, 2, 3].some(back => isCue(tokens[index - back], TABLE_WORDS)) && !/^\d{3,}$/.test(token.word);
    const forBefore = tokens[index - 1]?.word === 'for' && (tokens[index - 2]?.word === 'table' || people);
    const partyOf = tokens[index - 1]?.word === 'of' && tokens[index - 2]?.word === 'party';
    const weWillBe = (tokens[index - 1]?.word === 'bus' && tokens[index - 2]?.word === 'musu') || tokens[index - 1]?.word === 'busim' || tokens[index - 1]?.word === 'busime';
    const dative = /(iems|ioms|iem|ims|ai)$/.test(token.word) || token.word === 'dviem' || token.word === 'trims';
    if (people || partyOf || weWillBe || forBefore || (tableBefore && (dative || /^\d{1,2}$/.test(token.word)) && !isCue(after, ['val*', 'vakar*', 'ryt*', 'pm', 'am']))) {
      const end = people ? (after!.word === 'of' ? tokens[index + number.used + 1].end : after!.end) : last.end;
      return { value: String(number.value), display: `${number.value} ${number.value === 1 ? 'person' : 'people'}`, start: (partyOf ? tokens[index - 2] : forBefore ? tokens[index - 1] : token).start, end };
    }
  }
  return null;
}

type VocabularyEntry = { label: string; stems: string[] };
function vocabularyEntries(vocabulary: readonly string[]): VocabularyEntry[] {
  return vocabulary.map(label => ({
    label,
    stems: foldSameLength(label).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(word => word.length <= 5 ? word.slice(0, Math.max(3, word.length - 1)) : word.slice(0, Math.max(5, word.length - 2))),
  })).filter(entry => entry.stems.length);
}

function readVocabulary(original: string, tokens: Token[], vocabulary: readonly string[], used: Array<[number, number]>): { lines: Array<{ label: string; quantity: number; start: number; end: number }>; unclear: string[] } {
  const entries = vocabularyEntries(vocabulary);
  const lines: Array<{ label: string; quantity: number; start: number; end: number }> = [];
  const unclear: string[] = [];
  const matchesAt = (entry: VocabularyEntry, index: number) => entry.stems.every((stem, offset) => tokens[index + offset]?.word.startsWith(stem));
  for (let index = 0; index < tokens.length; index += 1) {
    if (used.some(([start, end]) => tokens[index].start < end && start < tokens[index].end)) continue;
    const full = entries.filter(entry => matchesAt(entry, index)).sort((a, b) => b.stems.length - a.stems.length);
    let entry = full[0];
    let span = entry ? entry.stems.length : 0;
    if (!entry) {
      const first = entries.filter(candidate => candidate.stems.length > 1 && tokens[index].word.startsWith(candidate.stems[0]));
      if (first.length === 1) { entry = first[0]; span = 1; }
      else if (first.length > 1) { unclear.push(`${spanText(original, tokens[index].start, tokens[index].end)}: ${first.map(item => item.label).join(' or ')}`); continue; }
    }
    if (!entry) continue;
    const before = tokens[index - 1];
    const quantity = before ? (/^\d{1,2}$/.test(before.word) ? Number(before.word) : LT_NUMBERS[before.word] ?? EN_NUMBERS[before.word] ?? (['a', 'an'].includes(before.word) ? 1 : null)) : null;
    const start = quantity !== null && before ? before.start : tokens[index].start;
    const end = tokens[index + span - 1].end;
    const existing = lines.find(line => line.label === entry!.label);
    if (existing) existing.quantity = Math.max(existing.quantity, quantity ?? 1);
    else lines.push({ label: entry.label, quantity: quantity && quantity > 0 && quantity < 100 ? quantity : 1, start, end });
    index += span - 1;
  }
  return { lines, unclear };
}

const NAME_CUES_AFTER = ['mano vardas', 'vardas', 'mano pavarde', 'pavarde', 'as esu', 'cia', 'kalba', 'skambina', 'my name is', 'name is', 'name s', 'this is', 'it is', 'it s', 'under the name', 'in the name of'];
const NAME_STOP = new Set([
  'aš', 'as', 'cia', 'is', 'jau', 'labai', 'norejau', 'noreciau', 'noriu', 'skambinu', 'del', 'ir', 'kad', 'ar', 'su', 'apie', 'mano', 'jusu', 'restorano',
  'the', 'a', 'an', 'calling', 'just', 'about', 'here', 'from', 'with', 'and', 'i', 'im', 'not', 'your', 'my', 'we', 'it', 'to',
]);

function readName(original: string, tokens: Token[]): Candidate | null {
  const anyCapital = /\p{Lu}/u.test(original.slice(1));
  for (let index = 0; index < tokens.length; index += 1) {
    const cue = NAME_CUES_AFTER.find(item => cueAt(tokens, index, item));
    if (!cue) continue;
    const length = cue.split(' ').length;
    // "Čia" and "this is" name a person only near the start of a call ("Laba diena, čia Jonas").
    if ((cue === 'cia' || cue === 'this is' || cue === 'it is' || cue === 'it s') && index > 4) continue;
    const name: Token[] = [];
    for (let offset = length; offset < length + 2; offset += 1) {
      const token = tokens[index + offset];
      if (!token || /\d/.test(token.word) || NAME_STOP.has(token.word) || LT_WEEKDAYS.some(([stem]) => token.word.startsWith(stem)) || LT_MONTHS[token.word] || EN_MONTHS[token.word]) break;
      if (anyCapital ? !token.upper : name.length > 0) break;
      // A name ends at punctuation: "this is Anna. Can I…" is Anna.
      if (name.length && /[.!?,;:]/.test(original.slice(name.at(-1)!.end, token.start))) break;
      name.push(token);
    }
    if (!name.length) continue;
    const display = name.map(token => spanText(original, token.start, token.end)).join(' ');
    return { value: display, display, start: tokens[index].start, end: name.at(-1)!.end, ...(anyCapital ? {} : { note: 'The transcript has no capital letters; check the spelling.' }) };
  }
  // "Jono vardu" / "Jonas speaking".
  for (let index = 1; index < tokens.length; index += 1) {
    if ((tokens[index].word === 'vardu' || tokens[index].word === 'speaking') && tokens[index - 1].upper && !NAME_STOP.has(tokens[index - 1].word)) {
      const display = spanText(original, tokens[index - 1].start, tokens[index - 1].end);
      return { value: display, display, start: tokens[index - 1].start, end: tokens[index].end };
    }
  }
  return null;
}

const NOTE_CUES = ['alergij*', 'alergisk*', 'be glitimo', 'glitim*', 'be laktozes', 'laktoz*', 'vegan*', 'vegetar*', 'riesut*', 'gimtadien*', 'kedut*', 'terasoj*',
  'allerg*', 'gluten*', 'lactose*', 'vegan*', 'vegetarian*', 'nut', 'nuts', 'peanut*', 'birthday*', 'high chair', 'terrace*', 'wheelchair*', 'invalid*'];

function readNotes(original: string, tokens: Token[]): Candidate | null {
  const found: Array<[number, number]> = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const cue = NOTE_CUES.find(item => cueAt(tokens, index, item));
    if (!cue) continue;
    const length = cue.split(' ').length;
    const end = tokens[Math.min(tokens.length - 1, index + length)]?.end ?? tokens[index + length - 1].end;
    found.push([tokens[index].start, end]);
    index += length;
  }
  if (!found.length) return null;
  const phrases = found.map(([start, end]) => spanText(original, start, end));
  return { value: phrases.join('; '), display: phrases.join('; '), start: found[0][0], end: found.at(-1)![1] };
}

const CANCEL = ['atsaukt*', 'atsauk*', 'atsaukim*', 'nebeateis*', 'nebeatvyk*', 'cancel*', 'call off'];
const CHANGE = ['pakeist*', 'pakeisk*', 'perkelt*', 'perkelk*', 'keist*', 'reschedul*', 'change*', 'move my', 'move the', 'move our'];
const COMPLAINT = ['skund*', 'skust*', 'nepatenkint*', 'nusivyl*', 'saltas', 'salta', 'saltu', 'veluo*', 'velav*', 'neatvez*', 'complain*', 'unhappy', 'disappoint*', 'was cold', 'wrong order', 'refund*', 'never arrived'];
const RESERVATION = ['rezerv*', 'staliuk*', 'stala', 'stalo', 'staliukas', 'reserv*', 'book a table', 'table for', 'a table'];
const ORDER = ['uzsakyt*', 'uzsakym*', 'uzsisakyt*', 'issinesim*', 'issinesti', 'atsiimt*', 'atsiimsiu', 'atsiimsim*', 'pristatym*', 'pristatyt*', 'atvezt*',
  'order*', 'takeaway', 'take away', 'takeout', 'pick up', 'pickup', 'collect', 'deliver*'];
const APPOINTMENT = ['registruot*', 'uzsiregistruot*', 'uzregistruot*', 'vizit*', 'konsultacij*', 'laisvo laiko', 'laisvu laiku', 'apziur*', 'appointment*', 'schedule*', 'consultation*', 'slot*', 'inspection'];
const BOOK = ['book*', 'booking*'];
const QUESTION = ['ar dirbate', 'iki kada', 'nuo kada', 'darbo laik*', 'kiek kainuoja', 'kaina', 'kainos', 'kur jus', 'kur esate', 'ar turite', 'meniu', 'are you open', 'opening hours', 'how much', 'price*', 'where are you', 'do you have', 'what time do you'];
const CALLBACK = ['paskambink*', 'perskambink*', 'paskambint*', 'skambinkit*', 'call me back', 'call back', 'ring me', 'call me'];

function readIntent(tokens: Token[], vertical: VoiceVertical, found: { party: boolean; items: boolean; service: boolean; date: boolean; time: boolean; phone: boolean }): { intent: VoiceIntent; cue: CueMatch | null } {
  const first = (cues: readonly string[]) => findCue(tokens, cues);
  const cancel = first(CANCEL); if (cancel) return { intent: 'cancel', cue: cancel };
  const change = first(CHANGE); if (change) return { intent: 'change', cue: change };
  const complaint = first(COMPLAINT); if (complaint) return { intent: 'complaint', cue: complaint };
  const reservation = first(RESERVATION), order = first(ORDER), appointment = first(APPOINTMENT), book = first(BOOK), question = first(QUESTION);
  // A menu item or service named in a question ("kiek kainuoja humusas?") is a question, not an order.
  if (vertical === 'restaurant') {
    if (reservation) return { intent: 'reservation', cue: reservation };
    if (order) return { intent: 'order', cue: order };
    if (found.items && !question) return { intent: 'order', cue: null };
    if (book || (found.party && (found.date || found.time))) return { intent: 'reservation', cue: book };
    if (appointment) return { intent: 'reservation', cue: appointment };
  } else {
    if (appointment || reservation || book) return { intent: 'appointment', cue: appointment ?? reservation ?? book };
    if (order) return { intent: 'order', cue: order };
    if ((found.service && !question) || (found.date && found.time)) return { intent: 'appointment', cue: null };
  }
  if (question) return { intent: 'question', cue: question };
  const callback = first(CALLBACK); if (callback) return { intent: 'callback', cue: callback };
  if (found.phone) return { intent: 'callback', cue: null };
  return { intent: 'other', cue: null };
}

const LT_HINTS = new Set(['laba', 'diena', 'labas', 'sveiki', 'noreciau', 'norime', 'prasau', 'aciu', 'as', 'mano', 'ir', 'su', 'kad', 'ar', 'rytoj', 'siandien', 'zmonems', 'staliuka', 'vakaro', 'valanda', 'galima', 'telefonas', 'numeris', 'jusu', 'cia', 'del',
  'kiek', 'kainuoja', 'kaina', 'noriu', 'norim', 'reikia', 'galiu', 'galite', 'turite', 'yra', 'kada', 'kur', 'taip', 'gerai', 'labai',
  'mums', 'mes', 'jus', 'dekui', 'vardas', 'pavarde', 'zmones', 'zmoniu', 'skambinkit', 'skambinkite', 'uzsakyti', 'rezervuoti', 'atsaukti']);
const EN_HINTS = new Set(['the', 'and', 'i', 'my', 'to', 'for', 'at', 'is', 'would', 'like', 'please', 'tomorrow', 'today', 'hello', 'hi', 'table', 'people', 'number', 'can', 'you', 'this']);
function readLanguage(original: string, tokens: Token[]): VoiceReading['language'] {
  let lt = /[ąčęėįšųūž]/i.test(original) ? 2 : 0, en = 0;
  for (const token of tokens) { if (LT_HINTS.has(token.word)) lt += 1; if (EN_HINTS.has(token.word)) en += 1; }
  if (!lt && !en) return 'unknown';
  if (lt >= 2 * en) return 'lt';
  if (en >= 2 * lt) return 'en';
  return 'mixed';
}

/* ------------------------------------------------------------- reading */

function field(key: VoiceFieldKey, original: string, candidate: Candidate): VoiceField {
  return { key, value: candidate.value, display: candidate.display, evidence: spanText(original, candidate.start, candidate.end), start: candidate.start, end: candidate.end, ...(candidate.note ? { note: candidate.note } : {}) };
}
const choose = (candidates: Candidate[]) => candidates.find(candidate => !candidate.negated) ?? candidates[0] ?? null;

/** Reads one transcript. The call time is when the call arrived; dates such as "rytoj" are counted from it in the profile's time zone. */
export function readVoiceTranscript(transcript: string, profile: VoiceProfile, callTime: Date | string): VoiceReading {
  const original = String(transcript ?? '').slice(0, VOICE_TRANSCRIPT_MAX);
  const folded = foldSameLength(original);
  const tokens = tokenize(original, folded);
  const at = callTime instanceof Date ? callTime : new Date(callTime);
  const now = localNow(Number.isNaN(at.getTime()) ? new Date(0) : at, profile.timezone || 'Europe/Vilnius');
  const fields: VoiceField[] = [];
  const used: Array<[number, number]> = [];

  const phone = choose(readPhones(original, folded, tokens));
  if (phone) { fields.push(field('phone', original, phone)); used.push([phone.start, phone.end]); }

  const dates = readDates(original, folded, tokens, now, used);
  const date = choose(dates);
  const dateTokens = new Set<number>();
  for (const candidate of dates) tokens.forEach((token, index) => { if (token.start >= candidate.start && token.end <= candidate.end) dateTokens.add(index); });
  if (date) { fields.push(field('date', original, date)); used.push([date.start, date.end]); }
  const weekday = date ? new Date(`${date.value}T00:00:00Z`).getUTCDay() : null;

  const rawTimes = readTimes(original, folded, tokens, used, dateTokens);
  const rawTime = rawTimes.find(item => !negatedAt(tokens, item.index)) ?? rawTimes[0];
  if (rawTime) {
    if (!rawTime.cue && date?.evening) rawTime.cue = 'pm';
    const settled = settleTime(rawTime, profile, weekday);
    fields.push(field('time', original, { value: hhmm(settled.minutes), display: hhmm(settled.minutes), start: rawTime.start, end: rawTime.end, note: settled.note }));
    used.push([rawTime.start, rawTime.end]);
  }

  const vocabulary = readVocabulary(original, tokens, profile.vocabulary, used);
  for (const line of vocabulary.lines) used.push([line.start, line.end]);
  const party = readPartySize(tokens, used);
  if (party) { fields.push(field('partySize', original, party)); used.push([party.start, party.end]); }
  if (vocabulary.lines.length) {
    const first = vocabulary.lines[0], last = vocabulary.lines.at(-1)!;
    const restaurant = profile.vertical === 'restaurant';
    const value = restaurant ? vocabulary.lines.map(line => `${line.quantity} × ${line.label}`).join('; ') : first.label;
    fields.push(field(restaurant ? 'items' : 'service', original, { value, display: value, start: first.start, end: restaurant ? last.end : first.end }));
  }
  const name = readName(original, tokens);
  if (name) fields.push(field('name', original, name));
  const notes = readNotes(original, tokens);
  if (notes) fields.push(field('notes', original, notes));

  const has = (key: VoiceFieldKey) => fields.some(item => item.key === key);
  const { intent, cue } = readIntent(tokens, profile.vertical, { party: has('partySize'), items: has('items'), service: has('service'), date: has('date'), time: has('time'), phone: has('phone') });
  const intentField: VoiceField = cue
    ? field('intent', original, { value: intent, display: VOICE_INTENT_LABELS[intent], start: tokens[cue.index].start, end: tokens[cue.index + cue.length - 1].end })
    : { key: 'intent', value: intent, display: VOICE_INTENT_LABELS[intent], evidence: '', start: 0, end: 0, ...(intent === 'other' ? {} : { note: 'Read from the other details.' }) };
  fields.unshift(intentField);
  fields.sort((a, b) => VOICE_FIELDS.indexOf(a.key) - VOICE_FIELDS.indexOf(b.key));

  const checks: VoiceCheck[] = [];
  const get = (key: VoiceFieldKey) => fields.find(item => item.key === key);
  const booking = ['reservation', 'appointment'].includes(intent);
  if (!has('phone') && intent !== 'other' && intent !== 'question') checks.push({ code: 'no-phone', field: 'phone', message: 'No phone number was heard. Use the caller ID, if the call has one.' });
  if (booking && !has('date')) checks.push({ code: 'no-date', field: 'date', message: 'No date was heard.' });
  if (booking && !has('time')) checks.push({ code: 'no-time', field: 'time', message: 'No time was heard.' });
  if (intent === 'reservation' && !has('partySize')) checks.push({ code: 'no-party', field: 'partySize', message: 'The number of people was not heard.' });
  if (intent === 'order' && !has('items')) checks.push({ code: 'no-items', field: 'items', message: profile.vocabulary.length ? 'No item from the saved menu was recognised.' : 'No menu is saved, so items were not read.' });
  for (const item of vocabulary.unclear) checks.push({ code: 'item-unclear', field: profile.vertical === 'restaurant' ? 'items' : 'service', message: `Which one was meant? ${item}.` });
  const dateField = get('date'), timeField = get('time');
  if (dateField?.note === 'That date has passed.') checks.push({ code: 'date-past', field: 'date', message: 'That date has passed.' });
  if (timeField && (booking || intent === 'order')) {
    const [hour, minute] = timeField.value.split(':').map(Number);
    const day = weekday ?? (intent === 'order' ? now.weekday : null);
    if (day !== null) {
      const open = openAt(profile, day, hour * 60 + minute);
      const ranges = profile.hours[dayKey(day)];
      if (open === false) {
        checks.push({ code: 'outside-hours', field: 'time', message: ranges && ranges.length
          ? `${timeField.value} is outside ${DAY_NAMES[day]}'s opening hours (${ranges.join(', ')}).`
          : `The business is closed on ${DAY_NAMES[day]}.` });
      }
    }
  }
  const partyField = get('partySize');
  if (partyField && profile.maxParty > 0 && Number(partyField.value) > profile.maxParty) {
    checks.push({ code: 'party-too-large', field: 'partySize', message: `${partyField.value} people is more than the ${profile.maxParty} taken by phone.` });
  }

  const summary = [VOICE_INTENT_LABELS[intent], dateField?.display, timeField?.value, partyField?.display, get('items')?.display ?? get('service')?.display, get('name')?.display, get('phone')?.display]
    .filter(Boolean).join(' · ');
  return { extractor: VOICE_EXTRACTOR, language: readLanguage(original, tokens), intent, fields, checks, summary };
}

/* ------------------------------------------------------ second reader */

export const VOICE_AI_TASK = 'extraction';
export type VoiceAiField = { key: Exclude<VoiceFieldKey, 'intent'>; value: string; quote: string };
export type VoiceAiReading = { intent: VoiceIntent | null; fields: VoiceAiField[] };
export type VoiceComparison = { key: VoiceFieldKey; rules: string | null; ai: string | null; agree: boolean };

/** The request for an optional second reading by the workspace's AI router. Only the transcript and the profile are sent. */
export function voiceAiPrompt(transcript: string, profile: VoiceProfile, callTime: Date | string) {
  const at = callTime instanceof Date ? callTime : new Date(callTime);
  const now = localNow(Number.isNaN(at.getTime()) ? new Date(0) : at, profile.timezone || 'Europe/Vilnius');
  const hours = VOICE_DAYS.map(day => `${day} ${profile.hours[day] === undefined ? 'not saved' : profile.hours[day]!.length ? profile.hours[day]!.join(', ') : 'closed'}`).join('; ');
  const system = [
    'You read one phone call transcript for a business and list what the caller asked for. The transcript may be Lithuanian or English.',
    'Use only what the caller said. Every value needs "quote": the exact words it came from, copied character for character from the transcript.',
    'Return JSON only: {"intent":"…","fields":[{"key":"…","value":"…","quote":"…"}]}.',
    `intent is one of: ${VOICE_INTENTS.join(', ')}.`,
    'keys: name; phone (digits, +370… for Lithuanian numbers); date (YYYY-MM-DD); time (HH:MM, 24-hour); partySize (a number);',
    'items ("2 × Item; 1 × Item" with the menu names); service (one of the services); notes (allergies and special requests).',
    'Leave out anything the caller did not say. Do not guess.',
  ].join('\n');
  const prompt = [
    `Business: ${profile.name} (${VOICE_VERTICAL_LABELS[profile.vertical]}).`,
    `Call received: ${DAY_NAMES[now.weekday]} ${now.year}-${String(now.month).padStart(2, '0')}-${String(now.day).padStart(2, '0')} ${hhmm(now.minutes)} (${profile.timezone}).`,
    `Opening hours: ${hours}.`,
    `${profile.vertical === 'restaurant' ? 'Menu' : 'Services'}: ${profile.vocabulary.slice(0, 120).join('; ') || 'not saved'}.`,
    '',
    'Transcript:',
    String(transcript).slice(0, VOICE_TRANSCRIPT_MAX),
  ].join('\n');
  return { system, prompt };
}

const squash = (text: string) => foldSameLength(text).replace(/\s+/g, ' ').trim();
const FORMATS: Partial<Record<VoiceFieldKey, (value: string) => string | null>> = {
  date: value => /^\d{4}-\d{2}-\d{2}$/.test(value) && validDay(...(value.split('-').map(Number) as [number, number, number])) ? value : null,
  time: value => { const match = /^(\d{1,2}):(\d{2})$/.exec(value); return match && Number(match[1]) < 24 && Number(match[2]) < 60 ? `${match[1].padStart(2, '0')}:${match[2]}` : null; },
  partySize: value => /^\d{1,3}$/.test(value) && Number(value) >= 1 && Number(value) <= 500 ? String(Number(value)) : null,
  phone: value => { const digits = value.replace(/[\s\-().]/g, ''); return /^\+?\d{7,15}$/.test(digits) ? digits : null; },
};

/** Parses the AI's answer. Throws when it is not a JSON object (the router then records the attempt as rejected).
 * A value is kept only with a quote that really is in the transcript and only in the expected format. */
export function parseVoiceAiReading(text: string, transcript: string): VoiceAiReading {
  const cleaned = String(text ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let value: unknown;
  try { value = JSON.parse(cleaned); } catch { throw new Error('The AI route did not return JSON.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('The AI route did not return a JSON object.');
  const raw = value as { intent?: unknown; fields?: unknown };
  const intent = VOICE_INTENTS.includes(raw.intent as VoiceIntent) ? raw.intent as VoiceIntent : null;
  const heard = squash(transcript);
  const fields: VoiceAiField[] = [];
  for (const item of Array.isArray(raw.fields) ? raw.fields.slice(0, 20) : []) {
    if (!item || typeof item !== 'object') continue;
    const { key, value: fieldValue, quote } = item as Record<string, unknown>;
    if (typeof key !== 'string' || key === 'intent' || !VOICE_FIELDS.includes(key as VoiceFieldKey) || fields.some(existing => existing.key === key)) continue;
    if (typeof quote !== 'string' || !quote.trim() || quote.length > 300 || !heard.includes(squash(quote))) continue;
    const text = typeof fieldValue === 'number' ? String(fieldValue) : typeof fieldValue === 'string' ? fieldValue.trim().slice(0, 200) : '';
    if (!text) continue;
    const format = FORMATS[key as VoiceFieldKey];
    const checked = format ? format(text) : text;
    if (!checked) continue;
    fields.push({ key: key as VoiceAiField['key'], value: checked, quote: quote.trim() });
  }
  return { intent, fields };
}

const comparable = (key: VoiceFieldKey, value: string | null) => {
  if (value === null) return null;
  if (key === 'phone') return value.replace(/^\+370/, '8').replace(/\D/g, '');
  return squash(value).replace(/\s*×\s*/g, 'x');
};
/** Field by field, where the rules and the AI agree. */
export function compareVoiceReadings(reading: VoiceReading, ai: VoiceAiReading): VoiceComparison[] {
  const keys = VOICE_FIELDS.filter(key => key === 'intent' || reading.fields.some(item => item.key === key) || ai.fields.some(item => item.key === key));
  return keys.map(key => {
    const rules = key === 'intent' ? reading.intent : reading.fields.find(item => item.key === key)?.value ?? null;
    const aiValue = key === 'intent' ? ai.intent : ai.fields.find(item => item.key === key)?.value ?? null;
    return { key, rules, ai: aiValue, agree: comparable(key, rules) === comparable(key, aiValue) };
  });
}
