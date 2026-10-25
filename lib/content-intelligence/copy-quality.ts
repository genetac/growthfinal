import type {
  ContentArtifact,
  CopyQualityContext,
  CopyQualityFinding,
  CopyQualityPolicy,
  CopyQualityReport,
  CopyQualityState,
} from "./types.ts";
import type { ContentIntelligenceRepositories } from "./repositories.ts";
import { getCopyQualityPolicy } from "./artifact-policy.ts";

export const COPY_QUALITY_ENGINE_VERSION = "csi-copy-quality-v1" as const;

type Sentence = { text: string; start: number; end: number };

type QualityInput = {
  text: string;
  context: CopyQualityContext;
  now?: () => string;
  idFactory?: () => string;
};

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const norm = (value: string) => value.normalize("NFKC").trim();
const lower = (value: string) => norm(value).toLocaleLowerCase();
const unique = (values: readonly string[] = []) => [...new Set(values.map(norm).filter(Boolean))];

const GENERIC_MARKETING_PATTERNS: Array<{ id: string; re: RegExp }> = [
  { id: "generic-digital-presence", re: /\b(?:improve|boost|enhance|transform)\s+(?:(?:your|their|the)\s+)?(?:digital|online)\s+presence\b/i },
  { id: "generic-drive-growth", re: /\b(?:drive|accelerate|unlock)\s+(?:sustainable\s+)?growth\b/i },
  { id: "generic-tailored-solutions", re: /\b(?:tailored|customized|bespoke)\s+(?:digital\s+)?solutions?\b/i },
  { id: "generic-next-level", re: /\b(?:take|bring)\s+(?:your\s+)?(?:business|brand)\s+to\s+the\s+next\s+level\b/i },
  { id: "generic-stand-out", re: /\bstand\s+out\s+(?:from|in)\s+(?:the\s+)?competition\b/i },
  { id: "generic-online-visibility", re: /\b(?:maximize|increase|improve|boost)\s+(?:your\s+)?online\s+visibility\b/i },
  { id: "generic-comprehensive", re: /\bcomprehensive\s+(?:strategy|solution|approach|services?)\b/i },
  { id: "generic-seamless", re: /\bseamless\s+(?:experience|journey|integration|solution)\b/i },
  { id: "generic-lt-online-visibility", re: /\b(?:pagerinti|padidinti|sustiprinti)\s+(?:jūsų\s+)?(?:matomumą|žinomumą)\s+internete\b/iu },
  { id: "generic-lt-business-growth", re: /\b(?:padėti|padedame)\s+(?:jūsų\s+)?verslui\s+augti\b/iu },
  { id: "generic-lt-tailored", re: /\b(?:individualūs|pritaikyti|personalizuoti)\s+sprendimai\b/iu },
  { id: "generic-lt-next-level", re: /\b(?:pakelti|perkelti)\s+(?:jūsų\s+)?verslą\s+į\s+kitą\s+lygį\b/iu },
  { id: "generic-lt-stand-out", re: /\bišsiskirti\s+iš\s+konkurentų\b/iu },
];

const EMPHASIS_PATTERNS: Array<{ id: string; re: RegExp; state: CopyQualityState }> = [
  { id: "unsupported-guarantee", re: /\b(?:guaranteed?|guarantees?)\b/i, state: "block" },
  { id: "unsupported-superiority", re: /\b(?:#\s*1|number\s+one|best[- ]in[- ]class|world[- ]class|industry[- ]leading|top[- ]ranked)\b/i, state: "block" },
  { id: "unsupported-certainty", re: /\b(?:will|definitely|certainly)\s+(?:increase|double|triple|boost|grow|generate)\b/i, state: "block" },
  { id: "inflated-praise", re: /\b(?:revolutionary|groundbreaking|game[- ]changing|unmatched|unparalleled)\b/i, state: "review" },
  { id: "unsupported-guarantee-lt", re: /\b(?:garantuojame|garantuotas|garantuota|garantuoti)\b/iu, state: "block" },
  { id: "unsupported-superiority-lt", re: /\b(?:geriausias|geriausia|lyderiaujantis|numeris\s+vienas)\b/iu, state: "block" },
  { id: "unsupported-certainty-lt", re: /\b(?:tikrai|neabejotinai)?\s*(?:padidins|padvigubins|išaugins)\s+(?:pardavimus|pajamas|srautą|konversijas)\b/iu, state: "block" },
];

const FAKE_AUTHORITY_PATTERNS: Array<{ id: string; re: RegExp }> = [
  { id: "unnamed-experts", re: /\b(?:experts|specialists|professionals)\s+(?:agree|say|recommend|believe)\b/i },
  { id: "unnamed-research", re: /\b(?:studies|research|reports|data)\s+(?:show|shows|prove|proves|suggest|suggests)\b/i },
  { id: "unnamed-industry", re: /\b(?:industry\s+(?:leaders|research|reports)|market\s+research)\s+(?:shows?|suggests?|proves?|confirms?)\b/i },
  { id: "unnamed-research-lt", re: /\b(?:tyrimai|duomenys|ataskaitos)\s+(?:rodo|įrodo|patvirtina|leidžia\s+teigti)\b/iu },
  { id: "unnamed-experts-lt", re: /\b(?:ekspertai|specialistai)\s+(?:teigia|sutaria|rekomenduoja|mano)\b/iu },
];

const MECHANICAL_PATTERNS: Array<{ id: string; re: RegExp }> = [
  { id: "rhetorical-contrast", re: /\b(?:this|it|the goal|the question)\s+(?:isn't|is not)\b[^.!?]{0,90}\b(?:it's|it is|but)\b/i },
  { id: "preface-filler", re: /^(?:here(?:'s| is)\s+(?:the|what)|let(?:'s| us)\s+(?:be clear|dive|start)|to be clear)\b/i },
  { id: "exclusive-insight", re: /\b(?:most people|everyone else|nobody)\s+(?:miss|misses|knows|understands|talks about)\b/i },
  { id: "dramatic-reveal", re: /\b(?:the key|the secret|the answer|the best part)\s*:\s*[a-z]/i },
  { id: "speculative-future-kicker", re: /\bthe future\b[^.!?]{0,80}\b(?:here|now|already|arrived)\b/i },
];

const OUTREACH_MANIPULATION: Array<{ id: string; re: RegExp; state: CopyQualityState }> = [
  { id: "fake-familiarity", re: /\b(?:i(?:'ve| have) been following|long[- ]time (?:reader|fan)|big fan of your|love your work)\b/i, state: "block" },
  { id: "fake-compliment", re: /\b(?:amazing|incredible|fantastic|insightful)\s+(?:article|post|content|website|work)\b/i, state: "review" },
  { id: "pressure-urgency", re: /\b(?:act now|limited time|don't miss out|before it's too late|urgent opportunity)\b/i, state: "review" },
  { id: "fake-familiarity-lt", re: /\b(?:seniai\s+seku\s+jūsų|esu\s+didelis\s+(?:jūsų\s+)?gerbėjas)\b/iu, state: "block" },
  { id: "fake-compliment-lt", re: /\b(?:puikus|nuostabus|įspūdingas)\s+(?:straipsnis|įrašas|turinys|puslapis)\b/iu, state: "review" },
  { id: "pressure-urgency-lt", re: /\b(?:veikite\s+dabar|nepraleiskite\s+progos|paskutinė\s+galimybė)\b/iu, state: "review" },
];

const AUTHORITY_RISK: Array<{ id: string; re: RegExp }> = [
  { id: "link-exchange", re: /\b(?:link exchange|exchange links|reciprocal link)\b/i },
  { id: "paid-link", re: /\b(?:buy|purchase|pay for|paid)\s+(?:a\s+)?(?:backlink|link placement|dofollow link)\b/i },
  { id: "pbn", re: /\b(?:private blog network|PBN)\b/ },
  { id: "dofollow-demand", re: /\bdo[- ]?follow\b/i },
  { id: "mass-guest-post", re: /\b(?:bulk|mass|scaled)\s+guest\s+post/i },
  { id: "link-exchange-lt", re: /\b(?:apsikeisti|keistis)\s+(?:atgalinėmis\s+)?nuorodomis\b/iu },
  { id: "paid-link-lt", re: /\b(?:pirkti|apmokėti|mokėti\s+už)\s+(?:atgalinę\s+)?nuorodą\b/iu },
];

const EMOJI_RE = /[\p{Extended_Pictographic}\u{FE0F}]/u;
const HEADING_RE = /^\s{0,3}(?:#{1,6}\s+|[A-Z][^\n]{1,80}:\s*$)/m;
const CTA_RE = /\b(?:book|schedule|reply|contact|call|email|send|request|reserve|download|see|review|start|try|visit|atsakyti|parašyti|atsiųsti|peržiūrėti|susisiekti|rezervuoti|atsiųsčiau|galėčiau)\b/giu;

function sentences(text: string): Sentence[] {
  const out: Sentence[] = [];
  const re = /[^.!?\n]+(?:[.!?]+|$)/g;
  for (const match of text.matchAll(re)) {
    const raw = match[0];
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const leading = raw.indexOf(trimmed);
    const start = (match.index || 0) + Math.max(0, leading);
    out.push({ text: trimmed, start, end: start + trimmed.length });
  }
  return out;
}

function words(text: string): string[] {
  return text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || [];
}

function countLiteralInsensitive(text: string, literal: string): number {
  const target = lower(literal);
  if (!target) return 0;
  let count = 0;
  let offset = 0;
  const source = lower(text);
  while (offset <= source.length - target.length) {
    const index = source.indexOf(target, offset);
    if (index === -1) break;
    count += 1;
    offset = index + target.length;
  }
  return count;
}

function finding(
  findings: CopyQualityFinding[],
  family: CopyQualityFinding["family"],
  ruleId: string,
  state: CopyQualityState,
  excerpt: string,
  explanation: string,
  suggestedAction: CopyQualityFinding["suggestedAction"],
  start?: number,
  end?: number,
) {
  findings.push({
    id: `cq_${String(findings.length + 1).padStart(3, "0")}_${ruleId}`,
    family,
    ruleId,
    state,
    excerpt: excerpt.slice(0, 280),
    explanation,
    suggestedAction,
    ...(start === undefined ? {} : { start }),
    ...(end === undefined ? {} : { end }),
  });
}

function sentenceHasSpecificity(sentence: string, terms: string[]): boolean {
  const source = lower(sentence);
  if (/\b\d+(?:[.,]\d+)?%?\b/.test(sentence)) return true;
  if (/https?:\/\//i.test(sentence) || /\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/i.test(sentence)) return true;
  return terms.some((term) => source.includes(lower(term)));
}

function genericSentence(sentence: string): string | null {
  for (const pattern of GENERIC_MARKETING_PATTERNS) {
    if (pattern.re.test(sentence)) return pattern.id;
  }
  return null;
}

function stateRank(state: CopyQualityState): number {
  return state === "block" ? 2 : state === "review" ? 1 : 0;
}

function maxState(a: CopyQualityState, b: CopyQualityState): CopyQualityState {
  return stateRank(a) >= stateRank(b) ? a : b;
}

function applyPolicy(
  policy: CopyQualityPolicy,
  metrics: {
    specificityScore: number;
    evidenceCoverage: number | null;
    voiceMatchScore: number | null;
    genericSentenceCount: number;
    repetitionFindings: number;
    manipulationRiskFindings: number;
    unsupportedFactualClaims: number;
    protectedSpanViolations: number;
  },
  findings: CopyQualityFinding[],
): CopyQualityState {
  let state: CopyQualityState = "pass";
  const addThreshold = (ruleId: string, next: CopyQualityState, explanation: string) => {
    state = maxState(state, next);
    finding(findings, "truth", ruleId, next, "", explanation, next === "block" ? "verify" : "rewrite");
  };

  if (metrics.unsupportedFactualClaims > policy.maxUnsupportedFactualClaims) {
    addThreshold("policy-unsupported-claims", "block", "Unsupported factual claims exceed the artifact policy limit.");
  }
  if (metrics.protectedSpanViolations > policy.maxProtectedSpanViolations) {
    finding(findings, "integrity", "policy-protected-span", "block", "", "Protected-span integrity violations block release.", "verify");
    state = "block";
  }
  if (metrics.specificityScore < policy.minimumSpecificity) {
    finding(findings, "specificity", "policy-specificity", "review", "", `Specificity ${metrics.specificityScore.toFixed(2)} is below the ${policy.minimumSpecificity.toFixed(2)} requirement.`, "rewrite");
    state = maxState(state, "review");
  }
  if (policy.minimumEvidenceCoverage !== null && metrics.evidenceCoverage !== null && metrics.evidenceCoverage < policy.minimumEvidenceCoverage) {
    finding(findings, "truth", "policy-evidence-coverage", "review", "", `Evidence coverage ${metrics.evidenceCoverage.toFixed(2)} is below the ${policy.minimumEvidenceCoverage.toFixed(2)} requirement.`, "verify");
    state = maxState(state, "review");
  }
  if (policy.minimumVoiceMatch !== null && metrics.voiceMatchScore !== null && metrics.voiceMatchScore < policy.minimumVoiceMatch) {
    finding(findings, "voice", "policy-voice-match", "review", "", `Voice match ${metrics.voiceMatchScore.toFixed(2)} is below the ${policy.minimumVoiceMatch.toFixed(2)} requirement.`, "rewrite");
    state = maxState(state, "review");
  }
  if (metrics.genericSentenceCount > policy.maxGenericSentences) {
    finding(findings, "generic-language", "policy-generic-count", "review", "", "Too many generic sentences remain for this artifact type.", "rewrite");
    state = maxState(state, "review");
  }
  if (metrics.repetitionFindings > policy.maxRepetitionFindings) {
    finding(findings, "repetition", "policy-repetition-count", "review", "", "Repetition findings exceed the artifact policy limit.", "rewrite");
    state = maxState(state, "review");
  }
  if (metrics.manipulationRiskFindings > policy.maxManipulationRiskFindings) {
    finding(findings, "outreach-safety", "policy-manipulation-count", "block", "", "Manipulation-risk language exceeds the artifact policy limit.", "remove");
    state = "block";
  }
  return state;
}

function isNegatedRisk(sentence: string, matched: string): boolean {
  const index = lower(sentence).indexOf(lower(matched));
  if (index < 0) return false;
  const prefix = lower(sentence).slice(Math.max(0, index - 42), index);
  return /(?:\bno\b|\bnot\b|\bnever\b|\bavoid\b|\bwithout\b|\bdo not\b|\bmust not\b|\bnegalima\b|\bvengti\b|\bnegarantuoja\b)\s*[^.!?]{0,25}$/.test(prefix);
}

export function evaluateCopyQuality(input: QualityInput): CopyQualityReport {
  if (!input?.context?.workspaceId || !input.context.businessId || !input.context.artifactId) {
    throw new TypeError("workspaceId, businessId and artifactId are required");
  }
  if (typeof input.text !== "string") throw new TypeError("text must be a string");

  const text = input.text.normalize("NFC");
  const policy = getCopyQualityPolicy(input.context.artifactType, input.context.policy || {});
  const findings: CopyQualityFinding[] = [];
  const sentenceList = sentences(text);
  const specificTerms = unique([
    ...(input.context.businessSpecificTerms || []),
    ...(input.context.competitorTerms || []),
    ...(input.context.exactKeywords || []),
    ...(input.context.cityTerms || []),
  ]);

  let genericSentenceCount = 0;
  let specificSentenceCount = 0;
  for (const sentence of sentenceList) {
    if (sentenceHasSpecificity(sentence.text, specificTerms)) specificSentenceCount += 1;
    const genericId = genericSentence(sentence.text);
    if (genericId) {
      genericSentenceCount += 1;
      finding(findings, "generic-language", genericId, "review", sentence.text, "This sentence is portable marketing language and should be replaced with a business-specific fact, mechanism, consequence, or judgment.", "rewrite", sentence.start, sentence.end);
    }
    for (const pattern of EMPHASIS_PATTERNS) {
      const match = sentence.text.match(pattern.re);
      if (!match || isNegatedRisk(sentence.text, match[0])) continue;
      finding(findings, "unsupported-emphasis", pattern.id, pattern.state, sentence.text, "Promotional certainty or superiority needs explicit support and should not be asserted by default.", pattern.state === "block" ? "verify" : "rewrite", sentence.start, sentence.end);
    }
    for (const pattern of FAKE_AUTHORITY_PATTERNS) {
      if (pattern.re.test(sentence.text)) finding(findings, "source-attribution", pattern.id, "review", sentence.text, "Unnamed authority is not auditable. Name the source or remove the attribution.", "verify", sentence.start, sentence.end);
    }
    for (const pattern of MECHANICAL_PATTERNS) {
      if (pattern.re.test(sentence.text)) finding(findings, "mechanical-pattern", pattern.id, "review", sentence.text, "The sentence uses a templated rhetorical pattern that weakens specificity or natural voice.", "rewrite", sentence.start, sentence.end);
    }
  }

  // Exact and near-exact repeated sentences.
  let repetitionFindings = 0;
  const sentenceKeys = new Map<string, Sentence[]>();
  for (const sentence of sentenceList) {
    const key = lower(sentence.text).replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ");
    if (key.length < 18) continue;
    const group = sentenceKeys.get(key) || [];
    group.push(sentence);
    sentenceKeys.set(key, group);
  }
  for (const group of sentenceKeys.values()) {
    if (group.length < 2) continue;
    repetitionFindings += 1;
    finding(findings, "repetition", "duplicate-sentence", "review", group[0].text, `The same sentence appears ${group.length} times.`, "rewrite", group[0].start, group[0].end);
  }

  const starts = new Map<string, Sentence[]>();
  for (const sentence of sentenceList) {
    const starter = words(lower(sentence.text)).slice(0, 2).join(" ");
    if (!starter || starter.split(" ").length < 2) continue;
    const group = starts.get(starter) || [];
    group.push(sentence);
    starts.set(starter, group);
  }
  for (const [starter, group] of starts) {
    if (group.length < 3) continue;
    repetitionFindings += 1;
    finding(findings, "repetition", "repeated-sentence-opening", "review", group[0].text, `Three or more sentences start with “${starter}”, creating a mechanical rhythm.`, "rewrite", group[0].start, group[0].end);
  }

  let manipulationRiskFindings = 0;
  if (["cold-email", "follow-up-email", "backlink-outreach", "sales-pitch"].includes(input.context.artifactType)) {
    for (const pattern of OUTREACH_MANIPULATION) {
      const match = text.match(pattern.re);
      if (!match) continue;
      manipulationRiskFindings += 1;
      finding(findings, "outreach-safety", pattern.id, pattern.state, match[0], "Outreach must not simulate a relationship, compliment, or urgency that is not established by evidence/context.", pattern.state === "block" ? "remove" : "rewrite", match.index, match.index === undefined ? undefined : match.index + match[0].length);
    }
  }

  if (["backlink-plan", "backlink-outreach"].includes(input.context.artifactType)) {
    for (const pattern of AUTHORITY_RISK) {
      const match = text.match(pattern.re);
      if (!match) continue;
      manipulationRiskFindings += 1;
      finding(findings, "authority-safety", pattern.id, "block", match[0], "Growth OS authority workflows are earned-first and do not permit manipulative link-acquisition language.", "remove", match.index, match.index === undefined ? undefined : match.index + match[0].length);
    }
  }

  let formatFindings = 0;
  if (!policy.allowEmoji && EMOJI_RE.test(text)) {
    formatFindings += 1;
    finding(findings, "format", "emoji-not-allowed", "review", text.match(EMOJI_RE)?.[0] || "emoji", "This artifact policy does not use emoji by default.", "remove");
  }
  if (!policy.allowHeadings && HEADING_RE.test(text)) {
    formatFindings += 1;
    finding(findings, "format", "headings-not-allowed", "review", text.match(HEADING_RE)?.[0] || "heading", "This short-form artifact should read as direct correspondence rather than a report.", "rewrite");
  }
  if (policy.requireSingleClearCta) {
    const ctas = text.match(CTA_RE) || [];
    if (ctas.length === 0) {
      formatFindings += 1;
      finding(findings, "format", "missing-cta", "review", "", "This artifact type requires one clear next action.", "rewrite");
    } else if (ctas.length > 3) {
      formatFindings += 1;
      finding(findings, "format", "cta-overload", "review", ctas.slice(0, 6).join(", "), "Too many action verbs compete for attention; keep one primary next action.", "rewrite");
    }
  }

  let seoRiskFindings = 0;
  const totalWords = Math.max(1, words(text).length);
  if (policy.maxExactKeywordDensity !== null) {
    for (const keyword of unique(input.context.exactKeywords || [])) {
      const occurrences = countLiteralInsensitive(text, keyword);
      if (!occurrences) continue;
      const keywordWords = Math.max(1, words(keyword).length);
      const density = (occurrences * keywordWords) / totalWords;
      if (density > policy.maxExactKeywordDensity) {
        seoRiskFindings += 1;
        finding(findings, "seo-safety", "exact-keyword-density", density > policy.maxExactKeywordDensity * 1.8 ? "block" : "review", keyword, `Exact keyword density ${(density * 100).toFixed(1)}% exceeds the ${(policy.maxExactKeywordDensity * 100).toFixed(1)}% policy threshold.`, "rewrite");
      }
    }
  }

  // Excessive repeated city/location token usage is a common local-SEO failure mode.
  for (const city of unique(input.context.cityTerms || [])) {
    const count = countLiteralInsensitive(text, city);
    if (count >= 6 && totalWords < 600) {
      seoRiskFindings += 1;
      finding(findings, "seo-safety", "location-repetition", "review", city, `Location name appears ${count} times in ${totalWords} words; verify that repetition is useful to the reader rather than search-engine filler.`, "rewrite");
    }
  }

  const specificityScore = sentenceList.length
    ? clamp01(
        sentenceList.reduce((score, sentence) => {
          if (sentenceHasSpecificity(sentence.text, specificTerms)) return score + 1;
          if (genericSentence(sentence.text)) return score + 0.05;
          return score + 0.35;
        }, 0) / sentenceList.length,
      )
    : 0;

  const unsupportedFactualClaims = Math.max(0, input.context.unsupportedFactualClaims || 0);
  const protectedSpanViolations = Math.max(0, input.context.protectedSpanViolations || 0);

  if (input.context.claimGroundingState === "block" || unsupportedFactualClaims > 0) {
    finding(findings, "truth", "claim-grounding-block", "block", "", "Claim grounding has release-blocking factual claims.", "verify");
  } else if (input.context.claimGroundingState === "review") {
    finding(findings, "truth", "claim-grounding-review", "review", "", "Claim grounding requires human review before release.", "verify");
  }
  if (input.context.protectedSpanIntegrityOk === false || protectedSpanViolations > 0) {
    finding(findings, "integrity", "protected-span-integrity", "block", "", "Protected values did not survive the rewrite exactly.", "verify");
  }

  let state: CopyQualityState = "pass";
  for (const item of findings) state = maxState(state, item.state);

  state = maxState(state, applyPolicy(policy, {
    specificityScore,
    evidenceCoverage: input.context.evidenceCoverage ?? null,
    voiceMatchScore: input.context.voiceMatchScore ?? null,
    genericSentenceCount,
    repetitionFindings,
    manipulationRiskFindings,
    unsupportedFactualClaims,
    protectedSpanViolations,
  }, findings));

  // Hard rule: deterministic block findings always dominate policy aggregation.
  if (findings.some((item) => item.state === "block")) state = "block";
  else if (findings.some((item) => item.state === "review")) state = "review";

  const now = input.now?.() || new Date().toISOString();
  const id = input.idFactory?.() || `quality_${input.context.artifactId}_${Date.parse(now) || 0}`;

  return {
    id,
    workspaceId: input.context.workspaceId,
    businessId: input.context.businessId,
    artifactId: input.context.artifactId,
    evaluatorVersion: COPY_QUALITY_ENGINE_VERSION,
    state,
    specificityScore,
    voiceMatchScore: input.context.voiceMatchScore ?? null,
    evidenceCoverage: input.context.evidenceCoverage ?? null,
    unsupportedFactualClaims,
    protectedSpanViolations,
    genericSentenceCount,
    repetitionFindings,
    manipulationRiskFindings,
    seoRiskFindings,
    formatFindings,
    policyId: policy.id,
    findings,
    evaluatedAt: now,
  };
}

export async function persistCopyQualityReport(
  repositories: ContentIntelligenceRepositories,
  report: CopyQualityReport,
): Promise<CopyQualityReport> {
  const scope = { workspaceId: report.workspaceId, businessId: report.businessId };
  const artifact = await repositories.artifacts.getById(scope, report.artifactId);
  if (!artifact) throw new Error(`Content artifact ${report.artifactId} does not exist in the active tenant/business scope.`);
  await repositories.quality.insert(scope, report);
  return report;
}

export function qualityContextFromArtifact(
  artifact: ContentArtifact,
  input: Omit<CopyQualityContext, "workspaceId" | "businessId" | "artifactId" | "artifactType"> = { language: "en" },
): CopyQualityContext {
  return {
    ...input,
    workspaceId: artifact.workspaceId,
    businessId: artifact.businessId,
    artifactId: artifact.id,
    artifactType: artifact.type,
  };
}
