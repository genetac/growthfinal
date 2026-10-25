import type { CanonicalEvidenceInput } from "./canonical-evidence";
import type {
  ProviderEvidenceBundle,
  ProviderEvidenceDataset,
  ProviderEvidenceScalar,
} from "./types";

const numberValue = (value: ProviderEvidenceScalar | undefined): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

const stringValue = (value: ProviderEvidenceScalar | undefined) =>
  typeof value === "string" ? value.trim() : "";

function providerTrust(providerId: string) {
  if (providerId === "dataforseo") return 0.82;
  if (providerId === "serpapi" || providerId === "valueserp") return 0.76;
  return 0.7;
}

function datasetScope(dataset: ProviderEvidenceDataset) {
  return {
    datasetId: dataset.id,
    target: dataset.target || undefined,
    query: dataset.query || undefined,
    location: dataset.location || undefined,
    language: dataset.language || undefined,
    device: dataset.device || undefined,
    snapshotAt: dataset.capturedAt,
    observationStatus: dataset.status,
    freshUntil: dataset.freshUntil,
  };
}

function baseClaim(
  dataset: ProviderEvidenceDataset,
  input: {
    field: string;
    value: unknown;
    scope?: Record<string, unknown>;
    note?: string;
    coverage?: number;
  },
): CanonicalEvidenceInput {
  return {
    field: input.field,
    value: input.value,
    provenance: "external-dataset",
    qualityState: "supported",
    provider: dataset.providerId || "external-provider",
    sourceUrl: dataset.endpoint,
    observedAt: dataset.capturedAt,
    scope: { ...datasetScope(dataset), ...(input.scope || {}) },
    confidenceComponents: {
      sourceTrust: providerTrust(dataset.providerId),
      recency: 1,
      entityMatch: dataset.target ? 1 : 0.9,
      agreement: 1,
      coverage: input.coverage ?? 1,
    },
    note:
      input.note ||
      `${dataset.providerLabel} measured dataset. Scope and capture time are retained; this is third-party provider evidence, not first-party analytics.`,
  };
}

function genericDatasetClaims(dataset: ProviderEvidenceDataset) {
  const claims: CanonicalEvidenceInput[] = [
    baseClaim(dataset, {
      field: "external.dataset.status",
      value: dataset.status,
      scope: { datasetId: dataset.id },
      note: `Dataset completion state for ${dataset.label}.`,
    }),
    baseClaim(dataset, {
      field: "external.dataset.freshUntil",
      value: dataset.freshUntil,
      scope: { datasetId: dataset.id },
      note: `Growth OS freshness boundary for ${dataset.label}; the original capture remains historical evidence after this date.`,
    }),
    baseClaim(dataset, {
      field: "external.dataset.costUsd",
      value: dataset.costUsd,
      scope: { datasetId: dataset.id, taskId: dataset.taskId || undefined },
      note: "Provider-reported request cost retained for budget accounting.",
    }),
    baseClaim(dataset, {
      field: "external.dataset.itemCount",
      value: dataset.itemCount,
      scope: { datasetId: dataset.id },
      note: "Number of rows retained from this provider response. It is not automatically the provider database total.",
    }),
  ];

  for (const [metric, value] of Object.entries(dataset.metrics)) {
    if (value === undefined) continue;
    claims.push(
      baseClaim(dataset, {
        field: "external.dataset.metric",
        value,
        scope: { datasetId: dataset.id, metric },
        note: `${dataset.note} Metric name is retained in scope so provider values cannot be mistaken for a different dataset or measurement.`,
      }),
    );
  }

  dataset.rows.forEach((row, rowIndex) => {
    const identity =
      stringValue(row.keyword) ||
      stringValue(row.domain) ||
      stringValue(row.url) ||
      stringValue(row.anchor) ||
      stringValue(row.date) ||
      String(rowIndex + 1);
    claims.push(
      baseClaim(dataset, {
        field: "external.dataset.row",
        value: row,
        scope: { datasetId: dataset.id, rowKey: identity, rowIndex },
        coverage: 0.98,
        note: `${dataset.note} This is one retained provider row; row-list coverage may be bounded by the request limit.`,
      }),
    );
  });
  return claims;
}

function serpClaims(dataset: ProviderEvidenceDataset) {
  const claims: CanonicalEvidenceInput[] = [];
  const target = dataset.target.toLowerCase();
  const own = dataset.rows.find((row) => {
    const domain = stringValue(row.domain).toLowerCase();
    return Boolean(target && domain && (domain === target || domain.endsWith(`.${target}`)));
  });
  const ownPosition = numberValue(own?.position);
  claims.push(
    baseClaim(dataset, {
      field: "market.serp.targetFound",
      value: ownPosition !== null,
      scope: { targetDomain: dataset.target, resultWindow: dataset.rows.length },
      note:
        ownPosition === null
          ? `Target was not present in the retained ${dataset.rows.length}-result organic window. This does not claim the domain has no ranking outside that window.`
          : "Target was present in this exact localized SERP snapshot.",
    }),
    baseClaim(dataset, {
      field: "market.serp.resultWindow",
      value: dataset.rows.length,
      scope: { targetDomain: dataset.target },
      note: "Count of organic rows retained from this exact SERP snapshot.",
    }),
  );
  if (ownPosition !== null) {
    claims.push(
      baseClaim(dataset, {
        field: "market.serp.targetPosition",
        value: ownPosition,
        scope: { targetDomain: dataset.target },
        note: "Exact position only for the retained query/location/language/device/capture-time scope.",
      }),
    );
  }
  dataset.rows.forEach((row) => {
    const domain = stringValue(row.domain);
    const url = stringValue(row.url);
    const position = numberValue(row.position);
    if (!domain && !url) return;
    claims.push(
      baseClaim(dataset, {
        field: "market.serp.organicResult",
        value: {
          position,
          domain,
          title: stringValue(row.title),
          url,
        },
        scope: {
          resultDomain: domain || undefined,
          resultUrl: url || undefined,
        },
        note: "Observed organic result in the provider SERP window; this is not a timeless or cross-market rank.",
      }),
    );
  });
  return claims;
}

function keywordClaims(dataset: ProviderEvidenceDataset) {
  const claims: CanonicalEvidenceInput[] = [];
  const metricMap: Array<[string, string]> = [
    ["databaseKeywordCount", "market.keyword.databaseCount"],
    ["returnedKeywords", "market.keyword.returnedCount"],
    ["returnedSampleSearchVolume", "market.keyword.returnedSampleSearchVolume"],
  ];
  for (const [metric, field] of metricMap) {
    const value = dataset.metrics[metric];
    if (value === undefined) continue;
    claims.push(
      baseClaim(dataset, {
        field,
        value,
        scope: { targetDomain: dataset.target },
        note:
          metric === "returnedSampleSearchVolume"
            ? "Sum of provider search-volume values only for the retained keyword sample. It is not site traffic and not the total demand of all ranking keywords."
            : dataset.note,
      }),
    );
  }
  dataset.rows.forEach((row) => {
    const keyword = stringValue(row.keyword);
    if (!keyword) return;
    const rowScope = {
      keyword,
      targetDomain: dataset.target,
      resultType: stringValue(row.resultType) || undefined,
      url: stringValue(row.url) || undefined,
    };
    const mappings: Array<[string, string]> = [
      ["position", "market.keyword.rank"],
      ["searchVolume", "market.keyword.searchVolume"],
      ["competition", "market.keyword.competition"],
      ["cpcUsd", "market.keyword.cpcUsd"],
      ["keywordDifficulty", "market.keyword.difficulty"],
      ["mainIntent", "market.keyword.intent"],
      ["keywordInfoUpdatedAt", "market.keyword.providerUpdatedAt"],
      ["rankingUpdatedAt", "market.keyword.rankingUpdatedAt"],
    ];
    for (const [key, field] of mappings) {
      const value = row[key];
      if (value === undefined || value === null || value === "") continue;
      claims.push(
        baseClaim(dataset, {
          field,
          value,
          scope: rowScope,
          coverage: 0.98,
          note:
            field === "market.keyword.searchVolume"
              ? "Provider-supplied search-volume value for this keyword and market. It is an external dataset value, not an exact count of people and not Search Console impressions."
              : field === "market.keyword.rank"
                ? "Provider database ranking for this keyword/result type and target. Keep separate from a live SERP snapshot and Search Console average position."
                : "Provider-supplied keyword attribute retained with exact market/target scope.",
        }),
      );
    }
  });
  return claims;
}

function backlinkSummaryClaims(dataset: ProviderEvidenceDataset) {
  const mapping: Array<[string, string]> = [
    ["rank", "authority.backlink.rank"],
    ["backlinks", "authority.backlink.total"],
    ["referringDomains", "authority.backlink.referringDomains"],
    ["referringMainDomains", "authority.backlink.referringMainDomains"],
    ["referringPages", "authority.backlink.referringPages"],
    ["brokenBacklinks", "authority.backlink.broken"],
    ["backlinkSpamScore", "authority.backlink.spamScore"],
  ];
  return mapping.flatMap(([metric, field]) => {
    const value = dataset.metrics[metric];
    return value === undefined
      ? []
      : [
          baseClaim(dataset, {
            field,
            value,
            scope: { targetDomain: dataset.target },
            note:
              field === "authority.backlink.rank"
                ? "DataForSEO link rank on the requested rank scale. It is not Moz DA or Ahrefs DR and must be labelled by provider."
                : "Provider-index backlink summary value for this target and capture time.",
          }),
        ];
  });
}

function anchorClaims(dataset: ProviderEvidenceDataset) {
  return dataset.rows.flatMap((row) => {
    const anchor = stringValue(row.anchor);
    if (!anchor) return [];
    return [
      baseClaim(dataset, {
        field: "authority.anchor",
        value: {
          backlinks: numberValue(row.backlinks),
          referringDomains: numberValue(row.referringDomains),
          rank: numberValue(row.rank),
          spamScore: numberValue(row.spamScore),
        },
        scope: { targetDomain: dataset.target, anchor },
        note: "Provider-index anchor distribution; it does not recommend creating this anchor text.",
      }),
    ];
  });
}

function movementClaims(dataset: ProviderEvidenceDataset) {
  const claims: CanonicalEvidenceInput[] = [];
  const totals: Array<[string, string]> = [
    ["newBacklinks", "authority.backlink.new30d"],
    ["lostBacklinks", "authority.backlink.lost30d"],
    ["newReferringDomains", "authority.backlink.newReferringDomains30d"],
    ["lostReferringDomains", "authority.backlink.lostReferringDomains30d"],
  ];
  for (const [metric, field] of totals) {
    const value = dataset.metrics[metric];
    if (value === undefined) continue;
    claims.push(
      baseClaim(dataset, {
        field,
        value,
        scope: { targetDomain: dataset.target, period: "30d" },
        note: "Thirty-day provider-index movement. Changes may reflect link changes or provider crawl/index changes; source URLs require separate verification.",
      }),
    );
  }
  dataset.rows.forEach((row) => {
    const date = stringValue(row.date);
    if (!date) return;
    claims.push(
      baseClaim(dataset, {
        field: "authority.backlink.dailyMovement",
        value: {
          newBacklinks: numberValue(row.newBacklinks),
          lostBacklinks: numberValue(row.lostBacklinks),
          newReferringDomains: numberValue(row.newReferringDomains),
          lostReferringDomains: numberValue(row.lostReferringDomains),
        },
        scope: { targetDomain: dataset.target, date },
        note: "Provider-index daily movement row; it is evidence of index movement, not proof of successful acquisition or intentional removal.",
      }),
    );
  });
  return claims;
}

function objectRowClaims(
  dataset: ProviderEvidenceDataset,
  field: string,
  keyName: string,
  keyFrom: (row: Record<string, ProviderEvidenceScalar>) => string,
  note: string,
) {
  return dataset.rows.flatMap((row) => {
    const key = keyFrom(row);
    if (!key) return [];
    return [
      baseClaim(dataset, {
        field,
        value: row,
        scope: { targetDomain: dataset.target, [keyName]: key },
        note,
      }),
    ];
  });
}

function onPageClaims(dataset: ProviderEvidenceDataset) {
  const claims: CanonicalEvidenceInput[] = [];
  const row = dataset.rows[0] || {};
  const url = stringValue(row.url) || dataset.target;
  const mapping: Array<[string, string]> = [
    ["statusCode", "website.external.statusCode"],
    ["onPageScore", "website.external.onPageScore"],
    ["wordCount", "website.external.wordCount"],
    ["internalLinks", "website.external.internalLinks"],
    ["externalLinks", "website.external.externalLinks"],
    ["titleLength", "website.external.titleLength"],
    ["descriptionLength", "website.external.descriptionLength"],
    ["failedCheckCount", "website.external.failedCheckCount"],
  ];
  for (const [metric, field] of mapping) {
    const value = dataset.metrics[metric];
    if (value === undefined) continue;
    claims.push(
      baseClaim(dataset, {
        field,
        value,
        scope: {
          url,
          javascript: false,
          resourceLoading: false,
        },
        note:
          field === "website.external.onPageScore"
            ? "DataForSEO OnPage score from a cost-saving single-page request with JavaScript and resource loading disabled. It is external verification, not Growth OS's canonical website truth score."
            : dataset.note,
      }),
    );
  }
  if (stringValue(row.title)) {
    claims.push(
      baseClaim(dataset, {
        field: "website.external.title",
        value: stringValue(row.title),
        scope: { url, javascript: false, resourceLoading: false },
        note: dataset.note,
      }),
    );
  }
  if (stringValue(row.canonical)) {
    claims.push(
      baseClaim(dataset, {
        field: "website.external.canonical",
        value: stringValue(row.canonical),
        scope: { url, javascript: false, resourceLoading: false },
        note: dataset.note,
      }),
    );
  }
  if (stringValue(row.failedChecks)) {
    claims.push(
      baseClaim(dataset, {
        field: "website.external.failedChecks",
        value: stringValue(row.failedChecks)
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean),
        scope: { url, javascript: false, resourceLoading: false },
        note: dataset.note,
      }),
    );
  }
  return claims;
}

function datasetSpecificClaims(dataset: ProviderEvidenceDataset) {
  if (dataset.status !== "measured") return [];
  switch (dataset.id) {
    case "serp":
      return serpClaims(dataset);
    case "keywords":
      return keywordClaims(dataset);
    case "backlink-summary":
      return backlinkSummaryClaims(dataset);
    case "anchors":
      return anchorClaims(dataset);
    case "new-lost-backlinks":
      return movementClaims(dataset);
    case "referring-domains":
      return objectRowClaims(
        dataset,
        "authority.referringDomain",
        "referringDomain",
        (row) => stringValue(row.domain),
        "Provider-index referring-domain row. Relevance, editorial quality and outreach suitability are not established by this record.",
      );
    case "backlink-competitors":
      return objectRowClaims(
        dataset,
        "authority.backlinkCompetitor",
        "competitorDomain",
        (row) => stringValue(row.domain),
        "Backlink-profile competitor only; this does not establish that the domain is a local or commercial competitor.",
      );
    case "top-linked-pages":
      return objectRowClaims(
        dataset,
        "authority.topLinkedPage",
        "url",
        (row) => stringValue(row.url),
        "Provider-index linked-page summary. Link strength does not prove conversions or target-query rankings.",
      );
    case "link-gap":
      return objectRowClaims(
        dataset,
        "authority.linkGapCandidate",
        "sourceDomain",
        (row) => stringValue(row.domain),
        "Link-gap source-domain candidate only. It is not an approved prospect, placement, recommendation or acquired backlink.",
      );
    case "on-page":
      return onPageClaims(dataset);
    default:
      return [];
  }
}

export function providerEvidenceClaims(
  bundle: ProviderEvidenceBundle,
): CanonicalEvidenceInput[] {
  const claims: CanonicalEvidenceInput[] = [
    {
      field: "external.provider.run",
      value: {
        profile: bundle.profile,
        targetDomain: bundle.targetDomain,
        market: bundle.market,
        query: bundle.query,
        primarySerpProvider: bundle.primarySerpProvider,
        credentialSources: bundle.credentialSources || {},
        totalCostUsd: bundle.totalCostUsd,
        budgetLimitUsd: bundle.budgetLimitUsd,
        requestCount: bundle.requestCount,
        measuredDatasetIds: bundle.measuredDatasetIds,
        missingDatasetIds: bundle.missingDatasetIds,
      },
      provenance: "calculated",
      qualityState: "supported",
      provider: "growth-os-provider-orchestrator",
      observedAt: bundle.generatedAt,
      scope: { generatedAt: bundle.generatedAt, targetDomain: bundle.targetDomain },
      confidenceComponents: {
        sourceTrust: 0.9,
        recency: 1,
        entityMatch: bundle.targetDomain ? 1 : 0.8,
        agreement: 1,
        coverage: 1,
      },
      note: "Growth OS run manifest derived from the locked provider bundle. Missing dataset IDs remain missing; no substitute values are generated.",
    },
  ];

  for (const dataset of bundle.datasets) {
    if (dataset.status !== "measured") continue;
    claims.push(...genericDatasetClaims(dataset));
    claims.push(...datasetSpecificClaims(dataset));
  }
  return claims;
}
