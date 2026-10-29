/**
 * Growth Decision scoring (phase D). Transparent, versioned, 0-100. These starting weights are a proposal to be calibrated
 * with outcomes (phase F), not validated values. A new scoring version is added beside the old one (never edited), so a
 * past score stays explainable.
 *
 * Rules: an unknown input is unknown, never zero; the score is computed over the known components only and marked
 * provisional, with the share of weight that was known (`coverage`). Confidence comes from coverage, evidence age and
 * provider disagreement. Risk is separate and a high score never cancels it.
 */
export type Component = "demand" | "commercialFit" | "achievability" | "margin" | "trend" | "strategicFit";
export interface ScoringVersion { id: string; weights: Record<Component, number>; status: "active" | "retired"; note: string }

export const SCORING_VERSIONS: ScoringVersion[] = [
  { id: "growth-score-v1", status: "active", weights: { demand: 25, commercialFit: 20, achievability: 20, margin: 15, trend: 10, strategicFit: 10 },
    note: "Starting weights from the Growth Decision plan (29 Oct 2026); not yet calibrated with outcomes." },
];
export const activeScoringVersion = () => SCORING_VERSIONS.find((v) => v.status === "active")!;

export interface KeywordInput { keyword: string; searchVolume: number | null; keywordDifficulty: number | null; mainIntent: string | null; monthly: Array<{ year: number; month: number; volume: number | null }>; observedAt: string; observationId: string | null }
export interface ScoreInputs {
  keywords: KeywordInput[];
  /** The business's best observed organic position for the target phrases, or null when not found / not observed. */
  ownPosition: number | null;
  /** Does the business actually offer what the phrases ask for? Unknown until the operator or owner says. */
  offers: "yes" | "no" | "unknown";
  /** Business-supplied or operator-assumed margin potential 0-100, null if unknown. Marked as an assumption. */
  margin: number | null;
  marginIsAssumption: boolean;
  strategicFit: number | null;
  /** Policy, claims, trademark, privacy: each blocks or needs review. */
  riskFlags: Array<{ kind: "trademark" | "claims" | "privacy" | "policy" | "other"; level: "review" | "block"; note: string }>;
  /** Second-opinion difficulty values per provider, kept separate; a large spread lowers confidence. */
  providerDifficulty?: Record<string, number>;
  now: string;
}

export interface ComponentResult { value: number | null; reason: string }
export interface ScoreResult {
  scoringVersion: string; weights: Record<Component, number>;
  components: Record<Component, ComponentResult>;
  score: number | null; coverage: number; provisional: boolean;
  confidence: "high" | "medium" | "low"; risk: "clear" | "review_required" | "blocked"; riskReasons: string[];
  missing: Component[];
}

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));
const round = (n: number) => Math.round(n * 10) / 10;

function demand(k: KeywordInput[]): ComponentResult {
  const known = k.filter((x) => x.searchVolume !== null);
  if (!known.length) return { value: null, reason: "No search volume known for the target phrases." };
  const total = known.reduce((n, x) => n + (x.searchVolume ?? 0), 0);
  // Log scale for local markets: 0 → 0, about 2,000 monthly searches or more → 100.
  return { value: round(clamp((Math.log10(total + 1) / Math.log10(2001)) * 100)), reason: `${total} monthly searches across ${known.length} of ${k.length} phrases (provider estimate).` };
}

function commercialFit(k: KeywordInput[], offers: ScoreInputs["offers"]): ComponentResult {
  if (offers === "no") return { value: 0, reason: "The business does not offer what these searches ask for." };
  const intents = k.map((x) => x.mainIntent).filter((x): x is string => Boolean(x));
  if (!intents.length && offers === "unknown") return { value: null, reason: "Neither search intent nor the business's offer is known." };
  const share = intents.length ? intents.filter((i) => i === "transactional" || i === "commercial").length / intents.length : null;
  const base = share === null ? 60 : 30 + share * 70;
  const value = offers === "yes" ? base : base * 0.7;
  return { value: round(clamp(value)), reason: `${share === null ? "Intent unknown" : `${Math.round(share * 100)}% commercial or transactional intent`}; offer ${offers === "yes" ? "confirmed" : "not yet confirmed"}.` };
}

function achievability(k: KeywordInput[], ownPosition: number | null): ComponentResult {
  const kd = k.map((x) => x.keywordDifficulty).filter((x): x is number => x !== null);
  if (!kd.length && ownPosition === null) return { value: null, reason: "Neither keyword difficulty nor the business's own position is known." };
  const fromKd = kd.length ? 100 - kd.reduce((a, b) => a + b, 0) / kd.length : null;
  const fromPos = ownPosition === null ? null : ownPosition <= 3 ? 90 : ownPosition <= 10 ? 75 : ownPosition <= 20 ? 55 : 40;
  const value = fromKd !== null && fromPos !== null ? fromKd * 0.6 + fromPos * 0.4 : (fromKd ?? fromPos)!;
  return { value: round(clamp(value)), reason: [fromKd !== null ? `average provider difficulty ${Math.round(100 - fromKd)} (provider scale)` : "", ownPosition !== null ? `own best position ${ownPosition}` : ""].filter(Boolean).join("; ") + "." };
}

function trend(k: KeywordInput[]): ComponentResult {
  // Sum per month across phrases, newest first; compare the last 3 months with the 3 before.
  const byMonth = new Map<string, number>();
  for (const x of k) for (const m of x.monthly) if (m.volume !== null) byMonth.set(`${m.year}-${String(m.month).padStart(2, "0")}`, (byMonth.get(`${m.year}-${String(m.month).padStart(2, "0")}`) ?? 0) + m.volume);
  const series = [...byMonth.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([, v]) => v);
  if (series.length < 6) return { value: null, reason: "Fewer than six months of history." };
  const recent = series.slice(0, 3).reduce((a, b) => a + b, 0), before = series.slice(3, 6).reduce((a, b) => a + b, 0);
  if (before === 0) return { value: recent > 0 ? 80 : 50, reason: "No searches in the earlier three months." };
  const change = (recent - before) / before;
  return { value: round(clamp(50 + change * 100)), reason: `Last three months ${change >= 0 ? "+" : ""}${Math.round(change * 100)}% against the three before (seasonality not removed).` };
}

export function scoreDecision(inputs: ScoreInputs, version: ScoringVersion = activeScoringVersion()): ScoreResult {
  const components: Record<Component, ComponentResult> = {
    demand: demand(inputs.keywords),
    commercialFit: commercialFit(inputs.keywords, inputs.offers),
    achievability: achievability(inputs.keywords, inputs.ownPosition),
    margin: inputs.margin === null ? { value: null, reason: "Margin potential not given." } : { value: clamp(inputs.margin), reason: inputs.marginIsAssumption ? "Operator assumption, not business data." : "Given by the business." },
    trend: trend(inputs.keywords),
    strategicFit: inputs.strategicFit === null ? { value: null, reason: "Strategic fit not assessed." } : { value: clamp(inputs.strategicFit), reason: "Operator assessment." },
  };
  const keys = Object.keys(version.weights) as Component[];
  const known = keys.filter((c) => components[c].value !== null);
  const totalWeight = keys.reduce((n, c) => n + version.weights[c], 0);
  const knownWeight = known.reduce((n, c) => n + version.weights[c], 0);
  const coverage = round((knownWeight / totalWeight) * 100);
  const score = knownWeight === 0 ? null : round(known.reduce((n, c) => n + components[c].value! * version.weights[c], 0) / knownWeight);
  // Confidence: share of weight known, evidence age, provider disagreement.
  const ages = inputs.keywords.map((k) => (Date.parse(inputs.now) - Date.parse(k.observedAt)) / 86_400_000).filter((d) => Number.isFinite(d));
  const stale = ages.length > 0 && Math.max(...ages) > 60;
  const pd = Object.values(inputs.providerDifficulty ?? {});
  const disagree = pd.length >= 2 && Math.max(...pd) - Math.min(...pd) > 25;
  let confidence: ScoreResult["confidence"] = coverage >= 80 ? "high" : coverage >= 50 ? "medium" : "low";
  if ((stale || disagree || inputs.marginIsAssumption) && confidence === "high") confidence = "medium";
  if (stale && disagree) confidence = "low";
  const riskReasons = inputs.riskFlags.map((f) => `${f.kind} (${f.level}): ${f.note}`);
  if (inputs.offers === "no") riskReasons.push("offer: the business does not offer this (review)");
  if (disagree) riskReasons.push(`provider difficulty disagrees: ${Object.entries(inputs.providerDifficulty!).map(([p, v]) => `${p} ${v}`).join(", ")} (validate, not averaged)`);
  const risk: ScoreResult["risk"] = inputs.riskFlags.some((f) => f.level === "block") ? "blocked" : riskReasons.length ? "review_required" : "clear";
  return { scoringVersion: version.id, weights: version.weights, components, score, coverage, provisional: known.length < keys.length, confidence, risk, riskReasons, missing: keys.filter((c) => components[c].value === null) };
}

/** What changes if one input is changed: the same inputs scored again with the change (for "what if" in the review). */
export function scoreWhatIf(inputs: ScoreInputs, change: Partial<Pick<ScoreInputs, "offers" | "margin" | "strategicFit" | "ownPosition">>) {
  const before = scoreDecision(inputs), after = scoreDecision({ ...inputs, ...change });
  return { before: before.score, after: after.score, delta: before.score === null || after.score === null ? null : round(after.score - before.score), coverageBefore: before.coverage, coverageAfter: after.coverage };
}
