/**
 * Client onboarding for the customer value programs (plan Phase 10).
 *
 * Two businesses of the same type rarely earn the same way. The business type gives a starting point; during onboarding
 * the operator records, for this business, what counts as an earning activity, how it reaches the kit (recorded by staff,
 * or sent automatically by another system), when it becomes final, how it earns, what a refund does, and which parts are
 * switched on. From that profile Growth OS builds the program drafts and the provider tasks.
 *
 * The kits receive only their own orders automatically. Anything else chosen as "automatic" is written as provider work
 * (connect that system) and, until then, staff record it by hand: nothing here claims an integration that does not exist.
 * Choices the kits do not implement (points that count only N days later, taking back everything on any refund) become
 * provider tasks too. Text for owners and members comes in Lithuanian and English; all of it is a suggestion to edit.
 */
import {
  INTAKE_KINDS, blueprintFor, rateFromDecimal, type BusinessType, type EarnRule, type IntakeKind, type Ladder, type ProgramConfig, type ProviderTask,
} from '../engagement/packages/engagement-core/src/index.ts';
import type { WordingLocale } from './engagement-rewards.ts';

export const ONBOARDING_VERSION = 1;
export type Intake = 'automatic' | 'manual';
export type FinalWhen = 'paid' | 'completed' | 'days_after';
export type RefundHandling = 'share' | 'whole';

export interface ActivityChoice {
  kind: IntakeKind;
  intake: Intake;
  /** Where it comes from, in the business's words: "kit orders", "till", "Treatwell", "paper diary". */
  source: string;
  finalWhen: FinalWhen;
  /** For days_after: how many days after the activity it counts. */
  daysAfter?: number;
  /** Points per euro spent, fixed points per activity, stamps per activity. */
  earn: { perEuro: number; fixed: number; stamps: number };
  refunds: RefundHandling;
}

export interface OnboardingProfile {
  version: 1;
  businessType: BusinessType;
  locale: WordingLocale;
  activities: ActivityChoice[];
  modules: { points: boolean; stamps: boolean; tiers: boolean; referrals: boolean; newsletters: boolean };
  /** Free notes for the provider (opening hours, staff roles, who approves). */
  notes: string;
}

export const ACTIVITY_LABEL: Record<IntakeKind, { lt: string; en: string }> = {
  purchase: { lt: 'pirkiniai', en: 'purchases' },
  booking: { lt: 'įvykę vizitai pagal rezervaciją', en: 'completed bookings' },
  visit: { lt: 'apsilankymai', en: 'visits' },
  job: { lt: 'atlikti darbai', en: 'completed jobs' },
  membership: { lt: 'narystės mokesčiai', en: 'membership payments' },
};

/** The kit's own orders are the only automatic intake a kit has. */
export const KIT_AUTOMATIC_SOURCE = 'kit orders';
const isKitOrders = (a: ActivityChoice) => a.kind === 'purchase' && a.source.trim().toLowerCase() === KIT_AUTOMATIC_SOURCE;

/** Types whose referral is off by default (decision D3); the owner can opt in. */
const REFERRALS_OFF: readonly BusinessType[] = ['health', 'nonprofit', 'restaurant'];
/** Types that usually sell through the kit's own online orders. */
const ORDERS_ONLINE: readonly BusinessType[] = ['restaurant', 'retail', 'general', 'events'];

// ---- templates: suggested text, Lithuanian and English ---------------------------------------------------------------

interface TypeText {
  tiers: { lt: [string, string]; en: [string, string]; basis: Ladder['basis']; thresholds: [number, number] };
  member: { lt: string; en: string };
  referral: { lt: string; en: string } | null;
  restrictions: { lt: string; en: string }[];
}
const NO_CASH = { lt: 'Taškai neturi piniginės vertės, jų negalima perleisti ar išsimokėti.', en: 'Points have no cash value and cannot be transferred or paid out.' };
const ALCOHOL = { lt: 'Alkoholis ir tabakas taškų neuždirba ir nėra prizai.', en: 'Alcohol and tobacco never earn points and are never rewards.' };
const REF = (lt: string, en: string) => ({ lt, en });
/** Spend thresholds are in euros, visit thresholds in visits. */
const T: Record<BusinessType, TypeText> = {
  restaurant: { tiers: { lt: ['Nuolatinis svečias', 'Namų svečias'], en: ['Regular guest', 'House guest'], basis: 'spend_minor', thresholds: [100, 300] }, member: { lt: 'Už kiekvieną užsakymą gaunate taškų ir antspaudą kortelėje.', en: 'Every order earns points and a stamp on your card.' }, referral: null, restrictions: [NO_CASH, ALCOHOL] },
  beauty: { tiers: { lt: ['Sidabrinė klientė', 'Auksinė klientė'], en: ['Silver client', 'Gold client'], basis: 'spend_minor', thresholds: [150, 500] }, member: { lt: 'Taškus gaunate už įvykusius vizitus ir pirkinius salone.', en: 'You earn points for completed appointments and purchases in the salon.' }, referral: REF('Pakvieskite draugę: gausite taškų po jos pirmo vizito.', 'Invite a friend: you earn points after her first appointment.'), restrictions: [NO_CASH] },
  fitness: { tiers: { lt: ['Aktyvus', 'Ištikimas'], en: ['Active', 'Committed'], basis: 'visits', thresholds: [20, 60] }, member: { lt: 'Taškus ir antspaudus gaunate už kiekvieną apsilankymą ir narystės mokestį.', en: 'Every visit and membership payment earns points and stamps.' }, referral: REF('Pakvieskite draugą sportuoti kartu.', 'Invite a friend to train with you.'), restrictions: [NO_CASH] },
  retail: { tiers: { lt: ['Sidabrinis', 'Auksinis'], en: ['Silver', 'Gold'], basis: 'spend_minor', thresholds: [150, 500] }, member: { lt: 'Už kiekvieną pirkinį gaunate taškų.', en: 'Every purchase earns points.' }, referral: REF('Pakvieskite draugą: abu gausite taškų po jo pirmo pirkinio.', 'Invite a friend: you both earn points after their first purchase.'), restrictions: [NO_CASH] },
  services: { tiers: { lt: ['Nuolatinis klientas', 'Ypatingas klientas'], en: ['Regular client', 'Valued client'], basis: 'spend_minor', thresholds: [300, 1000] }, member: { lt: 'Taškus gaunate už atliktas paslaugas.', en: 'You earn points for completed services.' }, referral: REF('Rekomenduokite mus pažįstamiems.', 'Recommend us to people you know.'), restrictions: [NO_CASH] },
  trades: { tiers: { lt: ['Nuolatinis klientas', 'Ypatingas klientas'], en: ['Regular client', 'Valued client'], basis: 'spend_minor', thresholds: [500, 2000] }, member: { lt: 'Taškus gaunate už atliktus ir apmokėtus darbus.', en: 'You earn points for completed, paid jobs.' }, referral: REF('Rekomenduokite mus kaimynams ir draugams.', 'Recommend us to neighbours and friends.'), restrictions: [NO_CASH] },
  health: { tiers: { lt: ['Nuolatinis pacientas', 'Ilgametis pacientas'], en: ['Regular patient', 'Long-standing patient'], basis: 'visits', thresholds: [5, 15] }, member: { lt: 'Programa įjungiama tik gavus konsultanto rašytinį patvirtinimą.', en: 'The program is switched on only after the adviser confirms in writing.' }, referral: null, restrictions: [NO_CASH, { lt: 'Skatinimas sveikatos priežiūroje gali būti reguliuojamas.', en: 'Incentives in health care can be regulated.' }] },
  accommodation: { tiers: { lt: ['Sugrįžtantis svečias', 'Ištikimas svečias'], en: ['Returning guest', 'Loyal guest'], basis: 'spend_minor', thresholds: [300, 1000] }, member: { lt: 'Taškus gaunate už įvykusias viešnages.', en: 'You earn points for completed stays.' }, referral: REF('Pakvieskite draugus apsistoti pas mus.', 'Invite friends to stay with us.'), restrictions: [NO_CASH] },
  education: { tiers: { lt: ['Aktyvus mokinys', 'Ištikimas mokinys'], en: ['Active learner', 'Committed learner'], basis: 'visits', thresholds: [10, 30] }, member: { lt: 'Narys yra tėvai ar globėjai; taškus gaunate už lankomas pamokas.', en: 'The member is the parent or guardian; attended classes earn points.' }, referral: REF('Pakvieskite kitą šeimą į bandomąją pamoką.', 'Invite another family to a trial class.'), restrictions: [NO_CASH, { lt: 'Vaiko vardu registruojasi tėvai ar globėjai.', en: 'Parents or guardians sign up on behalf of a child.' }] },
  events: { tiers: { lt: ['Lankytojas', 'Ištikimas lankytojas'], en: ['Visitor', 'Loyal visitor'], basis: 'spend_minor', thresholds: [100, 400] }, member: { lt: 'Taškus gaunate už bilietus ir apsilankymus renginiuose.', en: 'You earn points for tickets and event visits.' }, referral: REF('Pakvieskite draugą į renginį.', 'Bring a friend to an event.'), restrictions: [NO_CASH, ALCOHOL] },
  nonprofit: { tiers: { lt: ['Rėmėjas', 'Ilgametis rėmėjas'], en: ['Supporter', 'Long-standing supporter'], basis: 'visits', thresholds: [5, 20] }, member: { lt: 'Antspaudus gaunate už apsilankymus ir narystę.', en: 'Visits and membership earn stamps.' }, referral: null, restrictions: [NO_CASH, { lt: 'Aukos taškų neuždirba.', en: 'Donations never earn points.' }] },
  general: { tiers: { lt: ['Sidabrinis', 'Auksinis'], en: ['Silver', 'Gold'], basis: 'spend_minor', thresholds: [100, 300] }, member: { lt: 'Už kiekvieną pirkinį gaunate taškų.', en: 'Every purchase earns points.' }, referral: REF('Pakvieskite draugą.', 'Invite a friend.'), restrictions: [NO_CASH] },
};

/** Suggested owner- and member-facing text for a type, in one language. */
export function templateText(type: BusinessType, locale: WordingLocale) {
  const t = T[type];
  return { tierNames: [...t.tiers[locale]], tierBasis: t.tiers.basis, tierThresholds: [...t.tiers.thresholds], member: t.member[locale], referral: t.referral?.[locale] ?? null, restrictions: t.restrictions.map((r) => r[locale]) };
}

// ---- the profile -----------------------------------------------------------------------------------------------------

/** The business type's starting point: what its template earns on, and how it usually reaches the kit. */
export function defaultOnboarding(type: BusinessType, locale: WordingLocale = 'lt'): OnboardingProfile {
  const bp = blueprintFor(type);
  const points = bp.programs.find((p) => p.key === 'points');
  const stamps = bp.programs.find((p) => p.key === 'stamps');
  const kinds = INTAKE_KINDS.filter((k) => bp.programs.some((p) => p.rules.some((r) => r.kind === k)));
  if (type === 'health') {
    // No template until the adviser confirms (H6): a visit card recorded by staff, as the draft starts.
    return { version: 1, businessType: type, locale, notes: '', modules: { points: false, stamps: true, tiers: false, referrals: false, newsletters: false },
      activities: [{ kind: 'visit', intake: 'manual', source: 'staff', finalWhen: 'completed', earn: { perEuro: 0, fixed: 0, stamps: 1 }, refunds: 'share' }] };
  }
  const activities = [...new Set(kinds)].map((kind): ActivityChoice => {
    const rate = points?.rules.find((r) => r.kind === kind && r.award.type === 'rate');
    const fixed = points?.rules.find((r) => r.kind === kind && r.award.type === 'fixed');
    const stamp = stamps?.rules.find((r) => r.kind === kind);
    const automatic = kind === 'purchase' && ORDERS_ONLINE.includes(type);
    return {
      kind, intake: automatic ? 'automatic' : 'manual', source: automatic ? KIT_AUTOMATIC_SOURCE : 'staff',
      finalWhen: kind === 'purchase' || kind === 'membership' ? 'paid' : 'completed',
      earn: {
        perEuro: rate && rate.award.type === 'rate' ? Math.round((rate.award.amount * 100 / rate.award.perMinor) * 100) / 100 : 0,
        fixed: fixed && fixed.award.type === 'fixed' ? fixed.award.amount : 0,
        stamps: stamp && stamp.award.type === 'fixed' ? stamp.award.amount : 0,
      },
      refunds: 'share',
    };
  });
  return {
    version: 1, businessType: type, locale, activities,
    modules: { points: Boolean(points), stamps: Boolean(stamps), tiers: false, referrals: Boolean(points?.referral) && !REFERRALS_OFF.includes(type), newsletters: false },
    notes: '',
  };
}

const num = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

/** Paths and messages; empty when the profile can be used. */
export function validateOnboarding(p: OnboardingProfile): string[] {
  const e: string[] = [];
  if (p?.version !== 1) return ['version: must be 1'];
  if (!(['lt', 'en'] as unknown[]).includes(p.locale)) e.push('locale: lt or en');
  if (!Array.isArray(p.activities) || p.activities.length === 0) e.push('activities: at least one earning activity');
  const seen = new Set<string>();
  (p.activities ?? []).forEach((a, i) => {
    const at = `activities[${i}]`;
    if (!(INTAKE_KINDS as readonly string[]).includes(a.kind)) e.push(`${at}.kind: one of ${INTAKE_KINDS.join(', ')}`);
    if (seen.has(a.kind)) e.push(`${at}.kind: ${a.kind} is listed twice`);
    seen.add(a.kind);
    if (!['automatic', 'manual'].includes(a.intake)) e.push(`${at}.intake: automatic or manual`);
    if (typeof a.source !== 'string' || !a.source.trim() || a.source.length > 60) e.push(`${at}.source: 1-60 characters`);
    if (!['paid', 'completed', 'days_after'].includes(a.finalWhen)) e.push(`${at}.finalWhen: paid, completed or days_after`);
    if (a.finalWhen === 'days_after' && !(Number.isInteger(a.daysAfter) && a.daysAfter! >= 1 && a.daysAfter! <= 90)) e.push(`${at}.daysAfter: a whole number of days from 1 to 90`);
    if (!num(a.earn?.perEuro, 0, 100) || Math.round(a.earn.perEuro * 100) !== a.earn.perEuro * 100) e.push(`${at}.earn.perEuro: 0-100, at most two decimals`);
    if (!(Number.isInteger(a.earn?.fixed) && num(a.earn.fixed, 0, 10_000))) e.push(`${at}.earn.fixed: a whole number from 0 to 10000`);
    if (!(Number.isInteger(a.earn?.stamps) && num(a.earn.stamps, 0, 10))) e.push(`${at}.earn.stamps: a whole number from 0 to 10`);
    if (a.earn && a.earn.perEuro === 0 && a.earn.fixed === 0 && a.earn.stamps === 0) e.push(`${at}.earn: earns nothing; remove the activity instead`);
    if (!['share', 'whole'].includes(a.refunds)) e.push(`${at}.refunds: share or whole`);
  });
  const m = p.modules;
  if (!m || ['points', 'stamps', 'tiers', 'referrals', 'newsletters'].some((k) => typeof (m as Record<string, unknown>)[k] !== 'boolean')) e.push('modules: points, stamps, tiers, referrals and newsletters are true or false');
  else {
    if (!m.points && !m.stamps) e.push('modules: points or stamps must be on');
    if ((m.tiers || m.referrals) && !m.points) e.push('modules: tiers and referrals need points');
    if (m.stamps && !(p.activities ?? []).some((a) => a.earn?.stamps > 0)) e.push('modules: stamps are on but no activity gives a stamp');
    if (m.points && !(p.activities ?? []).some((a) => a.earn?.perEuro > 0 || a.earn?.fixed > 0)) e.push('modules: points are on but no activity gives points');
  }
  if (typeof p.notes !== 'string' || p.notes.length > 2000) e.push('notes: up to 2000 characters');
  return e;
}

export interface OnboardingPlan {
  programs: ProgramConfig[];
  /** Work the provider must do before a choice works as described; written into the program file. */
  providerTasks: ProviderTask[];
  /** Plain statements for the operator about how each activity will reach the kit. */
  intake: { kind: IntakeKind; how: 'kit_orders' | 'staff' | 'staff_until_connected'; source: string }[];
}

/**
 * Programs and provider tasks for a profile. Starts from the business type's blueprint (terms, enrolment, approvals,
 * reward slots) and replaces the earning rules, the modules and the tier/referral suggestions.
 */
export function planOnboarding(p: OnboardingProfile): OnboardingPlan {
  const bp = blueprintFor(p.businessType);
  const tx = templateText(p.businessType, p.locale);
  const tasks: ProviderTask[] = [];
  const intake: OnboardingPlan['intake'] = [];
  const pointsRules: EarnRule[] = [];
  const stampRules: EarnRule[] = [];
  for (const a of p.activities) {
    const label = ACTIVITY_LABEL[a.kind].en;
    if (a.intake === 'automatic' && !isKitOrders(a)) {
      tasks.push({ feature: `activity:${a.kind}:automatic`, task: `Connect ${a.source.trim()} so ${label} reach the kit automatically. Until then staff record them by hand.`, price: 'custom quote' });
      intake.push({ kind: a.kind, how: 'staff_until_connected', source: a.source.trim() });
    } else intake.push({ kind: a.kind, how: isKitOrders(a) ? 'kit_orders' : 'staff', source: a.source.trim() });
    if (a.finalWhen === 'days_after') tasks.push({ feature: `activity:${a.kind}:final`, task: `Count ${label} only ${a.daysAfter} days after they happen. The kits count them when they are recorded as paid or completed.`, price: 'custom quote' });
    if (a.refunds === 'whole') tasks.push({ feature: `activity:${a.kind}:refunds`, task: `Take back everything an activity earned on any refund. The kits take back the refunded share.`, price: 'custom quote' });
    const when: EarnRule['when'] = a.kind === 'purchase' ? [{ field: 'eligibleAmountMinor', is: 'at_least', value: 1 }] : [];
    if (a.earn.perEuro > 0) {
      const r = rateFromDecimal(a.earn.perEuro);
      pointsRules.push({ id: `${a.kind}-spend`, version: 1, status: 'active', kind: a.kind, when: structuredClone(when), award: { type: 'rate', amount: r.points, perMinor: r.perMinor }, maxPerActivity: 100_000 });
    }
    if (a.earn.fixed > 0) pointsRules.push({ id: `${a.kind}-flat`, version: 1, status: 'active', kind: a.kind, when: structuredClone(when), award: { type: 'fixed', amount: a.earn.fixed } });
    if (a.earn.stamps > 0) stampRules.push({ id: `${a.kind}-stamp`, version: 1, status: 'active', kind: a.kind, when: structuredClone(when), award: { type: 'fixed', amount: a.earn.stamps } });
  }
  const programs: ProgramConfig[] = [];
  const status = (on: boolean, tpl: ProgramConfig): ProgramConfig['status'] => (!on ? 'draft' : tpl.status);
  // A type without a template (health) borrows the general one's shape; its own type, terms and statuses still apply.
  const general = blueprintFor('general').programs.map((x) => ({ ...x, businessType: p.businessType }));
  const tplPoints = bp.programs.find((x) => x.key === 'points') ?? general.find((x) => x.key === 'points')!;
  const tplStamps = bp.programs.find((x) => x.key === 'stamps') ?? general.find((x) => x.key === 'stamps')!;
  if (p.modules.points && pointsRules.length) {
    const points: ProgramConfig = structuredClone(tplPoints);
    points.rules = pointsRules;
    points.status = status(true, tplPoints);
    const primary = p.activities.find((a) => a.earn.perEuro > 0 || a.earn.fixed > 0)!.kind;
    points.referral = p.modules.referrals ? { qualifyingKind: primary, minAmountMinor: 0, referrerAward: tplPoints?.referral?.referrerAward || 50, refereeAward: 0, lapseDays: 90 } : null;
    // Imported tiers are suggestions the owner switches on in the kit (D7); benefits start off (D3).
    points.ladder = p.modules.tiers ? {
      basis: tx.tierBasis, windowDays: 365, downgrade: 'period_end', periodMonths: 12,
      tiers: tx.tierNames.map((name, i) => ({ key: `tier-${i + 1}`, name, rank: i + 1, threshold: tx.tierBasis === 'spend_minor' ? tx.tierThresholds[i] * 100 : tx.tierThresholds[i] })),
      benefits: { boost: false, tierRewards: false, thankYou: false },
    } : null;
    programs.push(points);
  }
  if (p.modules.stamps && stampRules.length) {
    const stamps: ProgramConfig = structuredClone(tplStamps);
    stamps.rules = stampRules;
    stamps.status = status(true, tplStamps);
    stamps.referral = null; stamps.ladder = null;
    programs.push(stamps);
  }
  if (p.businessType === 'health') for (const x of programs) x.status = 'draft'; // switched on only with the adviser's confirmation (H6)
  if (p.modules.newsletters) tasks.push({ feature: 'newsletters', task: 'Set up the newsletter service with the client, send a real test and check domain authentication (docs/current/NEWSLETTER-LAUNCH.md).', price: null });
  return { programs, providerTasks: tasks, intake };
}

/** True when the plan claims an automatic intake the kits do not have. Used by tests and before export. */
export function claimsMissingIntegration(plan: OnboardingPlan): boolean {
  return plan.intake.some((i) => i.how === 'kit_orders' && i.kind !== 'purchase');
}
