import { classifyBusinessLink } from './business-link-classification';
import type { ScanEvidenceBundle } from "./types";
import type { CanonicalEvidenceInput } from "./canonical-evidence";

export function acquisitionEvidenceClaims(bundle: ScanEvidenceBundle): CanonicalEvidenceInput[] {
  const claims: CanonicalEvidenceInput[] = [];
  const maps = bundle.mapsProfile;
  if (maps) {
    const common = {
      provenance: "direct-observation" as const,
      provider: "google-maps",
      sourceUrl: maps.sourceUrl,
      observedAt: maps.observedAt,
      scope: {},
    };
    const add = (field: string, value: unknown) => {
      if (value === "" || value === null || value === undefined) return;
      claims.push({ field, value, ...common });
    };
    add("identity.name", maps.name);
    add("identity.category", maps.category);
    add("identity.address", maps.address);
    add("identity.phone", maps.phone);
    add("local.openingHours", maps.hours);
    add("local.mapsUrl", maps.sourceUrl);
    add("local.rating", maps.rating);
    add("local.reviewCount", maps.reviewCount);
    const websiteLink = classifyBusinessLink(maps.mapsWebsite);
    if (websiteLink?.kind === "website-candidate") {
      add("identity.domain", maps.mapsWebsite);
      claims.push({ ...common, field: "identity.domainStatus", value: "observed-unverified", note: "Maps listed a website URL; business confirmation does not prove website ownership." });
    } else if (websiteLink) {
      add(`integration.${websiteLink.kind}.url`, websiteLink.url);
      claims.push({ ...common, field: "identity.domainStatus", value: "unknown", note: "Maps listed a third-party function, not an owned website." });
    } else if (maps.suggestedWebsite) {
      claims.push({ ...common, field: "identity.domainStatus", value: "suggested", qualityState: "suggested", note: "Maps did not declare a website; the bounded Google organic lookup produced a likely domain suggestion." });
    } else {
      claims.push({ ...common, field: "identity.domainStatus", value: "unknown", note: "No owned website was established by this observation." });
    }
    if (!maps.mapsWebsite && maps.suggestedWebsite) {
      claims.push({
        field: "identity.domainSuggestion",
        value: maps.suggestedWebsite,
        provenance: "direct-observation",
        qualityState: "suggested",
        provider: "google-search-website-suggestion",
        sourceUrl: "https://www.google.com/search",
        observedAt: maps.observedAt,
        scope: { maximumOrganicResults: 3 },
        note: "Likely company website from the first three eligible organic Google results; ownership is not treated as verified.",
      });
    }
  }

  const registry = bundle.registry;
  if (registry?.status === "observed" || registry?.status === "operator-confirmed") {
    const common = {
      provenance: "direct-observation" as const,
      provider: "rekvizitai.lt",
      sourceUrl: registry.sourceUrl,
      observedAt: registry.retrievedAt,
      scope: {},
      confidenceComponents: { entityMatch: 1 },
    };
    const add = (field: string, value: unknown) => {
      if (value === "" || value === null || value === undefined) return;
      claims.push({ field, value, ...common });
    };
    add("identity.legalName", registry.legalName);
    add("identity.companyCode", registry.companyCode);
    add("identity.managerName", registry.managerName);
    add("identity.managerTitle", registry.managerTitle);
    for (const contact of registry.contacts || []) {
      claims.push({
        field: contact.kind === "phone" ? "registry.contact.phone" : "registry.contact.email",
        value: contact.value,
        ...common,
        scope: { ownershipScope: contact.scope, label: contact.label },
        note: contact.label,
      });
    }
  }
  return claims;
}


export function publicDiscoveryEvidenceClaims(
  discoveryInput: unknown,
  fallbackObservedAt: string,
): CanonicalEvidenceInput[] {
  const discovery = discoveryInput && typeof discoveryInput === "object" && !Array.isArray(discoveryInput)
    ? discoveryInput as Record<string, unknown>
    : {};
  if (String(discovery.status || "") !== "complete") return [];
  const claims: CanonicalEvidenceInput[] = [];
  const observedAt = typeof discovery.completedAt === "string" && discovery.completedAt
    ? discovery.completedAt
    : Number.isFinite(Number(discovery.completedAt))
      ? new Date(Number(discovery.completedAt)).toISOString()
      : fallbackObservedAt;
  const boundary = String(discovery.boundary || "Public discovery candidates are observations/research candidates only; no ranking, backlink, authority, traffic or volume claim is created.");
  const rows = (value: unknown) => Array.isArray(value) ? value.filter((row) => row && typeof row === "object") as Record<string, unknown>[] : [];
  for (const row of rows(discovery.competitorCandidates).slice(0, 10)) {
    const url = String(row.url || "").trim();
    const domain = String(row.domain || "").trim();
    if (!url || !domain) continue;
    claims.push({
      field: "search.competitorCandidate",
      value: domain,
      provenance: "direct-observation",
      qualityState: "suggested",
      provider: "google-organic-public-discovery",
      sourceUrl: url,
      observedAt,
      scope: {
        status: String(row.status || "observed-market-candidate"),
        appearances: Number(row.appearances || 0) || null,
        bestObservedRank: Number(row.bestObservedRank || 0) || null,
        queries: Array.isArray(row.queries) ? row.queries.slice(0, 6) : [],
      },
      note: `Observed public organic market candidate. ${boundary}`,
    });
    const signals = row.publicPageSignals && typeof row.publicPageSignals === "object" && !Array.isArray(row.publicPageSignals)
      ? row.publicPageSignals as Record<string, unknown>
      : null;
    if (signals) {
      const pages = Array.isArray(signals.pages) ? signals.pages.slice(0, 5) as Record<string, unknown>[] : [];
      const pageSummary = pages.map((page) => [String(page.role || "page"), String(page.title || page.h1 || "").trim()].filter(Boolean).join(":" )).filter(Boolean).join("; ");
      const signalText = [
        `domain=${domain}`,
        signals.title ? `title=${String(signals.title)}` : "",
        signals.h1 ? `h1=${String(signals.h1)}` : "",
        Number.isFinite(Number(signals.wordCount)) ? `words=${Number(signals.wordCount)}` : "",
        `localBusinessSchema=${signals.hasLocalBusinessSchema === true ? "observed" : "not-observed"}`,
        signals.cms ? `cms=${String(signals.cms)}` : "",
        pageSummary ? `pages=${pageSummary}` : "",
      ].filter(Boolean).join(" | ");
      claims.push({
        field: "search.competitorPageSignals",
        value: signalText,
        provenance: "direct-observation",
        provider: "public-website-competitor-read",
        sourceUrl: url,
        observedAt,
        scope: { domain },
        note: "Bounded public page signals from an observed market candidate. This is not a complete competitor crawl or a ranking metric.",
      });
    }
  }
  for (const row of rows(discovery.observedMarketLanguage).slice(0, 24)) {
    const phrase = String(row.phrase || "").trim();
    const url = String(row.url || "").trim();
    if (!phrase || !url) continue;
    claims.push({
      field: "search.observedMarketLanguage",
      value: phrase,
      provenance: "direct-observation",
      provider: "google-organic-public-discovery",
      sourceUrl: url,
      observedAt,
      scope: { query: String(row.query || ""), observedRank: Number(row.rank || 0) || null },
      note: "Observed wording from a bounded Google organic result title. It is not measured keyword demand.",
    });
  }
  for (const row of rows(discovery.authorityCandidates).slice(0, 30)) {
    const url = String(row.url || "").trim();
    const domain = String(row.domain || "").trim();
    if (!url || !domain) continue;
    claims.push({
      field: "authority.publicResearchCandidate",
      value: [domain, String(row.title || "").trim(), String(row.label || row.type || "").trim()].filter(Boolean).join(" | "),
      provenance: "direct-observation",
      qualityState: "suggested",
      provider: "google-organic-public-discovery",
      sourceUrl: url,
      observedAt,
      scope: {
        type: String(row.type || "research-candidate"),
        label: String(row.label || ""),
        query: String(row.query || ""),
        observedRank: Number(row.rank || 0) || null,
      },
      note: `Observed public publisher/resource research candidate. This is not a backlink or placement. ${boundary}`,
    });
  }
  return claims;
}
