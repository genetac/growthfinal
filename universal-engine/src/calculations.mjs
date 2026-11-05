/** Review-only deterministic calculation library. Minor amounts are integer strings.
 * These examples are not accounting, tax, billing, carrier or jurisdiction approval. */
const LIMIT = 80;
export function integer(
  value,
  name = "value",
  { min = null, max = null } = {},
) {
  if (typeof value === "number" && !Number.isSafeInteger(value))
    throw new Error(`${name}: use a safe integer or integer string`);
  if (!["string", "number", "bigint"].includes(typeof value))
    throw new Error(`${name}: integer required`);
  const text = String(value);
  if (!/^-?\d+$/.test(text) || text.replace("-", "").length > LIMIT)
    throw new Error(`${name}: invalid integer`);
  const n = BigInt(text);
  if ((min !== null && n < BigInt(min)) || (max !== null && n > BigInt(max)))
    throw new Error(`${name}: out of range`);
  return n;
}
const nn = (v, n) => integer(v, n, { min: 0 });
const positive = (v, n) => integer(v, n, { min: 1 });
const currency = (c) => {
  if (typeof c !== "string" || !/^[A-Z]{3}$/.test(c))
    throw new Error("currency: three uppercase letters required");
  return c;
};
const magnitude = (x) => (x < 0n ? -x : x);
function halfAway(n, d) {
  if (d <= 0n) throw new Error("denominator must be positive");
  const a = magnitude(n),
    q = a / d,
    r = a % d;
  return (n < 0n ? -1n : 1n) * (q + (r * 2n >= d ? 1n : 0n));
}
function ceilDiv(n, d) {
  if (n < 0n || d <= 0n) throw new Error("invalid ceiling division");
  return (n + d - 1n) / d;
}
function decimal(n, d, places = 2) {
  const factor = 10n ** BigInt(places),
    r = halfAway(n * factor, d),
    sign = r < 0n ? "-" : "",
    s = String(magnitude(r)).padStart(places + 1, "0");
  return places
    ? `${sign}${s.slice(0, -places)}.${s.slice(-places)}`
    : sign + s;
}
function rate(n, d, places = 2) {
  return decimal(n * 100n, d, places);
}
function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new Error("date: YYYY-MM-DD required");
  const t = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== value)
    throw new Error("date: invalid calendar day");
  return value;
}
function instant(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(
      value,
    )
  )
    throw new Error("timestamp must include seconds and timezone");
  validDate(value.slice(0, 10));
  const t = Date.parse(value);
  if (!Number.isFinite(t)) throw new Error("invalid timestamp");
  return t;
}
export function documentTotals({
  unitMinor,
  quantity,
  discountBps,
  taxBps,
  currency: code,
}) {
  const raw = nn(unitMinor, "unitMinor") * positive(quantity, "quantity"),
    discount = integer(discountBps, "discountBps", { min: 0, max: 10000 }),
    taxRate = integer(taxBps, "taxBps", { min: 0, max: 10000 });
  currency(code);
  const discountMinor = halfAway(raw * discount, 10000n),
    net = raw - discountMinor,
    tax = halfAway(net * taxRate, 10000n);
  return {
    currency: code,
    rawMinor: String(raw),
    discountMinor: String(discountMinor),
    netMinor: String(net),
    taxMinor: String(tax),
    grossMinor: String(net + tax),
    policy: "single-line; discount then tax; half away from zero",
  };
}
export function remainingDue({
  invoiceMinor,
  creditsMinor,
  paidMinor,
  currency: code,
}) {
  currency(code);
  const invoice = nn(invoiceMinor, "invoiceMinor"),
    credits = nn(creditsMinor, "creditsMinor"),
    paid = nn(paidMinor, "paidMinor");
  if (credits > invoice) throw new Error("credit exceeds invoice");
  const remaining = invoice - credits - paid;
  return {
    currency: code,
    dueMinor: String(remaining > 0n ? remaining : 0n),
    overpaymentMinor: String(remaining < 0n ? -remaining : 0n),
  };
}
export function settlement({
  capturedMinor,
  refundsMinor,
  feesMinor,
  adjustmentsMinor = "0",
  currency: code,
}) {
  currency(code);
  const net =
    nn(capturedMinor, "capturedMinor") -
    nn(refundsMinor, "refundsMinor") -
    nn(feesMinor, "feesMinor") +
    integer(adjustmentsMinor, "adjustmentsMinor");
  return {
    currency: code,
    expectedNetMinor: String(net),
    note: "Payout timing and reserve movements require separate reconciliation.",
  };
}
export function cashScenario({
  currency: code,
  openingMinor,
  asOf,
  horizon,
  flows,
}) {
  currency(code);
  const opening = integer(openingMinor, "openingMinor");
  validDate(asOf);
  validDate(horizon);
  if (horizon < asOf) throw new Error("horizon before opening");
  if (!Array.isArray(flows)) throw new Error("flows required");
  const seen = new Set(),
    unknown = [],
    included = [];
  let balance = opening;
  for (const f of flows) {
    if (
      !f ||
      typeof f.id !== "string" ||
      !f.id ||
      typeof f.economicEventId !== "string" ||
      !f.economicEventId
    )
      throw new Error("flow id and economicEventId required");
    if (seen.has(f.economicEventId))
      throw new Error("duplicate economic event");
    seen.add(f.economicEventId);
    validDate(f.date);
    if (f.currency !== code) throw new Error("mixed currency");
    if (
      !["in", "out"].includes(f.direction) ||
      !["actual", "committed", "forecast"].includes(f.kind) ||
      !["fresh", "stale", "unknown"].includes(f.quality)
    )
      throw new Error("invalid flow classification");
    const amount = nn(f.amountMinor, "amountMinor");
    if (f.date <= asOf || f.date > horizon) continue;
    if (f.quality !== "fresh") {
      unknown.push(f.id);
      continue;
    }
    balance += f.direction === "in" ? amount : -amount;
    included.push(f.id);
  }
  if (unknown.length)
    return {
      status: "incomplete",
      currency: code,
      missingOrStale: unknown,
      included,
    };
  return {
    status: "scenario",
    currency: code,
    asOf,
    horizon,
    endingMinor: String(balance),
    included,
  };
}
export function convertFx({
  sourceMinor,
  sourceExponent,
  targetExponent,
  sourcePerTargetNumerator,
  sourcePerTargetDenominator,
  sourceCurrency,
  targetCurrency,
}) {
  currency(sourceCurrency);
  currency(targetCurrency);
  const src = integer(sourceMinor, "sourceMinor"),
    se = integer(sourceExponent, "sourceExponent", { min: 0, max: 3 }),
    te = integer(targetExponent, "targetExponent", { min: 0, max: 3 }),
    n = positive(sourcePerTargetNumerator, "sourcePerTargetNumerator"),
    d = positive(sourcePerTargetDenominator, "sourcePerTargetDenominator");
  return {
    sourceCurrency,
    targetCurrency,
    targetMinor: String(halfAway(src * d * 10n ** te, n * 10n ** se)),
    rateDirection: "source major units per target major unit",
    quality: "scenario",
  };
}
export function budgetAvailability({
  budgetMinor,
  actualMinor,
  commitmentsMinor,
  currency: code,
}) {
  currency(code);
  return {
    currency: code,
    availableMinor: String(
      nn(budgetMinor, "budgetMinor") -
        nn(actualMinor, "actualMinor") -
        nn(commitmentsMinor, "commitmentsMinor"),
    ),
  };
}
export function inventoryPosition({
  opening,
  receipts,
  consumption,
  adjustment = "0",
  reserved,
  unusable,
}) {
  const onHand =
      nn(opening, "opening") +
      nn(receipts, "receipts") -
      nn(consumption, "consumption") +
      integer(adjustment, "adjustment"),
    hold = nn(reserved, "reserved"),
    bad = nn(unusable, "unusable");
  if (onHand < 0n || hold + bad > onHand)
    throw new Error("invalid stock position");
  return { onHand: String(onHand), available: String(onHand - hold - bad) };
}
export function replenishment({
  dailyDemand,
  leadDays,
  safetyStock,
  inventoryPosition: position,
  targetLevel,
  packSize,
  minOrder = "0",
}) {
  const point =
      nn(dailyDemand, "dailyDemand") * nn(leadDays, "leadDays") +
      nn(safetyStock, "safetyStock"),
    pos = integer(position, "inventoryPosition"),
    target = nn(targetLevel, "targetLevel"),
    pack = positive(packSize, "packSize"),
    min = nn(minOrder, "minOrder"),
    triggered = pos <= point;
  let desired = triggered && target > pos ? target - pos : 0n;
  if (desired > 0n && desired < min) desired = min;
  const proposed = desired ? ceilDiv(desired, pack) * pack : 0n;
  return {
    reorderPoint: String(point),
    triggered,
    proposedUnits: String(proposed),
    status: "review-required",
  };
}
export function forecastAccuracy({ actual, forecast }) {
  if (
    !Array.isArray(actual) ||
    !Array.isArray(forecast) ||
    !actual.length ||
    actual.length !== forecast.length
  )
    throw new Error("matched nonempty series required");
  let total = 0n,
    error = 0n,
    bias = 0n;
  for (let i = 0; i < actual.length; i++) {
    const a = nn(actual[i], "actual"),
      f = nn(forecast[i], "forecast");
    total += a;
    error += magnitude(f - a);
    bias += f - a;
  }
  return {
    wapePercent: total === 0n ? null : rate(error, total),
    wapeStatus: total === 0n ? "undefined" : "computed",
    mae: decimal(error, BigInt(actual.length)),
    bias: String(bias),
    sampleSize: actual.length,
  };
}
export function utilization({ occupied, capacity }) {
  const o = nn(occupied, "occupied"),
    c = positive(capacity, "capacity");
  if (o > c) throw new Error("occupied exceeds capacity");
  return { percent: rate(o, c) };
}
export function onTimeInFull({ met, eligible }) {
  const m = nn(met, "met"),
    e = positive(eligible, "eligible");
  if (m > e) throw new Error("met exceeds eligible");
  return { percent: rate(m, e), met: String(m), eligible: String(e) };
}
/** Minute-resolution calendar evaluated in UTC instants, including DST transitions. */
export function businessDuration({
  start,
  end,
  timeZone,
  workingDays = [1, 2, 3, 4, 5],
  startMinute = 540,
  endMinute = 1020,
  holidays = [],
}) {
  const a = instant(start),
    b = instant(end);
  if (b < a || b - a > 62 * 86400000 || a % 60000 || b % 60000)
    throw new Error("use minute-aligned instants within 62 days");
  if (typeof timeZone !== "string" || !timeZone.trim())
    throw new Error("explicit time zone required");
  if (
    !Array.isArray(workingDays) ||
    workingDays.some((x) => !Number.isInteger(x) || x < 0 || x > 6) ||
    !Number.isInteger(startMinute) ||
    !Number.isInteger(endMinute) ||
    startMinute < 0 ||
    endMinute > 1440 ||
    startMinute >= endMinute
  )
    throw new Error("invalid calendar");
  if (!Array.isArray(holidays)) throw new Error("holidays must be dates");
  const holidaySet = new Set(holidays.map(validDate));
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
  } catch {
    throw new Error("invalid time zone");
  }
  const map = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  let minutes = 0;
  for (let t = a; t < b; t += 60000) {
    const p = Object.fromEntries(
        formatter.formatToParts(new Date(t)).map((x) => [x.type, x.value]),
      ),
      day = `${p.year}-${p.month}-${p.day}`,
      m = Number(p.hour) * 60 + Number(p.minute);
    if (
      workingDays.includes(map[p.weekday]) &&
      !holidaySet.has(day) &&
      m >= startMinute &&
      m < endMinute
    )
      minutes++;
  }
  return {
    elapsedMinutes: (b - a) / 60000,
    businessMinutes: minutes,
    timeZone,
    resolution: "minute",
    note: "Single same-day working interval; breaks, shifts and pause rules need a separate policy.",
  };
}
export function serviceObjective({ total, bad, targetBps }) {
  const t = positive(total, "total"),
    b = nn(bad, "bad"),
    target = integer(targetBps, "targetBps", { min: 0, max: 9999 });
  if (b > t) throw new Error("bad exceeds total");
  const budgetNumer = t * (10000n - target),
    remainingNumer = budgetNumer - b * 10000n;
  return {
    successPercent: rate(t - b, t),
    allowedBadEvents: decimal(budgetNumer, 10000n),
    remainingBadEvents: decimal(remainingNumer, 10000n),
    burnRate: decimal(b * 10000n, budgetNumer),
  };
}
export function riskEstimate({
  likelihoodScore,
  impactScore,
  probabilityNumerator,
  probabilityDenominator,
  lossMinor,
  currency: code,
}) {
  currency(code);
  const l = integer(likelihoodScore, "likelihoodScore", { min: 1, max: 5 }),
    i = integer(impactScore, "impactScore", { min: 1, max: 5 }),
    p = nn(probabilityNumerator, "probabilityNumerator"),
    d = positive(probabilityDenominator, "probabilityDenominator"),
    loss = nn(lossMinor, "lossMinor");
  if (p > d) throw new Error("probability exceeds one");
  return {
    ordinalScore: String(l * i),
    expectedLossMinor: String(halfAway(p * loss, d)),
    currency: code,
    classification: "scenario; ordinal score is not a probability",
  };
}
export function recovery({ incident, checkpoint, verified }) {
  const a = instant(incident),
    b = instant(checkpoint),
    c = instant(verified);
  if (b > a || c < a) throw new Error("invalid recovery ordering");
  return { dataGapMilliseconds: a - b, recoveryMilliseconds: c - a };
}
export function carePriceFloor({ costMinor, targetMarginBps, currency: code }) {
  currency(code);
  const c = nn(costMinor, "costMinor"),
    m = integer(targetMarginBps, "targetMarginBps", { min: 0, max: 9999 });
  return {
    currency: code,
    minimumPriceMinor: String(ceilDiv(c * 10000n, 10000n - m)),
    classification: "planning estimate",
  };
}
export function realizedRoi({
  contributionMinor,
  savingsMinor,
  costMinor,
  currency: code,
}) {
  currency(code);
  const c = positive(costMinor, "costMinor"),
    n =
      nn(contributionMinor, "contributionMinor") +
      nn(savingsMinor, "savingsMinor") -
      c;
  return {
    currency: code,
    netBenefitMinor: String(n),
    roiPercent: rate(n, c),
    classification: "only for independently evidenced inputs",
  };
}
export function monitoringCoverage({ passed, failed, missing }) {
  const p = nn(passed, "passed"),
    f = nn(failed, "failed"),
    m = nn(missing, "missing"),
    due = p + f + m;
  if (due === 0n) return { status: "no-due-checks", coveragePercent: null };
  return {
    status: "observed",
    coveragePercent: rate(p + f, due),
    passed: String(p),
    failed: String(f),
    missing: String(m),
  };
}
const GSM_BASIC = new Set(
  Array.from(
    "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà",
  ),
);
const GSM_EXT = new Set(Array.from("^{}\\[~]|€\f"));
function segmentCount(sizes, single, multi) {
  const total = sizes.reduce((a, b) => a + b, 0);
  if (total <= single) return 1;
  let count = 1,
    used = 0;
  for (const s of sizes) {
    if (s > multi) throw new Error("character exceeds segment capacity");
    if (used + s > multi) {
      count++;
      used = 0;
    }
    used += s;
  }
  return count;
}
export function smsEstimate({
  message,
  segmentPriceMinor = "0",
  currency: code,
  gsmSingle = 160,
  gsmMulti = 153,
  unicodeSingle = 70,
  unicodeMulti = 67,
}) {
  currency(code);
  if (typeof message !== "string" || !message.length || message.length > 10000)
    throw new Error("message required, maximum 10000 UTF-16 units");
  if (!message.isWellFormed())
    throw new Error("message contains an unpaired UTF-16 surrogate");
  for (const n of [gsmSingle, gsmMulti, unicodeSingle, unicodeMulti])
    if (!Number.isSafeInteger(n) || n < 2 || n > 1000)
      throw new Error("invalid segment profile");
  const chars = Array.from(message),
    gsm = chars.every((c) => GSM_BASIC.has(c) || GSM_EXT.has(c)),
    sizes = chars.map((c) => (gsm ? (GSM_EXT.has(c) ? 2 : 1) : c.length)),
    units = sizes.reduce((a, b) => a + b, 0),
    segments = segmentCount(
      sizes,
      gsm ? gsmSingle : unicodeSingle,
      gsm ? gsmMulti : unicodeMulti,
    ),
    price = nn(segmentPriceMinor, "segmentPriceMinor");
  return {
    encoding: gsm ? "GSM-7" : "Unicode UTF-16 units",
    units,
    segments,
    estimatedCostMinor: String(BigInt(segments) * price),
    currency: code,
    classification:
      "estimate; validate actual provider route, profile and fees",
  };
}
export const staffedResponseDuration = businessDuration;
export const calculationIds = Object.freeze([
  "C01",
  "C02",
  "C03",
  "C04",
  "C05",
  "C06",
  "C07",
  "C08",
  "C09",
  "C10",
  "C11",
  "C12",
  "C13",
  "C14",
  "C15",
  "C16",
  "C17",
  "C18",
  "C19",
  "C20",
]);
