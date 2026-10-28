/**
 * Reward wording per business type.
 *
 * A program draft gets reward names that fit the business: from the business type an operator entered or the scan
 * detected (the intake category), in the business's language. Operators edit them in the draft; the client's own staff
 * can rename them again in the kit. Every name, wherever it is set, passes the same restricted-word check: alcohol and
 * tobacco are never rewards, and nothing may promise cash or a prize draw.
 */
import { spendEquivalent, type BusinessType, type ProgramConfig, type RewardSeed } from '../engagement/packages/engagement-core/src/index.ts';

export type WordingLocale = 'lt' | 'en';
export const WORDING_LOCALES: readonly WordingLocale[] = ['lt', 'en'];

interface Suggestion { key: string; lt: string; en: string; euro: number; fulfilment: RewardSeed['fulfilment'] }
interface TypeWording { points: Suggestion[]; stampCard: { lt: string; en: string } | null }

/** Costs are in euros of spend; they become points through the program's own earn rate. */
const W: Record<BusinessType, TypeWording> = {
  restaurant: { points: [
    { key: 'hot-drink', lt: 'Kava arba arbata dovanų', en: 'Free coffee or tea', euro: 30, fulfilment: 'counter' },
    { key: 'dessert', lt: 'Desertas dovanų', en: 'Free dessert', euro: 50, fulfilment: 'counter' },
    { key: 'main-dish', lt: 'Pagrindinis patiekalas dovanų', en: 'Free main dish', euro: 120, fulfilment: 'counter' },
  ], stampCard: { lt: 'Patiekalas dovanų už pilną kortelę', en: 'Free dish for a full card' } },
  beauty: { points: [
    { key: 'care-sample', lt: 'Priežiūros priemonės mėginys', en: 'Care product sample', euro: 40, fulfilment: 'counter' },
    { key: 'add-on', lt: 'Papildoma procedūra dovanų', en: 'Free add-on treatment', euro: 120, fulfilment: 'experience' },
  ], stampCard: { lt: 'Procedūra už pusę kainos', en: 'Half-price treatment' } },
  fitness: { points: [
    { key: 'guest-pass', lt: 'Kvietimas draugui vienam apsilankymui', en: 'One guest pass for a friend', euro: 40, fulfilment: 'code' },
    { key: 'coach-session', lt: 'Treniruotė su treneriu', en: 'Session with a coach', euro: 150, fulfilment: 'experience' },
  ], stampCard: { lt: 'Apsilankymas dovanų', en: 'Free visit' } },
  retail: { points: [
    { key: 'gift-wrap', lt: 'Dovanų pakavimas', en: 'Gift wrapping', euro: 20, fulfilment: 'counter' },
    { key: 'discount-5', lt: '5 € nuolaida kitam pirkiniui', en: '€5 off your next purchase', euro: 100, fulfilment: 'code' },
  ], stampCard: { lt: '10 % nuolaida kitam pirkiniui', en: '10% off your next purchase' } },
  services: { points: [
    { key: 'priority', lt: 'Pirmumas registruojantis', en: 'Priority booking', euro: 60, fulfilment: 'experience' },
    { key: 'discount-10', lt: '10 € nuolaida kitai paslaugai', en: '€10 off your next service', euro: 200, fulfilment: 'code' },
  ], stampCard: { lt: 'Nuolaida kitai paslaugai', en: 'Discount on your next service' } },
  trades: { points: [
    { key: 'inspection', lt: 'Patikra dovanų', en: 'Free check-up', euro: 300, fulfilment: 'experience' },
  ], stampCard: null },
  health: { points: [], stampCard: null }, // switched off until the client's adviser confirms (H6)
  accommodation: { points: [
    { key: 'late-checkout', lt: 'Vėlyvas išsiregistravimas', en: 'Late check-out', euro: 100, fulfilment: 'experience' },
    { key: 'breakfast', lt: 'Pusryčiai dovanų', en: 'Free breakfast', euro: 150, fulfilment: 'counter' },
  ], stampCard: { lt: 'Naktis už pusę kainos', en: 'Half-price night' } },
  education: { points: [
    { key: 'materials', lt: 'Mokymosi priemonių rinkinys', en: 'Learning materials pack', euro: 60, fulfilment: 'counter' },
    { key: 'trial-class', lt: 'Bandomoji pamoka draugui', en: 'Trial class for a friend', euro: 100, fulfilment: 'code' },
  ], stampCard: { lt: 'Pamoka dovanų', en: 'Free class' } },
  events: { points: [
    { key: 'early-access', lt: 'Ankstyva bilietų pardavimo prieiga', en: 'Early ticket access', euro: 60, fulfilment: 'code' },
    { key: 'merch', lt: 'Renginio suvenyras', en: 'Event souvenir', euro: 100, fulfilment: 'counter' },
  ], stampCard: { lt: 'Bilietas dovanų', en: 'Free ticket' } },
  nonprofit: { points: [], stampCard: { lt: 'Padėkos dovanėlė', en: 'Thank-you gift' } },
  general: { points: [
    { key: 'thank-you', lt: 'Padėkos dovanėlė', en: 'Thank-you gift', euro: 50, fulfilment: 'counter' },
    { key: 'discount-5', lt: '5 € nuolaida kitam pirkiniui', en: '€5 off your next purchase', euro: 100, fulfilment: 'code' },
  ], stampCard: { lt: 'Dovana už pilną kortelę', en: 'Gift for a full card' } },
};

/** Words that make a reward impossible: alcohol and tobacco (H6), cash (H3) and luck (H6). Lithuanian and English. */
export const RESTRICTED_REWARD_WORDS = [
  'alus', 'alaus', 'alų', 'vynas', 'vyno', 'vyną', 'degtinė', 'degtinės', 'viskis', 'viskio', 'konjakas', 'likeris', 'romas', 'džinas', 'tekila', 'šampanas', 'prosecco', 'cava', 'sidras',
  'alkoholis', 'alkoholinis', 'alkoholiniai', 'kokteilis', 'cigaretės', 'cigaras', 'tabakas', 'šiša', 'kaljanas', 'arakas',
  'wine', 'beer', 'whisky', 'whiskey', 'vodka', 'rum', 'gin', 'tequila', 'cider', 'champagne', 'liqueur', 'spirits', 'cocktail', 'tobacco', 'cigarette', 'cigar', 'hookah', 'shisha', 'arak', 'arrack', 'lager',
  'grynieji', 'grynaisiais', 'pinigai', 'pinigų', 'cash', 'loterija', 'loterijos', 'lottery', 'burtai', 'traukimas', 'raffle', 'prize draw', 'jackpot',
] as const;

const words = (s: string) => s.toLowerCase().normalize('NFC').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** The first restricted word or phrase found in a reward name, or null. Extra words are the business's own list. */
export function restrictedRewardWord(text: string, extra: readonly string[] = []): string | null {
  const w = new Set(words(text));
  const lower = ` ${words(text).join(' ')} `;
  for (const k of [...RESTRICTED_REWARD_WORDS, ...extra]) {
    const key = k.toLowerCase().trim();
    if (!key) continue;
    if (key.includes(' ') ? lower.includes(` ${key} `) : w.has(key)) return key;
  }
  return null;
}

/** Problems with one reward name, as messages. Empty = usable. */
export function rewardNameProblems(name: unknown, extra: readonly string[] = []): string[] {
  if (typeof name !== 'string') return ['name must be text'];
  const n = name.trim();
  const out: string[] = [];
  if (n.length < 2 || n.length > 80) out.push('name must be 2–80 characters');
  const bad = restrictedRewardWord(n, extra);
  if (bad) out.push(`"${bad}" cannot be part of a reward: alcohol, tobacco, cash and prize draws are never rewards`);
  return out;
}

export interface RewardWording { source: 'business-type' | 'edited'; businessType: BusinessType; locale: WordingLocale; at: string; by: string }

/**
 * The reward list and stamp-card wording a type starts with, priced through the program's own rate. Keeps the
 * engine's own non-reward settings (stock, limits) at their defaults.
 */
export function suggestRewards(programs: ProgramConfig[], type: BusinessType, locale: WordingLocale): ProgramConfig[] {
  const w = W[type];
  return programs.map((p) => {
    if (p.key === 'points') {
      const rewards: RewardSeed[] = [];
      for (const s of w.points) {
        const cost = spendEquivalent(p, s.euro * 100);
        if (cost < 1) continue; // a program that earns nothing cannot price a reward
        rewards.push({ key: s.key, name: s[locale], cost, stock: null, perMemberLimit: null, fulfilment: s.fulfilment, approvalAbove: null });
      }
      return { ...p, rewards };
    }
    if (p.key === 'stamps') {
      return { ...p, rewards: p.rewards.map((r) => (r.key === 'full-card' && w.stampCard ? { ...r, name: w.stampCard[locale] } : r)) };
    }
    return p;
  });
}

/** Every reward name in a configuration that may not be used, with its path. */
export function rewardWordingErrors(programs: ProgramConfig[], extra: readonly string[] = []): string[] {
  const out: string[] = [];
  programs.forEach((p, i) => p.rewards.forEach((r, j) => { for (const m of rewardNameProblems(r.name, extra)) out.push(`programs[${i}].rewards[${j}].name: ${m}`); }));
  return out;
}
