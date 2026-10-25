import type { CanonicalEvidenceInput } from "./canonical-evidence";
import type { Business } from "./types";
import { runtimeValue } from "./runtime";
import { resolveWorkspaceIntegrationValues } from "./integration-settings";

export type PerformanceRating = "good" | "needs-improvement" | "poor";

export type LighthouseMetricEvidence = {
  label: string;
  value: number;
  unit: "ms" | "ratio";
  displayValue: string;
  rating: PerformanceRating;
  sourcePath: string;
};

export type LighthousePerformanceEvidence = {
  provider: "google-pagespeed-insights";
  source: "Google PageSpeed Insights API";
  measurementType: "lighthouse-mobile-lab";
  strategy: "mobile";
  mobileScore: number;
  measuredAt: string;
  testedUrl: string;
  requestedUrl: string;
  lighthouseVersion: string;
  categoryScores?: {
    accessibility: number | null;
    seo: number | null;
  };
  metrics: {
    lcp: LighthouseMetricEvidence;
    tbt: LighthouseMetricEvidence;
    cls: LighthouseMetricEvidence;
    fcp: LighthouseMetricEvidence | null;
    speedIndex: LighthouseMetricEvidence | null;
  };
  boundary: string;
};

export type CruxHistogramBin = {
  start: number | null;
  end: number | null;
  density: number;
};

export type CruxMetricEvidence = {
  metricId:
    | "largest_contentful_paint"
    | "interaction_to_next_paint"
    | "cumulative_layout_shift";
  label: string;
  p75: number;
  unit: "ms" | "ratio";
  rating: PerformanceRating;
  histogram: CruxHistogramBin[];
};

export type CruxCollectionPeriod = {
  firstDate: string;
  lastDate: string;
};

export type CruxRecordEvidence = {
  provider: "google-crux";
  source: "Chrome UX Report API";
  status: "measured" | "not-found" | "not-configured" | "not-applicable" | "error";
  granularity: "url" | "origin";
  formFactor: "PHONE";
  requestedIdentifier: string;
  normalizedIdentifier: string;
  measuredAt: string;
  collectionPeriod: CruxCollectionPeriod | null;
  metrics: {
    lcp: CruxMetricEvidence | null;
    inp: CruxMetricEvidence | null;
    cls: CruxMetricEvidence | null;
  };
  message: string;
  boundary: string;
};

export type PerformanceCollectionStatus = {
  provider: "google-pagespeed-insights";
  status: "measured" | "not-configured" | "not-applicable" | "error";
  observedAt: string;
  requestedUrl: string;
  message: string;
};

export type CanonicalPerformanceBundle = {
  schemaVersion: "1.0";
  targetUrl: string;
  generatedAt: string;
  lab: LighthousePerformanceEvidence | null;
  labStatus: PerformanceCollectionStatus;
  field: {
    url: CruxRecordEvidence;
    origin: CruxRecordEvidence;
  };
};

function publicUrl(raw: string) {
  const value = String(raw || "").trim();
  if (!value) throw new Error("A public website URL is required for performance evidence.");
  const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Performance evidence supports public HTTP/HTTPS URLs only.");
  }
  if (url.username || url.password) {
    throw new Error("Website URLs containing credentials cannot be measured.");
  }
  url.hash = "";
  return url.toString();
}

function originFor(raw: string) {
  return new URL(publicUrl(raw)).origin;
}

function rating(metric: "lcp" | "tbt" | "cls" | "fcp" | "speedIndex" | "inp", value: number): PerformanceRating {
  const thresholds = {
    lcp: [2500, 4000],
    tbt: [200, 600],
    cls: [0.1, 0.25],
    fcp: [1800, 3000],
    speedIndex: [3400, 5800],
    inp: [200, 500],
  } as const;
  const [good, poor] = thresholds[metric];
  return value <= good ? "good" : value <= poor ? "needs-improvement" : "poor";
}

function lighthouseMetric(
  audits: Record<string, { numericValue?: number; displayValue?: string }>,
  input: {
    id: string;
    key: "lcp" | "tbt" | "cls" | "fcp" | "speedIndex";
    label: string;
    unit: "ms" | "ratio";
    required?: boolean;
  },
): LighthouseMetricEvidence | null {
  const audit = audits[input.id];
  const value = Number(audit?.numericValue);
  if (!Number.isFinite(value)) {
    if (input.required) {
      throw new Error(
        `PageSpeed completed without ${input.label} numeric lab evidence. Re-test the exact public URL before relying on this run.`,
      );
    }
    return null;
  }
  return {
    label: input.label,
    value,
    unit: input.unit,
    displayValue:
      audit?.displayValue ||
      (input.unit === "ratio" ? value.toFixed(3) : `${Math.round(value)} ms`),
    rating: rating(input.key, value),
    sourcePath: `lighthouseResult.audits.${input.id}`,
  };
}

export async function collectLighthousePerformance(
  business: Pick<Business, "website"> & {workspaceId?:string},
): Promise<LighthousePerformanceEvidence | null> {
  if (!business.website) return null;
  const key = (await resolveWorkspaceIntegrationValues(business.workspaceId)).PAGESPEED_API_KEY ?? runtimeValue("PAGESPEED_API_KEY");
  if (!key) return null;
  const requestedUrl = publicUrl(business.website);
  const params = new URLSearchParams({
    url: requestedUrl,
    strategy: "mobile",
    key,
  });
  params.append("category", "performance");
  params.append("category", "accessibility");
  params.append("category", "seo");
  const response = await fetch(
    `https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed?${params}`,
    { headers: { Accept: "application/json" } },
  );
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `Google PageSpeed returned HTTP ${response.status}${body ? `: ${body.slice(0, 220)}` : ""}`,
    );
  }
  const payload = (await response.json()) as {
    id?: string;
    lighthouseResult?: {
      lighthouseVersion?: string;
      runtimeError?: { code?: string; message?: string };
      categories?: { performance?: { score?: number | null }; accessibility?: { score?: number | null }; seo?: { score?: number | null } };
      audits?: Record<string, { numericValue?: number; displayValue?: string }>;
    };
  };
  const runtimeError = payload.lighthouseResult?.runtimeError;
  if (runtimeError?.code || runtimeError?.message) {
    throw new Error(
      `PageSpeed Lighthouse could not complete: ${runtimeError.message || runtimeError.code}`,
    );
  }
  const score = payload.lighthouseResult?.categories?.performance?.score;
  if (typeof score !== "number" || !Number.isFinite(score)) {
    throw new Error(
      "PageSpeed returned no numeric mobile performance score. No lab measurement was saved.",
    );
  }
  const audits = payload.lighthouseResult?.audits || {};
  return {
    provider: "google-pagespeed-insights",
    source: "Google PageSpeed Insights API",
    measurementType: "lighthouse-mobile-lab",
    strategy: "mobile",
    mobileScore: Math.max(0, Math.min(100, Math.round(score * 100))),
    measuredAt: new Date().toISOString(),
    testedUrl: publicUrl(payload.id || requestedUrl),
    requestedUrl,
    lighthouseVersion: String(payload.lighthouseResult?.lighthouseVersion || ""),
    categoryScores: {
      accessibility: typeof payload.lighthouseResult?.categories?.accessibility?.score === "number" ? Math.max(0, Math.min(100, Math.round(payload.lighthouseResult.categories.accessibility.score * 100))) : null,
      seo: typeof payload.lighthouseResult?.categories?.seo?.score === "number" ? Math.max(0, Math.min(100, Math.round(payload.lighthouseResult.categories.seo.score * 100))) : null,
    },
    metrics: {
      lcp: lighthouseMetric(audits, {
        id: "largest-contentful-paint",
        key: "lcp",
        label: "Largest Contentful Paint",
        unit: "ms",
        required: true,
      }) as LighthouseMetricEvidence,
      tbt: lighthouseMetric(audits, {
        id: "total-blocking-time",
        key: "tbt",
        label: "Total Blocking Time",
        unit: "ms",
        required: true,
      }) as LighthouseMetricEvidence,
      cls: lighthouseMetric(audits, {
        id: "cumulative-layout-shift",
        key: "cls",
        label: "Cumulative Layout Shift",
        unit: "ratio",
        required: true,
      }) as LighthouseMetricEvidence,
      fcp: lighthouseMetric(audits, {
        id: "first-contentful-paint",
        key: "fcp",
        label: "First Contentful Paint",
        unit: "ms",
      }),
      speedIndex: lighthouseMetric(audits, {
        id: "speed-index",
        key: "speedIndex",
        label: "Speed Index",
        unit: "ms",
      }),
    },
    boundary:
      "Mobile Lighthouse lab evidence for this URL and run. TBT is a lab diagnostic and must never be relabeled as INP or as real-user Core Web Vitals field data.",
  };
}

function dateText(value: { year?: number; month?: number; day?: number } | undefined) {
  if (!value?.year || !value?.month || !value?.day) return "";
  return `${String(value.year).padStart(4, "0")}-${String(value.month).padStart(2, "0")}-${String(value.day).padStart(2, "0")}`;
}

function cruxMetric(
  metrics: Record<string, {
    histogram?: Array<{ start?: number | string; end?: number | string; density?: number }>;
    percentiles?: { p75?: number | string };
  }>,
  input: {
    id: CruxMetricEvidence["metricId"];
    label: string;
    key: "lcp" | "inp" | "cls";
    unit: "ms" | "ratio";
  },
): CruxMetricEvidence | null {
  const raw = metrics[input.id];
  const p75 = Number(raw?.percentiles?.p75);
  if (!Number.isFinite(p75)) return null;
  return {
    metricId: input.id,
    label: input.label,
    p75,
    unit: input.unit,
    rating: rating(input.key, p75),
    histogram: (raw?.histogram || []).map((bin) => ({
      start: bin.start === undefined ? null : Number(bin.start),
      end: bin.end === undefined ? null : Number(bin.end),
      density: Number(bin.density || 0),
    })),
  };
}

async function queryCruxRecord(input: {
  identifier: string;
  granularity: "url" | "origin";
  key: string;
}): Promise<CruxRecordEvidence> {
  const measuredAt = new Date().toISOString();
  const requestedIdentifier =
    input.granularity === "url" ? publicUrl(input.identifier) : originFor(input.identifier);
  if (!input.key) {
    return {
      provider: "google-crux",
      source: "Chrome UX Report API",
      status: "not-configured",
      granularity: input.granularity,
      formFactor: "PHONE",
      requestedIdentifier,
      normalizedIdentifier: requestedIdentifier,
      measuredAt,
      collectionPeriod: null,
      metrics: { lcp: null, inp: null, cls: null },
      message: "CrUX API key is not configured in Growth OS. Field data remains unknown.",
      boundary:
        "No field metric is synthesized when CrUX is unavailable. Missing real-user data remains unknown.",
    };
  }
  const response = await fetch(
    `https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=${encodeURIComponent(input.key)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        [input.granularity]: requestedIdentifier,
        formFactor: "PHONE",
        metrics: [
          "largest_contentful_paint",
          "interaction_to_next_paint",
          "cumulative_layout_shift",
        ],
      }),
    },
  );
  if (response.status === 404) {
    return {
      provider: "google-crux",
      source: "Chrome UX Report API",
      status: "not-found",
      granularity: input.granularity,
      formFactor: "PHONE",
      requestedIdentifier,
      normalizedIdentifier: requestedIdentifier,
      measuredAt,
      collectionPeriod: null,
      metrics: { lcp: null, inp: null, cls: null },
      message:
        "CrUX returned no eligible record for this scope. This may reflect insufficient samples or dataset eligibility; field performance remains unknown for this scope.",
      boundary:
        "A missing CrUX record is not evidence of good or poor performance and is never replaced by Lighthouse lab values.",
    };
  }
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    return {
      provider: "google-crux",
      source: "Chrome UX Report API",
      status: "error",
      granularity: input.granularity,
      formFactor: "PHONE",
      requestedIdentifier,
      normalizedIdentifier: requestedIdentifier,
      measuredAt,
      collectionPeriod: null,
      metrics: { lcp: null, inp: null, cls: null },
      message: `CrUX request failed with HTTP ${response.status}${body ? `: ${body.slice(0, 180)}` : ""}`,
      boundary: "Failed provider requests do not produce field performance values.",
    };
  }
  const payload = (await response.json()) as {
    record?: {
      key?: { url?: string; origin?: string; formFactor?: string };
      metrics?: Record<string, {
        histogram?: Array<{ start?: number | string; end?: number | string; density?: number }>;
        percentiles?: { p75?: number | string };
      }>;
      collectionPeriod?: {
        firstDate?: { year?: number; month?: number; day?: number };
        lastDate?: { year?: number; month?: number; day?: number };
      };
    };
    urlNormalizationDetails?: { normalizedUrl?: string; originalUrl?: string };
  };
  const metrics = payload.record?.metrics || {};
  const lcp = cruxMetric(metrics, {
    id: "largest_contentful_paint",
    label: "Largest Contentful Paint",
    key: "lcp",
    unit: "ms",
  });
  const inp = cruxMetric(metrics, {
    id: "interaction_to_next_paint",
    label: "Interaction to Next Paint",
    key: "inp",
    unit: "ms",
  });
  const cls = cruxMetric(metrics, {
    id: "cumulative_layout_shift",
    label: "Cumulative Layout Shift",
    key: "cls",
    unit: "ratio",
  });
  const normalizedIdentifier =
    input.granularity === "url"
      ? String(payload.urlNormalizationDetails?.normalizedUrl || payload.record?.key?.url || requestedIdentifier)
      : String(payload.record?.key?.origin || requestedIdentifier);
  const firstDate = dateText(payload.record?.collectionPeriod?.firstDate);
  const lastDate = dateText(payload.record?.collectionPeriod?.lastDate);
  return {
    provider: "google-crux",
    source: "Chrome UX Report API",
    status: lcp || inp || cls ? "measured" : "not-found",
    granularity: input.granularity,
    formFactor: "PHONE",
    requestedIdentifier,
    normalizedIdentifier,
    measuredAt,
    collectionPeriod:
      firstDate && lastDate ? { firstDate, lastDate } : null,
    metrics: { lcp, inp, cls },
    message:
      lcp || inp || cls
        ? "Measured aggregated real-user phone experience from CrUX."
        : "CrUX returned a record but no requested Core Web Vitals percentiles; field performance remains unknown.",
    boundary:
      "CrUX values are aggregated real-user field distributions. The p75 values and collection period are retained and must remain separate from Lighthouse lab diagnostics.",
  };
}

export async function collectCruxFieldPerformance(
  business: Pick<Business, "website"> & {workspaceId?:string},
): Promise<CanonicalPerformanceBundle["field"]> {
  const website = business.website ? publicUrl(business.website) : "";
  const key = (await resolveWorkspaceIntegrationValues(business.workspaceId)).CRUX_API_KEY ?? runtimeValue("CRUX_API_KEY");
  if (!website) {
    const empty = await queryCruxRecord({ identifier: "https://example.invalid/", granularity: "url", key: "" });
    return {
      url: { ...empty, status: "not-applicable", requestedIdentifier: "", normalizedIdentifier: "", message: "Business website is missing. URL field performance is not applicable until a website is confirmed." },
      origin: { ...empty, status: "not-applicable", granularity: "origin", requestedIdentifier: "", normalizedIdentifier: "", message: "Business website is missing. Origin field performance is not applicable until a website is confirmed." },
    };
  }
  const [url, origin] = await Promise.all([
    queryCruxRecord({ identifier: website, granularity: "url", key }),
    queryCruxRecord({ identifier: website, granularity: "origin", key }),
  ]);
  return { url, origin };
}

export async function collectCanonicalPerformanceEvidence(
  business: Pick<Business, "website"> & {workspaceId?:string},
): Promise<CanonicalPerformanceBundle> {
  const generatedAt = new Date().toISOString();
  const targetUrl = business.website ? publicUrl(business.website) : "";
  const pageSpeedConfigured = Boolean((await resolveWorkspaceIntegrationValues(business.workspaceId)).PAGESPEED_API_KEY ?? runtimeValue("PAGESPEED_API_KEY"));
  const [labResult, field] = await Promise.allSettled([
    collectLighthousePerformance(business),
    collectCruxFieldPerformance(business),
  ]);
  const lab = labResult.status === "fulfilled" ? labResult.value : null;
  const labStatus: PerformanceCollectionStatus = lab
    ? {
        provider: "google-pagespeed-insights",
        status: "measured",
        observedAt: lab.measuredAt,
        requestedUrl: lab.requestedUrl,
        message: "Lighthouse mobile lab diagnostics measured successfully.",
      }
    : !targetUrl
      ? {
          provider: "google-pagespeed-insights",
          status: "not-applicable",
          observedAt: generatedAt,
          requestedUrl: "",
          message: "Business website is missing. Lighthouse lab performance is not applicable until a website is confirmed.",
        }
      : !pageSpeedConfigured
        ? {
            provider: "google-pagespeed-insights",
            status: "not-configured",
            observedAt: generatedAt,
            requestedUrl: targetUrl,
            message: "PAGESPEED_API_KEY is not configured in Growth OS. No Lighthouse lab measurement was synthesized.",
          }
        : {
            provider: "google-pagespeed-insights",
            status: "error",
            observedAt: generatedAt,
            requestedUrl: targetUrl,
            message: labResult.status === "rejected"
              ? labResult.reason instanceof Error
                ? labResult.reason.message
                : String(labResult.reason || "PageSpeed Lighthouse request failed.")
              : "PageSpeed Lighthouse returned no usable lab measurement.",
          };
  let normalizedField: CanonicalPerformanceBundle["field"];
  if (field.status === "fulfilled") normalizedField = field.value;
  else {
    const key = (await resolveWorkspaceIntegrationValues(business.workspaceId)).CRUX_API_KEY ?? runtimeValue("CRUX_API_KEY");
    normalizedField = {
      url: await queryCruxRecord({ identifier: targetUrl || "https://example.invalid/", granularity: "url", key: "" }),
      origin: await queryCruxRecord({ identifier: targetUrl || "https://example.invalid/", granularity: "origin", key: "" }),
    };
    normalizedField.url.status = key ? "error" : "not-configured";
    normalizedField.origin.status = key ? "error" : "not-configured";
    normalizedField.url.message = field.reason instanceof Error ? field.reason.message : "CrUX request failed.";
    normalizedField.origin.message = normalizedField.url.message;
  }
  return { schemaVersion: "1.0", targetUrl, generatedAt, lab, labStatus, field: normalizedField };
}

function claim(input: CanonicalEvidenceInput): CanonicalEvidenceInput {
  return input;
}

function labStatusClaim(status: PerformanceCollectionStatus): CanonicalEvidenceInput {
  return claim({
    field: "performance.lab.status",
    value: status.status,
    provenance: status.status === "measured" ? "external-dataset" : "unknown",
    qualityState: status.status === "measured" ? "verified" : "unknown",
    provider: status.provider,
    sourceUrl: "https://pagespeed.web.dev/",
    observedAt: status.observedAt,
    scope: {
      requestedUrl: status.requestedUrl,
      strategy: "mobile",
      measurementType: "lighthouse-mobile-lab",
    },
    confidenceComponents: {
      sourceTrust: status.status === "measured" ? 0.9 : 0.2,
      recency: 1,
      entityMatch: status.requestedUrl ? 1 : 0,
      agreement: 1,
      coverage: status.status === "measured" ? 1 : 0.1,
    },
    note: status.message,
  });
}

function labClaim(
  lab: LighthousePerformanceEvidence,
  field: string,
  value: unknown,
  metric?: LighthouseMetricEvidence,
): CanonicalEvidenceInput {
  return claim({
    field,
    value,
    provenance: "external-dataset",
    qualityState: "verified",
    provider: lab.provider,
    sourceUrl: "https://pagespeed.web.dev/",
    observedAt: lab.measuredAt,
    scope: {
      url: lab.testedUrl,
      requestedUrl: lab.requestedUrl,
      strategy: lab.strategy,
      measurementType: lab.measurementType,
      lighthouseVersion: lab.lighthouseVersion || undefined,
      metricSourcePath: metric?.sourcePath,
    },
    confidenceComponents: {
      sourceTrust: 0.9,
      recency: 1,
      entityMatch: 1,
      agreement: 1,
      coverage: metric ? 1 : 0.95,
    },
    note: lab.boundary,
  });
}

function cruxStatusClaim(record: CruxRecordEvidence): CanonicalEvidenceInput {
  return claim({
    field: "performance.field.status",
    value: record.status,
    provenance: record.status === "measured" ? "external-dataset" : "unknown",
    qualityState: record.status === "measured" ? "verified" : "unknown",
    provider: record.provider,
    sourceUrl: "https://developer.chrome.com/docs/crux/api",
    observedAt: record.measuredAt,
    scope: {
      granularity: record.granularity,
      identifier: record.normalizedIdentifier || record.requestedIdentifier,
      requestedIdentifier: record.requestedIdentifier,
      formFactor: record.formFactor,
      collectionPeriodStart: record.collectionPeriod?.firstDate,
      collectionPeriodEnd: record.collectionPeriod?.lastDate,
    },
    confidenceComponents: {
      sourceTrust: record.status === "measured" ? 0.92 : 0.2,
      recency: 1,
      entityMatch: record.requestedIdentifier ? 1 : 0,
      agreement: 1,
      coverage: record.status === "measured" ? 1 : 0.1,
    },
    note: `${record.message} ${record.boundary}`,
  });
}

function cruxMetricClaim(
  record: CruxRecordEvidence,
  metric: CruxMetricEvidence,
  field: string,
): CanonicalEvidenceInput {
  return claim({
    field,
    value: metric.p75,
    provenance: "external-dataset",
    qualityState: "verified",
    provider: record.provider,
    sourceUrl: "https://developer.chrome.com/docs/crux/api",
    observedAt: record.measuredAt,
    scope: {
      granularity: record.granularity,
      identifier: record.normalizedIdentifier,
      requestedIdentifier: record.requestedIdentifier,
      formFactor: record.formFactor,
      percentile: "p75",
      collectionPeriodStart: record.collectionPeriod?.firstDate,
      collectionPeriodEnd: record.collectionPeriod?.lastDate,
      unit: metric.unit,
      rating: metric.rating,
    },
    confidenceComponents: {
      sourceTrust: 0.92,
      recency: 0.98,
      entityMatch: 1,
      agreement: 1,
      coverage: 1,
    },
    note: record.boundary,
  });
}

export function performanceEvidenceClaims(
  bundle: {
    lab: LighthousePerformanceEvidence | null;
    labStatus?: PerformanceCollectionStatus | null;
    field?: CanonicalPerformanceBundle["field"] | null;
  },
): CanonicalEvidenceInput[] {
  const claims: CanonicalEvidenceInput[] = [];
  const labStatus = bundle.labStatus || (bundle.lab ? {
    provider: "google-pagespeed-insights" as const,
    status: "measured" as const,
    observedAt: bundle.lab.measuredAt,
    requestedUrl: bundle.lab.requestedUrl,
    message: "Lighthouse mobile lab diagnostics measured successfully.",
  } : null);
  if (labStatus) claims.push(labStatusClaim(labStatus));
  if (bundle.lab) {
    const lab = bundle.lab;
    claims.push(
      labClaim(lab, "performance.lab.mobileScore", lab.mobileScore),
      labClaim(lab, "performance.lab.lcpMs", lab.metrics.lcp.value, lab.metrics.lcp),
      labClaim(lab, "performance.lab.tbtMs", lab.metrics.tbt.value, lab.metrics.tbt),
      labClaim(lab, "performance.lab.cls", lab.metrics.cls.value, lab.metrics.cls),
      labClaim(lab, "performance.lab.lcpRating", lab.metrics.lcp.rating, lab.metrics.lcp),
      labClaim(lab, "performance.lab.tbtRating", lab.metrics.tbt.rating, lab.metrics.tbt),
      labClaim(lab, "performance.lab.clsRating", lab.metrics.cls.rating, lab.metrics.cls),
    );
    if (lab.metrics.fcp) {
      claims.push(labClaim(lab, "performance.lab.fcpMs", lab.metrics.fcp.value, lab.metrics.fcp));
    }
    if (lab.metrics.speedIndex) {
      claims.push(
        labClaim(lab, "performance.lab.speedIndexMs", lab.metrics.speedIndex.value, lab.metrics.speedIndex),
      );
    }
    if (lab.categoryScores?.accessibility !== null && lab.categoryScores?.accessibility !== undefined) {
      claims.push(labClaim(lab, "website.accessibility.lighthouseScore", lab.categoryScores.accessibility));
    }
    if (lab.categoryScores?.seo !== null && lab.categoryScores?.seo !== undefined) {
      claims.push(labClaim(lab, "website.seo.lighthouseScore", lab.categoryScores.seo));
    }
  }

  for (const record of bundle.field ? [bundle.field.url, bundle.field.origin] : []) {
    claims.push(cruxStatusClaim(record));
    if (record.status !== "measured") continue;
    if (record.metrics.lcp) {
      claims.push(cruxMetricClaim(record, record.metrics.lcp, "performance.field.lcpP75Ms"));
    }
    if (record.metrics.inp) {
      claims.push(cruxMetricClaim(record, record.metrics.inp, "performance.field.inpP75Ms"));
    }
    if (record.metrics.cls) {
      claims.push(cruxMetricClaim(record, record.metrics.cls, "performance.field.clsP75"));
    }
    claims.push(
      claim({
        field: "performance.field.coreWebVitals",
        value: {
          lcp: record.metrics.lcp?.rating || "unknown",
          inp: record.metrics.inp?.rating || "unknown",
          cls: record.metrics.cls?.rating || "unknown",
          passes:
            record.metrics.lcp && record.metrics.inp && record.metrics.cls
              ? record.metrics.lcp.rating === "good" &&
                record.metrics.inp.rating === "good" &&
                record.metrics.cls.rating === "good"
              : null,
        },
        provenance: "external-dataset",
        qualityState: "verified",
        provider: record.provider,
        sourceUrl: "https://developer.chrome.com/docs/crux/api",
        observedAt: record.measuredAt,
        scope: {
          granularity: record.granularity,
          identifier: record.normalizedIdentifier,
          formFactor: record.formFactor,
          percentile: "p75",
          collectionPeriodStart: record.collectionPeriod?.firstDate,
          collectionPeriodEnd: record.collectionPeriod?.lastDate,
        },
        confidenceComponents: {
          sourceTrust: 0.92,
          recency: 0.98,
          entityMatch: 1,
          agreement: 1,
          coverage: Boolean(record.metrics.lcp && record.metrics.inp && record.metrics.cls) ? 1 : 0.66,
        },
        note:
          "Core Web Vitals field assessment is based only on CrUX p75 LCP, INP and CLS for this exact granularity/form-factor/collection period. TBT is not used in this field assessment.",
      }),
    );
  }
  return claims;
}
