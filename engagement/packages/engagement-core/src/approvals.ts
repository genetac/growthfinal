// Control over manual changes to value.
//
// Team mode (two or more people with admin rights): the person who asks can
// never be the person who approves, whatever their role.
//
// Solo mode (one owner): the owner may approve their own request, but only after
// a cool-off period, and only for the kinds of change that stay inside the
// business. Balance transfers and bulk imports always need the Growth OS
// operator, in either mode.

import type { Id, Iso } from './types.ts';

/** manual_activity: staff recording a visit, booking, job or payment by hand that would award more than the free limit. referral_release: letting a blocked referral pay. */
export type ApprovalSubject = 'adjustment' | 'tier_override' | 'balance_transfer' | 'redemption' | 'bulk_import' | 'manual_activity' | 'referral_release';
export type ApprovalMode = 'team' | 'solo';
/** Who is acting. `operator` is the Growth OS agency side, not the client's staff. */
export type ApprovalRole = 'owner' | 'staff' | 'operator';

/** Thresholds are in the program's own unit (points, stamps). The blueprint converts euros to points. */
export interface ApprovalSettings {
  mode: ApprovalMode;
  /** Manual adjustments up to this size need no approval (reason still required). */
  adjustFreeUpTo: number;
  /** Rewards costing more than this need approval. null = never. */
  redemptionApprovalAbove: number | null;
  /** Solo mode: hours between asking and the owner being allowed to approve. */
  coolOffHours: number;
}

export const DEFAULT_APPROVALS: ApprovalSettings = { mode: 'solo', adjustFreeUpTo: 20, redemptionApprovalAbove: 100, coolOffHours: 24 };

export interface Grant { by: string; role: ApprovalRole; at: Iso }

export interface ApprovalRequest {
  id: Id;
  subject: ApprovalSubject;
  accountId: Id | null;
  /** Signed value for adjustments and transfers; cost for redemptions. */
  amount: number;
  reason: string;
  requestedBy: string;
  requestedAt: Iso;
  state: 'pending' | 'approved' | 'declined' | 'withdrawn' | 'lapsed';
  decidedBy: string | null;
  decidedAt: Iso | null;
  /** Requests left pending this long lapse. */
  lapsesAt: Iso;
  mode: ApprovalMode;
  /** Solo mode: earliest moment the requester may approve their own request. */
  coolOffUntil: Iso | null;
  /** Roles that must each give a grant before the request is approved. Empty = any one other person. */
  needs: ApprovalRole[];
  grants: Grant[];
}

export type DecisionRefusal = 'not_pending' | 'self_approval' | 'lapsed' | 'reason_required' | 'cool_off' | 'role_not_allowed' | 'already_granted';

export type Requirement =
  | { required: false }
  | { required: true; mode: ApprovalMode; coolOffHours: number; needs: ApprovalRole[]; selfApprovalAllowed: boolean };

/** What does this change need before it may be applied? */
export function requirementFor(settings: ApprovalSettings, subject: ApprovalSubject, amount: number): Requirement {
  const abs = Math.abs(amount);
  const solo = settings.mode === 'solo';
  const base = { required: true as const, mode: settings.mode, coolOffHours: solo ? settings.coolOffHours : 0 };
  switch (subject) {
    case 'adjustment':
    case 'manual_activity':
      return abs <= settings.adjustFreeUpTo ? { required: false } : { ...base, needs: [], selfApprovalAllowed: solo };
    case 'referral_release':
      return { ...base, needs: [], selfApprovalAllowed: solo };
    case 'redemption':
      return settings.redemptionApprovalAbove !== null && abs > settings.redemptionApprovalAbove
        ? { ...base, coolOffHours: 0, needs: [], selfApprovalAllowed: solo } : { required: false };
    case 'tier_override':
      return { ...base, needs: [], selfApprovalAllowed: solo };
    case 'balance_transfer':
      // Team mode: a second person. Solo mode: the operator. Never the requester alone.
      return { ...base, coolOffHours: 0, needs: solo ? ['operator'] : [], selfApprovalAllowed: false };
    case 'bulk_import':
      return { ...base, coolOffHours: 0, needs: ['owner', 'operator'], selfApprovalAllowed: false };
  }
}

export function requestApproval(input: { id: Id; subject: ApprovalSubject; accountId: Id | null; amount: number; reason: string; requestedBy: string; now: Iso; lapseDays?: number; settings?: ApprovalSettings }): ApprovalRequest {
  if (input.reason.trim().length < 3) throw new Error('reason_required');
  if (!Number.isSafeInteger(input.amount) || input.amount === 0) throw new Error('invalid_amount');
  const settings = input.settings ?? { ...DEFAULT_APPROVALS, mode: 'team' as const };
  const need = requirementFor(settings, input.subject, input.amount);
  // A change that needs no approval is still recorded; the request is simply created ready to apply by its requester.
  const strict = need.required ? need : { mode: settings.mode, coolOffHours: 0, needs: [] as ApprovalRole[], selfApprovalAllowed: false };
  const coolOffUntil = strict.mode === 'solo' && strict.coolOffHours > 0 ? new Date(Date.parse(input.now) + strict.coolOffHours * 3_600_000).toISOString() : null;
  return {
    id: input.id, subject: input.subject, accountId: input.accountId, amount: input.amount, reason: input.reason.trim(),
    requestedBy: input.requestedBy, requestedAt: input.now, state: 'pending', decidedBy: null, decidedAt: null,
    lapsesAt: new Date(Date.parse(input.now) + (input.lapseDays ?? 14) * 86_400_000).toISOString(),
    mode: strict.mode, coolOffUntil, needs: [...strict.needs], grants: [],
  };
}

export function decide(req: ApprovalRequest, input: { by: string; approve: boolean; now: Iso; role?: ApprovalRole }): { ok: true; request: ApprovalRequest } | { ok: false; refusal: DecisionRefusal } {
  if (req.state !== 'pending') return { ok: false, refusal: 'not_pending' };
  if (Date.parse(input.now) >= Date.parse(req.lapsesAt)) return { ok: false, refusal: 'lapsed' };
  if (!input.approve) return { ok: true, request: { ...req, state: 'declined', decidedBy: input.by, decidedAt: input.now } };

  const role: ApprovalRole = input.role ?? 'staff';
  const self = input.by === req.requestedBy;
  const soloSelf = self && req.mode === 'solo' && req.needs.length === 0 && req.subject !== 'balance_transfer' && req.subject !== 'bulk_import';
  // Two-party requests (bulk import) may be requested and granted by the same person for their own role, since the other role must still grant.
  const twoParty = self && req.needs.length >= 2;
  if (self && !soloSelf && !twoParty) return { ok: false, refusal: 'self_approval' };
  if (soloSelf && req.coolOffUntil && Date.parse(input.now) < Date.parse(req.coolOffUntil)) return { ok: false, refusal: 'cool_off' };
  if (req.needs.length > 0 && !req.needs.includes(role)) return { ok: false, refusal: 'role_not_allowed' };
  if (req.grants.some((g) => g.by === input.by || g.role === role) && req.needs.length > 0) return { ok: false, refusal: 'already_granted' };

  const grants = [...req.grants, { by: input.by, role, at: input.now }];
  const done = req.needs.length === 0 || req.needs.every((n) => grants.some((g) => g.role === n));
  if (!done) return { ok: true, request: { ...req, grants } };
  return { ok: true, request: { ...req, grants, state: 'approved', decidedBy: input.by, decidedAt: input.now } };
}

/** The ledger key an approved adjustment posts under: one approval, one entry. */
export const adjustmentKey = (req: ApprovalRequest) => `adjust:${req.id}`;

/** Weekly digest for the Growth OS operator: solo-mode approvals decided in the period. */
export function soloDigest(requests: ApprovalRequest[], from: Iso, to: Iso): ApprovalRequest[] {
  return requests.filter((r) => r.mode === 'solo' && r.state === 'approved' && r.decidedAt !== null && r.decidedAt >= from && r.decidedAt < to && r.decidedBy === r.requestedBy);
}
