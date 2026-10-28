// Whole-number value handling. Points, stamps and credits are integers; money is
// integer minor units (cents). Nothing here uses floating point for value.

export class EngagementError extends Error {
  readonly code: string;
  constructor(code: string, message?: string) {
    super(message ?? code);
    this.code = code;
    this.name = 'EngagementError';
  }
}

export function assertWhole(value: number, label: string, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}): number {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new EngagementError('invalid_amount', `${label} must be a whole number between ${min} and ${max}`);
  }
  return value;
}

/** floor(amountMinor * points / perMinor) without float drift. */
export function rateAward(amountMinor: number, points: number, perMinor: number): number {
  assertWhole(amountMinor, 'amountMinor');
  assertWhole(points, 'points');
  assertWhole(perMinor, 'perMinor', { min: 1 });
  return Number((BigInt(amountMinor) * BigInt(points)) / BigInt(perMinor));
}

/** Convert a decimal "points per currency unit" (e.g. 1.5) to an exact rate. */
export function rateFromDecimal(pointsPerUnit: number, minorPerUnit = 100): { points: number; perMinor: number } {
  if (!Number.isFinite(pointsPerUnit) || pointsPerUnit < 0) throw new EngagementError('invalid_rate');
  const hundredths = Math.round(pointsPerUnit * 100);
  return { points: hundredths, perMinor: minorPerUnit * 100 };
}

export const isoNow = () => new Date().toISOString();
export const daysToMs = (days: number) => days * 86_400_000;
export const addDays = (iso: string, days: number) => new Date(Date.parse(iso) + daysToMs(days)).toISOString();
export const before = (a: string, b: string) => Date.parse(a) < Date.parse(b);
export const notAfter = (a: string, b: string) => Date.parse(a) <= Date.parse(b);
