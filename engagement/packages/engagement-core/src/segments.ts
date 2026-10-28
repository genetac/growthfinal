// Customer segments computed from the thresholds in a program blueprint
// (regularCount, atRiskDays, lapsedDays), never from numbers hidden in code.

export interface SegmentThresholds { regularCount: number; atRiskDays: number; lapsedDays: number }
export type Frequency = 'new' | 'returning' | 'regular';
export type Recency = 'active' | 'at_risk' | 'lapsed';

export interface ContactStats {
  /** Completed activities of every kind: orders, bookings, visits, jobs. */
  count: number;
  lastAt: string | null;
}

export interface Segment { frequency: Frequency; recency: Recency; daysSince: number | null }

export function validateThresholds(t: SegmentThresholds): string[] {
  const e: string[] = [];
  if (!Number.isInteger(t.regularCount) || t.regularCount < 2) e.push('regularCount must be a whole number ≥ 2');
  if (!Number.isInteger(t.atRiskDays) || t.atRiskDays < 1) e.push('atRiskDays must be a whole number ≥ 1');
  if (!Number.isInteger(t.lapsedDays) || t.lapsedDays <= t.atRiskDays) e.push('lapsedDays must be greater than atRiskDays');
  return e;
}

export function segmentOf(stats: ContactStats, t: SegmentThresholds, now: string): Segment {
  const frequency: Frequency = stats.count >= t.regularCount ? 'regular' : stats.count >= 2 ? 'returning' : 'new';
  if (!stats.lastAt) return { frequency, recency: 'lapsed', daysSince: null };
  const daysSince = Math.max(0, Math.floor((Date.parse(now) - Date.parse(stats.lastAt)) / 86_400_000));
  const recency: Recency = daysSince >= t.lapsedDays ? 'lapsed' : daysSince >= t.atRiskDays ? 'at_risk' : 'active';
  return { frequency, recency, daysSince };
}

/** Contacts to win back: slipping or gone, and only those who agreed to push (a withdrawal is honoured here, at send time). */
export function winbackAudience<T extends { id: string; segment: Segment; pushGranted: boolean; hasLoyaltyAccount: boolean }>(rows: T[]): T[] {
  return rows.filter((r) => r.pushGranted && r.segment.recency !== 'active');
}
