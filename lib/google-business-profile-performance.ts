import type { CanonicalEvidenceInput } from "./canonical-evidence";

export type GoogleBusinessProfilePerformanceCredential = {
  accessToken: string;
  locationName: string;
};

export const GBP_PERFORMANCE_DAILY_METRICS = [
  "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
  "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
  "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
  "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
  "BUSINESS_CONVERSATIONS",
  "BUSINESS_DIRECTION_REQUESTS",
  "CALL_CLICKS",
  "WEBSITE_CLICKS",
  "BUSINESS_BOOKINGS",
  "BUSINESS_FOOD_ORDERS",
  "BUSINESS_FOOD_MENU_CLICKS",
] as const;

export type GoogleBusinessProfileDailyMetric =
  (typeof GBP_PERFORMANCE_DAILY_METRICS)[number];

type DateValue = {
  date?: { year?: number; month?: number; day?: number };
  value?: string | number;
};

type DailyMetricTimeSeries = {
  dailyMetric?: string;
  timeSeries?: { datedValues?: DateValue[] };
};

type PerformanceApiResponse = {
  multiDailyMetricTimeSeries?: Array<{
    dailyMetricTimeSeries?: DailyMetricTimeSeries[];
  }>;
};

export type GoogleBusinessProfilePerformanceMetric = {
  metric: GoogleBusinessProfileDailyMetric;
  total: number;
  returnedDays: number;
  values: Array<{ date: string; value: number }>;
};

export type GoogleBusinessProfilePerformanceDataset = {
  location: string;
  selectedLocationName: string;
  periodStart: string;
  periodEnd: string;
  requestedMetrics: GoogleBusinessProfileDailyMetric[];
  metrics: GoogleBusinessProfilePerformanceMetric[];
  coverage: {
    requestedMetricCount: number;
    returnedMetricCount: number;
    missingMetrics: GoogleBusinessProfileDailyMetric[];
  };
};

export type GoogleBusinessProfilePerformanceMeasurement = {
  providerId: "business-profile";
  metric: string;
  value: number;
  unit: "count";
  periodStart: string;
  periodEnd: string;
  evidenceState: "measured";
  source: "Google Business Profile Performance API";
  metadata: Record<string, unknown>;
};

const API_BASE = "https://businessprofileperformance.googleapis.com/v1";
const DOC_SOURCE =
  "https://developers.google.com/my-business/reference/performance/rest/v1/locations/fetchMultiDailyMetricsTimeSeries";

const metricField: Record<GoogleBusinessProfileDailyMetric, string> = {
  BUSINESS_IMPRESSIONS_DESKTOP_MAPS:
    "businessProfile.performance.impressions.desktopMaps",
  BUSINESS_IMPRESSIONS_DESKTOP_SEARCH:
    "businessProfile.performance.impressions.desktopSearch",
  BUSINESS_IMPRESSIONS_MOBILE_MAPS:
    "businessProfile.performance.impressions.mobileMaps",
  BUSINESS_IMPRESSIONS_MOBILE_SEARCH:
    "businessProfile.performance.impressions.mobileSearch",
  BUSINESS_CONVERSATIONS: "businessProfile.performance.conversations",
  BUSINESS_DIRECTION_REQUESTS:
    "businessProfile.performance.directionRequests",
  CALL_CLICKS: "businessProfile.performance.callClicks",
  WEBSITE_CLICKS: "businessProfile.performance.websiteClicks",
  BUSINESS_BOOKINGS: "businessProfile.performance.bookings",
  BUSINESS_FOOD_ORDERS: "businessProfile.performance.foodOrders",
  BUSINESS_FOOD_MENU_CLICKS: "businessProfile.performance.menuClicks",
};

const metricStorageName: Record<GoogleBusinessProfileDailyMetric, string> = {
  BUSINESS_IMPRESSIONS_DESKTOP_MAPS: "gbp_impressions_desktop_maps",
  BUSINESS_IMPRESSIONS_DESKTOP_SEARCH: "gbp_impressions_desktop_search",
  BUSINESS_IMPRESSIONS_MOBILE_MAPS: "gbp_impressions_mobile_maps",
  BUSINESS_IMPRESSIONS_MOBILE_SEARCH: "gbp_impressions_mobile_search",
  BUSINESS_CONVERSATIONS: "gbp_conversations",
  BUSINESS_DIRECTION_REQUESTS: "gbp_direction_requests",
  CALL_CLICKS: "gbp_call_clicks",
  WEBSITE_CLICKS: "gbp_website_clicks",
  BUSINESS_BOOKINGS: "gbp_bookings",
  BUSINESS_FOOD_ORDERS: "gbp_food_orders",
  BUSINESS_FOOD_MENU_CLICKS: "gbp_menu_clicks",
};

const dateOnly = (date: Date) => date.toISOString().slice(0, 10);

function dateParts(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) throw new Error(`Invalid date ${value}.`);
  return { year, month, day };
}

export function googleBusinessProfilePerformanceLocation(
  selectedLocationName: string,
) {
  const normalized = selectedLocationName.replace(/^\/+|\/+$/g, "");
  const match = normalized.match(
    /^(?:accounts\/[^/]+\/)?locations\/([^/]+)$/,
  );
  if (!match?.[1]) {
    throw new Error(
      "Google Business Profile Performance requires a selected accounts/{accountId}/locations/{locationId} or locations/{locationId} resource.",
    );
  }
  return `locations/${match[1]}`;
}

function performanceUrl(input: {
  location: string;
  periodStart: string;
  periodEnd: string;
}) {
  const start = dateParts(input.periodStart);
  const end = dateParts(input.periodEnd);
  const url = new URL(
    `${API_BASE}/${input.location}:fetchMultiDailyMetricsTimeSeries`,
  );
  for (const metric of GBP_PERFORMANCE_DAILY_METRICS) {
    url.searchParams.append("dailyMetrics", metric);
  }
  url.searchParams.set("dailyRange.start_date.year", String(start.year));
  url.searchParams.set("dailyRange.start_date.month", String(start.month));
  url.searchParams.set("dailyRange.start_date.day", String(start.day));
  url.searchParams.set("dailyRange.end_date.year", String(end.year));
  url.searchParams.set("dailyRange.end_date.month", String(end.month));
  url.searchParams.set("dailyRange.end_date.day", String(end.day));
  return url.toString();
}

function normalizedMetricSeries(response: PerformanceApiResponse) {
  const rows = (response.multiDailyMetricTimeSeries || []).flatMap(
    (group) => group.dailyMetricTimeSeries || [],
  );
  const byMetric = new Map<string, DailyMetricTimeSeries>();
  for (const row of rows) {
    if (row.dailyMetric) byMetric.set(row.dailyMetric, row);
  }
  return GBP_PERFORMANCE_DAILY_METRICS.flatMap((metric) => {
    const row = byMetric.get(metric);
    if (!row) return [];
    const values = (row.timeSeries?.datedValues || []).flatMap((point) => {
      const date = point.date;
      if (!date?.year || !date.month || !date.day) return [];
      const raw = point.value ?? 0;
      const value = Number(raw);
      if (!Number.isFinite(value)) return [];
      return [
        {
          date: `${String(date.year).padStart(4, "0")}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`,
          // Google omits `value` when the value is zero; treating an omitted value
          // on a returned dated point as 0 preserves the API's documented semantics.
          value,
        },
      ];
    });
    return [
      {
        metric,
        total: values.reduce((sum, point) => sum + point.value, 0),
        returnedDays: values.length,
        values,
      },
    ];
  });
}

export async function fetchGoogleBusinessProfilePerformance(input: {
  credential: GoogleBusinessProfilePerformanceCredential;
  periodStart?: string;
  periodEnd?: string;
  fetchImpl?: typeof fetch;
}): Promise<GoogleBusinessProfilePerformanceDataset> {
  const end = input.periodEnd
    ? new Date(`${input.periodEnd}T00:00:00.000Z`)
    : new Date(Date.now() - 86_400_000);
  const start = input.periodStart
    ? new Date(`${input.periodStart}T00:00:00.000Z`)
    : new Date(end.getTime() - 27 * 86_400_000);
  const periodStart = dateOnly(start);
  const periodEnd = dateOnly(end);
  const location = googleBusinessProfilePerformanceLocation(
    input.credential.locationName,
  );
  const response = await (input.fetchImpl || fetch)(
    performanceUrl({ location, periodStart, periodEnd }),
    {
      headers: {
        Authorization: `Bearer ${input.credential.accessToken}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(15_000),
    },
  );
  if (!response.ok) {
    let detail = "";
    try {
      const body = (await response.json()) as { error?: { message?: string } };
      detail = String(body.error?.message || "").trim();
    } catch {
      // Preserve the HTTP status as the reliable failure signal.
    }
    throw new Error(
      `Google Business Profile Performance API returned HTTP ${response.status}${detail ? `: ${detail}` : ""}.`,
    );
  }
  const payload = (await response.json()) as PerformanceApiResponse;
  const metrics = normalizedMetricSeries(payload);
  const returned = new Set(metrics.map((item) => item.metric));
  return {
    location,
    selectedLocationName: input.credential.locationName,
    periodStart,
    periodEnd,
    requestedMetrics: [...GBP_PERFORMANCE_DAILY_METRICS],
    metrics,
    coverage: {
      requestedMetricCount: GBP_PERFORMANCE_DAILY_METRICS.length,
      returnedMetricCount: metrics.length,
      missingMetrics: GBP_PERFORMANCE_DAILY_METRICS.filter(
        (metric) => !returned.has(metric),
      ),
    },
  };
}

export function googleBusinessProfilePerformanceMeasurements(
  dataset: GoogleBusinessProfilePerformanceDataset,
): GoogleBusinessProfilePerformanceMeasurement[] {
  return dataset.metrics.map((row) => ({
    providerId: "business-profile",
    metric: metricStorageName[row.metric],
    value: row.total,
    unit: "count",
    periodStart: dataset.periodStart,
    periodEnd: dataset.periodEnd,
    evidenceState: "measured",
    source: "Google Business Profile Performance API",
    metadata: {
      location: dataset.location,
      selectedLocationName: dataset.selectedLocationName,
      googleMetric: row.metric,
      returnedDays: row.returnedDays,
      coverage: dataset.coverage,
    },
  }));
}

export function googleBusinessProfilePerformanceEvidenceClaims(
  dataset: GoogleBusinessProfilePerformanceDataset,
  observedAt = new Date().toISOString(),
): CanonicalEvidenceInput[] {
  const common = {
    provenance: "google-first-party" as const,
    qualityState: "verified" as const,
    provider: "google-business-profile-performance",
    sourceUrl: DOC_SOURCE,
    observedAt,
    scope: {
      location: dataset.location,
      periodStart: dataset.periodStart,
      periodEnd: dataset.periodEnd,
    },
    confidenceComponents: {
      sourceTrust: 0.99,
      recency: 1,
      entityMatch: 1,
      agreement: 1,
      coverage: 1,
    },
  };
  const claims: CanonicalEvidenceInput[] = [
    {
      ...common,
      field: "businessProfile.performance.location",
      value: dataset.location,
      note: "Exact operator-selected Google Business Profile location used for the authenticated Performance API request.",
    },
    {
      ...common,
      field: "businessProfile.performance.coverage",
      value: dataset.coverage,
      note: "Requested-versus-returned metric coverage. A missing metric series is preserved as unavailable rather than converted to a measured zero.",
    },
  ];
  for (const row of dataset.metrics) {
    claims.push({
      ...common,
      field: metricField[row.metric],
      value: row.total,
      scope: {
        ...common.scope,
        googleMetric: row.metric,
      },
      note:
        "Google first-party daily metric summed only across dated values returned for the requested inclusive range. This is an observed metric, not an attribution or causal claim.",
    });
  }
  return claims;
}

export async function syncGoogleBusinessProfilePerformance(input: {
  credential: GoogleBusinessProfilePerformanceCredential;
}) {
  const startedAt = Date.now();
  const canonical = await fetchGoogleBusinessProfilePerformance(input);
  const measurements = googleBusinessProfilePerformanceMeasurements(canonical);
  return {
    check: {
      providerId: "business-profile",
      status: "connected" as const,
      message: `Imported Google first-party Business Profile Performance evidence for ${canonical.periodStart}–${canonical.periodEnd}: ${canonical.metrics.length}/${canonical.requestedMetrics.length} requested metric series returned for ${canonical.location}.`,
      capabilities: [
        "Search/Maps impressions",
        "Call clicks",
        "Website clicks",
        "Direction requests",
        "Bookings",
        "Messages",
        "Food orders",
        "Menu clicks",
      ],
      evidenceState: "measured" as const,
      latencyMs: Date.now() - startedAt,
    },
    measurements,
    canonical,
  };
}
