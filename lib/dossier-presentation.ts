import type { CanonicalDossierProjection } from "./canonical-dossier-projection";
import type {
  AuthorityProspect,
  Business,
  ContentItem,
  DossierPresentation,
  EvidenceState,
  Finding,
  GrowthTask,
  Metric,
  Scan,
  ScanEvidenceBundle,
  Strategy,
  WebsiteRevision,
} from "@/lib/types";

type DossierSource = {
  scans: Scan[];
  findings: Finding[];
  tasks: GrowthTask[];
  strategies?: Strategy[];
  websites?: WebsiteRevision[];
  content?: ContentItem[];
  authority?: AuthorityProspect[];
  metrics?: Metric[];
  canonicalProjection?: CanonicalDossierProjection | null;
};

type CompetitorRecord = {
  name?: unknown;
  domain?: unknown;
  url?: unknown;
  position?: unknown;
  rank?: unknown;
  evidenceState?: unknown;
  query?: unknown;
  sourceUrl?: unknown;
  observedAt?: unknown;
};

const evidenceState = (value: unknown, fallback: EvidenceState): EvidenceState =>
  ["measured", "observed", "calculated", "not-measured"].includes(
    String(value),
  )
    ? (String(value) as EvidenceState)
    : fallback;

function latestMetricState(
  metrics: Metric[],
  metric: string,
  fallback: EvidenceState,
) {
  return (
    metrics.find((item) => item.metric === metric)?.evidenceState || fallback
  );
}

function competitorRows(scan?: Scan): DossierPresentation["competitors"] {
  if (!scan?.competitorsJson) return [];
  try {
    const parsed = JSON.parse(scan.competitorsJson) as
      | Array<CompetitorRecord | string>
      | { competitors?: Array<CompetitorRecord | string> };
    const rows = Array.isArray(parsed) ? parsed : parsed.competitors || [];
    return rows.slice(0, 8).map((value, index) => {
      const item: CompetitorRecord =
        typeof value === "string" ? { name: value, domain: value } : value;
      return {
        name: String(item.name || item.domain || `Competitor ${index + 1}`),
        position: String(item.position || item.rank || "Observed result"),
        url: String(item.url || item.domain || ""),
        evidenceState: evidenceState(item.evidenceState, scan.evidenceState),
        query: String(item.query || ""),
        sourceUrl: String(item.sourceUrl || ""),
        capturedAt: String(item.observedAt || scan.createdAt),
      };
    });
  } catch {
    return [];
  }
}

function metricPresentation(metric: Metric) {
  const definitions: Record<
    string,
    { label: string; format: (value: number) => string }
  > = {
    visibility: { label: "Visibility score", format: (value) => `${Math.round(value)}/100` },
    website: { label: "Website score", format: (value) => `${Math.round(value)}/100` },
    local: { label: "Local score", format: (value) => `${Math.round(value)}/100` },
    authority: { label: "Authority score", format: (value) => `${Math.round(value)}/100` },
    "mobile-performance": { label: "Mobile PageSpeed", format: (value) => `${Math.round(value)}/100` },
    mobile_pagespeed: { label: "Mobile PageSpeed", format: (value) => `${Math.round(value)}/100` },
    lcp_ms: { label: "Largest Contentful Paint", format: (value) => `${(value / 1_000).toFixed(2)} s` },
    tbt_ms: { label: "Total Blocking Time", format: (value) => `${Math.round(value)} ms` },
    cls: { label: "Cumulative Layout Shift", format: (value) => value.toFixed(3) },
    fcp_ms: { label: "First Contentful Paint", format: (value) => `${(value / 1_000).toFixed(2)} s` },
    speed_index_ms: { label: "Speed Index", format: (value) => `${(value / 1_000).toFixed(2)} s` },
    "maps-rating": { label: "Maps rating observed", format: (value) => `${value.toFixed(1)} ★` },
  };
  const definition = definitions[metric.metric] || {
    label: metric.metric.replaceAll("_", " ").replaceAll("-", " "),
    format: (value: number) => String(value),
  };
  return {
    label: definition.label,
    value: metric.evidenceState==='not-measured'?'Not measured':definition.format(metric.value),
    evidenceState: metric.evidenceState,
    capturedAt: metric.capturedAt,
  };
}

function emptyEvidenceBundle(
  business: Business,
  scan?: Scan,
): ScanEvidenceBundle {
  const capturedAt = scan?.createdAt || business.updatedAt;
  return {
    schemaVersion: "2.0",
    generatedAt: capturedAt,
    requestedUrl: business.website,
    finalUrl: business.website,
    redirectChain: [],
    pages: [],
    contacts: [],
    linkChecks: { checkedCount: 0, maximumCount: 12, results: [] },
    preflight: {
      cms: "Not detected",
      https: /^https:/i.test(business.website),
      canonical: "",
      robotsStatus: "unavailable",
      sitemapStatus: "unavailable",
      renderedDomRequired: false,
      checkedPageCount: 0,
      maxPageCount: 5,
    },
    registry: {
      eligible: /^(?:lithuania|lietuva|lt)$/i.test(business.country),
      provider: "rekvizitai",
      mode: "not-applicable",
      status: "not-applicable",
      searchUrl: "",
      sourceUrl: "",
      legalName: "",
      companyCode: "",
      managerName: "",
      managerTitle: "",
      contacts: [],
      evidenceState: "not-measured",
      retrievedAt: capturedAt,
      confirmedBy: "",
      complianceNote: "No source-linked registry record is stored in this scan.",
    },
    coverage: {
      percent: scan?.coveragePercent || 0,
      confidence: scan?.confidence || "low",
      availableDimensions: [],
      missingDimensions: [
        "versioned website crawl",
        "public business contacts",
        "registry evidence",
      ],
      provisional: true,
    },
    validation: {
      state: scan?.baselineScanId ? "rescanned" : "baseline",
      baselineScanId: scan?.baselineScanId || "",
      changedDimensions: [],
      unchangedDimensions: [],
    },
  };
}

function parseEvidenceBundle(business: Business, scan?: Scan) {
  if (!scan?.evidenceJson) return emptyEvidenceBundle(business, scan);
  try {
    const parsed = JSON.parse(scan.evidenceJson) as ScanEvidenceBundle;
    if (parsed?.schemaVersion !== "2.0" || !parsed.preflight || !parsed.coverage) {
      return emptyEvidenceBundle(business, scan);
    }
    return parsed;
  } catch {
    return emptyEvidenceBundle(business, scan);
  }
}

function implementationPacks(
  findings: Finding[],
  commands: GrowthTask[],
): DossierPresentation["implementationPacks"] {
  const commandIds = (pattern: RegExp) => [
    ...findings
      .filter((finding) => pattern.test(`${finding.pillar} ${finding.title}`))
      .map((finding) => `finding:${finding.id}`),
    ...commands
      .filter((command) => pattern.test(`${command.title} ${command.rationale}`))
      .map((command) => `command:${command.id}`),
  ];
  const technical = commandIds(
    /website|technical|performance|pagespeed|cms|dom|crawl|schema|https|canonical/i,
  );
  const local = commandIds(
    /local|maps|profile|contact|email|registry|rekvizitai|entity|market/i,
  );
  const assigned = new Set([...technical, ...local]);
  const remaining = [
    ...findings.map((finding) => `finding:${finding.id}`),
    ...commands.map((command) => `command:${command.id}`),
  ].filter((id) => !assigned.has(id));
  return [
    {
      id: "technical-platform",
      title: "Technical + platform",
      purpose: "Inspect the real CMS and rendered site, then repair technical evidence without platform assumptions.",
      commandIds: technical,
    },
    {
      id: "entity-local",
      title: "Entity + local trust",
      purpose: "Align owner-approved identity, public contact, local profile and Lithuania registry evidence.",
      commandIds: local,
    },
    {
      id: "content-authority",
      title: "Content + authority",
      purpose: "Build useful demand capture and legitimate authority work after foundations are verified.",
      commandIds: remaining,
    },
  ];
}

function canonicalImplementationPacks(
  commands: GrowthTask[],
): DossierPresentation["implementationPacks"] {
  const commandIds = (pattern: RegExp) => commands
    .filter((command) => pattern.test(`${command.title} ${command.rationale}`))
    .map((command) => `canonical-action:${command.id}`);
  const technical = commandIds(/website|technical|performance|pagespeed|crawl|schema|canonical|index|speed|mobile/i);
  const local = commandIds(/local|maps|profile|entity|google business|address|phone|review|location/i);
  const assigned = new Set([...technical, ...local]);
  const remaining = commands.map((command) => `canonical-action:${command.id}`).filter((id) => !assigned.has(id));
  return [
    { id: "technical-platform", title: "Technical + platform", purpose: "Canonical GrowthActions for website, crawl, performance, structured-data and platform correction.", commandIds: technical },
    { id: "entity-local", title: "Entity + local trust", purpose: "Canonical GrowthActions for local/entity consistency and owner-authorized profile work.", commandIds: local },
    { id: "content-authority", title: "Content + authority", purpose: "Canonical GrowthActions for content, search demand, authority and other growth work.", commandIds: remaining },
  ];
}

export function buildDossierPresentation(
  business: Business,
  data: DossierSource,
): DossierPresentation {
  const scan = data.scans[0];
  const metrics = data.metrics || [];
  const canonical = data.canonicalProjection || null;
  const fallback = scan?.evidenceState || "not-measured";
  const strategy = data.strategies?.[0];
  const website = data.websites?.[0];
  const bundle = parseEvidenceBundle(business, scan);
  const maps = bundle.mapsProfile;
  const metricEvidence = (
    key: "visibility" | "website" | "local" | "authority",
  ) => latestMetricState(metrics, key, "not-measured");

  return {
    schemaVersion: "2.0",
    canonical: canonical ? {
      state: "canonical",
      evidenceHash: canonical.evidenceHash,
      totalClaimCount: canonical.totalClaimCount,
      selectedClaimCount: canonical.selectedClaimCount,
      resolvedFactCount: canonical.resolvedFactCount,
      conflictedFactCount: canonical.conflictedFactCount,
      averageConfidence: canonical.averageConfidence,
      compilerRunId: canonical.compilerRunId,
      nextBestOpportunityId: canonical.nextBestOpportunityId,
      nextBestActionId: canonical.nextBestActionId,
      domainCounts: canonical.domainCounts,
      boundary: canonical.boundary,
    } : {
      state: "compatibility-fallback",
      evidenceHash: scan?.evidenceHash || "",
      totalClaimCount: 0,
      selectedClaimCount: 0,
      resolvedFactCount: 0,
      conflictedFactCount: 0,
      averageConfidence: 0,
      compilerRunId: "",
      nextBestOpportunityId: "",
      nextBestActionId: "",
      domainCounts: [],
      boundary: "Canonical evidence/Strategy Compiler projection is not available for this historical dossier snapshot. Legacy scan/findings/tasks are displayed only as a compatibility fallback.",
    },
    identity: {
      name: canonical?.identity.name || maps?.name || business.name,
      category: canonical?.identity.category || maps?.category || business.category,
      market: [business.city, business.country].filter(Boolean).join(", "),
      website: canonical?.identity.website || business.website || maps?.mapsWebsite || maps?.suggestedWebsite || "",
      primaryGoal: business.primaryGoal,
      address: canonical?.identity.address || maps?.address || business.address || "",
      phone: canonical?.identity.phone || maps?.phone || business.phone || "",
      hours: canonical?.identity.hours || maps?.hours || "",
      mapsWebsite: maps?.mapsWebsite || "",
      suggestedWebsite: maps?.suggestedWebsite || "",
      mapsUrl: canonical?.identity.mapsUrl || maps?.sourceUrl || "",
      rating: canonical?.identity.rating ?? maps?.rating ?? null,
      reviewCount: canonical?.identity.reviewCount ?? maps?.reviewCount ?? null,
    },
    headline:
      canonical?.findings[0]?.title ||
      strategy?.headline ||
      `${business.name} can turn its strongest canonical evidence into a clearer acquisition path.`,
    executiveSummary:
      canonical
        ? (canonical.findings[0]?.detail || "Canonical evidence is available. Growth OS has not yet compiled an evidence-ready growth opportunity; collect the missing evidence shown below.")
        : (scan?.summary || "No completed scan is available yet. Run the guided scan before making performance claims."),
    scores: canonical ? canonical.scores : [
      {
        key: "visibility",
        label: "Visibility",
        value: metricEvidence('visibility')==='not-measured'?null:business.visibilityScore,
        evidenceState: metricEvidence("visibility"),
      },
      {
        key: "website",
        label: "Website",
        value: metricEvidence('website')==='not-measured'?null:business.websiteScore,
        evidenceState: metricEvidence("website"),
      },
      {
        key: "local",
        label: "Local",
        value: metricEvidence('local')==='not-measured'?null:business.localScore,
        evidenceState: metricEvidence("local"),
      },
      {
        key: "authority",
        label: "Authority",
        value: metricEvidence('authority')==='not-measured'?null:business.authorityScore,
        evidenceState: metricEvidence("authority"),
      },
    ],
    findings: canonical ? canonical.findings : data.findings.slice(0, 12),
    commands: canonical ? canonical.commands : data.tasks.slice(0, 12),
    competitors: canonical ? canonical.competitors : competitorRows(scan),
    evidence: canonical ? canonical.evidence : [
      {
        label: "Scan source",
        value: scan?.source || "No provider-backed scan",
        evidenceState: fallback,
        capturedAt: scan?.createdAt || business.updatedAt,
      },
      ...(maps
        ? [
            { label: "Google Maps address", value: maps.address || "Not exposed", evidenceState: maps.address ? ("observed" as const) : ("not-measured" as const), capturedAt: maps.observedAt },
            { label: "Google Maps phone", value: maps.phone || "Not exposed", evidenceState: maps.phone ? ("observed" as const) : ("not-measured" as const), capturedAt: maps.observedAt },
            { label: "Google Maps working hours", value: maps.hours || "Not exposed", evidenceState: maps.hours ? ("observed" as const) : ("not-measured" as const), capturedAt: maps.observedAt },
            { label: "Website on Google Maps", value: maps.mapsWebsite || "Not exposed", evidenceState: maps.mapsWebsite ? ("observed" as const) : ("not-measured" as const), capturedAt: maps.observedAt },
            { label: "Maps rating", value: maps.rating !== null ? `${maps.rating}${maps.reviewCount !== null ? ` · ${maps.reviewCount} reviews` : ""}` : "Not exposed", evidenceState: maps.rating !== null ? ("observed" as const) : ("not-measured" as const), capturedAt: maps.observedAt },
          ]
        : []),
      {
        label: "Inspection coverage",
        value: `${bundle.coverage.percent}% · ${bundle.coverage.confidence} confidence${bundle.coverage.provisional ? " · provisional" : ""}`,
        evidenceState: bundle.coverage.percent ? "calculated" : "not-measured",
        capturedAt: bundle.generatedAt,
      },
      {
        label: "Public pages inspected",
        value: `${bundle.pages.length}/${bundle.preflight.maxPageCount} · ${bundle.preflight.cms}`,
        evidenceState: bundle.pages.length ? "observed" : "not-measured",
        capturedAt: bundle.generatedAt,
      },
      {
        label: "Public business contacts",
        value: bundle.contacts.length
          ? `${bundle.contacts.length} source-linked contact${bundle.contacts.length === 1 ? "" : "s"}`
          : "None observed; none guessed",
        evidenceState: bundle.pages.length ? "observed" : "not-measured",
        capturedAt: bundle.generatedAt,
      },
      ...(bundle.providerEvidence?.datasets || []).map((dataset) => ({
        label: `${dataset.providerLabel} · ${dataset.label}`,
        value:
          dataset.status === "measured"
            ? Object.entries(dataset.metrics)
                .slice(0, 5)
                .map(([key, value]) => `${key}: ${String(value)}`)
                .join(" · ") || `${dataset.itemCount} returned rows`
            : dataset.note,
        evidenceState: dataset.evidenceState,
        capturedAt: dataset.capturedAt,
      })),
      ...metrics.slice(0, 16).map(metricPresentation),
    ],
    metadata: {
      scanId: scan?.id || "",
      revision: scan?.revision || 0,
      evidenceHash: canonical?.evidenceHash || scan?.evidenceHash || "",
      capturedAt: scan?.createdAt || business.updatedAt,
      coveragePercent: bundle.coverage.percent,
      availableDimensions:bundle.coverage.availableDimensions,missingDimensions:bundle.coverage.missingDimensions,
      confidence: bundle.coverage.confidence,
      provisional: bundle.coverage.provisional,
      baselineScanId: bundle.validation.baselineScanId,
    },
    preflight: bundle.preflight,
    pages: bundle.pages,
    contacts: [...bundle.contacts, ...(bundle.registry.contacts || [])].filter(
      (contact, index, all) =>
        all.findIndex(
          (candidate) =>
            candidate.kind === contact.kind &&
            candidate.value.toLowerCase() === contact.value.toLowerCase(),
        ) === index,
    ),
    registry: bundle.registry,
    companyResearch: bundle.companyResearch || null,
    validation: bundle.validation,
    searchEvidence: bundle.searchEvidence || null,
    providerEvidence: bundle.providerEvidence || null,
    missingEvidence: canonical ? canonical.missingEvidence : bundle.coverage.missingDimensions,
    implementationPacks: canonical ? canonicalImplementationPacks(canonical.commands) : implementationPacks(data.findings, data.tasks),
    delivery: {
      strategyStatus: strategy?.status || "not-started",
      websiteStatus: website?.status || "not-started",
      contentCount: data.content?.length || 0,
      authorityCount: data.authority?.length || 0,
    },
  };
}
