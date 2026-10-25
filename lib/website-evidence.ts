import type { ScanEvidenceBundle, WebsitePageEvidence } from "./types";
import type { CanonicalEvidenceInput } from "./canonical-evidence";

const WEBSITE_PROVIDER = "growth-os-website-observer";

function scopeFor(page: WebsitePageEvidence) {
  return { url: page.finalUrl, role: page.role };
}

function pageClaim(
  page: WebsitePageEvidence,
  field: string,
  value: unknown,
  note = "",
): CanonicalEvidenceInput {
  return {
    field,
    value,
    provenance: "direct-observation",
    qualityState: "supported",
    provider: WEBSITE_PROVIDER,
    sourceUrl: page.finalUrl,
    observedAt: page.observedAt,
    scope: scopeFor(page),
    note,
  };
}

function checkClaim(input: {
  page: WebsitePageEvidence;
  rule: string;
  status: "pass" | "fail" | "unknown";
  observed: unknown;
  expected: string;
  note?: string;
}): CanonicalEvidenceInput {
  return {
    field: `website.check.${input.rule}`,
    value: {
      status: input.status,
      observed: input.observed,
      expected: input.expected,
    },
    provenance: "calculated",
    qualityState: input.status === "unknown" ? "unknown" : "supported",
    provider: "growth-os-rule-engine",
    sourceUrl: input.page.finalUrl,
    observedAt: input.page.observedAt,
    scope: scopeFor(input.page),
    note: input.note || "Deterministic rule over directly observed website evidence.",
  };
}

export function websiteEvidenceClaims(bundle: ScanEvidenceBundle): CanonicalEvidenceInput[] {
  if (!bundle.requestedUrl && !bundle.finalUrl && bundle.pages.length === 0) return [];
  const claims: CanonicalEvidenceInput[] = [];
  const generatedAt = bundle.generatedAt || new Date().toISOString();
  const coverage = bundle.preflight.maxPageCount
    ? Math.min(1, bundle.preflight.checkedPageCount / bundle.preflight.maxPageCount)
    : 0;

  claims.push(
    {
      field: "website.requestedUrl",
      value: bundle.requestedUrl,
      provenance: "direct-observation",
      provider: WEBSITE_PROVIDER,
      sourceUrl: bundle.requestedUrl,
      observedAt: generatedAt,
      scope: {},
      confidenceComponents: { coverage: Math.max(coverage, 0.2) },
    },
    {
      field: "website.finalUrl",
      value: bundle.finalUrl,
      provenance: "direct-observation",
      provider: WEBSITE_PROVIDER,
      sourceUrl: bundle.finalUrl,
      observedAt: generatedAt,
      scope: {},
      confidenceComponents: { coverage: Math.max(coverage, 0.2) },
    },
    {
      field: "website.redirectChain",
      value: bundle.redirectChain,
      provenance: "direct-observation",
      provider: WEBSITE_PROVIDER,
      sourceUrl: bundle.finalUrl,
      observedAt: generatedAt,
      scope: {},
    },
    {
      field: "website.robots.status",
      value: bundle.preflight.robotsStatus,
      provenance: "direct-observation",
      provider: WEBSITE_PROVIDER,
      sourceUrl: bundle.finalUrl ? new URL("/robots.txt", bundle.finalUrl).toString() : "",
      observedAt: generatedAt,
      scope: {},
    },
    {
      field: "website.sitemap.status",
      value: bundle.preflight.sitemapStatus,
      provenance: "direct-observation",
      provider: WEBSITE_PROVIDER,
      sourceUrl: bundle.finalUrl ? new URL("/sitemap.xml", bundle.finalUrl).toString() : "",
      observedAt: generatedAt,
      scope: {},
    },
    {
      field: "website.cms",
      value: bundle.preflight.cms,
      provenance: "direct-observation",
      provider: WEBSITE_PROVIDER,
      sourceUrl: bundle.finalUrl,
      observedAt: generatedAt,
      scope: {},
    },
    {
      field: "website.renderedDomRequired",
      value: bundle.preflight.renderedDomRequired,
      provenance: "calculated",
      provider: "growth-os-rule-engine",
      sourceUrl: bundle.finalUrl,
      observedAt: generatedAt,
      scope: {},
      note: "Derived from low visible-text coverage plus client-side application markers.",
    },
    {
      field: "website.crawlCoverage",
      value: {
        checkedPages: bundle.preflight.checkedPageCount,
        maximumPages: bundle.preflight.maxPageCount,
      },
      provenance: "calculated",
      provider: "growth-os-rule-engine",
      sourceUrl: bundle.finalUrl,
      observedAt: generatedAt,
      scope: {},
      note: "This is bounded crawl coverage; it is not a claim that the entire site was crawled.",
    },
  );

  for (const page of bundle.pages) {
    claims.push(
      pageClaim(page, "website.page.httpStatus", page.httpStatus),
      pageClaim(page, "website.page.title", page.title),
      pageClaim(page, "website.page.titleLength", page.title.length),
      pageClaim(page, "website.page.metaDescription", page.metaDescription),
      pageClaim(page, "website.page.metaDescriptionLength", page.metaDescription.length),
      pageClaim(page, "website.page.h1", page.h1),
      pageClaim(page, "website.page.h1Count", page.h1Count),
      pageClaim(page, "website.page.h2Count", page.h2Count),
      pageClaim(page, "website.page.canonical", page.canonical),
      pageClaim(page, "website.page.metaRobots", page.metaRobots),
      pageClaim(page, "website.page.indexability", page.indexability),
      pageClaim(page, "website.page.mobileViewport", page.mobileViewport),
      pageClaim(page, "website.page.htmlLang", page.htmlLang),
      pageClaim(page, "website.page.wordCount", page.wordCount),
      pageClaim(page, "website.page.schemaTypes", page.schemaTypes),
      pageClaim(page, "website.entity.siteName", page.siteName),
      pageClaim(page, "website.page.internalLinkCount", page.internalLinkCount),
      pageClaim(page, "website.page.externalLinkCount", page.externalLinkCount),
      pageClaim(page, "website.page.imageCount", page.imageCount),
      pageClaim(page, "website.page.missingAltImageCount", page.missingAltImageCount),
      pageClaim(page, "website.page.formCount", page.formCount),
      pageClaim(page, "website.page.telLinkCount", page.telLinkCount),
      pageClaim(page, "website.page.mailtoLinkCount", page.mailtoLinkCount),
      pageClaim(page, "website.page.bookingLinkCount", page.bookingLinkCount),
      pageClaim(page, "website.page.orderingLinkCount", page.orderingLinkCount),
    );

    for (const [index, address] of page.visibleAddresses.entries()) {
      claims.push(pageClaim(page, "website.entity.address", address, `Explicit visible <address> block ${index + 1}.`));
    }
    for (const [index, hours] of page.visibleOpeningHours.entries()) {
      claims.push(pageClaim(page, "website.entity.openingHours", hours, `Explicit visible opening-hours block ${index + 1}.`));
    }
    for (const [index, profile] of page.socialProfileLinks.entries()) {
      claims.push(pageClaim(page, "website.entity.socialProfile", profile, `Observed social-profile link ${index + 1} on the page.`));
    }
    for (const [index, entity] of page.structuredEntities.entries()) {
      claims.push({
        field: "website.schema.entity",
        value: entity,
        provenance: "direct-observation",
        qualityState: "supported",
        provider: WEBSITE_PROVIDER,
        sourceUrl: page.finalUrl,
        observedAt: page.observedAt,
        scope: { ...scopeFor(page), sourcePath: entity.sourcePath, entityIndex: index },
        note: "Parsed directly from valid JSON-LD. No missing structured-data property is inferred.",
      });
    }

    const is2xx = page.httpStatus >= 200 && page.httpStatus < 300;
    claims.push(
      checkClaim({ page, rule: "http-success", status: is2xx ? "pass" : "fail", observed: page.httpStatus, expected: "HTTP 2xx response" }),
      checkClaim({ page, rule: "title-present", status: page.title ? "pass" : "fail", observed: page.title || null, expected: "Non-empty HTML title" }),
      checkClaim({ page, rule: "meta-description-present", status: page.metaDescription ? "pass" : "fail", observed: page.metaDescription || null, expected: "Non-empty meta description" }),
      checkClaim({ page, rule: "single-h1", status: page.h1Count === 1 ? "pass" : "fail", observed: page.h1Count, expected: "Exactly one H1 in the fetched HTML" }),
      checkClaim({ page, rule: "canonical-present", status: page.canonical ? "pass" : "fail", observed: page.canonical || null, expected: "Canonical link element present" }),
      checkClaim({ page, rule: "indexable", status: page.indexability === "unknown" ? "unknown" : page.indexability === "indexable" ? "pass" : "fail", observed: page.indexability, expected: "No observed noindex directive" }),
      checkClaim({ page, rule: "mobile-viewport", status: page.mobileViewport ? "pass" : "fail", observed: page.mobileViewport, expected: "Viewport meta tag present" }),
      checkClaim({ page, rule: "html-language", status: page.htmlLang ? "pass" : "fail", observed: page.htmlLang || null, expected: "HTML lang attribute present" }),
      checkClaim({ page, rule: "image-alt-coverage", status: page.imageCount === 0 || page.missingAltImageCount === 0 ? "pass" : "fail", observed: { images: page.imageCount, missingAlt: page.missingAltImageCount }, expected: "Every observed img tag has an alt attribute" }),
    );
  }

  claims.push({
    field: "website.internalLinkCheckCoverage",
    value: { checked: bundle.linkChecks.checkedCount, maximum: bundle.linkChecks.maximumCount },
    provenance: "calculated",
    qualityState: "supported",
    provider: "growth-os-rule-engine",
    sourceUrl: bundle.finalUrl,
    observedAt: generatedAt,
    scope: {},
    note: "Bounded internal-link verification coverage; this is not a full-site broken-link claim.",
  });
  for (const link of bundle.linkChecks.results) {
    const ok = link.httpStatus >= 200 && link.httpStatus < 400;
    claims.push(
      {
        field: "website.internalLink.httpStatus",
        value: link.httpStatus,
        provenance: "direct-observation",
        qualityState: "supported",
        provider: WEBSITE_PROVIDER,
        sourceUrl: link.finalUrl,
        observedAt: link.observedAt,
        scope: { requestedUrl: link.requestedUrl, finalUrl: link.finalUrl },
        note: link.redirectChain.length ? `Observed redirect chain: ${link.redirectChain.join(" -> ")}` : "Direct same-origin internal URL check.",
      },
      {
        field: "website.check.internal-link-http",
        value: { status: ok ? "pass" : "fail", observed: link.httpStatus, expected: "HTTP status below 400" },
        provenance: "calculated",
        qualityState: "supported",
        provider: "growth-os-rule-engine",
        sourceUrl: link.finalUrl,
        observedAt: link.observedAt,
        scope: { requestedUrl: link.requestedUrl, finalUrl: link.finalUrl },
        note: "Deterministic check over an actually fetched internal URL.",
      },
    );
  }

  for (const contact of bundle.contacts) {
    claims.push({
      field: contact.kind === "phone" ? "website.contact.phone" : "website.contact.email",
      value: contact.value,
      provenance: "direct-observation",
      qualityState: contact.scope === "general-business" ? "supported" : "suggested",
      provider: WEBSITE_PROVIDER,
      sourceUrl: contact.sourceUrl,
      observedAt: contact.observedAt,
      scope: { ownershipScope: contact.scope, label: contact.label },
      note: contact.label,
    });
  }

  return claims.filter((claim) => claim.value !== undefined);
}
