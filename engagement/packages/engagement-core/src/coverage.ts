// Coverage map: for each business type and feature, whether a client can use it today.
//
//   ready          works for the stated setup and has been verified
//   owner_setup    supported; the client owner configures or switches it on
//   provider_work  the service provider must build, connect or verify something first
//   not_offered    deliberately unavailable, with the reason
//
// Unknown always resolves to provider_work: a type, feature, kit capability or map version this code does not know is
// never presented as available. The map is versioned; a kit that meets a newer program file treats it as unknown.

import { BUSINESS_TYPES, NO_BLUEPRINT_SECTORS, blueprintFor, type BusinessType, type ProgramConfig, type RegulatedConfirmation } from './program.ts';
import type { ActivityKind } from './rules.ts';

export const COVERAGE_VERSION = 1;
export const COVERAGE_STATUSES = ['ready', 'owner_setup', 'provider_work', 'not_offered'] as const;
export type CoverageStatus = (typeof COVERAGE_STATUSES)[number];

export const INTAKE_KINDS = ['purchase', 'booking', 'visit', 'job', 'membership'] as const;
export type IntakeKind = (typeof INTAKE_KINDS)[number];
export type ActivityFeature = `activity:${IntakeKind}:${'automatic' | 'manual'}`;
export const PROGRAM_FEATURES = ['customers', 'points', 'stamps', 'tiers', 'tier_boost', 'tier_rewards', 'tier_thank_you', 'referrals', 'newsletters', 'member_page'] as const;
export type ProgramFeature = (typeof PROGRAM_FEATURES)[number];
export type Feature = ProgramFeature | ActivityFeature;
export const FEATURES: Feature[] = [...PROGRAM_FEATURES, ...INTAKE_KINDS.flatMap((k) => [`activity:${k}:automatic`, `activity:${k}:manual`] as ActivityFeature[])];

/** What a kit build can do. Kits declare these; anything not declared is treated as missing. */
export const KIT_CAPABILITIES = ['orders', 'manual_activity', 'tier_benefits', 'referral_release', 'member_page_tiers', 'member_page_referrals', 'member_page_newsletter'] as const;
export type KitCapability = (typeof KIT_CAPABILITIES)[number];

export interface CoverageEntry {
  feature: Feature;
  status: CoverageStatus;
  reason: string;
  /** Things that must be true before the owner can use it (owner_setup) or the provider can finish it. */
  prerequisites: string[];
  /** What the owner does, for owner_setup. */
  setup: string | null;
  /** What the provider must do, for provider_work. */
  providerTask: string | null;
  /** Shown to the operator, e.g. "custom quote". Never a promise. */
  price: string | null;
  /** Part of the business type's template (earning activities only). */
  inTemplate?: boolean;
}

export interface ProviderTask { feature: string; task: string; price: string | null }

export interface CoverageInput {
  businessType: string;
  /** Kit capabilities; omit for a kit-independent view (Growth OS before a kit is chosen). */
  capabilities?: readonly string[];
  /** Programs as configured (imported or local): earning rules of kinds the kit cannot record become provider work. */
  programs?: Pick<ProgramConfig, 'key' | 'status' | 'rules'>[];
  regulatedConfirmation?: RegulatedConfirmation | null;
  /** The owner's own provider sent a real test message successfully (decision D4). */
  newsletterVerified?: boolean;
  /** Coverage map version the program file was written against. */
  fileCoverageVersion?: number | null;
  /** Extra provider tasks the operator wrote into the program file. */
  providerTasks?: ProviderTask[];
}

const entry = (feature: Feature, status: CoverageStatus, reason: string, o: Partial<Omit<CoverageEntry, 'feature' | 'status' | 'reason'>> = {}): CoverageEntry =>
  ({ feature, status, reason, prerequisites: o.prerequisites ?? [], setup: o.setup ?? null, providerTask: o.providerTask ?? null, price: o.price ?? null, ...(o.inTemplate !== undefined ? { inTemplate: o.inTemplate } : {}) });

const unknown = (feature: string, why: string): CoverageEntry =>
  entry(feature as Feature, 'provider_work', why, { providerTask: `Check and describe "${feature}" for this client before offering it.`, price: 'custom quote' });

/** Kinds the type's template earns on (from the blueprint), i.e. what the business normally does. */
export function templateKinds(type: BusinessType): IntakeKind[] {
  const kinds = new Set<ActivityKind>();
  for (const p of blueprintFor(type).programs) for (const r of p.rules) kinds.add(r.kind);
  if (type === 'health') { kinds.add('booking'); kinds.add('visit'); }
  return INTAKE_KINDS.filter((k) => kinds.has(k));
}

const LABEL: Record<IntakeKind, string> = { purchase: 'purchases', booking: 'completed bookings', visit: 'visits', job: 'completed jobs', membership: 'membership payments' };

/**
 * Coverage for one business type, as a list in FEATURES order. Pure: the same input gives the same answer.
 * The kit passes its capabilities and local state; Growth OS passes none for the kit-independent view.
 */
export function coverageFor(input: CoverageInput): { version: number; businessType: string; entries: CoverageEntry[]; providerTasks: ProviderTask[] } {
  const type = input.businessType;
  const caps = new Set(input.capabilities ?? []);
  const kitKnown = input.capabilities !== undefined;
  const out: CoverageEntry[] = [];
  const done = (entries: CoverageEntry[]) => {
    const tasks: ProviderTask[] = entries.filter((e) => e.status === 'provider_work' && e.providerTask).map((e) => ({ feature: e.feature, task: e.providerTask!, price: e.price }));
    for (const t of input.providerTasks ?? []) if (!tasks.some((x) => x.feature === t.feature && x.task === t.task)) tasks.push(t);
    return { version: COVERAGE_VERSION, businessType: type, entries, providerTasks: tasks };
  };

  if ((NO_BLUEPRINT_SECTORS as readonly string[]).includes(type)) {
    for (const f of FEATURES) out.push(f === 'customers' ? entry(f, 'ready', 'Customer records are kept for every business.') : entry(f, 'not_offered', `Sector "${type}" has no loyalty or marketing programs: an operator reviews the business first.`));
    return done(out);
  }
  if (!(BUSINESS_TYPES as readonly string[]).includes(type)) {
    for (const f of FEATURES) out.push(unknown(f, `Business type "${type}" is not in coverage map v${COVERAGE_VERSION}.`));
    return done(out);
  }
  if (input.fileCoverageVersion != null && input.fileCoverageVersion > COVERAGE_VERSION) {
    for (const f of FEATURES) out.push(unknown(f, `The program file was written for coverage map v${input.fileCoverageVersion}; this kit knows v${COVERAGE_VERSION}. Update the kit.`));
    return done(out);
  }

  const t = type as BusinessType;
  const health = t === 'health';
  const confirmed = !health || Boolean(input.regulatedConfirmation?.confirmedBy);
  const general = t === 'general';
  const inTemplate = new Set(templateKinds(t));
  const capOr = (cap: KitCapability) => (kitKnown ? caps.has(cap) : null); // null: depends on the kit
  const quote = 'custom quote';

  // ---- activity intake ----
  const intake: Record<string, CoverageEntry> = {};
  for (const k of INTAKE_KINDS) {
    const auto = `activity:${k}:automatic` as ActivityFeature, manual = `activity:${k}:manual` as ActivityFeature;
    const tpl = inTemplate.has(k);
    if (k === 'purchase' && t === 'restaurant') {
      const has = capOr('orders');
      intake[auto] = has === false ? entry(auto, 'provider_work', 'This kit has no order flow.', { providerTask: 'Add an order flow or connect the client\'s ordering system.', price: quote, inTemplate: tpl })
        : entry(auto, 'owner_setup', 'Paid online orders earn automatically; alcohol and tobacco never earn.', { setup: 'Switch loyalty on in the admin panel.', inTemplate: tpl, prerequisites: has === null ? ['A kit with the order flow (Node or PHP restaurant kit)'] : [] });
    } else {
      intake[auto] = entry(auto, 'provider_work', `Automatic recording of ${LABEL[k]} needs a connection to the client's own system.`, { providerTask: `Connect the client's ${k === 'purchase' ? 'sales or ordering' : k} system so ${LABEL[k]} are recorded automatically, once each.`, price: quote, inTemplate: tpl });
    }
    const m = capOr('manual_activity');
    intake[manual] = m === true
      ? entry(manual, 'owner_setup', `Staff record ${LABEL[k]} by hand in the admin panel; each reference earns once.`, { setup: 'Switch loyalty on and choose which activities count.', inTemplate: tpl })
      : entry(manual, 'provider_work', m === null ? `Staff recording of ${LABEL[k]} depends on the kit version.` : `This kit version cannot record ${LABEL[k]} by hand yet.`, { providerTask: 'Install a kit version with staff activity recording.', price: null, inTemplate: tpl });
  }
  const anyIntake = Object.values(intake).some((e) => e.status === 'owner_setup' || e.status === 'ready');

  // ---- programs ----
  const loyaltyGate = (f: Feature, base: () => CoverageEntry): CoverageEntry => {
    if (health && !confirmed) return entry(f, 'not_offered', 'Health programs stay off until the client\'s own adviser has confirmed in writing.', { prerequisites: ['Recorded adviser confirmation (who, role, date, scope)'] });
    if (general) return entry(f, 'provider_work', 'Any other business: rules are set and quoted per business.', { providerTask: 'Agree the program rules with the client and record them in a blueprint.', price: quote });
    if (!anyIntake) return entry(f, 'provider_work', 'Nothing can be recorded for this business yet, so nothing can earn.', { providerTask: 'Make at least one activity recordable (staff recording or a connection).', price: null });
    return base();
  };

  for (const f of FEATURES) {
    if (f.startsWith('activity:')) {
      out.push(health && !confirmed ? entry(f, 'not_offered', 'Health programs stay off until the client\'s own adviser has confirmed in writing.') : intake[f] ?? unknown(f, 'unknown activity'));
      continue;
    }
    switch (f as ProgramFeature) {
      case 'customers':
        out.push(entry(f, 'ready', 'Customer records are built from accounts and orders, with consent and erasure.')); break;
      case 'points': case 'stamps':
        out.push(loyaltyGate(f, () => entry(f, 'owner_setup', f === 'points' ? 'Points from the activities this business records.' : 'A stamp card next to points.', { setup: 'Switch loyalty on in the admin panel.' }))); break;
      case 'tiers':
        out.push(loyaltyGate(f, () => entry(f, 'owner_setup', 'Up to 4 levels by spend, visits or points; off until the owner switches them on.', { setup: 'Admin panel → Member tiers.' }))); break;
      case 'tier_boost': case 'tier_rewards': case 'tier_thank_you': {
        const has = capOr('tier_benefits');
        out.push(loyaltyGate(f, () => has === true ? entry(f, 'owner_setup', 'A separate switch per benefit.', { setup: 'Admin panel → Member tiers → benefits.', prerequisites: ['Tiers switched on'] })
          : entry(f, 'provider_work', has === null ? 'Tier benefits depend on the kit version.' : 'This kit version has tiers as a status only.', { providerTask: 'Install a kit version with tier benefits.' })));
        break;
      }
      case 'referrals':
        out.push(loyaltyGate(f, () => entry(f, 'owner_setup', t === 'restaurant' || t === 'nonprofit' ? 'Off by default for this business type; the owner may switch it on.' : 'Off until the owner switches it on, even when the program file suggests it.', { setup: 'Admin panel → Refer a friend.' }))); break;
      case 'newsletters':
        out.push(input.newsletterVerified
          ? entry(f, 'ready', 'A real test message with the owner\'s own mail provider succeeded.')
          : entry(f, 'owner_setup', 'Never labelled ready before a real test message with the owner\'s own provider (decision D4).', { setup: 'Admin panel → Mail service: connect the provider and send a test; then Newsletter e-mails.', prerequisites: ['Working mail service', 'Sender name and postal address'] }));
        break;
      case 'member_page': {
        const parts = (['member_page_tiers', 'member_page_referrals', 'member_page_newsletter'] as KitCapability[]).map(capOr);
        out.push(parts.every((p) => p === true) ? entry(f, 'owner_setup', 'Members see points, stamps, tier, referral code and the newsletter switch once loyalty is on.', { setup: 'Switch loyalty on.' })
          : entry(f, 'provider_work', parts.some((p) => p === null) ? 'What members see depends on the kit.' : 'This kit\'s member page does not show every feature yet.', { providerTask: 'Install a kit whose member page shows tier, referral code and newsletter switch.' }));
        break;
      }
      default: out.push(unknown(f, 'unknown feature'));
    }
  }

  // Earning rules in the configured programs whose activity cannot be recorded here: reported, never silently dropped.
  const extra: ProviderTask[] = [];
  for (const p of input.programs ?? []) for (const r of p.rules) {
    if (r.status !== 'active' || !(INTAKE_KINDS as readonly string[]).includes(r.kind)) continue;
    const k = r.kind as IntakeKind;
    const ok = [intake[`activity:${k}:automatic`], intake[`activity:${k}:manual`]].some((e) => e.status === 'owner_setup' || e.status === 'ready');
    if (!ok) extra.push({ feature: `activity:${k}`, task: `Program "${p.key}" rule "${r.id}" earns on ${LABEL[k]}, which this kit cannot record yet.`, price: null });
  }
  const res = done(out);
  for (const x of extra) if (!res.providerTasks.some((y) => y.task === x.task)) res.providerTasks.push(x);
  return res;
}

/** The whole map, kit-independent: every type and sector. */
export function coverageMatrix(): Record<string, CoverageEntry[]> {
  const out: Record<string, CoverageEntry[]> = {};
  for (const t of [...BUSINESS_TYPES, ...NO_BLUEPRINT_SECTORS]) out[t] = coverageFor({ businessType: t }).entries;
  return out;
}

/** Status of one feature, defaulting to provider_work for anything not described. */
export const statusOf = (c: { entries: CoverageEntry[] }, feature: string): CoverageStatus => c.entries.find((e) => e.feature === feature)?.status ?? 'provider_work';
/** May members see and use it? Only ready or owner_setup features, and the owner must still have switched them on. */
export const offered = (c: { entries: CoverageEntry[] }, feature: string) => ['ready', 'owner_setup'].includes(statusOf(c, feature));
