import type {
  ContentArtifact,
  ContentArtifactStatus,
  CopyQualityContext,
  RepositoryScope,
  VoiceLearningSource,
  VoiceLearningSourceKind,
  VoiceMatchFinding,
  VoiceMatchResult,
  VoiceProfile,
  VoiceProfilePresetId,
  VoiceProfileResolution,
  VoiceProfileScope,
  VoiceTextFeatures,
} from "./types.ts";
import type { ContentIntelligenceRepositories } from "./repositories.ts";

export const VOICE_PROFILE_ENGINE_VERSION = "csi-voice-profile-v1" as const;
export const SUPPORTED_VOICE_LANGUAGES = ["en", "lt"] as const;

type SupportedLanguage = (typeof SUPPORTED_VOICE_LANGUAGES)[number];

type ProfileDimensionOverrides = Partial<Pick<
  VoiceProfile,
  | "formality"
  | "directness"
  | "warmth"
  | "salesPressure"
  | "technicalDepth"
  | "preferredTerms"
  | "avoidedTerms"
  | "sentencePreferences"
  | "ctaStyle"
  | "voiceNotes"
>>;

export type CreateVoiceProfileRevisionInput = {
  workspaceId: string;
  businessId: string | null;
  scope: VoiceProfileScope;
  language: string;
  profileKey?: string;
  previousProfile?: VoiceProfile | null;
  sources?: VoiceLearningSource[];
  overrides?: ProfileDimensionOverrides;
  reason: string;
  presetId?: VoiceProfilePresetId | null;
  now?: () => string;
  idFactory?: (profileKey: string, version: number) => string;
};

export type ResolveVoiceProfileInput = {
  workspaceId: string;
  businessId: string;
  language: string;
  explicitProfileId?: string | null;
  preferOperatorProfile?: boolean;
  presetId?: VoiceProfilePresetId;
};

export class VoiceProfileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VoiceProfileError";
  }
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
const norm = (value: string) => value.normalize("NFKC").trim();
const lower = (value: string) => norm(value).toLocaleLowerCase();
const unique = (values: readonly string[] = []) => [...new Set(values.map(norm).filter(Boolean))];

export function normalizeVoiceLanguage(language: string): string {
  const raw = lower(language).replace(/_/g, "-");
  return raw.split("-")[0] || raw;
}

export function isSupportedVoiceLanguage(language: string): language is SupportedLanguage {
  return (SUPPORTED_VOICE_LANGUAGES as readonly string[]).includes(normalizeVoiceLanguage(language));
}

const SENTENCE_RE = /[^.!?\n]+(?:[.!?]+|$)/g;
const WORD_RE = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;

const EN_STOP = new Set("the and for with this that from your you our are was were have has had but not can will would could should into about their they them then than when where what who how a an to of in on is it as at be by or if we i my me us do does did so very more most less some any all one two get make help use using".split(" "));
const LT_STOP = new Set("ir kad yra su jūsų jus jūs mes mūsų tai kaip kas kur kada buvo bus gali galima nuo apie dėl per į iš už ant ar bet ne taip labai daugiau mažiau kurie kuri kuris šis ši tas ta savo jums mus aš mano būti padėti".split(" "));

const WARM_EN = /\b(?:thank|thanks|welcome|glad|appreciate|happy to|pleased|kindly|please)\b/gi;
const WARM_LT = /\b(?:ačiū|dėkoj|malonu|kviečiame|prašome|mielai|džiaugiamės)\b/giu;
const PRESSURE_EN = /\b(?:urgent|act now|today only|limited time|must|immediately|don't miss|last chance)\b/gi;
const PRESSURE_LT = /\b(?:skubiai|veikite dabar|tik šiandien|ribotą laiką|būtina|nedelsiant|paskutinė galimybė)\b/giu;
const HEDGE_EN = /\b(?:maybe|perhaps|might|could|possibly|seems?|appears?|I think|I believe)\b/gi;
const HEDGE_LT = /\b(?:galbūt|galėtų|gali būti|tikėtina|panašu|atrodo|manau)\b/giu;
const TECH_EN = /\b(?:api|schema|metric|evidence|conversion|analytics|serp|seo|json|sql|http|dataset|latency|repository|runtime|indexing)\b/gi;
const TECH_LT = /\b(?:schema|metrika|įrodymai|konversij|analitik|seo|duomen|indeksav|rodikl|technin|paieškos konsol)\w*/giu;
const CTA_EN = /\b(?:reply|book|schedule|call|send|review|see|start|reserve|contact|try|open)\b/gi;
const CTA_LT = /\b(?:atrašykite|rezervuokite|susisiekite|parašykite|peržiūrėkite|pradėkite|užsakykite|skambinkite)\b/giu;

function matchCount(text: string, re: RegExp): number {
  const flags = re.flags.includes("g") ? re.flags : `${re.flags}g`;
  const copy = new RegExp(re.source, flags);
  return [...text.matchAll(copy)].length;
}

function sentenceList(text: string): string[] {
  return [...text.matchAll(SENTENCE_RE)].map((m) => m[0].trim()).filter(Boolean);
}

function wordList(text: string): string[] {
  return text.match(WORD_RE) || [];
}

function standardDeviation(values: number[]): number {
  if (values.length <= 1) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
}

export function analyzeVoiceText(text: string, language: string): VoiceTextFeatures {
  const lang = normalizeVoiceLanguage(language);
  const source = norm(text);
  const sentences = sentenceList(source);
  const words = wordList(source);
  const lengths = sentences.map((sentence) => wordList(sentence).length).filter(Boolean);
  const totalWords = Math.max(1, words.length);
  const avgSentenceWords = lengths.length ? lengths.reduce((a, b) => a + b, 0) / lengths.length : 0;
  const variation = lengths.length ? standardDeviation(lengths) / Math.max(1, avgSentenceWords) : 0;
  const fragments = lengths.filter((n) => n > 0 && n <= 4).length;
  const contractions = lang === "en" ? (source.match(/\b[\p{L}]+['’](?:t|re|ve|ll|d|m|s)\b/giu) || []).length : 0;
  const questions = (source.match(/\?/g) || []).length;
  const exclamations = (source.match(/!/g) || []).length;
  const firstPerson = lang === "lt"
    ? matchCount(source, /\b(?:aš|mes|mano|mūsų|man|mums)\b/giu)
    : matchCount(source, /\b(?:i|we|my|our|me|us)\b/gi);
  const secondPerson = lang === "lt"
    ? matchCount(source, /\b(?:jūs|jūsų|jums|jus|tavo|tau)\b/giu)
    : matchCount(source, /\b(?:you|your|yours)\b/gi);
  const warm = matchCount(source, lang === "lt" ? WARM_LT : WARM_EN);
  const pressure = matchCount(source, lang === "lt" ? PRESSURE_LT : PRESSURE_EN);
  const hedge = matchCount(source, lang === "lt" ? HEDGE_LT : HEDGE_EN);
  const technical = matchCount(source, lang === "lt" ? TECH_LT : TECH_EN) + (source.match(/\b[A-Z]{2,8}\b/g) || []).length + (source.match(/\b\d+(?:[.,]\d+)?%?\b/g) || []).length;
  const cta = matchCount(source, lang === "lt" ? CTA_LT : CTA_EN);
  const avgWordLength = words.length ? words.reduce((sum, word) => sum + word.length, 0) / words.length : 0;

  const contractionRate = clamp01(contractions / Math.max(1, sentences.length));
  const formality = clamp01(
    0.40
      + Math.min(0.22, Math.max(0, avgSentenceWords - 10) / 60)
      + Math.min(0.18, Math.max(0, avgWordLength - 4.5) / 12)
      - contractionRate * 0.28
      - Math.min(0.12, exclamations / Math.max(1, sentences.length) * 0.12),
  );
  const directness = clamp01(
    0.48
      + Math.min(0.32, cta / Math.max(1, sentences.length) * 0.18)
      - Math.min(0.26, hedge / Math.max(1, sentences.length) * 0.16)
      + Math.min(0.08, secondPerson / totalWords * 5),
  );
  const warmth = clamp01(0.32 + Math.min(0.42, warm / Math.max(1, sentences.length) * 0.24) + Math.min(0.2, secondPerson / totalWords * 4));
  const salesPressure = clamp01(0.14 + Math.min(0.55, pressure / Math.max(1, sentences.length) * 0.35) + Math.min(0.16, exclamations / Math.max(1, sentences.length) * 0.10));
  const technicalDepth = clamp01(0.18 + Math.min(0.72, technical / totalWords * 8));

  return {
    sentenceCount: sentences.length,
    wordCount: words.length,
    averageSentenceWords: avgSentenceWords,
    sentenceLengthVariation: clamp01(variation),
    fragmentRate: clamp01(fragments / Math.max(1, sentences.length)),
    contractionRate,
    questionRate: clamp01(questions / Math.max(1, sentences.length)),
    exclamationRate: clamp01(exclamations / Math.max(1, sentences.length)),
    firstPersonRate: clamp01(firstPerson / totalWords),
    secondPersonRate: clamp01(secondPerson / totalWords),
    formality,
    directness,
    warmth,
    salesPressure,
    technicalDepth,
  };
}

function sourceEligibility(source: VoiceLearningSource, workspaceId: string, businessId: string | null, language: string): string | null {
  if (!source?.id) return "Voice source id is required.";
  if (!norm(source.text || "")) return `Voice source ${source.id} has no text.`;
  if (normalizeVoiceLanguage(source.language) !== normalizeVoiceLanguage(language)) return `Voice source ${source.id} language does not match the target profile language.`;
  if (source.workspaceId && source.workspaceId !== workspaceId) return `Voice source ${source.id} belongs to another workspace.`;
  if (businessId === null && source.businessId) return `Business-scoped source ${source.id} cannot train a workspace/operator voice profile.`;
  if (source.businessId && businessId && source.businessId !== businessId) return `Voice source ${source.id} belongs to another business.`;

  const status = source.artifactStatus as ContentArtifactStatus | undefined;
  switch (source.kind) {
    case "approved-copy":
      return source.approvedByOperator || ["approved", "sent", "published"].includes(status || "")
        ? null
        : `Approved-copy source ${source.id} is not approved.`;
    case "sent-outreach":
      return status === "sent" ? null : `Sent-outreach source ${source.id} must reference a sent artifact.`;
    case "published-content":
      return status === "published" ? null : `Published-content source ${source.id} must reference a published artifact.`;
    case "operator-edit":
      return source.approvedByOperator ? null : `Operator-edit source ${source.id} must be explicitly approved.`;
    case "rejected-draft":
    case "unapproved-generated":
    case "competitor-copy":
    case "raw-scraped-copy":
      return `Voice source ${source.id} uses forbidden learning kind ${source.kind}.`;
    default:
      return `Voice source ${source.id} has unsupported learning kind.`;
  }
}

export function assertEligibleVoiceSources(sources: VoiceLearningSource[], workspaceId: string, businessId: string | null, language: string) {
  for (const source of sources) {
    const error = sourceEligibility(source, workspaceId, businessId, language);
    if (error) throw new VoiceProfileError(error);
  }
}

export function voiceLearningSourceFromArtifact(
  artifact: ContentArtifact,
  kind: "approved-copy" | "sent-outreach" | "published-content",
  options: { id?: string; language?: string; text?: string; weight?: number } = {},
): VoiceLearningSource {
  return {
    id: options.id || `voice-source:${artifact.id}`,
    kind,
    text: options.text ?? artifact.bodyText,
    language: normalizeVoiceLanguage(options.language || artifact.briefSnapshot?.language || "en"),
    workspaceId: artifact.workspaceId,
    businessId: artifact.businessId,
    artifactId: artifact.id,
    artifactStatus: artifact.status,
    ...(options.weight === undefined ? {} : { weight: options.weight }),
  };
}

const SOURCE_WEIGHTS: Record<Exclude<VoiceLearningSourceKind, "rejected-draft" | "unapproved-generated" | "competitor-copy" | "raw-scraped-copy">, number> = {
  "approved-copy": 0.8,
  "sent-outreach": 0.9,
  "published-content": 1,
  "operator-edit": 1.1,
};

function sourceWeight(source: VoiceLearningSource): number {
  const base = SOURCE_WEIGHTS[source.kind as keyof typeof SOURCE_WEIGHTS] || 0;
  return Math.max(0.1, Math.min(2, source.weight ?? base));
}

function weightedFeatures(sources: VoiceLearningSource[], language: string): VoiceTextFeatures | null {
  if (!sources.length) return null;
  const rows = sources.map((source) => ({ features: analyzeVoiceText(source.text, language), weight: sourceWeight(source) }));
  const total = rows.reduce((sum, row) => sum + row.weight, 0) || 1;
  const weighted = (key: keyof VoiceTextFeatures) => rows.reduce((sum, row) => sum + Number(row.features[key]) * row.weight, 0) / total;
  return {
    sentenceCount: Math.round(weighted("sentenceCount")),
    wordCount: Math.round(weighted("wordCount")),
    averageSentenceWords: weighted("averageSentenceWords"),
    sentenceLengthVariation: weighted("sentenceLengthVariation"),
    fragmentRate: weighted("fragmentRate"),
    contractionRate: weighted("contractionRate"),
    questionRate: weighted("questionRate"),
    exclamationRate: weighted("exclamationRate"),
    firstPersonRate: weighted("firstPersonRate"),
    secondPersonRate: weighted("secondPersonRate"),
    formality: weighted("formality"),
    directness: weighted("directness"),
    warmth: weighted("warmth"),
    salesPressure: weighted("salesPressure"),
    technicalDepth: weighted("technicalDepth"),
  };
}

function sentencePreference(features: VoiceTextFeatures): VoiceProfile["sentencePreferences"] {
  const avg = features.averageSentenceWords;
  const averageLength = features.sentenceLengthVariation >= 0.48
    ? "mixed"
    : avg <= 11 ? "short" : avg >= 22 ? "long" : "medium";
  return {
    averageLength,
    fragmentsAllowed: features.fragmentRate >= 0.18,
    contractionsAllowed: features.contractionRate >= 0.08,
  };
}

function ctaStyle(features: VoiceTextFeatures): VoiceProfile["ctaStyle"] {
  if (features.salesPressure >= 0.62 && features.directness >= 0.65) return "transactional";
  if (features.directness >= 0.72) return "direct";
  if (features.warmth >= 0.52) return "consultative";
  return "soft";
}

function topVocabulary(sources: VoiceLearningSource[], language: string): string[] {
  const stop = normalizeVoiceLanguage(language) === "lt" ? LT_STOP : EN_STOP;
  const counts = new Map<string, number>();
  for (const source of sources) {
    for (const word of wordList(lower(source.text))) {
      if (word.length < 4 || word.length > 28 || stop.has(word) || /^\d/.test(word)) continue;
      counts.set(word, (counts.get(word) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([word]) => word);
}

const PRESETS: Record<VoiceProfilePresetId, Omit<ProfileDimensionOverrides, "voiceNotes"> & { voiceNotes: string[] }> = {
  "direct-commercial": {
    formality: 0.52, directness: 0.84, warmth: 0.48, salesPressure: 0.34, technicalDepth: 0.38,
    preferredTerms: [], avoidedTerms: [],
    sentencePreferences: { averageLength: "short", fragmentsAllowed: false, contractionsAllowed: true },
    ctaStyle: "direct", voiceNotes: ["Lead with the specific commercial point and one clear next action."],
  },
  consultative: {
    formality: 0.58, directness: 0.62, warmth: 0.72, salesPressure: 0.18, technicalDepth: 0.40,
    preferredTerms: [], avoidedTerms: [],
    sentencePreferences: { averageLength: "medium", fragmentsAllowed: false, contractionsAllowed: true },
    ctaStyle: "consultative", voiceNotes: ["Explain the reasoning, keep pressure low, and invite a concrete next step."],
  },
  "technical-evidence-first": {
    formality: 0.72, directness: 0.70, warmth: 0.34, salesPressure: 0.10, technicalDepth: 0.90,
    preferredTerms: [], avoidedTerms: [],
    sentencePreferences: { averageLength: "medium", fragmentsAllowed: false, contractionsAllowed: false },
    ctaStyle: "consultative", voiceNotes: ["Prefer measured facts, mechanisms, constraints, and explicit uncertainty."],
  },
  "warm-local-business": {
    formality: 0.45, directness: 0.64, warmth: 0.88, salesPressure: 0.18, technicalDepth: 0.22,
    preferredTerms: [], avoidedTerms: [],
    sentencePreferences: { averageLength: "medium", fragmentsAllowed: true, contractionsAllowed: true },
    ctaStyle: "soft", voiceNotes: ["Use warm, practical language that sounds natural for a local business."],
  },
  "premium-minimal": {
    formality: 0.76, directness: 0.76, warmth: 0.40, salesPressure: 0.12, technicalDepth: 0.34,
    preferredTerms: [], avoidedTerms: [],
    sentencePreferences: { averageLength: "short", fragmentsAllowed: false, contractionsAllowed: false },
    ctaStyle: "soft", voiceNotes: ["Keep wording restrained, precise, and sparse."],
  },
};

function localizedPresetTerms(presetId: VoiceProfilePresetId, language: string) {
  const lang = normalizeVoiceLanguage(language);
  const avoided = lang === "lt"
    ? ["revoliucinis", "žaidimo taisykles keičiantis", "pakelti į kitą lygį"]
    : ["revolutionary", "game-changing", "take it to the next level"];
  const preferred = presetId === "technical-evidence-first"
    ? (lang === "lt" ? ["įrodymai", "duomenys", "išmatuota"] : ["evidence", "measured", "data"])
    : [];
  return { preferred, avoided };
}

export function createPresetVoiceProfile(presetId: VoiceProfilePresetId, language: string): VoiceProfile {
  const lang = normalizeVoiceLanguage(language);
  if (!isSupportedVoiceLanguage(lang)) throw new VoiceProfileError(`Unsupported P0 voice language: ${language}.`);
  const preset = PRESETS[presetId];
  const terms = localizedPresetTerms(presetId, lang);
  return {
    id: `preset:${presetId}:${lang}`,
    profileKey: `preset:${presetId}:${lang}`,
    workspaceId: "__preset__",
    businessId: null,
    scope: "workspace",
    language: lang,
    version: 1,
    formality: preset.formality!,
    directness: preset.directness!,
    warmth: preset.warmth!,
    salesPressure: preset.salesPressure!,
    technicalDepth: preset.technicalDepth!,
    preferredTerms: unique([...(preset.preferredTerms || []), ...terms.preferred]),
    avoidedTerms: unique([...(preset.avoidedTerms || []), ...terms.avoided]),
    sentencePreferences: preset.sentencePreferences!,
    ctaStyle: preset.ctaStyle!,
    voiceNotes: preset.voiceNotes,
    sourceArtifactIds: [],
    derivation: {
      origin: "preset-seeded",
      reason: "Built-in Growth OS voice preset fallback.",
      parentProfileId: null,
      presetId,
      sourceIds: [],
      sourceKinds: [],
    },
    createdAt: "1970-01-01T00:00:00.000Z",
    updatedAt: "1970-01-01T00:00:00.000Z",
  };
}

function blend(previous: number | undefined, observed: number | undefined, previousWeight = 2): number {
  if (observed === undefined) return clamp01(previous ?? 0.5);
  if (previous === undefined) return clamp01(observed);
  return clamp01((previous * previousWeight + observed) / (previousWeight + 1));
}

function defaultProfileKey(workspaceId: string, businessId: string | null, scope: VoiceProfileScope, language: string) {
  return `voice:${workspaceId}:${scope}:${businessId || "default"}:${normalizeVoiceLanguage(language)}`;
}

export function createVoiceProfileRevision(input: CreateVoiceProfileRevisionInput): VoiceProfile {
  const language = normalizeVoiceLanguage(input.language);
  if (!isSupportedVoiceLanguage(language)) throw new VoiceProfileError(`Unsupported P0 voice language: ${input.language}.`);
  if (!input.workspaceId) throw new VoiceProfileError("workspaceId is required.");
  if (!norm(input.reason || "")) throw new VoiceProfileError("Voice profile revision reason is required.");
  if (input.scope === "business" && !input.businessId) throw new VoiceProfileError("Business voice profiles require businessId.");
  if (input.scope !== "business" && input.businessId) throw new VoiceProfileError(`${input.scope} voice profiles must not bind to a businessId.`);

  const sources = input.sources || [];
  assertEligibleVoiceSources(sources, input.workspaceId, input.businessId, language);

  const previous = input.previousProfile || null;
  const profileKey = input.profileKey || previous?.profileKey || defaultProfileKey(input.workspaceId, input.businessId, input.scope, language);
  if (previous) {
    if (previous.profileKey !== profileKey) throw new VoiceProfileError("Previous voice profile belongs to another lineage.");
    if (previous.workspaceId !== input.workspaceId || previous.businessId !== input.businessId || previous.scope !== input.scope) throw new VoiceProfileError("Previous voice profile scope does not match the requested revision.");
    if (normalizeVoiceLanguage(previous.language) !== language) throw new VoiceProfileError("Previous voice profile language does not match the requested revision.");
  }

  const presetId = input.presetId || previous?.derivation?.presetId || "consultative";
  const preset = createPresetVoiceProfile(presetId, language);
  const observed = weightedFeatures(sources, language);
  const base = previous || preset;
  const overrides = input.overrides || {};
  const version = (previous?.version || 0) + 1;
  const now = input.now?.() || new Date().toISOString();
  const sourceTerms = topVocabulary(sources, language);
  const sourceArtifactIds = unique([
    ...(previous?.sourceArtifactIds || []),
    ...sources.map((source) => source.artifactId || "").filter(Boolean),
  ]);

  const profile: VoiceProfile = {
    id: input.idFactory?.(profileKey, version) || `${profileKey}:v${version}`,
    profileKey,
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    scope: input.scope,
    language,
    version,
    formality: clamp01(overrides.formality ?? blend(base.formality, observed?.formality)),
    directness: clamp01(overrides.directness ?? blend(base.directness, observed?.directness)),
    warmth: clamp01(overrides.warmth ?? blend(base.warmth, observed?.warmth)),
    salesPressure: clamp01(overrides.salesPressure ?? blend(base.salesPressure, observed?.salesPressure)),
    technicalDepth: clamp01(overrides.technicalDepth ?? blend(base.technicalDepth, observed?.technicalDepth)),
    preferredTerms: unique(overrides.preferredTerms ?? [...base.preferredTerms, ...sourceTerms]),
    avoidedTerms: unique(overrides.avoidedTerms ?? base.avoidedTerms),
    sentencePreferences: overrides.sentencePreferences || (observed ? sentencePreference(observed) : base.sentencePreferences),
    ctaStyle: overrides.ctaStyle || (observed ? ctaStyle(observed) : base.ctaStyle),
    voiceNotes: unique(overrides.voiceNotes ?? base.voiceNotes),
    sourceArtifactIds,
    derivation: {
      origin: sources.length ? "derived" : "explicit",
      reason: norm(input.reason),
      parentProfileId: previous?.id || null,
      presetId,
      sourceIds: sources.map((source) => source.id),
      sourceKinds: unique(sources.map((source) => source.kind)) as VoiceLearningSourceKind[],
    },
    createdAt: now,
    updatedAt: now,
  };
  return profile;
}

export async function persistVoiceProfileRevision(
  repositories: ContentIntelligenceRepositories,
  profile: VoiceProfile,
): Promise<void> {
  const scope: RepositoryScope = profile.businessId
    ? { workspaceId: profile.workspaceId, businessId: profile.businessId }
    : { workspaceId: profile.workspaceId };
  await repositories.voiceProfiles.insert(scope, profile);
}

function highestVersion(profiles: VoiceProfile[]): VoiceProfile | null {
  return [...profiles].sort((a, b) => b.version - a.version || b.updatedAt.localeCompare(a.updatedAt))[0] || null;
}

export async function resolveVoiceProfile(
  repositories: ContentIntelligenceRepositories,
  input: ResolveVoiceProfileInput,
): Promise<VoiceProfileResolution> {
  const language = normalizeVoiceLanguage(input.language);
  if (!isSupportedVoiceLanguage(language)) throw new VoiceProfileError(`Unsupported P0 voice language: ${input.language}.`);
  const warnings: string[] = [];

  if (input.explicitProfileId) {
    const explicit = await repositories.voiceProfiles.getById({ workspaceId: input.workspaceId }, input.explicitProfileId);
    if (!explicit) throw new VoiceProfileError(`Explicit voice profile ${input.explicitProfileId} was not found in the workspace.`);
    if (explicit.businessId && explicit.businessId !== input.businessId) throw new VoiceProfileError("Explicit voice profile belongs to another business.");
    if (normalizeVoiceLanguage(explicit.language) !== language) throw new VoiceProfileError(`Explicit voice profile language ${explicit.language} does not match requested ${language}.`);
    return { profile: explicit, source: "explicit", status: "resolved", requestedLanguage: language, warnings };
  }

  const business = highestVersion(await repositories.voiceProfiles.list(
    { workspaceId: input.workspaceId },
    { businessId: input.businessId, scope: "business", language, limit: 100 },
  ));
  if (business) return { profile: business, source: "business", status: "resolved", requestedLanguage: language, warnings };

  if (input.preferOperatorProfile) {
    const operator = highestVersion(await repositories.voiceProfiles.list(
      { workspaceId: input.workspaceId },
      { businessId: null, scope: "operator", language, limit: 100 },
    ));
    if (operator) return { profile: operator, source: "operator", status: "resolved", requestedLanguage: language, warnings };
  }

  const workspace = highestVersion(await repositories.voiceProfiles.list(
    { workspaceId: input.workspaceId },
    { businessId: null, scope: "workspace", language, limit: 100 },
  ));
  if (workspace) return { profile: workspace, source: "workspace", status: "resolved", requestedLanguage: language, warnings };

  // Explicitly surface when there are profiles, but only in another language.
  const otherBusiness = await repositories.voiceProfiles.list(
    { workspaceId: input.workspaceId },
    { businessId: input.businessId, scope: "business", limit: 20 },
  );
  const otherWorkspace = await repositories.voiceProfiles.list(
    { workspaceId: input.workspaceId },
    { businessId: null, scope: "workspace", limit: 20 },
  );
  const mismatches = [...otherBusiness, ...otherWorkspace].filter((profile) => normalizeVoiceLanguage(profile.language) !== language);
  const preset = createPresetVoiceProfile(input.presetId || "consultative", language);
  if (mismatches.length) {
    warnings.push(`No ${language} voice profile exists; ${mismatches.length} profile(s) exist in another language and were not reused.`);
    return { profile: preset, source: "preset", status: "language-mismatch-fallback", requestedLanguage: language, warnings };
  }
  warnings.push(`No stored ${language} voice profile exists; Growth OS preset fallback is active.`);
  return { profile: preset, source: "preset", status: "preset-fallback", requestedLanguage: language, warnings };
}

function dimensionFinding(
  findings: VoiceMatchFinding[],
  code: VoiceMatchFinding["code"],
  label: string,
  observed: number,
  expected: number,
  tolerance = 0.28,
) {
  if (Math.abs(observed - expected) <= tolerance) return;
  findings.push({ code, severity: "review", message: `${label} differs from the selected voice profile (${observed.toFixed(2)} vs ${expected.toFixed(2)}).` });
}

function sentenceLengthTarget(preference: VoiceProfile["sentencePreferences"]["averageLength"]): [number, number] {
  if (preference === "short") return [0, 13];
  if (preference === "medium") return [10, 23];
  if (preference === "long") return [18, Infinity];
  return [0, Infinity];
}

export function evaluateVoiceMatch(text: string, profile: VoiceProfile, language = profile.language): VoiceMatchResult {
  const requestedLanguage = normalizeVoiceLanguage(language);
  const profileLanguage = normalizeVoiceLanguage(profile.language);
  const findings: VoiceMatchFinding[] = [];
  if (requestedLanguage !== profileLanguage) {
    findings.push({ code: "LANGUAGE_MISMATCH", severity: "review", message: `Draft language ${requestedLanguage} does not match voice profile language ${profileLanguage}.` });
    return { profileId: profile.id, requestedLanguage, profileLanguage, score: null, state: "review", observed: null, findings };
  }

  const observed = analyzeVoiceText(text, requestedLanguage);
  const targets = [profile.formality, profile.directness, profile.warmth, profile.salesPressure, profile.technicalDepth];
  const actual = [observed.formality, observed.directness, observed.warmth, observed.salesPressure, observed.technicalDepth];
  const dimensional = 1 - actual.reduce((sum, value, index) => sum + Math.abs(value - targets[index]), 0) / actual.length;

  const [minLen, maxLen] = sentenceLengthTarget(profile.sentencePreferences.averageLength);
  const sentenceScore = observed.averageSentenceWords >= minLen && observed.averageSentenceWords <= maxLen ? 1 : 0.62;
  if (sentenceScore < 1) findings.push({ code: "SENTENCE_LENGTH_DRIFT", severity: "review", message: `Average sentence length ${observed.averageSentenceWords.toFixed(1)} words does not match the ${profile.sentencePreferences.averageLength} preference.` });

  const source = lower(text);
  const preferredHits = profile.preferredTerms.filter((term) => source.includes(lower(term))).length;
  const preferredScore = profile.preferredTerms.length ? 0.78 + 0.22 * (preferredHits / profile.preferredTerms.length) : 1;
  if (profile.preferredTerms.length && preferredHits === 0) findings.push({ code: "PREFERRED_TERM_ABSENT", severity: "info", message: "No preferred vocabulary from the selected voice profile appears in the draft." });

  let avoidedPenalty = 0;
  for (const term of profile.avoidedTerms) {
    if (!source.includes(lower(term))) continue;
    avoidedPenalty += 0.12;
    findings.push({ code: "AVOIDED_TERM", severity: "review", message: `Draft uses avoided voice term “${term}”.`, term });
  }

  dimensionFinding(findings, "FORMALITY_DRIFT", "Formality", observed.formality, profile.formality);
  dimensionFinding(findings, "DIRECTNESS_DRIFT", "Directness", observed.directness, profile.directness);
  dimensionFinding(findings, "WARMTH_DRIFT", "Warmth", observed.warmth, profile.warmth);
  dimensionFinding(findings, "SALES_PRESSURE_DRIFT", "Sales pressure", observed.salesPressure, profile.salesPressure, 0.24);
  dimensionFinding(findings, "TECHNICAL_DEPTH_DRIFT", "Technical depth", observed.technicalDepth, profile.technicalDepth);

  const score = clamp01(dimensional * 0.7 + sentenceScore * 0.18 + preferredScore * 0.12 - avoidedPenalty);
  return {
    profileId: profile.id,
    requestedLanguage,
    profileLanguage,
    score,
    state: score >= 0.68 ? "pass" : "review",
    observed,
    findings,
  };
}

export function withVoiceMatchContext(
  context: CopyQualityContext,
  match: VoiceMatchResult,
): CopyQualityContext {
  return { ...context, voiceMatchScore: match.score };
}
