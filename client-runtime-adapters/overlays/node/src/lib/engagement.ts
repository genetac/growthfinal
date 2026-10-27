/**
 * Engagement model shared by loyalty, customer profiles and win-back.
 *
 * Pure and database-free so it can be tested on its own. It makes the
 * restaurant kit usable by any business: customers earn from *activities*
 * (a purchase, a booking, a visit/check-in, a completed job, a membership
 * renewal or a referral), and each business type starts from a preset that
 * the owner can then edit in /admin.
 *
 * Old saved settings ({enabled, pointsPerEuro, stampGoal, welcomeBonus}) are
 * read as the restaurant preset, so an existing installation keeps earning
 * exactly as before until the owner changes something.
 */

export const ACTIVITY_KINDS = ["purchase", "booking", "visit", "job", "membership", "referral"] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
export const BUSINESS_TYPES = ["restaurant", "beauty", "fitness", "retail", "services", "trades", "health", "accommodation", "education", "events", "nonprofit", "general"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];
export type Lang = "lt" | "en";

export type EarnRule = { enabled: boolean; pointsPerUnit: number; pointsFlat: number; stamps: number };
export type SegmentRules = { regularCount: number; atRiskDays: number; lapsedDays: number };
export type CustomerSegment = "new" | "returning" | "regular" | "at-risk" | "lapsed";

export interface EngagementConfig {
  schema: 2;
  enabled: boolean;
  businessType: BusinessType;
  language: Lang;
  programName: string;
  pointsLabel: string;
  stampLabel: string;
  stampGoal: number;
  welcomeBonus: number;
  voucherPrefix: string;
  rules: Record<ActivityKind, EarnRule>;
  segments: SegmentRules;
  winback: { title: string; message: string };
  /** Mirror of rules.purchase.pointsPerUnit for older screens and the PHP port. */
  pointsPerEuro: number;
}

const L = {
  kinds: {
    lt: { purchase: "Pirkimas", booking: "Rezervacija / vizitas pagal laiką", visit: "Apsilankymas", job: "Atliktas darbas", membership: "Narystės pratęsimas", referral: "Rekomendacija" },
    en: { purchase: "Purchase", booking: "Booking / appointment", visit: "Visit / check-in", job: "Completed job", membership: "Membership renewal", referral: "Referral" },
  },
  types: {
    lt: { restaurant: "Restoranas / kavinė", beauty: "Grožio salonas", fitness: "Sporto klubas / studija", retail: "Parduotuvė", services: "Paslaugos", trades: "Meistrai / statyba", health: "Sveikatos priežiūra", accommodation: "Apgyvendinimas", education: "Mokymai / būreliai", events: "Renginiai", nonprofit: "Ne pelno organizacija", general: "Kita veikla" },
    en: { restaurant: "Restaurant / café", beauty: "Beauty salon", fitness: "Gym / studio", retail: "Shop", services: "Services", trades: "Trades / construction", health: "Healthcare", accommodation: "Accommodation", education: "Classes / education", events: "Events", nonprofit: "Non-profit", general: "Other business" },
  },
  segments: {
    lt: { new: "Naujas", returning: "Grįžtantis", regular: "Nuolatinis", "at-risk": "Gali prarasti", lapsed: "Nebegrįžta" },
    en: { new: "New", returning: "Returning", regular: "Regular", "at-risk": "At risk", lapsed: "Lapsed" },
  },
  defaults: {
    lt: { program: "Lojalumo programa", points: "taškai", stamp: "spaudas", title: "Seniai matėmės!", message: "Pasiilgome jūsų. Užsukite vėl — jūsų taškai ir dovanos laukia." },
    en: { program: "Rewards", points: "points", stamp: "stamp", title: "We miss you!", message: "It has been a while. Come back soon — your points and rewards are waiting." },
  },
} as const;

const R = (pointsPerUnit = 0, pointsFlat = 0, stamps = 0, enabled = true): EarnRule => ({ enabled, pointsPerUnit, pointsFlat, stamps });
const OFF = R(0, 0, 0, false);
type Preset = { rules: Partial<Record<ActivityKind, EarnRule>>; segments: SegmentRules; stampGoal: number; note?: { lt: string; en: string } };
/** Starting points only. Every value is editable; none is a market benchmark. */
export const PRESETS: Record<BusinessType, Preset> = {
  restaurant: { rules: { purchase: R(1, 0, 1) }, segments: { regularCount: 5, atRiskDays: 30, lapsedDays: 60 }, stampGoal: 8 },
  beauty: { rules: { booking: R(0, 10, 1), purchase: R(1), referral: R(0, 50) }, segments: { regularCount: 4, atRiskDays: 45, lapsedDays: 90 }, stampGoal: 6 },
  fitness: { rules: { visit: R(0, 2, 1), membership: R(0, 50), referral: R(0, 100) }, segments: { regularCount: 12, atRiskDays: 10, lapsedDays: 30 }, stampGoal: 10 },
  retail: { rules: { purchase: R(1, 0, 1), referral: R(0, 50) }, segments: { regularCount: 4, atRiskDays: 45, lapsedDays: 120 }, stampGoal: 10 },
  services: { rules: { job: R(1, 0, 1), booking: R(0, 5), referral: R(0, 100) }, segments: { regularCount: 3, atRiskDays: 120, lapsedDays: 365 }, stampGoal: 5 },
  trades: { rules: { job: R(1), referral: R(0, 200) }, segments: { regularCount: 2, atRiskDays: 180, lapsedDays: 540 }, stampGoal: 5 },
  health: { rules: {}, segments: { regularCount: 3, atRiskDays: 180, lapsedDays: 365 }, stampGoal: 5, note: { lt: "Sveikatos priežiūroje skatinimo programoms gali galioti apribojimai — taškai pagal nutylėjimą išjungti. Pasitarkite prieš įjungdami.", en: "Incentives can be restricted in healthcare, so points start switched off. Check the rules that apply before enabling them." } },
  accommodation: { rules: { booking: R(1, 0, 1), referral: R(0, 100) }, segments: { regularCount: 3, atRiskDays: 180, lapsedDays: 365 }, stampGoal: 5 },
  education: { rules: { booking: R(0, 5, 1), membership: R(0, 50), referral: R(0, 100) }, segments: { regularCount: 8, atRiskDays: 21, lapsedDays: 60 }, stampGoal: 10 },
  events: { rules: { purchase: R(1), booking: R(0, 10, 1), referral: R(0, 50) }, segments: { regularCount: 3, atRiskDays: 90, lapsedDays: 365 }, stampGoal: 5 },
  nonprofit: { rules: { visit: R(0, 0, 1), membership: R(0, 0, 1) }, segments: { regularCount: 4, atRiskDays: 90, lapsedDays: 365 }, stampGoal: 10 },
  general: { rules: { purchase: R(1, 0, 1), referral: R(0, 50) }, segments: { regularCount: 4, atRiskDays: 60, lapsedDays: 180 }, stampGoal: 8 },
};

export const isActivityKind = (v: unknown): v is ActivityKind => typeof v === "string" && (ACTIVITY_KINDS as readonly string[]).includes(v);
export const isBusinessType = (v: unknown): v is BusinessType => typeof v === "string" && (BUSINESS_TYPES as readonly string[]).includes(v);
export const kindLabel = (kind: ActivityKind, lang: Lang = "lt") => L.kinds[lang][kind];
export const businessTypeLabel = (type: BusinessType, lang: Lang = "lt") => L.types[lang][type];
export const segmentLabel = (s: CustomerSegment, lang: Lang = "lt") => L.segments[lang][s];
export const presetNote = (type: BusinessType, lang: Lang = "lt") => PRESETS[type].note?.[lang] || "";

const num = (v: unknown, min: number, max: number, fallback: number, step = 1) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n / step) * step));
};
const text = (v: unknown, max: number, fallback: string) => {
  const s = typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "";
  return s || fallback;
};
function rule(v: unknown, fallback: EarnRule): EarnRule {
  const r = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return {
    enabled: typeof r.enabled === "boolean" ? r.enabled : fallback.enabled,
    pointsPerUnit: num(r.pointsPerUnit, 0, 100, fallback.pointsPerUnit, 0.01),
    pointsFlat: num(r.pointsFlat, 0, 10000, fallback.pointsFlat),
    stamps: num(r.stamps, 0, 10, fallback.stamps),
  };
}
export function voucherPrefix(v: unknown, fallback = "REWARD") {
  const clean = String(v || "").normalize("NFKD").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 8);
  return clean.length >= 2 ? clean : fallback;
}

/** A complete config for a business type, in the chosen language. */
export function presetConfig(type: BusinessType, lang: Lang = "lt", base: Partial<EngagementConfig> = {}): EngagementConfig {
  const p = PRESETS[type], d = L.defaults[lang];
  const rules = Object.fromEntries(ACTIVITY_KINDS.map((k) => [k, { ...(p.rules[k] || OFF) }])) as Record<ActivityKind, EarnRule>;
  return {
    schema: 2, enabled: base.enabled ?? false, businessType: type, language: lang,
    programName: base.programName || d.program, pointsLabel: base.pointsLabel || d.points, stampLabel: base.stampLabel || d.stamp,
    stampGoal: p.stampGoal, welcomeBonus: base.welcomeBonus ?? 0, voucherPrefix: voucherPrefix(base.voucherPrefix),
    rules, segments: { ...p.segments }, winback: { title: base.winback?.title || d.title, message: base.winback?.message || d.message },
    pointsPerEuro: rules.purchase.pointsPerUnit,
  };
}

/** Accepts any saved shape (including the original restaurant settings) and returns a safe, complete config. */
export function normalizeEngagementConfig(raw: unknown): EngagementConfig {
  const v = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const lang: Lang = v.language === "en" ? "en" : "lt";
  const type: BusinessType = isBusinessType(v.businessType) ? v.businessType : "restaurant";
  const base = presetConfig(type, lang);
  const legacy = v.schema !== 2;
  const rulesIn = (v.rules && typeof v.rules === "object" ? v.rules : {}) as Record<string, unknown>;
  const rules = Object.fromEntries(ACTIVITY_KINDS.map((k) => [k, rule(rulesIn[k], base.rules[k])])) as Record<ActivityKind, EarnRule>;
  // Original settings stored only pointsPerEuro: keep that rate for purchases.
  if (legacy && v.pointsPerEuro !== undefined) rules.purchase = { ...rules.purchase, enabled: true, pointsPerUnit: num(v.pointsPerEuro, 0, 100, 1, 0.01) };
  const seg = (v.segments && typeof v.segments === "object" ? v.segments : {}) as Record<string, unknown>;
  const atRiskDays = num(seg.atRiskDays, 1, 3650, base.segments.atRiskDays);
  const win = (v.winback && typeof v.winback === "object" ? v.winback : {}) as Record<string, unknown>;
  const cfg: EngagementConfig = {
    schema: 2,
    enabled: v.enabled === true,
    businessType: type,
    language: lang,
    programName: text(v.programName, 60, base.programName),
    pointsLabel: text(v.pointsLabel, 24, base.pointsLabel),
    stampLabel: text(v.stampLabel, 24, base.stampLabel),
    stampGoal: num(v.stampGoal, 1, 100, base.stampGoal),
    welcomeBonus: num(v.welcomeBonus, 0, 10000, 0),
    voucherPrefix: voucherPrefix(v.voucherPrefix, base.voucherPrefix),
    rules,
    segments: { regularCount: num(seg.regularCount, 2, 1000, base.segments.regularCount), atRiskDays, lapsedDays: Math.max(atRiskDays + 1, num(seg.lapsedDays, 2, 3650, base.segments.lapsedDays)) },
    winback: { title: text(win.title, 80, base.winback.title), message: text(win.message, 600, base.winback.message) },
    pointsPerEuro: rules.purchase.pointsPerUnit,
  };
  return cfg;
}

/** Points and stamps for one activity. Amount is in the shop currency (≥ 0). */
export function computeAward(cfg: EngagementConfig, kind: ActivityKind, amount = 0): { points: number; stamps: number } {
  const r = cfg.rules[kind];
  if (!cfg.enabled || !r?.enabled) return { points: 0, stamps: 0 };
  const value = Number.isFinite(amount) && amount > 0 ? Math.min(amount, 1_000_000) : 0;
  const points = Math.max(0, Math.min(100_000, Math.floor(value * r.pointsPerUnit) + r.pointsFlat));
  return { points, stamps: Math.max(0, Math.min(10, r.stamps)) };
}

/** Recency first (a long-silent regular is still at risk), then frequency. */
export function segmentFor(count: number, daysSince: number, s: SegmentRules): CustomerSegment {
  if (daysSince >= s.lapsedDays) return "lapsed";
  if (daysSince >= s.atRiskDays) return "at-risk";
  if (count >= s.regularCount) return "regular";
  return count >= 2 ? "returning" : "new";
}

/** Idempotency key for a non-order activity (orders keep their own id). */
export function activitySourceRef(kind: ActivityKind, ref: string) {
  const clean = String(ref || "").trim().replace(/\s+/g, " ").slice(0, 120);
  if (!clean) throw new Error("A reference is required for idempotent activity records.");
  return `${kind}:${clean}`;
}

/** Short user-facing strings the loyalty engine needs, in the configured language. */
export function engagementText(lang: Lang) {
  return lang === "en"
    ? { inactive: "The rewards programme is not active.", rewardGone: "This reward is no longer available.", notEnough: (need: number, have: number) => `Not enough points — ${need} needed, you have ${have}.`, voucherUsed: "Voucher not found or already used.", welcome: (p: string) => `Welcome to ${p}!`, profileMissing: "Rewards profile not found." }
    : { inactive: "Lojalumo programa šiuo metu neaktyvi.", rewardGone: "Šis prizas nebegalioja.", notEnough: (need: number, have: number) => `Trūksta taškų — reikia ${need}, turite ${have}.`, voucherUsed: "Kuponas nerastas arba jau panaudotas.", welcome: (p: string) => `Sveiki atvykę į „${p}“!`, profileMissing: "Lojalumo profilis nerastas." };
}
