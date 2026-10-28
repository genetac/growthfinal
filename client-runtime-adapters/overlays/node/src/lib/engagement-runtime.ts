/**
 * Customer value engine inside the client kit.
 *
 * The decision engine and its SQLite store are copied into src/lib/engagement by the
 * kit builder (pinned by commit, listed in SOURCE-CHECKSUMS.json). They keep their
 * tables in db/engagement.db, a separate file from the Prisma database, so Prisma
 * tooling can never drop them. Orders and users stay in Prisma; contacts, accounts,
 * the ledger and consent live here.
 */
import path from "node:path";
import { randomUUID } from "node:crypto";
import { db } from "./db";
import { getSetting, setSetting } from "./settings";
import { SqliteEngagement } from "./engagement/adapters/sqlite/store";
import { ContactStore } from "./engagement/adapters/sqlite/contacts";
import { CampaignStore } from "./engagement/adapters/sqlite/campaigns";
import { TierStore } from "./engagement/adapters/sqlite/tiers";
import { ReferralStore } from "./engagement/adapters/sqlite/referrals";
import { ManualActivityStore } from "./engagement/adapters/sqlite/manual";
import kitCapabilities from "./kit-capabilities.json";
import { migrateLegacyLoyalty, type MigrationReport } from "./engagement/adapters/sqlite/legacy-migration";
import {
  KIT_MAX_TIERS, approvalsFromEuro, blueprintFor, coverageFor, offered, rateFromDecimal, validateLadder, validateProgram,
  type Activity, type Ladder, type ProgramConfig, type ReferralPolicy,
} from "./engagement/packages/engagement-core/src/index";

export const POINTS_PROGRAM = "prog-points";
export const STAMPS_PROGRAM = "prog-stamps";
/** How long an unused voucher keeps its value set aside before it returns to the member. */
export const VOUCHER_MINUTES = Number(process.env.ENGAGEMENT_VOUCHER_MINUTES) > 0 ? Number(process.env.ENGAGEMENT_VOUCHER_MINUTES) : 30 * 24 * 60;
export const TERMS_VERSION = "terms-1";
export const CODE_PREFIX = "ALMA";

export type Sqlite = ConstructorParameters<typeof SqliteEngagement>[0];

export function openSqlite(file: string, readOnly = false): Sqlite {
  // node:sqlite has no bundler-visible import: read it from the running Node.
  const mod = (process as unknown as { getBuiltinModule(id: string): { DatabaseSync: new (f: string, o?: object) => Sqlite & { exec(sql: string): void } } }).getBuiltinModule("node:sqlite");
  const handle = new mod.DatabaseSync(file, readOnly ? { readOnly: true } : {});
  if (!readOnly) handle.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
  return handle;
}

export function dataDir(): string {
  if (process.env.CLIENT_DATA_DIR) return path.resolve(process.env.CLIENT_DATA_DIR);
  const url = process.env.DATABASE_URL || "";
  if (url.startsWith("file:")) return path.dirname(path.resolve(url.slice(5)));
  return path.resolve(process.cwd(), "db");
}
export const legacyDbFile = () => path.join(dataDir(), "custom.db");
export const engagementDbFile = () => process.env.ENGAGEMENT_DB || path.join(dataDir(), "engagement.db");

export interface LoyaltySettings { enabled: boolean; pointsPerEuro: number; stampGoal: number; welcomeBonus: number }
const LOYALTY_DEFAULTS: LoyaltySettings = { enabled: false, pointsPerEuro: 1, stampGoal: 8, welcomeBonus: 0 };
export async function loyaltySettings(): Promise<LoyaltySettings> {
  return { ...LOYALTY_DEFAULTS, ...((await getSetting<Partial<LoyaltySettings>>("loyalty")) || {}) };
}

/** Programs as the owner configured them: a signed imported blueprint if there is one, otherwise the loyalty settings. */
export async function desiredPrograms(): Promise<{ points: ProgramConfig; stamps: ProgramConfig }> {
  const imported = await getSetting<{ programs?: ProgramConfig[] }>("engagement:config");
  const find = (key: string) => imported?.programs?.find((p) => p.key === key);
  const cfg = await loyaltySettings();
  const bp = blueprintFor("restaurant", { mode: "solo" });
  const points = structuredClone(find("points") ?? bp.programs[0]);
  const stamps = structuredClone(find("stamps") ?? bp.programs[1]);
  if (!find("points")) {
    const r = rateFromDecimal(cfg.pointsPerEuro);
    points.rules = cfg.pointsPerEuro > 0 ? [{ id: "purchase-spend", version: 1, status: "active", kind: "purchase", when: [], award: { type: "rate", amount: r.points, perMinor: r.perMinor }, maxPerActivity: 100_000 }] : [];
    points.approvals = approvalsFromEuro(points, { mode: points.approvals.mode });
    points.enrolment.termsVersion = TERMS_VERSION;
  }
  if (!find("stamps")) {
    stamps.rewards = [{ key: "full-card", name: DEFAULT_STAMP_REWARD, cost: Math.max(1, cfg.stampGoal), stock: null, perMemberLimit: null, fulfilment: "counter", approvalAbove: null }];
    stamps.approvals = approvalsFromEuro(stamps, { mode: stamps.approvals.mode });
    stamps.enrolment.termsVersion = TERMS_VERSION;
  }
  // The business's own wording for the full-card reward wins over the imported or default name; the price does not change.
  // Decision D7: tiers and referrals run only as the owner switched them on here. A ladder or referral policy in an
  // imported program file is a suggestion shown in the admin panel ("use the program file's settings"), never live by itself.
  // A feature the coverage map does not offer for this business (health without an adviser, a newer program file…) stays off.
  const cov = coverageFor(await coverageBase());
  const tierSet = await tierSettings();
  // Each benefit runs only while the coverage map offers it (health without an adviser, a kit without tier benefits…).
  const benefits = { boost: tierSet.benefits?.boost === true && offered(cov, "tier_boost"), tierRewards: tierSet.benefits?.tierRewards === true && offered(cov, "tier_rewards"), thankYou: tierSet.benefits?.thankYou === true && offered(cov, "tier_thank_you") };
  points.ladder = tierSet.enabled && offered(cov, "tiers") ? ladderFrom({ ...tierSet, benefits }) : null;
  const refSet = await referralSettings();
  points.referral = refSet.enabled && offered(cov, "referrals") ? referralPolicyFrom(refSet) : null;
  const own = (await rewardWording()).stampRewardName;
  if (own) stamps.rewards = stamps.rewards.map((r) => (r.key === "full-card" ? { ...r, name: own } : r));
  return { points, stamps };
}

// --------------------------------------------------------------------------------------
// Reward wording. Names come from the signed program file (suggested by business type in Growth OS) or the kit's
// defaults, and the owner or staff can rename them here. Every name passes the same check: no alcohol, tobacco,
// cash or prize draws.

export const DEFAULT_STAMP_REWARD = "Dovana už pilną kortelę";
const NEVER_REWARD_WORDS = ["grynieji", "grynaisiais", "pinigai", "pinigų", "cash", "loterija", "loterijos", "lottery", "burtai", "traukimas", "raffle", "jackpot", "kokteilis", "cocktail", "kaljanas"];
export interface RewardWording { stampRewardName: string | null; by: string | null; at: string | null }
export async function rewardWording(): Promise<RewardWording> {
  return { stampRewardName: null, by: null, at: null, ...((await getSetting<Partial<RewardWording>>("engagement:wording")) || {}) };
}
/** Why a reward name cannot be used, or null. */
export async function rewardNameProblem(name: string): Promise<string | null> {
  const n = name.trim();
  if (n.length < 2 || n.length > 80) return "Prizo pavadinimas turi būti 2–80 simbolių.";
  const rs = await restrictedSettings();
  if (looksRestricted(n, "", { ...rs, keywords: [...rs.keywords, ...NEVER_REWARD_WORDS] })) return "Alkoholis, tabakas, pinigai ir loterijos negali būti prizais.";
  return null;
}
export async function setStampRewardName(name: string | null, by: string) {
  if (name !== null) { const bad = await rewardNameProblem(name); if (bad) throw new Error(bad); }
  await setSetting("engagement:wording", { stampRewardName: name === null ? null : name.trim(), by, at: new Date().toISOString() });
  await refreshPrograms();
}

/**
 * Rewards in the imported program file become entries of the kit's own reward catalogue (id cfg-<key>), so members see
 * them and staff can rename them. A later file updates a reward only if nobody changed it here since the last import.
 */
async function syncImportedRewards(points: ProgramConfig) {
  const imported = await getSetting<{ programs?: ProgramConfig[] }>("engagement:config");
  if (!imported?.programs?.some((p) => p.key === "points")) return;
  const seen = (await getSetting<Record<string, { name: string; cost: number }>>("engagement:imported-rewards")) || {};
  const next: Record<string, { name: string; cost: number }> = { ...seen };
  for (const r of points.rewards) {
    const id = `cfg-${r.key}`;
    if (await rewardNameProblem(r.name)) continue;
    const row = await db.reward.findUnique({ where: { id } });
    if (!row) await db.reward.create({ data: { id, name: r.name, description: "", pointsCost: r.cost, active: true, sortOrder: await db.reward.count() } });
    else if (seen[r.key] && row.name === seen[r.key].name && row.pointsCost === seen[r.key].cost) await db.reward.update({ where: { id }, data: { name: r.name, pointsCost: r.cost } });
    next[r.key] = { name: r.name, cost: r.cost };
  }
  await setSetting("engagement:imported-rewards", next);
}

// --------------------------------------------------------------------------------------
// Tiers (VALUE-TIERS-3) and referrals (VALUE-REFER-4), set by the owner in the admin panel. Thresholds are entered in
// euros (spend), visits or points; the engine stores whole numbers (spend in cents).

export type TierBasis = "spend" | "visits" | "points";
export interface TierBenefitSwitches { boost: boolean; tierRewards: boolean; thankYou: boolean }
export interface TierSettings {
  enabled: boolean; basis: TierBasis; windowDays: number | null; downgrade: "period_end" | "immediate"; periodMonths: number;
  /** boostPct: extra points in percent while in the tier; thankYou: one-time points on first reaching it. */
  tiers: { name: string; threshold: number; boostPct?: number; thankYou?: number }[];
  /** Each benefit is switched on separately (decision D3); all off = tiers are a status only. */
  benefits: TierBenefitSwitches;
  setBy: string | null; setAt: string | null;
}
const TIER_DEFAULTS: TierSettings = { enabled: false, basis: "spend", windowDays: 365, downgrade: "period_end", periodMonths: 12, tiers: [{ name: "Sidabrinis", threshold: 100 }, { name: "Auksinis", threshold: 300 }], benefits: { boost: false, tierRewards: false, thankYou: false }, setBy: null, setAt: null };
export async function tierSettings(): Promise<TierSettings> {
  return { ...TIER_DEFAULTS, ...((await getSetting<Partial<TierSettings>>("engagement:tiers")) || {}) };
}
const BASIS: Record<TierBasis, Ladder["basis"]> = { spend: "spend_minor", visits: "visits", points: "value_earned" };
export function ladderFrom(s: Pick<TierSettings, "basis" | "windowDays" | "downgrade" | "periodMonths" | "tiers"> & { benefits?: TierBenefitSwitches }): Ladder {
  return {
    basis: BASIS[s.basis], windowDays: s.windowDays, downgrade: s.downgrade, periodMonths: s.periodMonths,
    tiers: s.tiers.map((t, i) => ({ key: `tier-${i + 1}`, name: t.name.trim(), rank: i + 1, threshold: s.basis === "spend" ? Math.round(t.threshold * 100) : Math.round(t.threshold), ...(t.boostPct ? { boostPct: Math.trunc(t.boostPct) } : {}), ...(t.thankYou ? { thankYou: Math.trunc(t.thankYou) } : {}) })),
    ...(s.benefits && (s.benefits.boost || s.benefits.tierRewards || s.benefits.thankYou) ? { benefits: { ...s.benefits } } : {}),
  };
}
/** Problems with tier settings, in Lithuanian, or an empty list. */
export function tierSettingsProblems(s: TierSettings): string[] {
  const out: string[] = [];
  if (!["spend", "visits", "points"].includes(s.basis)) out.push("Pasirinkite, pagal ką skaičiuojami lygiai.");
  if (s.windowDays !== null && (!Number.isInteger(s.windowDays) || s.windowDays < 30 || s.windowDays > 730)) out.push("Laikotarpis turi būti 30–730 dienų arba „visas laikas“.");
  if (!Number.isInteger(s.periodMonths) || s.periodMonths < 1 || s.periodMonths > 24) out.push("Lygio peržiūros laikotarpis turi būti 1–24 mėn.");
  if (s.downgrade !== "period_end" && s.downgrade !== "immediate") out.push("Netinkama lygio sumažinimo taisyklė.");
  if (s.enabled && (s.tiers.length < 1 || s.tiers.length > KIT_MAX_TIERS)) out.push(`Galima turėti 1–${KIT_MAX_TIERS} lygius.`);
  s.tiers.forEach((t, i) => {
    if (typeof t.name !== "string" || t.name.trim().length < 2 || t.name.trim().length > 40) out.push(`${i + 1} lygio pavadinimas turi būti 2–40 simbolių.`);
    if (!Number.isFinite(t.threshold) || t.threshold <= 0) out.push(`${i + 1} lygio riba turi būti didesnė už 0.`);
    if (t.boostPct !== undefined && (!Number.isInteger(t.boostPct) || t.boostPct < 0 || t.boostPct > 100)) out.push(`${i + 1} lygio papildomi taškai turi būti 0–100 %.`);
    if (t.thankYou !== undefined && (!Number.isInteger(t.thankYou) || t.thankYou < 0 || t.thankYou > 100_000)) out.push(`${i + 1} lygio padėka turi būti 0–100000 taškų.`);
  });
  if (!out.length) for (const m of validateLadder(ladderFrom(s))) out.push(m.includes("must need more") ? "Kiekvienas kitas lygis turi reikalauti daugiau nei ankstesnis." : m);
  return out;
}
export async function saveTierSettings(input: Partial<TierSettings>, by: string, role: string): Promise<TierSettings> {
  if (role !== "owner") throw new Error("Tik savininkas gali keisti lygius.");
  const cur = await tierSettings();
  const next: TierSettings = {
    enabled: typeof input.enabled === "boolean" ? input.enabled : cur.enabled,
    basis: (input.basis ?? cur.basis) as TierBasis,
    windowDays: input.windowDays === undefined ? cur.windowDays : input.windowDays === null ? null : Number(input.windowDays),
    downgrade: input.downgrade ?? cur.downgrade,
    periodMonths: input.periodMonths === undefined ? cur.periodMonths : Number(input.periodMonths),
    tiers: Array.isArray(input.tiers) ? input.tiers.map((t) => ({ name: String(t?.name ?? ""), threshold: Number(t?.threshold), ...(t?.boostPct !== undefined && t?.boostPct !== null && String(t.boostPct) !== "" ? { boostPct: Number(t.boostPct) } : {}), ...(t?.thankYou !== undefined && t?.thankYou !== null && String(t.thankYou) !== "" ? { thankYou: Number(t.thankYou) } : {}) })) : cur.tiers,
    benefits: { ...TIER_DEFAULTS.benefits, ...cur.benefits, ...(input.benefits && typeof input.benefits === "object" ? Object.fromEntries((["boost", "tierRewards", "thankYou"] as const).filter((k) => typeof input.benefits![k] === "boolean").map((k) => [k, input.benefits![k]])) : {}) },
    setBy: by, setAt: new Date().toISOString(),
  };
  const bad = tierSettingsProblems(next);
  if (bad.length) throw new Error(bad.join(" "));
  const cov = await kitCoverage();
  if (next.enabled && !offered(cov, "tiers")) throw new Error("Lygiai šiam verslui dar neprieinami: žr. „Ko reikia iš paslaugų teikėjo“.");
  for (const [k, f] of [["boost", "tier_boost"], ["tierRewards", "tier_rewards"], ["thankYou", "tier_thank_you"]] as const) if (next.benefits[k] && !offered(cov, f)) throw new Error("Ši lygio nauda šiam verslui neprieinama: žr. „Ko reikia iš paslaugų teikėjo“.");
  await setSetting("engagement:tiers", next);
  await refreshPrograms();
  return next;
}

export type ReleasableFlag = "same_email" | "same_phone" | "same_household" | "existing_customer";
/** releasable: blocks staff may release after approval (self-referral never). */
export interface ReferralSettings { enabled: boolean; referrerAward: number; refereeAward: number; minEuro: number; lapseDays: number | null; releasable: ReleasableFlag[]; setBy: string | null; setAt: string | null }
const REFERRAL_DEFAULTS: ReferralSettings = { enabled: false, referrerAward: 50, refereeAward: 20, minEuro: 10, lapseDays: 60, releasable: ["same_email", "same_phone", "same_household"], setBy: null, setAt: null };
export async function referralSettings(): Promise<ReferralSettings> {
  return { ...REFERRAL_DEFAULTS, ...((await getSetting<Partial<ReferralSettings>>("engagement:referral")) || {}) };
}
export const referralPolicyFrom = (s: ReferralSettings): ReferralPolicy => ({ qualifyingKind: "purchase", minAmountMinor: Math.round(s.minEuro * 100), referrerAward: s.referrerAward, refereeAward: s.refereeAward, lapseDays: s.lapseDays, releasable: [...(s.releasable ?? REFERRAL_DEFAULTS.releasable)] });
export function referralSettingsProblems(s: ReferralSettings): string[] {
  const out: string[] = [];
  for (const [v, label] of [[s.referrerAward, "Kviečiančiojo"], [s.refereeAward, "Pakviestojo"]] as const) if (!Number.isInteger(v) || v < 0 || v > 100_000) out.push(`${label} taškai turi būti sveikas skaičius 0–100000.`);
  if (s.referrerAward + s.refereeAward <= 0) out.push("Bent viena pusė turi ką nors gauti.");
  if (!Number.isFinite(s.minEuro) || s.minEuro < 0 || s.minEuro > 10_000) out.push("Mažiausia pirmo užsakymo suma turi būti 0–10000 €.");
  if (s.lapseDays !== null && (!Number.isInteger(s.lapseDays) || s.lapseDays < 7 || s.lapseDays > 365)) out.push("Pirmą užsakymą reikia atlikti per 7–365 dienas.");
  return out;
}
export async function saveReferralSettings(input: Partial<ReferralSettings>, by: string, role: string): Promise<ReferralSettings> {
  if (role !== "owner") throw new Error("Tik savininkas gali keisti rekomendacijų programą.");
  const cur = await referralSettings();
  const n = (v: unknown, d: number) => (v === undefined ? d : Number(v));
  const next: ReferralSettings = {
    enabled: typeof input.enabled === "boolean" ? input.enabled : cur.enabled,
    referrerAward: n(input.referrerAward, cur.referrerAward), refereeAward: n(input.refereeAward, cur.refereeAward), minEuro: n(input.minEuro, cur.minEuro),
    lapseDays: input.lapseDays === undefined ? cur.lapseDays : input.lapseDays === null ? null : Number(input.lapseDays),
    releasable: Array.isArray(input.releasable) ? [...new Set(input.releasable.filter((f): f is ReleasableFlag => ["same_email", "same_phone", "same_household", "existing_customer"].includes(String(f))))] : cur.releasable ?? REFERRAL_DEFAULTS.releasable,
    setBy: by, setAt: new Date().toISOString(),
  };
  const bad = referralSettingsProblems(next);
  if (bad.length) throw new Error(bad.join(" "));
  if (next.enabled && !offered(await kitCoverage(), "referrals")) throw new Error("Rekomendacijos šiam verslui neprieinamos: žr. „Ko reikia iš paslaugų teikėjo“.");
  await setSetting("engagement:referral", next);
  await refreshPrograms();
  return next;
}

/** Tier-only rewards: which catalogue reward needs which tier (key tier-N). Owner only; used while the tier-rewards benefit is on. */
export async function rewardTiers(): Promise<Record<string, string>> { return (await getSetting<Record<string, string>>("engagement:reward-tiers")) || {}; }
export async function setRewardTier(rewardId: string, tier: string | null, role: string) {
  if (role !== "owner") throw new Error("Tik savininkas gali keisti, kuriems lygiams skirtas prizas.");
  const ladder = (await runtime()).engine.config(POINTS_PROGRAM).ladder;
  if (tier !== null && !ladder?.tiers.some((t) => t.key === tier)) throw new Error("Tokio lygio nėra.");
  const map = { ...(await rewardTiers()) };
  if (tier === null) delete map[rewardId]; else map[rewardId] = tier;
  await setSetting("engagement:reward-tiers", map);
  return map;
}

/** The imported program file's ladder and referral policy, as settings the owner can review and switch on (D7). */
export async function importedSuggestions(): Promise<{ tiers: Omit<TierSettings, "setBy" | "setAt"> | null; referral: Omit<ReferralSettings, "setBy" | "setAt"> | null }> {
  const imported = await getSetting<{ programs?: ProgramConfig[] }>("engagement:config");
  const p = imported?.programs?.find((x) => x.key === "points");
  const l = p?.ladder;
  const back: Record<Ladder["basis"], TierBasis> = { spend_minor: "spend", visits: "visits", value_earned: "points" };
  const tiers = l && l.tiers.length ? { enabled: true, basis: back[l.basis], windowDays: l.windowDays, downgrade: l.downgrade, periodMonths: l.periodMonths, tiers: [...l.tiers].sort((a, b) => a.rank - b.rank).slice(0, KIT_MAX_TIERS).map((t) => ({ name: t.name, threshold: l.basis === "spend_minor" ? t.threshold / 100 : t.threshold, ...(t.boostPct ? { boostPct: t.boostPct } : {}), ...(t.thankYou ? { thankYou: t.thankYou } : {}) })), benefits: { boost: l.benefits?.boost === true, tierRewards: l.benefits?.tierRewards === true, thankYou: l.benefits?.thankYou === true } } : null;
  const r = p?.referral;
  const referral = r ? { enabled: true, referrerAward: r.referrerAward, refereeAward: r.refereeAward, minEuro: r.minAmountMinor / 100, lapseDays: r.lapseDays, releasable: (r.releasable ?? REFERRAL_DEFAULTS.releasable) as ReleasableFlag[] } : null;
  return { tiers, referral };
}

async function coverageBase() {
  const imported = await getSetting<{ businessType?: string; regulatedConfirmation?: ProgramConfig["regulatedConfirmation"]; coverage?: { version: number; providerTasks: { feature: string; task: string; price: string | null }[] } | null }>("engagement:config");
  return {
    businessType: imported?.businessType ?? "restaurant",
    capabilities: kitCapabilities.capabilities,
    regulatedConfirmation: imported?.regulatedConfirmation ?? null,
    fileCoverageVersion: imported?.coverage?.version ?? null,
    providerTasks: imported?.coverage?.providerTasks ?? [],
  };
}

/** Coverage for this kit: what the business can use here, what the owner sets up, and what needs the service provider. */
export async function kitCoverage() {
  const { engine } = await runtime();
  const { newsletterVerified } = await import("./mail-services");
  return coverageFor({ ...(await coverageBase()), programs: [engine.config(POINTS_PROGRAM), engine.config(STAMPS_PROGRAM)], newsletterVerified: (await newsletterVerified()).verified });
}

/** regularCount / atRiskDays / lapsedDays: from the imported blueprint when there is one, otherwise the restaurant defaults. */
export async function segmentThresholds() {
  const imported = await getSetting<{ segments?: { regularCount: number; atRiskDays: number; lapsedDays: number } }>("engagement:config");
  return imported?.segments ?? blueprintFor("restaurant").segments;
}

type Runtime = { engine: SqliteEngagement; contacts: ContactStore; campaigns: CampaignStore; tiers: TierStore; referrals: ReferralStore; manual: ManualActivityStore; ready: Promise<void> };
const g = globalThis as unknown as { __engagement?: Runtime };

/** The open store, before first-boot work has finished. Only the boot itself may use this. */
function open(): Runtime {
  if (!g.__engagement) {
    const engine = new SqliteEngagement(openSqlite(engagementDbFile()), process.env.GROWTH_OS_BUSINESS_ID || "kit");
    engine.migrate();
    const contacts = new ContactStore(engine);
    g.__engagement = { engine, contacts, campaigns: new CampaignStore(engine, contacts), tiers: new TierStore(engine), referrals: new ReferralStore(engine), manual: new ManualActivityStore(engine), ready: Promise.resolve() };
    g.__engagement.ready = bootConfigFile(engine).then(() => syncPrograms(engine)).then(() => bootMigration(engine, contacts));
  }
  return g.__engagement;
}

export async function runtime(): Promise<Runtime> {
  const r = open();
  await r.ready;
  return r;
}

/** For tests: forget the open database so a new file can be used. */
export function resetRuntime() { delete g.__engagement; }

async function bootConfigFile(engine: SqliteEngagement) {
  const { importConfigFileIfPresent } = await import("./engagement-config");
  const r = await importConfigFileIfPresent();
  if (r?.outcome === "refused") engine.attention("config_file_refused", `file:${path.basename(r.file)}`, { reason: String(r.message).slice(0, 200) }, new Date().toISOString());
}

async function syncPrograms(engine: SqliteEngagement) {
  const now = new Date().toISOString();
  const want = await desiredPrograms();
  for (const [id, cfg] of [[POINTS_PROGRAM, want.points], [STAMPS_PROGRAM, want.stamps]] as const) {
    const bad = validateProgram(cfg);
    if (bad.length) throw new Error(`Lojalumo programos nustatymai netinkami: ${bad.join("; ")}`);
    try { engine.config(id); engine.updateProgram(id, cfg, now); } catch { engine.addProgram(id, cfg as never, now); }
    // Rewards that are part of the program itself (the full stamp card) live in the ledger's catalogue.
    for (const r of cfg.rewards) engine.upsertReward(id, { key: r.key, name: r.name, cost: r.cost, status: cfg.status === "active" ? "active" : "draft", stock: r.stock, perMemberLimit: r.perMemberLimit, approvalAbove: r.approvalAbove, fulfilment: r.fulfilment });
  }
  await syncImportedRewards(want.points);
}

/** What the member page shows as the earning rate and the stamp goal: read from the running programs. */
export async function displayRates() {
  const { engine } = await runtime();
  const rate = engine.config(POINTS_PROGRAM).rules.find((r) => r.status === "active" && r.award.type === "rate");
  const card = engine.config(STAMPS_PROGRAM).rewards.find((r) => r.key === "full-card");
  return { pointsPerEuro: rate && rate.award.type === "rate" ? (rate.award.amount * 100) / rate.award.perMinor : 0, stampGoal: card?.cost ?? 8, stampRewardName: card?.name ?? DEFAULT_STAMP_REWARD };
}

/** Re-read the owner's settings after they change (loyalty admin PUT, imported blueprint). */
export async function refreshPrograms() { const { engine } = await runtime(); await syncPrograms(engine); }

// --------------------------------------------------------------------------------------
// First boot: contacts from users and orders, then the old loyalty tables onto the ledger.

export async function backfillContactsFromKit(since?: Date, booting = false) {
  const { engine, contacts } = booting ? open() : await runtime();
  const [users, orders] = await Promise.all([
    db.user.findMany({ select: { id: true, email: true, name: true, phone: true, createdAt: true } }),
    db.order.findMany({ where: since ? { createdAt: { gte: since } } : undefined, select: { id: true, customerName: true, email: true, phone: true, userId: true, createdAt: true, marketingConsent: true }, orderBy: { createdAt: "asc" } }),
  ]);
  const now = new Date().toISOString();
  const res = contacts.backfill({
    users: users.map((u) => ({ id: u.id, email: u.email, name: u.name, phone: u.phone, createdAt: u.createdAt.toISOString() })),
    orders: orders.map((o) => ({ id: o.id, customerName: o.customerName, email: o.email, phone: o.phone, userId: o.userId, createdAt: o.createdAt.toISOString() })),
  }, now);
  // Consent that already existed: the checkout box and marketing-push subscriptions.
  const seeded = engine.tx(() => {
    let n = 0;
    for (const o of orders) {
      if (!o.email) continue;
      const c = contacts.forLink("order", o.id);
      if (!c) continue;
      const current = contacts.consents(c.id).filter((r) => r.purpose === "marketing_email").at(-1);
      const want = o.marketingConsent ? "granted" : "withdrawn";
      if (!current && want === "granted") { contacts.recordConsent(c.id, "marketing_email", "granted", { version: "order-checkbox", source: "checkout", at: o.createdAt.toISOString() }); n++; }
      else if (current && current.state !== want && current.at < o.createdAt.toISOString()) { contacts.recordConsent(c.id, "marketing_email", want, { version: "order-checkbox", source: "checkout", at: o.createdAt.toISOString() }); n++; }
    }
    return n;
  });
  const subs = await db.pushSubscription.findMany({ where: { audience: "customer", userId: { not: null } }, select: { userId: true, createdAt: true } });
  let push = 0;
  for (const s of subs) {
    const c = s.userId ? contacts.forUser(s.userId) : undefined;
    if (c && !contacts.consents(c.id).some((r) => r.purpose === "push")) { contacts.recordConsent(c.id, "push", "granted", { version: "legacy-subscription", source: "push-subscription", at: s.createdAt.toISOString() }); push++; }
  }
  return { ...res, consentRecordsFromOrders: seeded, consentRecordsFromPush: push };
}

export interface BootReport { at: string; contacts: Awaited<ReturnType<typeof backfillContactsFromKit>>; migration: MigrationReport | null }

async function bootMigration(engine: SqliteEngagement, contacts: ContactStore) {
  if (engine.getMeta("boot-migration")) return;
  const now = new Date().toISOString();
  const contactReport = await backfillContactsFromKit(undefined, true);
  let migration: MigrationReport | null = null;
  try {
    const legacy = openSqlite(legacyDbFile(), true);
    try {
      legacy.prepare('SELECT 1 FROM "LoyaltyProfile" LIMIT 1').get(); // throws "no such table" when the kit never had loyalty
      const subjectOf = (userId: string) => {
        const known = contacts.forUser(userId);
        if (known) return known.id;
        const made = contacts.ensure({ name: "", userId, createdFrom: "user", now });
        return "contact" in made ? made.contact.id : userId;
      };
      migration = migrateLegacyLoyalty(engine, legacy as never, { pointsProgramId: POINTS_PROGRAM, stampsProgramId: STAMPS_PROGRAM, now, subjectOf });
      for (const m of migration.mismatches) engine.attention("migration_mismatch", `profile:${m.profileId}`, { stored: m.storedPoints, logSum: m.logSum }, now);
    } finally { (legacy as unknown as { close(): void }).close(); }
  } catch (e) {
    // No legacy tables (a kit that never had loyalty): nothing to carry over.
    if (!/no such table/i.test(String(e))) throw e;
  }
  engine.setMeta("boot-migration", JSON.stringify({ at: now, contacts: contactReport, migration } satisfies BootReport), now);
}

export async function bootReport(): Promise<BootReport | null> {
  const { engine } = await runtime();
  const raw = engine.getMeta("boot-migration");
  return raw ? (JSON.parse(raw) as BootReport) : null;
}

// --------------------------------------------------------------------------------------
// What may earn. Alcohol and tobacco never do, so the kit hands the engine an eligible amount.

export interface RestrictedSettings { itemIds: string[]; categoryIds: string[]; keywords: string[]; allowItemIds: string[] }
const DEFAULT_KEYWORDS = [
  "alus", "alaus", "alų", "vynas", "vyno", "vyną", "degtinė", "degtinės", "viskis", "viskio", "konjakas", "likeris", "romas", "džinas", "tekila", "šampanas", "prosecco", "cava", "sidras",
  "alkoholis", "alkoholinis", "alkoholiniai", "cigaretės", "cigaras", "tabakas", "šiša", "arakas",
  "wine", "beer", "whisky", "whiskey", "vodka", "rum", "gin", "tequila", "cider", "champagne", "liqueur", "spirits", "tobacco", "cigarette", "cigar", "hookah", "shisha", "arak", "arrack", "lager",
];
export async function restrictedSettings(): Promise<RestrictedSettings> {
  const saved = (await getSetting<Partial<RestrictedSettings>>("engagement:restricted")) || {};
  const imported = await getSetting<{ restrictedKeywords?: string[] }>("engagement:config");
  return { itemIds: saved.itemIds ?? [], categoryIds: saved.categoryIds ?? [], keywords: [...new Set([...DEFAULT_KEYWORDS, ...(saved.keywords ?? []), ...(imported?.restrictedKeywords ?? [])])], allowItemIds: saved.allowItemIds ?? [] };
}
const words = (s: string) => s.toLowerCase().normalize("NFC").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
export function looksRestricted(name: string, categoryName: string, s: RestrictedSettings): boolean {
  const w = new Set([...words(name), ...words(categoryName)]);
  return s.keywords.some((k) => w.has(k.toLowerCase()));
}

type OrderRow = { id: string; userId: string | null; total: number; number: string; type?: string; itemsJson?: string; paidAt?: Date | null; createdAt?: Date; email?: string; phone?: string; customerName?: string };

/** The part of an order that may earn, in minor units. Unreadable items earn nothing. */
export async function eligibleFor(order: OrderRow): Promise<{ eligibleMinor: number; totalMinor: number; restrictedSeen: boolean; readable: boolean }> {
  const totalMinor = Math.max(0, Math.round((Number(order.total) || 0) * 100));
  let items: { id?: string; name?: string; price?: number; qty?: number }[] = [];
  try { const parsed = JSON.parse(order.itemsJson || "[]"); if (Array.isArray(parsed)) items = parsed; } catch { return { eligibleMinor: 0, totalMinor, restrictedSeen: false, readable: false }; }
  if (items.length === 0) return { eligibleMinor: totalMinor, totalMinor, restrictedSeen: false, readable: true };
  const rs = await restrictedSettings();
  const menu = await db.menuItem.findMany({ where: { id: { in: items.map((i) => String(i.id || "")).filter(Boolean) } }, select: { id: true, name: true, categoryId: true, category: { select: { name: true } } } });
  const byId = new Map(menu.map((m) => [m.id, m]));
  let eligible = 0, restrictedSeen = false;
  for (const it of items) {
    const line = Math.max(0, Math.round((Number(it.price) || 0) * 100)) * Math.max(0, Math.floor(Number(it.qty) || 0));
    const m = it.id ? byId.get(String(it.id)) : undefined;
    const name = m?.name ?? String(it.name || "");
    const cat = m?.category?.name ?? "";
    const allowed = m ? rs.allowItemIds.includes(m.id) : false;
    const restricted = !allowed && (Boolean(m && (rs.itemIds.includes(m.id) || rs.categoryIds.includes(m.categoryId))) || looksRestricted(name, cat, rs));
    if (restricted) restrictedSeen = true; else eligible += line;
  }
  return { eligibleMinor: Math.min(eligible, totalMinor), totalMinor, restrictedSeen, readable: true };
}

export async function activityFromOrder(order: OrderRow): Promise<Activity> {
  const e = await eligibleFor(order);
  const at = (order.paidAt ?? order.createdAt ?? new Date()).toISOString();
  const kind = order.type === "reservation" ? "booking" : "purchase";
  return {
    id: order.id, kind, source: "orders", at, amountMinor: e.totalMinor, eligibleAmountMinor: e.eligibleMinor, currency: "EUR", channel: "online",
    ...(e.restrictedSeen ? { tags: ["restricted"] } : {}),
  };
}

export const newKey = () => randomUUID();
export { setSetting };
