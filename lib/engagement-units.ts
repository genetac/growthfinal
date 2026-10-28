/**
 * Customer value units on the Module map.
 *
 * Each unit is a finite piece of scope under an existing module (loyalty, customers). Per-type prices
 * stay in the existing module price records; units add scope, acceptance checks and the restrictions
 * that apply to a business type. Nothing here installs code or proves a client has the feature.
 */
import { BUSINESS_TYPES, NO_BLUEPRINT_SECTORS, type BusinessType } from '../engagement/packages/engagement-core/src/index.ts';

export type UnitStatus = 'built' | 'partial' | 'planned' | 'blocked' | 'internal';
export type UnitFit = 'fits' | 'restricted' | 'custom_quote';

export interface EngagementUnit {
  id: string;
  /** Catalogue module (lib/solution-catalog) and kit backbone module (lib/client-backbone) the unit sits under. */
  module: { catalogue: 'loyalty' | 'crm' | 'customer-retention' | null; backbone: 'loyalty' | 'crm' | null };
  title: string;
  /** What is in scope, as finite limits. */
  scope: string[];
  /** What a client does not get from this unit. */
  excludes: string[];
  dependsOn: string[];
  status: UnitStatus;
  /** What is built and tested, and what is not: honest, dated by the plan, never "live". */
  state: string;
  acceptance: string[];
}

export const engagementUnits: EngagementUnit[] = [
  {
    id: 'VALUE-CORE-1', module: { catalogue: 'loyalty', backbone: 'loyalty' }, title: 'One program: points or stamps',
    scope: ['One program, points or stamps', 'Up to 3 earning rules and up to 10 rewards', 'Vouchers that set points aside, with refunds, expiry choice and approvals', 'A member view of balance, held points, vouchers and history'],
    excludes: ['Cash value or transfers between members (never)', 'Alcohol or tobacco as earning or reward items (never)', 'Random prizes or draws (never)', 'Gift cards (a separate product)'],
    dependsOn: [], status: 'partial',
    state: 'Built in the Node and PHP kits. The PHP kit is tested on native PHP/SQLite; the Node kit against a stand-in for its Prisma layer. Not deployed to any client.',
    acceptance: ['The same order awards once', 'A refund after spend is applied once and the shortfall is shown to a person', 'Two taps on one balance create one voucher', 'Only the eligible part of an order earns', 'A member without consent or the 18+ confirmation cannot join'],
  },
  {
    id: 'VALUE-CARD-2', module: { catalogue: 'loyalty', backbone: 'loyalty' }, title: 'A stamp card next to points',
    scope: ['A second program (stamp card) next to points', 'One full-card reward'], excludes: ['Stamps that convert to points'],
    dependsOn: ['VALUE-CORE-1'], status: 'partial',
    state: 'Created together with points by the blueprints and by the Node kit; separate ledger per program.',
    acceptance: ['Points and stamps balances never mix', 'A full card redeems once'],
  },
  {
    id: 'VALUE-TIERS-3', module: { catalogue: 'loyalty', backbone: 'loyalty' }, title: 'Tiers',
    scope: ['Up to 4 tiers on one basis (value earned, spend or visits)', 'A downgrade rule', 'Extra points, tier-only rewards and a one-time thank-you, each switched separately', 'Staff tier override with approval'], excludes: ['Paid tiers', 'Price discounts per tier'],
    dependsOn: ['VALUE-CORE-1'], status: 'built',
    state: 'Built in the Node and PHP kits: the owner sets up to 4 tiers by spend, visits or points in the admin panel; members see their tier and what is missing (Node member page; PHP through the API). A nightly job applies downgrades at the period end. Three benefits, each switched on separately: extra points per tier, rewards only from a tier (checked by the server) and a one-time thank-you; staff can give a member a tier until a date after approval by another person. Not deployed to any client.',
    acceptance: ['Tier is a pure function of recorded activity', 'A downgrade waits for the period end', 'A refund takes back the boost it paid', 'A thank-you is paid once per tier', 'An override never lowers the earned tier'],
  },
  {
    id: 'VALUE-REFER-4', module: { catalogue: 'loyalty', backbone: 'loyalty' }, title: 'Referrals',
    scope: ['Referral codes', 'A fraud check on shared e-mail or phone', 'A reward to one or both sides after a qualifying activity', 'Release of a block with approval; cancellation'], excludes: ['Payments for referrals in money'],
    dependsOn: ['VALUE-CORE-1'], status: 'built',
    state: 'Built in the Node and PHP kits: one code per member, entered by the new customer when joining; blocked for self-referral, shared e-mail or phone and existing customers; both sides paid once after the first qualifying order and taken back if it is refunded. Staff can ask to release a block the owner allows (never a self-referral); another person approves, and an order made while it was blocked then counts. Unpaid referrals can be cancelled with a reason. Not deployed to any client.',
    acceptance: ['A person cannot refer themselves', 'Each side is paid once', 'A refunded first order takes both payouts back'],
  },
  {
    id: 'VALUE-CONNECT-5', module: { catalogue: 'loyalty', backbone: 'loyalty' }, title: 'One activity source wired end to end',
    scope: ['One source: orders, bookings, check-ins or jobs', 'A reconcile job that replays the last 30 days'], excludes: ['More than one source per unit'],
    dependsOn: ['VALUE-CORE-1'], status: 'partial',
    state: 'Orders are wired in the Node kit with a reconcile route. Bookings, check-ins and jobs are not.',
    acceptance: ['A missed webhook is healed by the reconcile job', 'Replaying a window changes nothing that was already awarded'],
  },
  {
    id: 'KIT-CRM-1', module: { catalogue: 'crm', backbone: 'crm' }, title: 'One customer record per real person',
    scope: ['Canonical contacts built from accounts and orders', 'Phone-only customers included', 'A review list for matches nobody may decide automatically', 'Consent records for loyalty, push and marketing e-mail', 'Merge with the customer\'s points handled by an approval', 'Segments from the program blueprint', 'Retention: reminder at 18 months, closure and unlinking at 24, erase-me on request'],
    excludes: ['Marketing e-mail sending (that is KIT-CRM-2)', 'Merging by guess'],
    dependsOn: [], status: 'partial',
    state: 'Built in the Node and PHP kits. The PHP kit is tested on native PHP/SQLite; the Node kit against a stand-in for its Prisma layer.',
    acceptance: ['One contact per real person', 'An ambiguous match is not merged', 'Two funded accounts cannot merge without an approval', 'A withdrawn consent is honoured at send time', 'After erasure the ledger still balances and the person is no longer linked'],
  },
  {
    id: 'KIT-CRM-2', module: { catalogue: 'customer-retention', backbone: 'crm' }, title: 'Marketing e-mail with consent and unsubscribe',
    scope: ['A one-click unsubscribe link in every message', 'A suppression list', 'Marketing e-mail consent required', 'Sending through the existing SMTP adapter, rate-limited'],
    excludes: ['Sending before the owner switches it on with a sender name and a postal address', 'Bought or imported lists', 'Open and click tracking'],
    dependsOn: ['KIT-CRM-1'], status: 'built',
    state: 'Built in the Node and PHP kits and off by default: the owner switches it on, every campaign has a dry run and an approval (the owner for the first one), and sends go out in limited batches. Tested with a recorded transport; not yet tried against a real mail provider.',
    acceptance: ['No message without a granted marketing_email consent at the moment of sending', 'Unsubscribe works without signing in and is honoured immediately', 'A suppressed address is not mailed until the person agrees again', 'Every message carries the sender, a postal address and List-Unsubscribe headers'],
  },
  {
    id: 'HOSTED-1', module: { catalogue: null, backbone: null }, title: 'Hosted multi-business engine (internal)',
    scope: ['PostgreSQL adapter with row-level security for several businesses'], excludes: ['Everything in a client kit'],
    dependsOn: [], status: 'internal',
    state: 'Built and tested on an in-process PostgreSQL. Not deployed. Revisit only when a trigger in DECISIONS.md H5 is met.',
    acceptance: ['Tenant A cannot read or write tenant B'],
  },
];

export const hostedTriggers = ['15 or more live clients on the engine', 'A client needs one balance shared across separately hosted sites', 'A partner wants to resell the engine without running kits', 'The agency needs live cross-client analytics'] as const;

export function engagementUnit(id: string) {
  const u = engagementUnits.find((x) => x.id === id);
  if (!u) throw new Error(`Unknown engagement unit ${id}.`);
  return u;
}
export const unitsForModule = (catalogueId: string) => engagementUnits.filter((u) => u.module.catalogue === catalogueId);

/** What switching a program on means for each business type (decision H6). */
export interface TypeRestrictions { fit: UnitFit; summary: string; reasons: string[]; needsRegulatedConfirmation: boolean; memberIsGuardian: boolean; noBlueprint: boolean }

const ALCOHOL_TYPES: BusinessType[] = ['restaurant', 'events', 'accommodation', 'retail', 'general'];

export function restrictionsFor(type: string): TypeRestrictions {
  const t = (BUSINESS_TYPES as readonly string[]).includes(type) ? (type as BusinessType) : null;
  if ((NO_BLUEPRINT_SECTORS as readonly string[]).includes(type)) return { fit: 'custom_quote', summary: 'No blueprint for this sector: an operator reviews the business first.', reasons: ['No blueprint for this sector: an operator reviews the business before any program is offered.'], needsRegulatedConfirmation: false, memberIsGuardian: false, noBlueprint: true };
  if (!t) return { fit: 'custom_quote', summary: 'Unknown business type.', reasons: ['Unknown business type.'], needsRegulatedConfirmation: false, memberIsGuardian: false, noBlueprint: true };
  const reasons: string[] = ['Points have no cash value, cannot be transferred and are redeemed only with the business.', 'Members are adults; enrolment records consent and a 18+ confirmation.', 'No random prizes or draws.'];
  if (ALCOHOL_TYPES.includes(t)) reasons.push('Alcohol and tobacco never earn and are never rewards: the kit sends only the eligible part of an order.');
  const health = t === 'health';
  if (health) reasons.push('Health programs stay drafts until the client\'s own adviser has confirmed in writing; prescription medicines and treatments can never earn.');
  const guardian = t === 'education';
  if (guardian) reasons.push('For child-facing businesses the parent or guardian is the member.');
  const summary = health ? 'Regulated: the program stays a draft until the client\'s adviser confirms in writing.' : t === 'general' ? 'Any other business: rules are set and quoted per business.' : 'Fits, with the standing rules for every program.';
  return { fit: health ? 'restricted' : t === 'general' ? 'custom_quote' : 'fits', summary, reasons, needsRegulatedConfirmation: health, memberIsGuardian: guardian, noBlueprint: false };
}

/** The unit's fit for one business type. A blocked unit is blocked everywhere; HOSTED-1 is internal. */
export function unitFit(unitId: string, type: string): { fit: UnitFit | 'blocked' | 'internal'; why: string } {
  const u = engagementUnit(unitId);
  if (u.status === 'internal') return { fit: 'internal', why: 'Not offered to clients.' };
  if (u.status === 'blocked') return { fit: 'blocked', why: u.state };
  const r = restrictionsFor(type);
  return { fit: r.fit, why: r.summary };
}
