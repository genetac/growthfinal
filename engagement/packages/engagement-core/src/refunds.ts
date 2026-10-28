// Partial and full refunds of an activity (an order, a booking...). The rule is cumulative, so several partial refunds
// and one full refund end in the same place, and replaying a refund changes nothing:
//
//   refunded eligible = floor(refunded so far × eligible ÷ total), at most the eligible amount; the whole eligible amount
//                       once everything was refunded
//   value to take back from an award = floor(award × refunded eligible ÷ eligible) − what was already taken back
//
// Rounding down favours the member on a partial refund; a full refund takes back exactly what was awarded. A stamp (an
// award of 1) therefore stays until the order is refunded in full. Alcohol and tobacco never earned, so refunding them
// takes nothing back: only the eligible share of the refund counts.

export interface RefundShareInput { totalMinor: number; eligibleMinor: number; refundedMinor: number }

export function refundedEligible(i: RefundShareInput): number {
  if (i.totalMinor <= 0 || i.eligibleMinor <= 0 || i.refundedMinor <= 0) return 0;
  if (i.refundedMinor >= i.totalMinor) return i.eligibleMinor;
  return Math.min(i.eligibleMinor, Math.floor((i.refundedMinor * i.eligibleMinor) / i.totalMinor));
}

/** How much of one award to take back now, given what was already taken back for it. Never negative. */
export function awardToTakeBack(award: number, alreadyTakenBack: number, i: RefundShareInput): number {
  if (award <= 0) return 0;
  const full = i.totalMinor > 0 && i.refundedMinor >= i.totalMinor;
  const target = full ? award : i.eligibleMinor > 0 ? Math.floor((award * refundedEligible(i)) / i.eligibleMinor) : 0;
  return Math.max(0, Math.min(award, target) - alreadyTakenBack);
}
