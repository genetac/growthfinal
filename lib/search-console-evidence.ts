import type { CanonicalEvidenceInput } from "./canonical-evidence";
import type {
  SearchConsoleCanonicalDataset,
  SearchConsoleMetricRow,
} from "./providers";

const SEARCH_CONSOLE_SOURCE =
  "https://search.google.com/search-console/performance/search-analytics";

function commonScope(dataset: SearchConsoleCanonicalDataset) {
  return {
    property: dataset.property,
    searchType: dataset.searchType,
    periodStart: dataset.periodStart,
    periodEnd: dataset.periodEnd,
    dataState: dataset.dataState,
  };
}

function metricClaims(input: {
  prefix: string;
  row: SearchConsoleMetricRow;
  scope: Record<string, unknown>;
  observedAt: string;
  detail?: boolean;
}): CanonicalEvidenceInput[] {
  const base: Omit<CanonicalEvidenceInput, "field" | "value"> = {
    provenance: "google-first-party",
    qualityState: "verified",
    provider: "google-search-console",
    sourceUrl: SEARCH_CONSOLE_SOURCE,
    observedAt: input.observedAt,
    scope: input.scope,
    confidenceComponents: {
      sourceTrust: 0.99,
      recency: 1,
      entityMatch: 1,
      agreement: 1,
      coverage: input.detail ? 0.95 : 1,
    },
    note: input.detail
      ? "Measured Search Console row returned by Google. Detail datasets are top-row bounded; absence from this stored detail set must not be interpreted as zero performance."
      : "Measured Search Console aggregate returned without grouping dimensions; this value is not reconstructed by summing top query rows.",
  };
  const claims: CanonicalEvidenceInput[] = [
    { ...base, field: `${input.prefix}.clicks`, value: input.row.clicks },
    {
      ...base,
      field: `${input.prefix}.impressions`,
      value: input.row.impressions,
    },
    { ...base, field: `${input.prefix}.ctr`, value: input.row.ctr },
  ];
  if (input.row.position !== null) {
    claims.push({
      ...base,
      field: `${input.prefix}.averagePosition`,
      value: input.row.position,
    });
  }
  return claims;
}

export function searchConsoleEvidenceClaims(
  dataset: SearchConsoleCanonicalDataset,
  observedAt = new Date().toISOString(),
): CanonicalEvidenceInput[] {
  const claims: CanonicalEvidenceInput[] = [
    {
      field: "search.console.property",
      value: dataset.property,
      provenance: "google-first-party",
      qualityState: "verified",
      provider: "google-search-console",
      sourceUrl: SEARCH_CONSOLE_SOURCE,
      observedAt,
      scope: {},
      confidenceComponents: {
        sourceTrust: 0.99,
        recency: 1,
        entityMatch: 1,
        agreement: 1,
        coverage: 1,
      },
      note: "Search Console property selected for this business measurement sync.",
    },
    {
      field: "search.console.permissionLevel",
      value: dataset.permissionLevel,
      provenance: "google-first-party",
      qualityState: "verified",
      provider: "google-search-console",
      sourceUrl: SEARCH_CONSOLE_SOURCE,
      observedAt,
      scope: { property: dataset.property },
      confidenceComponents: {
        sourceTrust: 0.99,
        recency: 1,
        entityMatch: 1,
        agreement: 1,
        coverage: 1,
      },
    },
    {
      field: "search.console.detailCoverage",
      value: dataset.coverage,
      provenance: "google-first-party",
      qualityState: "verified",
      provider: "google-search-console",
      sourceUrl: SEARCH_CONSOLE_SOURCE,
      observedAt,
      scope: commonScope(dataset),
      confidenceComponents: {
        sourceTrust: 0.99,
        recency: 1,
        entityMatch: 1,
        agreement: 1,
        coverage: 1,
      },
      note: "Coverage declaration for bounded detail rows. Google Search Analytics does not guarantee every underlying detail row, so this record prevents bounded extracts from being described as exhaustive.",
    },
    ...metricClaims({
      prefix: "search.performance",
      row: dataset.summary,
      scope: commonScope(dataset),
      observedAt,
    }),
  ];

  const addRows = (
    rows: SearchConsoleMetricRow[],
    prefix: string,
    scopeFor: (row: SearchConsoleMetricRow) => Record<string, unknown> | null,
  ) => {
    for (const row of rows) {
      const dimensionScope = scopeFor(row);
      if (!dimensionScope) continue;
      claims.push(
        ...metricClaims({
          prefix,
          row,
          scope: { ...commonScope(dataset), ...dimensionScope },
          observedAt,
          detail: true,
        }),
      );
    }
  };

  addRows(dataset.queryRows, "search.query", (row) => {
    const query = String(row.dimensions.query || "").trim();
    return query ? { query } : null;
  });
  addRows(dataset.pageRows, "search.page", (row) => {
    const page = String(row.dimensions.page || "").trim();
    return page ? { page } : null;
  });
  addRows(dataset.deviceRows, "search.device", (row) => {
    const device = String(row.dimensions.device || "").trim();
    return device ? { device } : null;
  });
  addRows(dataset.countryRows, "search.country", (row) => {
    const country = String(row.dimensions.country || "").trim();
    return country ? { country } : null;
  });
  addRows(dataset.queryPageRows, "search.queryPage", (row) => {
    const query = String(row.dimensions.query || "").trim();
    const page = String(row.dimensions.page || "").trim();
    return query && page ? { query, page } : null;
  });

  return claims;
}
