// Rewards and redemptions. The price always comes from the reward record on the
// server; anything a client sends as a price is ignored and flagged.

import type { Id, Iso } from './types.ts';

export interface Reward {
  id: Id;
  programId: Id;
  name: string;
  cost: number;
  /** null = unlimited. */
  stock: number | null;
  perMemberLimit: number | null;
  availableFrom: Iso | null;
  availableUntil: Iso | null;
  status: 'draft' | 'active' | 'paused' | 'retired';
  /** How the member receives it; the engine records a reference, it does not deliver. */
  fulfilment: 'counter' | 'code' | 'shipping' | 'experience' | 'donation';
  /** Above this cost a second person must approve the redemption. null = never. */
  approvalAbove: number | null;
  /** Never redeemable when any of these is set (H3, H6). Checked again at redemption time. */
  restricted?: boolean;
  cashValue?: boolean;
  luckBased?: boolean;
}

export type RedemptionState = 'requested' | 'awaiting_approval' | 'held' | 'fulfilled' | 'cancelled' | 'lapsed' | 'reversed';

export interface Redemption {
  id: Id;
  accountId: Id;
  rewardId: Id;
  cost: number;
  state: RedemptionState;
  key: string;
  holdId: Id | null;
  /** Voucher code, shipment id or similar. */
  reference: string | null;
  requestedBy: string;
  approvedBy: string | null;
  at: Iso;
  settledAt: Iso | null;
}

export type RedeemRefusal = 'reward_inactive' | 'reward_not_started' | 'reward_ended' | 'out_of_stock' | 'member_limit_reached' | 'program_mismatch' | 'reward_not_allowed';

export interface RedeemCheck {
  ok: boolean;
  refusal?: RedeemRefusal;
  cost: number;
  needsApproval: boolean;
  /** True when the caller sent a price that differs from the reward's. */
  clientPriceIgnored: boolean;
}

export function checkRedeem(input: {
  reward: Reward; programId: Id; now: Iso;
  /** Redemptions of this reward by this member that still count (not cancelled, lapsed or reversed). */
  memberCount: number;
  /** Units of stock already committed (held or fulfilled). */
  committed: number;
  clientPrice?: number;
  /** Program-wide limit (from the approval settings) used when the reward has none of its own. */
  programApprovalAbove?: number | null;
}): RedeemCheck {
  const { reward: r, now } = input;
  const base = { cost: r.cost, needsApproval: (r.approvalAbove ?? input.programApprovalAbove ?? null) !== null && r.cost > (r.approvalAbove ?? input.programApprovalAbove)!, clientPriceIgnored: input.clientPrice !== undefined && input.clientPrice !== r.cost };
  const no = (refusal: RedeemRefusal): RedeemCheck => ({ ok: false, refusal, ...base });
  if (r.programId !== input.programId) return no('program_mismatch');
  if (r.restricted || r.cashValue || r.luckBased || r.fulfilment === 'donation') return no('reward_not_allowed');
  if (r.status !== 'active') return no('reward_inactive');
  if (r.availableFrom && Date.parse(now) < Date.parse(r.availableFrom)) return no('reward_not_started');
  if (r.availableUntil && Date.parse(now) >= Date.parse(r.availableUntil)) return no('reward_ended');
  if (r.stock !== null && input.committed >= r.stock) return no('out_of_stock');
  if (r.perMemberLimit !== null && input.memberCount >= r.perMemberLimit) return no('member_limit_reached');
  return { ok: true, ...base };
}

const MOVES: Record<RedemptionState, RedemptionState[]> = {
  requested: ['awaiting_approval', 'held', 'cancelled'],
  awaiting_approval: ['held', 'cancelled'],
  held: ['fulfilled', 'cancelled', 'lapsed'],
  fulfilled: ['reversed'],
  cancelled: [], lapsed: [], reversed: [],
};

export const canMove = (from: RedemptionState, to: RedemptionState) => MOVES[from].includes(to);

export function move(r: Redemption, to: RedemptionState, at: Iso, patch: Partial<Redemption> = {}): Redemption {
  if (!canMove(r.state, to)) throw new Error(`redemption ${r.id} cannot go from ${r.state} to ${to}`);
  const settled = ['fulfilled', 'cancelled', 'lapsed', 'reversed'].includes(to);
  return { ...r, ...patch, state: to, settledAt: settled ? at : r.settledAt };
}

/** Readable, unambiguous voucher code: no 0/O or 1/I. */
export function voucherCode(prefix: string, random: () => number = Math.random): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let s = '';
  for (let i = 0; i < 8; i++) s += alphabet[Math.floor(random() * alphabet.length)];
  const p = prefix.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'RWD';
  return `${p}-${s.slice(0, 4)}-${s.slice(4)}`;
}
