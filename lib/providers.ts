import { d1ObservationArchive } from "./market-observations";
import {researchWebsite} from "./business-link-classification";
import { fetchPublicWebsite } from "./public-web-fetch";
import type {
  Business,
  DiscoveredBusinessContact,
  EvidenceState,
  IntegrationState,
  LithuanianRegistryEvidence,
  MapDiscovery,
  MapsProfileEvidence,
  ProviderEvidenceBundle,
  ProviderConnectionCheck,
  ProviderConnectionStatus,
  ScanEvidenceBundle,
  WebsitePageEvidence,
} from "./types";
import { runtimeValue } from "./runtime";
import { resolveWorkspaceIntegrationValues } from "./integration-settings";
import {
  resolveResearchProviderCredentials,
  researchProviderConfigured,
} from "./research-provider-credentials";
import { runProviderSerpSnapshot } from "./provider-orchestration";
import {
  collectCruxFieldPerformance,
  collectLighthousePerformance,
  type CruxRecordEvidence,
  type LighthousePerformanceEvidence,
} from "./performance-evidence";

type Research = {
  hasEvidence: boolean;
  evidenceState: EvidenceState;
  source: string;
  summary: string;
  scores: {
    visibility: number;
    website: number;
    local: number;
    authority: number;
  };
  scoreStates: {
    visibility: EvidenceState;
    website: EvidenceState;
    local: EvidenceState;
    authority: EvidenceState;
  };
  competitors: string[];
  cost: number;
  performanceEvidence: LighthousePerformanceEvidence | null;
  fieldPerformanceEvidence: { url: CruxRecordEvidence; origin: CruxRecordEvidence } | null;
  websiteEvidence: ScanEvidenceBundle;
  coverage: ScanEvidenceBundle["coverage"];
  providerEvidence: ProviderEvidenceBundle;
};

export type BuiltInWebsiteAudit = {
  score: number;
  observed: string[];
  missing: string[];
  evidence: Omit<ScanEvidenceBundle, "registry" | "coverage" | "validation">;
};

const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value)));

function normalizedUrl(raw: string) {
  const value = raw.trim();
  if (!value) return "";
  const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Only public HTTP or HTTPS websites can be scanned.");
  }
  if (url.username || url.password) {
    throw new Error("Website URLs containing credentials cannot be scanned.");
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  const privateIpv4 = ipv4
    ? (() => {
        const parts = ipv4.slice(1).map(Number);
        if (parts.some((part) => part > 255)) return true;
        return (
          parts[0] === 0 ||
          parts[0] === 10 ||
          parts[0] === 127 ||
          (parts[0] === 169 && parts[1] === 254) ||
          (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
          (parts[0] === 192 && parts[1] === 168)
        );
      })()
    : false;
  if (
    !host ||
    host.includes(":") || Boolean(ipv4) ||
    (url.port !== "" && !["80", "443"].includes(url.port)) ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    privateIpv4 ||
    host === "::1" ||
    /^f[cd][0-9a-f:]*$/i.test(host) ||
    /^fe[89ab][0-9a-f:]*$/i.test(host)
  ) {
    throw new Error("Only public internet websites can be scanned.");
  }
  url.hash = "";
  return url.toString();
}

type PublicWebsiteFetchTrace = {
  response: Response;
  requestedUrl: string;
  finalUrl: string;
  redirectChain: string[];
};

async function publicWebsiteFetchTrace(
  rawUrl: string,
): Promise<PublicWebsiteFetchTrace> {
  const requestedUrl = normalizedUrl(rawUrl);
  let current = requestedUrl;
  const redirectChain: string[] = [];
  for (let redirect = 0; redirect < 5; redirect += 1) {
    const response = await fetchPublicWebsite(current);
    if (response.status < 300 || response.status >= 400) {
      return {
        response,
        requestedUrl,
        finalUrl: response.url || current,
        redirectChain,
      };
    }
    const location = response.headers.get("location");
    if (!location) {
      return { response, requestedUrl, finalUrl: current, redirectChain };
    }
    current = normalizedUrl(new URL(location, current).toString());
    redirectChain.push(current);
  }
  throw new Error("The website redirected too many times.");
}

async function publicWebsiteFetch(rawUrl: string) {
  return (await publicWebsiteFetchTrace(rawUrl)).response;
}

const decodeHtml = (value: string) =>
  value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCharCode(Number(code)),
    );

const cleanText = (value: string) =>
  decodeHtml(value)
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const firstHtmlValue = (html: string, pattern: RegExp) =>
  cleanText(pattern.exec(html)?.[1] || "").slice(0, 500);

const firstAttribute = (html: string, pattern: RegExp) =>
  decodeHtml(pattern.exec(html)?.[1] || "").trim().slice(0, 1_000);

function detectCms(html: string) {
  const generator = firstAttribute(
    html,
    /<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)["']/i,
  );
  if (/wordpress/i.test(generator) || /\/wp-content\/|\/wp-includes\//i.test(html)) return "WordPress";
  if (/wix/i.test(generator) || /wixstatic\.com|wixsite\.com/i.test(html)) return "Wix";
  if (/squarespace/i.test(generator) || /static1\.squarespace\.com/i.test(html)) return "Squarespace";
  if (/shopify/i.test(generator) || /cdn\.shopify\.com/i.test(html)) return "Shopify";
  if (/webflow/i.test(generator) || /webflow\.io/i.test(html)) return "Webflow";
  if (/joomla/i.test(generator)) return "Joomla";
  if (/drupal/i.test(generator)) return "Drupal";
  return generator || "Not detected";
}

function schemaTypesFromHtml(html: string) {
  const values: string[] = [];
  for (const match of html.matchAll(/["']@type["']\s*:\s*(?:["']([^"']+)["']|\[([^\]]+)\])/gi)) {
    if (match[1]) values.push(match[1]);
    if (match[2]) {
      values.push(
        ...[...match[2].matchAll(/["']([^"']+)["']/g)].map((item) => item[1]),
      );
    }
  }
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].slice(0, 24);
}

const SOCIAL_PROFILE_HOSTS = [
  "facebook.com",
  "instagram.com",
  "linkedin.com",
  "tiktok.com",
  "youtube.com",
  "youtu.be",
  "x.com",
  "twitter.com",
  "pinterest.com",
];

function publicIdentityUrl(raw: unknown, baseUrl = "") {
  const value = String(raw || "").trim();
  if (!value) return "";
  try {
    const parsed = new URL(value, baseUrl || undefined);
    if (!["http:", "https:"].includes(parsed.protocol)) return "";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return "";
  }
}

function schemaAddressText(value: unknown) {
  if (typeof value === "string") return value.trim();
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const record = value as Record<string, unknown>;
  return [
    record.streetAddress,
    record.addressLocality,
    record.addressRegion,
    record.postalCode,
    typeof record.addressCountry === "object" && record.addressCountry
      ? (record.addressCountry as Record<string, unknown>).name
      : record.addressCountry,
  ]
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .join(", ");
}

function schemaOpeningHours(value: Record<string, unknown>) {
  const rows: string[] = [];
  const literal = value.openingHours;
  if (Array.isArray(literal)) rows.push(...literal.map((item) => String(item || "").trim()));
  else if (literal) rows.push(String(literal).trim());
  const specifications = Array.isArray(value.openingHoursSpecification)
    ? value.openingHoursSpecification
    : value.openingHoursSpecification
      ? [value.openingHoursSpecification]
      : [];
  for (const specification of specifications) {
    if (!specification || typeof specification !== "object" || Array.isArray(specification)) continue;
    const row = specification as Record<string, unknown>;
    const rawDays = Array.isArray(row.dayOfWeek) ? row.dayOfWeek : row.dayOfWeek ? [row.dayOfWeek] : [];
    const days = rawDays
      .map((item) => String(item || "").split("/").pop() || "")
      .map((item) => item.trim())
      .filter(Boolean)
      .join(",");
    const opens = String(row.opens || "").trim();
    const closes = String(row.closes || "").trim();
    if (days || opens || closes) rows.push(`${days}${days ? " " : ""}${opens}${opens && closes ? "-" : ""}${closes}`.trim());
  }
  return [...new Set(rows.map((row) => row.replace(/\s+/g, " ").trim()).filter(Boolean))].slice(0, 24);
}

function structuredEntitiesFromHtml(html: string, baseUrl: string) {
  const entities: WebsitePageEvidence["structuredEntities"] = [];
  const visit = (value: unknown, path: string) => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, `${path}[${index}]`));
      return;
    }
    if (!value || typeof value !== "object") return;
    const record = value as Record<string, unknown>;
    if (Array.isArray(record["@graph"])) visit(record["@graph"], `${path}.@graph`);
    const rawTypes = Array.isArray(record["@type"]) ? record["@type"] : record["@type"] ? [record["@type"]] : [];
    const types = rawTypes.map((item) => String(item || "").trim()).filter(Boolean);
    const hasIdentityFact = Boolean(
      types.length || record.name || record.telephone || record.address || record.url ||
      record.sameAs || record.openingHours || record.openingHoursSpecification || record.geo,
    );
    if (!hasIdentityFact) return;
    const sameAs = (Array.isArray(record.sameAs) ? record.sameAs : record.sameAs ? [record.sameAs] : [])
      .map((item) => publicIdentityUrl(item, baseUrl))
      .filter(Boolean);
    const geo = record.geo && typeof record.geo === "object" && !Array.isArray(record.geo)
      ? record.geo as Record<string, unknown>
      : record;
    const latitude = Number(geo.latitude);
    const longitude = Number(geo.longitude);
    entities.push({
      types: [...new Set(types)].slice(0, 16),
      name: String(record.name || "").trim(),
      telephone: String(record.telephone || record.phone || "").trim(),
      address: schemaAddressText(record.address),
      url: publicIdentityUrl(record.url || record["@id"], baseUrl),
      sameAs: [...new Set(sameAs)].slice(0, 24),
      openingHours: schemaOpeningHours(record),
      latitude: Number.isFinite(latitude) ? latitude : null,
      longitude: Number.isFinite(longitude) ? longitude : null,
      description: String(record.description || "").replace(/\s+/g, " ").trim().slice(0, 2_000),
      sourcePath: path,
    });
  };
  let scriptIndex = 0;
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    const raw = match[1].trim().replace(/^<!--|-->$/g, "").trim();
    if (!raw) continue;
    try {
      visit(JSON.parse(raw), `$script[${scriptIndex}]`);
    } catch {
      // Invalid JSON-LD remains absent rather than being guessed from broken markup.
    }
    scriptIndex += 1;
  }
  const seen = new Set<string>();
  return entities.filter((entity) => {
    const key = JSON.stringify([entity.types, entity.name, entity.telephone, entity.address, entity.url, entity.sourcePath]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 30);
}

function visibleAddressBlocks(html: string) {
  const values: string[] = [];
  for (const match of html.matchAll(/<address\b[^>]*>([\s\S]*?)<\/address>/gi)) {
    const value = cleanText(match[1]);
    if (value) values.push(value);
  }
  return [...new Set(values)].slice(0, 12);
}

function visibleHoursBlocks(html: string) {
  const values: string[] = [];
  const patterns = [
    /<(?:div|section|p|span|li|time)\b[^>]*(?:id|class)=["'][^"']*(?:opening[-_ ]?hours|business[-_ ]?hours|working[-_ ]?hours|darbo[-_ ]?laik)[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|section|p|span|li|time)>/gi,
    /<time\b[^>]*itemprop=["']openingHours["'][^>]*>([\s\S]*?)<\/time>/gi,
  ];
  for (const pattern of patterns) {
    for (const match of html.matchAll(pattern)) {
      const value = cleanText(match[1]).replace(/\s+/g, " ").trim();
      if (value && value.length <= 1_000) values.push(value);
    }
  }
  return [...new Set(values)].slice(0, 12);
}

function socialProfileLinksFromHtml(html: string, baseUrl: string) {
  const values: string[] = [];
  for (const match of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>/gi)) {
    const url = publicIdentityUrl(decodeHtml(match[1]), baseUrl);
    if (!url) continue;
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    if (SOCIAL_PROFILE_HOSTS.some((candidate) => host === candidate || host.endsWith(`.${candidate}`))) values.push(url);
  }
  return [...new Set(values)].slice(0, 24);
}

function siteNameFromHtml(html: string) {
  return firstAttribute(html, /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i) ||
    firstAttribute(html, /<meta[^>]+name=["']application-name["'][^>]+content=["']([^"']+)["']/i);
}

function pageRole(url: string): WebsitePageEvidence["role"] {
  const value = new URL(url).pathname.toLowerCase();
  if (value === "/" || !value) return "home";
  if (/kontakt|contact|susisiek|rekvizit/.test(value)) return "contact";
  if (/apie|about|company|komanda|team/.test(value)) return "about";
  if (/paslaug|service|produkt|menu|meniu|offer/.test(value)) return "service";
  if (/location|vietov|filial|adres/.test(value)) return "location";
  return "other";
}

function candidatePriority(url: string) {
  return ({ contact: 0, about: 1, service: 2, location: 3, other: 4, home: 5 } as const)[pageRole(url)];
}

function sameOriginPageCandidates(html: string, baseUrl: string) {
  const origin = new URL(baseUrl).origin;
  const candidates: string[] = [];
  for (const match of html.matchAll(/<a\b[^>]*href=["']([^"']+)["']/gi)) {
    const href = decodeHtml(match[1]).trim();
    if (!href || /^(?:mailto:|tel:|javascript:|data:|#)/i.test(href)) continue;
    try {
      const url = new URL(href, baseUrl);
      url.hash = "";
      if (url.origin !== origin || !/^https?:$/.test(url.protocol)) continue;
      if (/\.(?:jpg|jpeg|png|gif|webp|svg|pdf|zip|docx?|xlsx?|mp4|mp3)$/i.test(url.pathname)) continue;
      candidates.push(url.toString());
    } catch {
      // Ignore malformed public links rather than manufacturing a destination.
    }
  }
  return [...new Set(candidates)].sort(
    (a, b) => candidatePriority(a) - candidatePriority(b),
  );
}

function sitemapCandidates(xml: string, origin: string) {
  const urls: string[] = [];
  for (const match of xml.matchAll(/<loc\b[^>]*>([\s\S]*?)<\/loc>/gi)) {
    try {
      const url = new URL(decodeHtml(match[1]).trim());
      url.hash = "";
      if (url.origin === origin && /^https?:$/.test(url.protocol)) urls.push(url.toString());
    } catch {
      // Ignore malformed sitemap entries.
    }
  }
  return [...new Set(urls)].sort(
    (a, b) => candidatePriority(a) - candidatePriority(b),
  );
}

function robotsAllows(robotsText: string, targetUrl: string) {
  if (!robotsText.trim()) return true;
  const path = `${new URL(targetUrl).pathname}${new URL(targetUrl).search}`;
  let applies = false;
  const disallows: string[] = [];
  for (const rawLine of robotsText.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const match = line.match(/^([^:]+):\s*(.*)$/);
    if (!match) continue;
    const key = match[1].toLowerCase().trim();
    const value = match[2].trim();
    if (key === "user-agent") applies = value === "*";
    else if (applies && key === "disallow" && value) disallows.push(value);
  }
  return !disallows.some((rule) => rule === "/" || path.startsWith(rule));
}

const genericEmailLocalParts = new Set([
  "admin", "booking", "bookings", "contact", "hello", "hi", "info",
  "office", "registracija", "reservation", "reservations", "sales",
  "support", "team", "uzsakymai",
]);

function normalizeObservedEmail(value: string) {
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    // Preserve the observed literal when a page contains malformed encoding.
  }
  const email = decoded
    .replace(/^mailto:/i, "")
    .split(/[?&#]/)[0]
    .trim()
    .toLowerCase();
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email)) return "";
  if (/\.(?:png|jpg|jpeg|gif|webp|svg)$/i.test(email)) return "";
  return email.slice(0, 254);
}

function contactsFromHtml(
  html: string,
  sourceUrl: string,
  observedAt: string,
): DiscoveredBusinessContact[] {
  const contacts: DiscoveredBusinessContact[] = [];
  const emails = new Set<string>();
  for (const match of html.matchAll(/mailto:([^"'\s<>]+)/gi)) {
    const email = normalizeObservedEmail(match[1]);
    if (email) emails.add(email);
  }
  for (const match of cleanText(html).matchAll(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi)) {
    const email = normalizeObservedEmail(match[0]);
    if (email) emails.add(email);
  }
  for (const email of emails) {
    const localPart = email.split("@")[0];
    contacts.push({
      kind: "email",
      value: email,
      label: genericEmailLocalParts.has(localPart)
        ? "Public general business email"
        : "Public email — ownership not inferred",
      scope: genericEmailLocalParts.has(localPart) ? "general-business" : "unknown",
      sourceUrl,
      evidenceState: "observed",
      observedAt,
    });
  }
  const phones = new Set<string>();
  for (const match of html.matchAll(/href=["']tel:([^"']+)["']/gi)) {
    let raw = match[1];
    try {
      raw = decodeURIComponent(raw);
    } catch {
      // Preserve the observed literal when a page contains malformed encoding.
    }
    raw = raw.split(/[?&#]/)[0].trim();
    const digits = raw.replace(/\D/g, "");
    if (digits.length >= 7 && digits.length <= 15) phones.add(raw.replace(/\s+/g, " "));
  }
  for (const phone of phones) {
    contacts.push({
      kind: "phone",
      value: phone,
      label: "Public business click-to-call number",
      scope: "general-business",
      sourceUrl,
      evidenceState: "observed",
      observedAt,
    });
  }
  return contacts;
}

function dedupeContacts(contacts: DiscoveredBusinessContact[]) {
  const seen = new Set<string>();
  return contacts.filter((contact) => {
    const key = `${contact.kind}:${contact.value.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}


function pageStructureSignals(html: string, baseUrl: string) {
  const origin = new URL(baseUrl).origin;
  let internalLinkCount = 0;
  let externalLinkCount = 0;
  let bookingLinkCount = 0;
  let orderingLinkCount = 0;
  for (const match of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>/gi)) {
    const href = decodeHtml(match[1]).trim();
    if (!href) continue;
    if (/^(?:mailto:|tel:|javascript:|data:|#)/i.test(href)) continue;
    try {
      const url = new URL(href, baseUrl);
      if (url.origin === origin) internalLinkCount += 1;
      else if (/^https?:$/.test(url.protocol)) externalLinkCount += 1;
      const target = `${url.hostname}${url.pathname}${url.search}`.toLowerCase();
      if (/(?:book|booking|reserv|rezerv|registr|appointment|calendly)/i.test(target)) bookingLinkCount += 1;
      if (/(?:order|uzsak|užsak|checkout|cart|wolt|boltfood|foodora|delivery)/i.test(target)) orderingLinkCount += 1;
    } catch {
      // Ignore malformed links; do not fabricate destinations.
    }
  }
  const imageTags = [...html.matchAll(/<img\b[^>]*>/gi)].map((match) => match[0]);
  const missingAltImageCount = imageTags.filter((tag) => !/\balt\s*=\s*["'][^"']*["']/i.test(tag)).length;
  return {
    h1Count: (html.match(/<h1\b/gi) || []).length,
    h2Count: (html.match(/<h2\b/gi) || []).length,
    internalLinkCount,
    externalLinkCount,
    imageCount: imageTags.length,
    missingAltImageCount,
    formCount: (html.match(/<form\b/gi) || []).length,
    telLinkCount: (html.match(/href=["']tel:/gi) || []).length,
    mailtoLinkCount: (html.match(/href=["']mailto:/gi) || []).length,
    bookingLinkCount,
    orderingLinkCount,
  };
}

function pageEvidence(
  trace: PublicWebsiteFetchTrace,
  html: string,
  observedAt: string,
): WebsitePageEvidence {
  const robots = firstAttribute(
    html,
    /<meta[^>]+(?:name=["'](?:robots|googlebot)["'][^>]+content|content)=["']([^"']+)["']/i,
  );
  const structure = pageStructureSignals(html, trace.finalUrl);
  return {
    requestedUrl: trace.requestedUrl,
    finalUrl: trace.finalUrl,
    role: pageRole(trace.finalUrl),
    httpStatus: trace.response.status,
    title: firstHtmlValue(html, /<title\b[^>]*>([\s\S]*?)<\/title>/i),
    h1: firstHtmlValue(html, /<h1\b[^>]*>([\s\S]*?)<\/h1>/i),
    metaDescription: firstAttribute(
      html,
      /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i,
    ),
    canonical: firstAttribute(
      html,
      /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i,
    ),
    cms: detectCms(html),
    schemaTypes: schemaTypesFromHtml(html),
    siteName: siteNameFromHtml(html),
    visibleAddresses: visibleAddressBlocks(html),
    visibleOpeningHours: visibleHoursBlocks(html),
    socialProfileLinks: socialProfileLinksFromHtml(html, trace.finalUrl),
    structuredEntities: structuredEntitiesFromHtml(html, trace.finalUrl),
    indexability: /\bnoindex\b/i.test(robots)
      ? "noindex"
      : robots
        ? "indexable"
        : "unknown",
    wordCount: cleanText(html).split(/\s+/).filter(Boolean).length,
    mobileViewport: /<meta[^>]+name=["']viewport["']/i.test(html),
    htmlLang: firstAttribute(html, /<html[^>]+lang=["']([^"']+)["']/i),
    metaRobots: robots,
    ...structure,
    observedAt,
  };
}

export function mapsSearchUrl(category: string, city: string, country: string) {
  const query = [category.trim(), city.trim(), country.trim()]
    .filter(Boolean)
    .join(" ");
  return `https://www.google.com/maps/search/${encodeURIComponent(query)}`;
}

export function mapsEmbedUrl(category: string, city: string, country: string) {
  const query = [category.trim(), city.trim(), country.trim()]
    .filter(Boolean)
    .join(" ");
  return `https://www.google.com/maps?q=${encodeURIComponent(query)}&output=embed`;
}

export async function discoverMapBusinesses(input: {
  category: string;
  city: string;
  country: string;
  limit?: number;
}): Promise<MapDiscovery> {
  const category = input.category?.trim();
  const city = input.city?.trim();
  const country = input.country?.trim() || "Lithuania";
  // City is optional: a name/category + country search stays valid, while a
  // city sharpens local accuracy when the operator provides it.
  if (!category) {
    throw new Error("Business type is required.");
  }
  const query = `${category} in ${[city, country].filter(Boolean).join(", ")}`;
  const mapsUrl = mapsSearchUrl(category, city, country);
  const embedUrl = mapsEmbedUrl(category, city, country);
  return {
    query,
    mapsUrl,
    embedUrl,
    providerStatus: "setup-required",
    evidenceState: "not-measured",
    source: "Growth OS live browser handoff",
    message:
      "Growth OS opens the real Google Maps result area and its integrated browser engine captures only visible public listings. No Google Places key or synthetic candidate data is used.",
    candidates: [],
  };
}

export async function inspectWebsiteIdentity(rawUrl: string) {
  const website = normalizedUrl(rawUrl);
  const host = new URL(website).hostname.replace(/^www\./, "");
  const name = host.split(".")[0].replace(/[-_]+/g, " ");
  return {
    website,
    name: name
      .split(" ")
      .filter(Boolean)
      .map((part) => part[0]?.toUpperCase() + part.slice(1))
      .join(" "),
  };
}

// Bounded identity discovery: one public page, not a research crawl or a
// claim that this URL is the business's verified official website.
export async function observeWebsiteCandidate(rawUrl: string) {
  const identity = await inspectWebsiteIdentity(rawUrl);
  const trace = await publicWebsiteFetchTrace(identity.website);
  if (!trace.response.ok) throw new Error(`Website discovery failed: HTTP ${trace.response.status}.`);
  const contentType = trace.response.headers.get('content-type') || '';
  if (contentType && !/html|xhtml/i.test(contentType)) throw Error('Website discovery requires a public HTML page.');
  const html = (await trace.response.text()).slice(0, 500_000);
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  return { name: title ? cleanText(title) : identity.name, website: trace.finalUrl, sourceUrl: trace.finalUrl, observedAt: new Date().toISOString(), websiteState: 'observed-url', identityUncertainty: title ? 'Page title observed; business identity and official-site relationship require confirmation.' : 'Name inferred from URL; no page title observed. Confirm the exact identity.' };
}

export async function collectSurgicalWebsiteEvidence(
  rawUrl: string,
): Promise<BuiltInWebsiteAudit | null> {
  if (!rawUrl) return null;
  const target=researchWebsite(rawUrl);
  if(!target)throw Error("This link is an ordering, booking, social or directory service, not a client website target.");
  const website = normalizedUrl(target);
  const originalOrigin = new URL(website).origin;
  const observedAt = new Date().toISOString();
  let [robots, sitemap] = await Promise.all([
    publicWebsiteFetch(`${originalOrigin}/robots.txt`).catch(() => null),
    publicWebsiteFetch(`${originalOrigin}/sitemap.xml`).catch(() => null),
  ]);
  const robotsText = robots?.ok
    ? (await robots.text()).slice(0, 500_000)
    : "";
  if (!robotsAllows(robotsText, website)) {
    throw new Error(
      "The public robots.txt policy blocks this requested website path.",
    );
  }
  const homeTrace = await publicWebsiteFetchTrace(website);
  if (!homeTrace.response.ok) {
    throw new Error(`The website returned HTTP ${homeTrace.response.status}.`);
  }
  const contentType = homeTrace.response.headers.get("content-type") || "";
  if (contentType && !/html|xhtml/i.test(contentType)) {
    throw new Error("The requested website did not return a public HTML page.");
  }
  const html = (await homeTrace.response.text()).slice(0, 1_500_000);
  const finalUrl = homeTrace.finalUrl;
  const finalOrigin = new URL(finalUrl).origin;
  let finalRobotsText = robotsText;
  if (finalOrigin !== originalOrigin) {
    [robots, sitemap] = await Promise.all([
      publicWebsiteFetch(`${finalOrigin}/robots.txt`).catch(() => null),
      publicWebsiteFetch(`${finalOrigin}/sitemap.xml`).catch(() => null),
    ]);
    finalRobotsText = robots?.ok
      ? (await robots.text()).slice(0, 500_000)
      : "";
    if (!robotsAllows(finalRobotsText, finalUrl)) {
      throw new Error(
        "The redirect destination robots.txt policy blocks this website path.",
      );
    }
  }
  const sitemapText = sitemap?.ok
    ? (await sitemap.text()).slice(0, 1_000_000)
    : "";
  const candidateUrls = [
    ...sameOriginPageCandidates(html, finalUrl),
    ...sitemapCandidates(sitemapText, finalOrigin),
  ]
    .filter((candidate, index, all) => all.indexOf(candidate) === index)
    .filter((candidate) => candidate !== finalUrl)
    .filter((candidate) => robotsAllows(finalRobotsText, candidate))
    .sort((a, b) => candidatePriority(a) - candidatePriority(b))
    .slice(0, 4);

  const pageRecords: WebsitePageEvidence[] = [
    pageEvidence(homeTrace, html, observedAt),
  ];
  const linkCandidates = new Set<string>(sameOriginPageCandidates(html, finalUrl));
  const contacts: DiscoveredBusinessContact[] = contactsFromHtml(
    html,
    finalUrl,
    observedAt,
  );
  for (const candidate of candidateUrls) {
    try {
      const trace = await publicWebsiteFetchTrace(candidate);
      if (!trace.response.ok) continue;
      const type = trace.response.headers.get("content-type") || "";
      if (type && !/html|xhtml/i.test(type)) continue;
      const pageHtml = (await trace.response.text()).slice(0, 1_500_000);
      pageRecords.push(pageEvidence(trace, pageHtml, observedAt));
      contacts.push(...contactsFromHtml(pageHtml, trace.finalUrl, observedAt));
      for (const link of sameOriginPageCandidates(pageHtml, trace.finalUrl)) linkCandidates.add(link);
      if (pageRecords.length >= 5) break;
    } catch {
      // A failed secondary page does not invalidate the observed home page.
    }
  }

  const alreadyFetched = new Set(pageRecords.flatMap((page) => [page.requestedUrl, page.finalUrl]));
  const linkCheckUrls = [...linkCandidates]
    .filter((candidate) => !alreadyFetched.has(candidate))
    .filter((candidate) => robotsAllows(finalRobotsText, candidate))
    .slice(0, 12);
  const linkCheckResults = (await Promise.all(
    linkCheckUrls.map(async (candidate) => {
      try {
        const trace = await publicWebsiteFetchTrace(candidate);
        return {
          requestedUrl: trace.requestedUrl,
          finalUrl: trace.finalUrl,
          httpStatus: trace.response.status,
          redirectChain: trace.redirectChain,
          observedAt,
        };
      } catch {
        return null;
      }
    }),
  )).filter((item): item is NonNullable<typeof item> => Boolean(item));

  const home = pageRecords[0];
  const checks: Array<[string, boolean]> = [
    ["HTTPS delivery", new URL(finalUrl).protocol === "https:"],
    ["Page title", Boolean(home.title)],
    ["Meta description", home.metaDescription.length >= 40],
    ["Primary heading", Boolean(home.h1)],
    ["Canonical URL", Boolean(home.canonical)],
    ["Mobile viewport", home.mobileViewport],
    ["Document language", /<html[^>]+lang=["'][a-z]{2}/i.test(html)],
    [
      "Structured business data",
      pageRecords.some((page) =>
        page.schemaTypes.some((type) =>
          /LocalBusiness|Organization|Restaurant|Store|ProfessionalService/i.test(type),
        ),
      ),
    ],
  ];
  checks.push(
    ["robots.txt", Boolean(robots?.ok)],
    ["XML sitemap", Boolean(sitemap?.ok)],
  );
  const observed = checks.filter(([, available]) => available).map(([label]) => label);
  const missing = checks.filter(([, available]) => !available).map(([label]) => label);
  return {
    score: clamp((observed.length / checks.length) * 100),
    observed,
    missing,
    evidence: {
      schemaVersion: "2.0",
      generatedAt: observedAt,
      requestedUrl: website,
      finalUrl,
      redirectChain: homeTrace.redirectChain,
      pages: pageRecords,
      contacts: dedupeContacts(contacts),
      linkChecks: {
        checkedCount: linkCheckResults.length,
        maximumCount: 12,
        results: linkCheckResults,
      },
      preflight: {
        cms: home.cms,
        https: new URL(finalUrl).protocol === "https:",
        canonical: home.canonical,
        robotsStatus: robots?.ok
          ? "available"
          : robots?.status === 404
            ? "missing"
            : "unavailable",
        sitemapStatus: sitemap?.ok
          ? "available"
          : sitemap?.status === 404
            ? "missing"
            : "unavailable",
        renderedDomRequired:
          home.wordCount < 40 &&
          /<script\b|id=["'](?:root|app|__next)["']/i.test(html),
        checkedPageCount: pageRecords.length,
        maxPageCount: 5,
      },
    },
  };
}

function lithuanianMarket(business: Business) {
  return /^(?:lithuania|lietuva|lt)$/i.test(business.country.trim());
}

function cleanRekvizitaiCompanyName(value: string) {
  return String(value || "")
    .replace(/&(?:quot|apos|ldquo|rdquo|bdquo|laquo|raquo|#0*34|#0*39);/gi, " ")
    .replace(/["“”„‟«»‹›'’‘`‛❛❜❝❞]+/g, " ")
    .replace(/[,:;|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

function rekvizitaiSearchUrl(business: Business) {
  const query = [cleanRekvizitaiCompanyName(business.name), "rekvizitai", business.city]
    .filter(Boolean)
    .join(" ");
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

function registryContact(
  kind: "email" | "phone",
  value: unknown,
  sourceUrl: string,
  observedAt: string,
): DiscoveredBusinessContact | null {
  const raw = String(value || "").trim();
  if (!raw) return null;
  if (kind === "email" && !normalizeObservedEmail(raw)) return null;
  if (kind === "phone" && raw.replace(/\D/g, "").length < 7) return null;
  return {
    kind,
    value: kind === "email" ? normalizeObservedEmail(raw) : raw.slice(0, 80),
    label: "Licensed registry public business contact",
    scope: "general-business",
    sourceUrl,
    evidenceState: "observed",
    observedAt,
  };
}

async function collectLithuanianRegistryEvidence(
  business: Business,
  lookupOnly = false,
): Promise<LithuanianRegistryEvidence> {
  const eligible = lithuanianMarket(business);
  const retrievedAt = new Date().toISOString();
  const base: LithuanianRegistryEvidence = {
    eligible,
    provider: "rekvizitai",
    mode: eligible ? "public-lookup" : "not-applicable",
    status: eligible ? "lookup-ready" : "not-applicable",
    searchUrl: eligible ? rekvizitaiSearchUrl(business) : "",
    sourceUrl: eligible ? "https://rekvizitai.vz.lt/en/" : "",
    legalName: "",
    companyCode: "",
    managerName: "",
    managerTitle: "",
    contacts: [],
    evidenceState: "not-measured",
    retrievedAt,
    confirmedBy: "",
    complianceNote: eligible
      ? "Public lookup is operator-assisted. Automatic enrichment runs only through an operator-licensed Rekvizitai/XML gateway; Growth OS does not bypass access controls, bulk-scrape the directory, infer direct numbers, or treat guessed emails as verified."
      : "Rekvizitai enrichment is restricted to businesses in Lithuania.",
  };
  if (!eligible) return base;
  if (lookupOnly) return base;
  const settings = await resolveWorkspaceIntegrationValues(business.workspaceId);
  const endpoint = settings.REKVIZITAI_API_URL ?? runtimeValue("REKVIZITAI_API_URL");
  const apiKey = settings.REKVIZITAI_API_KEY ?? runtimeValue("REKVIZITAI_API_KEY");
  if (!endpoint || !apiKey) {
    return { ...base, status: "licensed-connector-required" };
  }
  try {
    const url = new URL(normalizedUrl(endpoint));
    url.searchParams.set("name", business.name);
    if (business.city) url.searchParams.set("city", business.city);
    if (business.website) url.searchParams.set("website", business.website);
    const response = await fetch(url, {
      redirect: "manual",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`licensed gateway returned HTTP ${response.status}`);
    const payload = (await response.json()) as Record<string, unknown>;
    const sourceUrl = normalizedUrl(
      String(payload.sourceUrl || "https://rekvizitai.vz.lt/en/"),
    );
    if (!(new URL(sourceUrl).hostname === "rekvizitai.vz.lt" || new URL(sourceUrl).hostname.endsWith(".rekvizitai.vz.lt"))) {
      throw new Error("licensed gateway did not return a Rekvizitai source URL");
    }
    const contacts = [
      registryContact("phone", payload.phone, sourceUrl, retrievedAt),
      registryContact("email", payload.email, sourceUrl, retrievedAt),
    ].filter((item): item is DiscoveredBusinessContact => Boolean(item));
    return {
      ...base,
      mode: "licensed-connector",
      status: "observed",
      sourceUrl,
      legalName: String(payload.legalName || "").trim().slice(0, 240),
      companyCode: String(payload.companyCode || "").trim().slice(0, 80),
      managerName: String(payload.managerName || "").trim().slice(0, 180),
      managerTitle: String(payload.managerTitle || "Director").trim().slice(0, 120),
      contacts,
      evidenceState: "observed",
      complianceNote:
        "Observed through the operator-configured licensed registry gateway. Retain the source URL and apply the licence terms before outreach or redistribution.",
    };
  } catch (error) {
    return {
      ...base,
      mode: "licensed-connector",
      status: "error",
      complianceNote: `${base.complianceNote} Connector error: ${
        error instanceof Error ? error.message : "request failed"
      }`,
    };
  }
}

async function dataForSeo(
  business: Business,
): Promise<{
  competitors: string[];
  visibility: number | null;
  cost: number;
  providerEvidence: ProviderEvidenceBundle;
}> {
  // Every answer goes to the scan archive; a fresh SERP for the same query and market is reused, not paid again.
  const result = await runProviderSerpSnapshot(business,resolveResearchProviderCredentials(await resolveWorkspaceIntegrationValues(business.workspaceId)),d1ObservationArchive({workspaceId:business.workspaceId,businessId:business.id,runId:`scan:${business.id}:${crypto.randomUUID()}`}));
  return {
    competitors: result.competitors,
    visibility: result.visibility,
    cost: result.bundle.totalCostUsd,
    providerEvidence: result.bundle,
  };
}


export async function collectResearch(business: Business, options: { publicOnly?: boolean; mapsProfile?: MapsProfileEvidence } = {}): Promise<Research> {
  let serp: Awaited<ReturnType<typeof dataForSeo>> | null = null;
  let speed: LighthousePerformanceEvidence | null = null;
  let fieldPerformance: { url: CruxRecordEvidence; origin: CruxRecordEvidence } | null = null;
  let websiteAudit: BuiltInWebsiteAudit | null = null;
  let registry: LithuanianRegistryEvidence | null = null;
  const sources: string[] = options.mapsProfile ? ['Growth OS confirmed Maps observation'] : [];
  try {
    if (options.publicOnly) throw new Error('Paid SERP collection is outside this public research job.');
    serp = await dataForSeo(business);
    const serpDataset = serp.providerEvidence.datasets.find(
      (dataset) => dataset.id === "serp",
    );
    if (serpDataset?.status === "measured") {
      sources.push(`${serpDataset.providerLabel} live SERP`);
    } else {
      sources.push("SERP providers unavailable");
    }
  } catch {
    sources.push("SERP provider router unavailable");
  }
  try {
    speed = options.publicOnly ? null : await collectLighthousePerformance(business);
    if (speed !== null) sources.push("Google PageSpeed Lighthouse lab");
  } catch (error) {
    sources.push(
      `PageSpeed unavailable: ${
        error instanceof Error ? error.message : "request failed"
      }`,
    );
  }
  try {
    if (options.publicOnly) throw new Error('Field performance not requested by this public job.');
    fieldPerformance = await collectCruxFieldPerformance(business);
    if (fieldPerformance.url.status === "measured" || fieldPerformance.origin.status === "measured") {
      sources.push("Chrome UX Report field data");
    } else {
      sources.push("CrUX field data unavailable");
    }
  } catch (error) {
    sources.push(
      `CrUX unavailable: ${error instanceof Error ? error.message : "request failed"}`,
    );
  }
  try {
    websiteAudit = await collectSurgicalWebsiteEvidence(business.website);
    if (websiteAudit) sources.push("Growth OS public website collector");
  } catch (error) {
    sources.push(
      `Built-in website collector unavailable: ${
        error instanceof Error ? error.message : "request failed"
      }`,
    );
  }
  try {
    registry = await collectLithuanianRegistryEvidence(business, options.publicOnly === true);
    if (registry.status === "observed") {
      sources.push("Licensed Rekvizitai registry gateway");
    } else if (registry.eligible) {
      sources.push("Rekvizitai public lookup prepared");
    }
  } catch (error) {
    sources.push(
      `Registry enrichment unavailable: ${
        error instanceof Error ? error.message : "request failed"
      }`,
    );
  }
  const scores = {
    visibility: serp?.visibility ?? 0,
    website: speed?.mobileScore ?? websiteAudit?.score ?? 0,
    local: 0,
    authority: 0,
  };
  const scoreStates: Research["scoreStates"] = {
    visibility:
      serp && serp.visibility !== null ? "calculated" : "not-measured",
    website:
      speed !== null
        ? "measured"
        : websiteAudit
          ? "calculated"
          : "not-measured",
    local: "not-measured",
    authority: "not-measured",
  };
  const hasEvidence = Boolean(
    (serp && serp.visibility !== null) || speed !== null || websiteAudit || options.mapsProfile,
  );
  const missing = Object.entries(scoreStates)
    .filter(([, state]) => state === "not-measured")
    .map(([metric]) => metric);
  const generatedAt = new Date().toISOString();
  const registryEvidence =
    registry ||
    ({
      eligible: false,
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
      retrievedAt: generatedAt,
      confirmedBy: "",
      complianceNote: "Registry enrichment did not run.",
    } satisfies LithuanianRegistryEvidence);
  const websiteEvidenceBase = websiteAudit?.evidence || {
    schemaVersion: "2.0" as const,
    generatedAt,
    requestedUrl: business.website,
    finalUrl: business.website,
    redirectChain: [],
    pages: [],
    contacts: [],
    linkChecks: { checkedCount: 0, maximumCount: 12, results: [] },
    preflight: {
      cms: "Not detected",
      https: false,
      canonical: "",
      robotsStatus: "unavailable" as const,
      sitemapStatus: "unavailable" as const,
      renderedDomRequired: false,
      checkedPageCount: 0,
      maxPageCount: 5 as const,
    },
  };
  const dimensionAvailability = [
    ["five-page website crawl", websiteEvidenceBase.pages.length > 0],
    ["technical preflight", Boolean(websiteAudit)],
    ["public business contacts", websiteEvidenceBase.contacts.length > 0],
    ["mobile Lighthouse lab", speed !== null],
    ["CrUX phone field performance", Boolean(fieldPerformance && (fieldPerformance.url.status === "measured" || fieldPerformance.origin.status === "measured"))],
    ["local SERP", Boolean(serp && serp.visibility !== null)],
    ["Google Maps profile observation", Boolean(options.mapsProfile)],
    ["authority / backlink index", false],
    ["Lithuanian registry record", registryEvidence.status === "observed"],
  ] as const;
  const requestedDimensions=options.publicOnly?dimensionAvailability.filter(([label]) =>
    (Boolean(business.website)&&['five-page website crawl','technical preflight'].includes(label)) ||
    (Boolean(options.mapsProfile)&&label==='Google Maps profile observation')):dimensionAvailability;
  const availableDimensions = requestedDimensions
    .filter(([, available]) => available)
    .map(([label]) => label);
  const missingDimensions = requestedDimensions
    .filter(([, available]) => !available)
    .map(([label]) => label);
  const coveragePercent = Math.round(
    (availableDimensions.length / Math.max(1,requestedDimensions.length)) * 100,
  );
  const confidence =
    coveragePercent >= 70 ? "high" : coveragePercent >= 35 ? "medium" : "low";
  const coverage: ScanEvidenceBundle["coverage"] = {
    percent: coveragePercent,
    profileId:options.publicOnly?"public-research-v1":"enrichment-v1",
    confidence,
    availableDimensions,
    missingDimensions,
    provisional: missing.length > 0,
  };
  const providerEvidence: ProviderEvidenceBundle =
    serp?.providerEvidence || {
      schemaVersion: "1.0",
      profile: "credit-saver",
      generatedAt,
      targetDomain: "",
      market: [business.city, business.country].filter(Boolean).join(", "),
      query: `${business.category} ${business.city}`.trim(),
      primarySerpProvider: "none",
      totalCostUsd: 0,
      budgetLimitUsd: 0,
      requestCount: 0,
      maximumConcurrency: 30,
      liveSingleTaskEnforced: true,
      datasetOrder: [],
      datasets: [],
      measuredDatasetIds: [],
      missingDatasetIds: [],
      anchorBoundary:
        "No external provider bundle completed; AI must not fill the missing measurements.",
      acquisitionBoundary:
        "No backlink index was queried and no link acquisition can be claimed.",
    };
  const websiteEvidence: ScanEvidenceBundle = {
    ...websiteEvidenceBase,
    ...(options.mapsProfile ? { mapsProfile: options.mapsProfile } : {}),
    registry: registryEvidence,
    coverage,
    validation: {
      state: "baseline",
      baselineScanId: "",
      changedDimensions: [],
      unchangedDimensions: [],
    },
    providerEvidence,
  };
  return {
    hasEvidence,
    evidenceState:
      (serp && serp.visibility !== null) || speed !== null
        ? "measured"
        : websiteAudit
          ? "calculated"
          : options.mapsProfile ? "observed" : "not-measured",
    source: sources.length
      ? sources.join(" + ")
      : "No live provider completed",
    summary: hasEvidence
      ? `${websiteAudit ? `The built-in scraper inspected ${websiteEvidence.pages.length} public page${websiteEvidence.pages.length === 1 ? "" : "s"} and observed ${websiteAudit.observed.length} of ${websiteAudit.observed.length + websiteAudit.missing.length} technical foundations. ` : ""}${websiteEvidence.contacts.length ? `${websiteEvidence.contacts.length} public business contact${websiteEvidence.contacts.length === 1 ? " was" : "s were"} observed with source URLs. ` : options.mapsProfile?.phone ? "Maps listed a public business phone; contact ownership is unverified. " : "No public business contact was observed in inspected website pages; none was guessed. "}${sources.join(" + ")} completed. Coverage is ${coveragePercent}% (${confidence} confidence). ${missing.length ? `${missing.join(", ")} remain not measured, so the score is provisional.` : "All requested evidence layers were measured."}`
      : `No public evidence completed, so Growth OS did not create scores, findings or implementation claims. ${sources.join(" ")}`,
    scores,
    scoreStates,
    competitors: serp?.competitors || [],
    cost: serp?.cost || 0,
    performanceEvidence: speed,
    fieldPerformanceEvidence: fieldPerformance,
    websiteEvidence,
    coverage,
    providerEvidence,
  };
}

type ProviderDefinition = {
  id: string;
  label: string;
  description: string;
  requiredEnvironment: string[];
  capabilities: string[];
  builtIn?: boolean;
  missingStatus?: "ready" | "required";
};

const providerCatalog: ProviderDefinition[] = [
  {id:'google-places',label:'Google Places (optional)',description:'Explicitly enabled billable discovery fallback when no standalone browser collector is configured.',requiredEnvironment:['GOOGLE_PLACES_API_KEY','GROWTH_OS_PLACES_ENABLED'],capabilities:['Bounded Places discovery','Public listing fields']},
  {
    id: "chrome-collector",
    label: "Growth OS browser engine",
    description:
      "No-key Google Maps collection and browser-observed website evidence.",
    requiredEnvironment: [],
    capabilities: ["Visible Maps listings", "Extension evidence import"],
    builtIn: true,
  },
  {
    id: "website-scraper",
    label: "Built-in website scraper",
    description:
      "Public SEO, GEO, schema, crawlability and business identity evidence without an API key.",
    requiredEnvironment: [],
    capabilities: ["Public HTML", "robots.txt", "XML sitemap", "Schema checks"],
    builtIn: true,
  },
  {
    id: "rekvizitai",
    label: "Rekvizitai licensed registry",
    description:
      "Lithuania-only legal-name, company-code, manager and public business-contact enrichment through an operator-licensed XML/API gateway. Without a licence, Growth OS prepares a public lookup and requires operator confirmation.",
    requiredEnvironment: ["REKVIZITAI_API_URL", "REKVIZITAI_API_KEY"],
    capabilities: [
      "Lithuanian company identity",
      "Manager name and title",
      "Public business phone and email",
      "Source-linked evidence",
    ],
    missingStatus: "ready",
  },
  {
    id: "public-validation",
    label: "Growth OS public validation",
    description:
      "No-key partial coverage for owned-site crawl/index/schema checks, visible Maps evidence, keyword and content hypotheses, live publisher search paths, and exact verification of operator-supplied backlink, citation, or mention URLs. It does not claim backlink totals, keyword volume, tracked SERP positions, geo-grid rankings, or owner-only Search Console data.",
    requiredEnvironment: [],
    capabilities: [
      "Crawl and indexability checks",
      "AI/GEO readiness",
      "Public research paths",
      "Exact placement URL verification",
    ],
    builtIn: true,
  },
  {
    id: "privacy-analytics",
    label: "Growth Analytics",
    description:
      "Consent-first, first-party page and conversion events without advertising identifiers or raw IP storage.",
    requiredEnvironment: [],
    capabilities: ["Page views", "Sessions", "CTA and form events"],
    builtIn: true,
  },
  {
    id: "openai",
    label: "OpenAI",
    description:
      "Approval-gated campaign generation plus competitor briefs constrained to the attributed Gemini evidence bundle.",
    requiredEnvironment: ["OPENAI_API_KEY"],
    capabilities: ["Campaign planning", "Article drafts", "Image drafts", "Source-locked competitor brief"],
  },
  {
    id: "gemini-search",
    label: "Gemini Search Evidence",
    description:
      "Operator-triggered competitor context grounded in Google Search and Google Maps, with source citations and repeatable query links.",
    requiredEnvironment: ["GEMINI_API_KEY"],
    capabilities: [
      "Grounded competitor context",
      "Google Search citations",
      "Google Maps citations",
      "Buyer-language query discovery",
    ],
  },
  {
    id: "anthropic",
    label: "Anthropic",
    description:
      "Claude competitor summaries constrained to the source-attributed Gemini Search and Maps evidence bundle.",
    requiredEnvironment: ["ANTHROPIC_API_KEY"],
    capabilities: ["Source-locked competitor brief", "No invented citations"],
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    description:
      "DeepSeek competitor summaries constrained to the source-attributed Gemini Search and Maps evidence bundle.",
    requiredEnvironment: ["DEEPSEEK_API_KEY"],
    capabilities: ["Source-locked competitor brief", "No invented citations"],
  },
  {
    id: "groq",
    label: "Groq",
    description:
      "Low-latency competitor summaries constrained to the source-attributed Gemini Search and Maps evidence bundle.",
    requiredEnvironment: ["GROQ_API_KEY"],
    capabilities: ["Source-locked competitor brief", "No invented citations"],
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    description:
      "A selected OpenRouter model analyzes only the source-attributed Gemini Search and Maps evidence bundle.",
    requiredEnvironment: ["OPENROUTER_API_KEY"],
    capabilities: ["Source-locked competitor brief", "Model choice"],
  },
  {
    id: "mistral",
    label: "Mistral",
    description:
      "Mistral competitor summaries constrained to the source-attributed Gemini Search and Maps evidence bundle.",
    requiredEnvironment: ["MISTRAL_API_KEY"],
    capabilities: ["Source-locked competitor brief", "No invented citations"],
  },
  {
    id: "ollama-cloud",
    label: "Ollama Cloud",
    description:
      "A connected Ollama Cloud model analyzes the locked source bundle without adding its own citations.",
    requiredEnvironment: ["OLLAMA_CLOUD_API_KEY", "OLLAMA_CLOUD_MODEL"],
    capabilities: ["Source-locked competitor brief", "Operator-selected model"],
  },
  {
    id: "ollama",
    label: "Local Ollama",
    description:
      "A local Ollama model analyzes the locked source bundle; it does not receive independent browsing authority.",
    requiredEnvironment: ["OLLAMA_MODEL"],
    capabilities: ["Private local analysis", "Source-locked competitor brief"],
  },
  {
    id: "custom-ai",
    label: "Custom AI gateway",
    description:
      "An OpenAI-compatible private gateway analyzes the locked source bundle using the configured authentication mode.",
    requiredEnvironment: ["CUSTOM_AI_BASE_URL", "CUSTOM_AI_MODEL"],
    capabilities: ["Source-locked competitor brief", "Private gateway"],
  },
  {
    id: "dataforseo",
    label: "DataForSEO",
    description:
      "Approval-gated evidence blueprint for localized SERPs, Labs keywords, Backlinks, anchors, link gaps, linked pages, new/lost links and OnPage verification. Every Live request is sent as one task and reported provider cost is retained.",
    requiredEnvironment: ["DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD"],
    capabilities: [
      "Local SERP",
      "Ranked keywords",
      "Backlink profile + anchors",
      "Competitors + link gap",
      "Top linked pages + new/lost",
      "OnPage verification",
    ],
  },
  {
    id: "serpapi",
    label: "SerpApi",
    description:
      "Credit-aware fallback for a localized Google organic result snapshot when the preferred SERP provider is unavailable. It cannot supply backlinks, keyword volume or owner data.",
    requiredEnvironment: ["SERPAPI_API_KEY"],
    capabilities: ["Local SERP fallback", "Organic positions", "Competitor domains"],
  },
  {
    id: "valueserp",
    label: "VALUE SERP",
    description:
      "Credit-aware fallback for a localized Google organic result snapshot. It never substitutes for DataForSEO Backlinks/Labs, Search Console or PageSpeed.",
    requiredEnvironment: ["VALUESERP_API_KEY"],
    capabilities: ["Local SERP fallback", "Organic positions", "Competitor domains"],
  },
  {
    id: "pagespeed",
    label: "Google PageSpeed / Lighthouse",
    description:
      "Server-side mobile Lighthouse lab diagnostics. LCP/CLS here are controlled lab values; TBT is lab-only and is never treated as INP or real-user Core Web Vitals.",
    requiredEnvironment: ["PAGESPEED_API_KEY"],
    capabilities: ["Mobile Lighthouse score", "Lab LCP", "Lab TBT", "Lab CLS", "FCP", "Speed Index"],
  },
  {
    id: "crux",
    label: "Chrome UX Report (CrUX)",
    description:
      "Aggregated real-user field performance for eligible public URL/origin scopes. Keeps p75 LCP, INP and CLS separate from Lighthouse lab diagnostics; missing CrUX records remain unknown.",
    requiredEnvironment: ["CRUX_API_KEY"],
    capabilities: ["Field LCP p75", "Field INP p75", "Field CLS p75", "URL + origin", "28-day collection period"],
  },
  {
    id: "search-console",
    label: "Search Console",
    description:
      "Per-business read-only Google OAuth for first-party Search Analytics evidence. Aggregate totals are kept separate from bounded query, page, device, country and query/page detail rows; the legacy deployment access-token path remains local fallback only.",
    requiredEnvironment: [
      "GOOGLE_OAUTH_CLIENT_ID",
      "GOOGLE_OAUTH_CLIENT_SECRET",
      "GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY",
    ],
    capabilities: [
      "Clicks",
      "Impressions",
      "CTR",
      "Average position",
      "Query detail",
      "Page detail",
      "Device detail",
      "Country detail",
      "Query/page mapping",
    ],
  },
  {
    id: "ga4",
    label: "Google Analytics 4",
    description:
      "Per-business read-only Google OAuth for first-party GA4 outcome evidence. Aggregate sessions, active users and key events remain separate from bounded landing-page detail rows.",
    requiredEnvironment: [
      "GOOGLE_OAUTH_CLIENT_ID",
      "GOOGLE_OAUTH_CLIENT_SECRET",
      "GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY",
    ],
    capabilities: ["Sessions", "Active users", "Key events", "Landing-page detail"],
  },
  {
    id: "business-profile",
    label: "Business Profile",
    description:
      "Per-business Google OAuth, a real review inbox and approval-gated changes for one operator-selected profile location.",
    requiredEnvironment: [
      "GOOGLE_OAUTH_CLIENT_ID",
      "GOOGLE_OAUTH_CLIENT_SECRET",
      "GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY",
    ],
    capabilities: [
      "Account access",
      "First-party Performance metrics",
      "Search/Maps impressions",
      "Call, website and direction actions",
      "Bookings and menu interactions",
      "Real review inbox",
      "Approved review replies",
      "Approved local posts",
    ],
  },
  {
    id: "stripe",
    label: "Stripe",
    description: "Checkout, subscription lifecycle and billing portal.",
    requiredEnvironment: [
      "STRIPE_SECRET_KEY",
      "STRIPE_PRICE_STARTER",
      "STRIPE_PRICE_PRO",
      "STRIPE_PRICE_AGENCY",
    ],
    capabilities: ["Checkout", "Entitlements", "Signed webhooks"],
  },
  {
    id: "wordpress",
    label: "WordPress",
    description:
      "Approved content and pages published through an application-password REST connection.",
    requiredEnvironment: [
      "WORDPRESS_URL",
      "WORDPRESS_USERNAME",
      "WORDPRESS_APPLICATION_PASSWORD",
    ],
    capabilities: ["Draft publishing", "Page publishing", "Post verification"],
    missingStatus: "required",
  },
];

const configured = (definition: ProviderDefinition, overrides:Record<string,string> = {}) => {
  const value = (key:string) => overrides[key] ?? runtimeValue(key);
  if(definition.id==='google-places')return value('GROWTH_OS_PLACES_ENABLED')==='true'&&Boolean(value('GOOGLE_PLACES_API_KEY'));
  if (["dataforseo", "serpapi", "valueserp"].includes(definition.id)) {
    const credentials = resolveResearchProviderCredentials(overrides);
    return researchProviderConfigured(
      definition.id as "dataforseo" | "serpapi" | "valueserp",
      credentials,
    );
  }
  if (definition.id === "business-profile") {
    const oauth = definition.requiredEnvironment.every((name) =>
      Boolean(value(name)),
    );
    const localFallback = [
      "GOOGLE_BUSINESS_PROFILE_ACCESS_TOKEN",
      "GOOGLE_BUSINESS_PROFILE_LOCATION_NAME",
    ].every((name) => Boolean(value(name)));
    return oauth || localFallback;
  }
  return (
    definition.builtIn ||
    definition.requiredEnvironment.every((name) => Boolean(value(name)))
  );
};

const latestCheckByProvider = (checks: ProviderConnectionCheck[]) => {
  const latest = new Map<string, ProviderConnectionCheck>();
  for (const check of checks) {
    const existing = latest.get(check.providerId);
    if (!existing || check.checkedAt > existing.checkedAt) {
      latest.set(check.providerId, check);
    }
  }
  return latest;
};

export function integrationStates(
  checks: ProviderConnectionCheck[] = [],
  overrides: Record<string,string> = {},
): IntegrationState[] {
  const latest = latestCheckByProvider(checks);
  return providerCatalog.map((definition) => {
    const isConfigured = configured(definition,overrides);
    const lastCheck = latest.get(definition.id) || null;
    let status: ProviderConnectionStatus = definition.builtIn
      ? "connected"
      : isConfigured
        ? "ready"
        : definition.missingStatus || "ready";
    if (lastCheck && (isConfigured || definition.builtIn)) {
      status = lastCheck.status;
    }
    return {
      id: definition.id,
      label: definition.label,
      description: definition.description,
      status,
      configured: isConfigured,
      testable: !definition.builtIn && definition.id!=='google-places',
      builtIn: Boolean(definition.builtIn),
      requiredEnvironment: definition.requiredEnvironment,
      capabilities: definition.capabilities,
      lastCheck,
      evidence: definition.builtIn
        ? "Available without an external provider key."
        : isConfigured
          ? lastCheck?.message || "Configured but not verified in this workspace yet."
          : "Credentials are not configured; dependent evidence remains unavailable.",
    };
  });
}

export type ProviderCheckResult = {
  providerId: string;
  status: ProviderConnectionStatus;
  message: string;
  capabilities: string[];
  evidenceState: EvidenceState;
  latencyMs: number;
};

export type ProviderMeasurementInput = {
  providerId: string;
  metric: string;
  value: number;
  unit: string;
  periodStart: string;
  periodEnd: string;
  evidenceState: EvidenceState;
  source: string;
  metadata: Record<string, unknown>;
};

const providerDefinition = (providerId: string) => {
  const definition = providerCatalog.find((item) => item.id === providerId);
  if (!definition) throw new Error("Unknown provider connection.");
  return definition;
};

const basicAuthorization = (username: string, password: string) =>
  `Basic ${btoa(`${username}:${password}`)}`;

async function checkedFetch(
  url: string,
  init: RequestInit,
  providerLabel: string,
) {
  const response = await fetch(url, {
    ...init,
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`${providerLabel} returned HTTP ${response.status}.`);
  }
  return response;
}

function businessWebsite(business?: Business) {
  if (!business?.website) {
    throw new Error("Select a business with a public website before testing this provider.");
  }
  return normalizedUrl(business.website);
}

export async function testProviderConnection(
  providerId: string,
  business?: Business,
  businessProfileCredential?: GoogleBusinessProfileCredential,
  searchConsoleCredential?: SearchConsoleCredential,
  overrides: Record<string,string> = {},
): Promise<ProviderCheckResult> {
  const value = (key:string) => overrides[key] ?? runtimeValue(key);
  const definition = providerDefinition(providerId);
  const startedAt = Date.now();
  if (definition.builtIn) {
    return {
      providerId,
      status: "connected",
      message: "Built-in capability is available and requires no provider secret.",
      capabilities: definition.capabilities,
      evidenceState: "observed",
      latencyMs: 0,
    };
  }
  const localBusinessProfileFallback = Boolean(
    value("GOOGLE_BUSINESS_PROFILE_ACCESS_TOKEN") &&
      value("GOOGLE_BUSINESS_PROFILE_LOCATION_NAME"),
  );
  const managedCredentialAvailable =
    (providerId === "business-profile" && (businessProfileCredential || localBusinessProfileFallback)) ||
    (providerId === "search-console" && (searchConsoleCredential || value("SEARCH_CONSOLE_ACCESS_TOKEN")));
  const missing = managedCredentialAvailable
    ? []
    : definition.requiredEnvironment.filter((name) => !value(name));
  if (missing.length) {
    return {
      providerId,
      status: definition.missingStatus || "ready",
      message: `Add ${missing.join(", ")} to the private runtime environment, then test again.`,
      capabilities: definition.capabilities,
      evidenceState: "not-measured",
      latencyMs: 0,
    };
  }
  try {
    if (providerId === "openai") {
      await checkedFetch(
        "https://api.openai.com/v1/models",
        {
          headers: { Authorization: `Bearer ${value("OPENAI_API_KEY")}` },
        },
        definition.label,
      );
    } else if (providerId === "gemini-search") {
      await checkedFetch(
        "https://generativelanguage.googleapis.com/v1beta/models",
        {
          headers: {
            "x-goog-api-key": value("GEMINI_API_KEY"),
          },
        },
        definition.label,
      );
    } else if (providerId === "anthropic") {
      await checkedFetch(
        "https://api.anthropic.com/v1/models",
        {
          headers: {
            "x-api-key": value("ANTHROPIC_API_KEY"),
            "anthropic-version": "2023-06-01",
          },
        },
        definition.label,
      );
    } else if (providerId === "deepseek") {
      await checkedFetch(
        `${(value("DEEPSEEK_BASE_URL") || "https://api.deepseek.com").replace(/\/+$/, "")}/models`,
        { headers: { Authorization: `Bearer ${value("DEEPSEEK_API_KEY")}` } },
        definition.label,
      );
    } else if (providerId === "groq") {
      await checkedFetch(
        "https://api.groq.com/openai/v1/models",
        { headers: { Authorization: `Bearer ${value("GROQ_API_KEY")}` } },
        definition.label,
      );
    } else if (providerId === "openrouter") {
      await checkedFetch(
        "https://openrouter.ai/api/v1/models",
        { headers: { Authorization: `Bearer ${value("OPENROUTER_API_KEY")}` } },
        definition.label,
      );
    } else if (providerId === "mistral") {
      await checkedFetch(
        "https://api.mistral.ai/v1/models",
        { headers: { Authorization: `Bearer ${value("MISTRAL_API_KEY")}` } },
        definition.label,
      );
    } else if (providerId === "ollama-cloud" || providerId === "ollama") {
      const cloud = providerId === "ollama-cloud";
      const host = (
        cloud
          ? value("OLLAMA_CLOUD_HOST") || "https://ollama.com"
          : value("OLLAMA_HOST") || "http://127.0.0.1:11434"
      ).replace(/\/+$/, "");
      const key = cloud
        ? value("OLLAMA_CLOUD_API_KEY")
        : value("OLLAMA_API_KEY");
      await checkedFetch(
        `${host}/api/tags`,
        { headers: key ? { Authorization: `Bearer ${key}` } : undefined },
        definition.label,
      );
    } else if (providerId === "custom-ai") {
      const host = value("CUSTOM_AI_BASE_URL").replace(/\/+$/, "");
      const authType = value("CUSTOM_AI_AUTH_TYPE") || "bearer";
      const key = value("CUSTOM_AI_API_KEY");
      const headers: Record<string, string> = {};
      if (authType === "x-api-key" && key) headers["x-api-key"] = key;
      else if (authType !== "none" && key) headers.Authorization = `Bearer ${key}`;
      await checkedFetch(`${host}/models`, { headers }, definition.label);
    } else if (providerId === "dataforseo") {
      await checkedFetch(
        "https://api.dataforseo.com/v3/appendix/user_data",
        {
          headers: {
            Authorization: basicAuthorization(
              resolveResearchProviderCredentials(overrides).dataforseo.login,
              resolveResearchProviderCredentials(overrides).dataforseo.password,
            ),
          },
        },
        definition.label,
      );
    } else if (providerId === "serpapi") {
      const params = new URLSearchParams({
        api_key: resolveResearchProviderCredentials(overrides).serpapi.apiKey,
      });
      await checkedFetch(
        `https://serpapi.com/account.json?${params}`,
        {},
        definition.label,
      );
    } else if (providerId === "valueserp") {
      const params = new URLSearchParams({
        api_key: resolveResearchProviderCredentials(overrides).valueserp.apiKey,
      });
      await checkedFetch(
        `https://api.valueserp.com/account?${params}`,
        {},
        definition.label,
      );
    } else if (providerId === "pagespeed") {
      const params = new URLSearchParams({
        url: businessWebsite(business),
        strategy: "mobile",
        category: "performance",
        key: value("PAGESPEED_API_KEY"),
      });
      await checkedFetch(
        `https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed?${params}`,
        {},
        definition.label,
      );
    } else if (providerId === "crux") {
      const key = value("CRUX_API_KEY");
      if (!key) throw new Error("CRUX_API_KEY is not configured in Growth OS.");
      await checkedFetch(
        `https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=${encodeURIComponent(key)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ origin: new URL(businessWebsite(business)).origin, formFactor: "PHONE", metrics: ["largest_contentful_paint", "interaction_to_next_paint", "cumulative_layout_shift"] }),
        },
        definition.label,
      );
    } else if (providerId === "rekvizitai") {
      const endpoint = normalizedUrl(value("REKVIZITAI_API_URL"));
      const url = new URL(endpoint);
      url.searchParams.set("health", "true");
      await checkedFetch(
        url.toString(),
        {
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${value("REKVIZITAI_API_KEY")}`,
          },
        },
        definition.label,
      );
    } else if (providerId === "search-console") {
      const accessToken = searchConsoleCredential?.accessToken || value("SEARCH_CONSOLE_ACCESS_TOKEN");
      if (!accessToken) {
        return {
          providerId, status: "ready",
          message: "OAuth runtime is ready. Connect and choose a Search Console property for this business.",
          capabilities: definition.capabilities, evidenceState: "not-measured", latencyMs: Date.now() - startedAt,
        };
      }
      await checkedFetch(
        "https://searchconsole.googleapis.com/webmasters/v3/sites",
        { headers: { Authorization: `Bearer ${accessToken}` } },
        definition.label,
      );
    } else if (providerId === "ga4") {
      return {
        providerId,
        status: "ready",
        message: "Google OAuth runtime is ready. Connect and choose a GA4 property for this business; measurement remains not measured until a successful Data API sync.",
        capabilities: definition.capabilities,
        evidenceState: "not-measured",
        latencyMs: Date.now() - startedAt,
      };
    } else if (providerId === "business-profile") {
      const accessToken =
        businessProfileCredential?.accessToken ||
        value("GOOGLE_BUSINESS_PROFILE_ACCESS_TOKEN");
      if (!accessToken) {
        return {
          providerId,
          status: "ready",
          message:
            "OAuth runtime is ready. Connect and choose a Google Business Profile location for this business.",
          capabilities: definition.capabilities,
          evidenceState: "not-measured",
          latencyMs: Date.now() - startedAt,
        };
      }
      await checkedFetch(
        "https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=1",
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        },
        definition.label,
      );
    } else if (providerId === "stripe") {
      await checkedFetch(
        "https://api.stripe.com/v1/account",
        {
          headers: {
            Authorization: `Bearer ${value("STRIPE_SECRET_KEY")}`,
          },
        },
        definition.label,
      );
    } else if (providerId === "wordpress") {
      const wordpressUrl = normalizedUrl(value("WORDPRESS_URL"));
      await checkedFetch(
        `${wordpressUrl.replace(/\/$/, "")}/wp-json/wp/v2/users/me?context=edit`,
        {
          headers: {
            Authorization: basicAuthorization(
              value("WORDPRESS_USERNAME"),
              value("WORDPRESS_APPLICATION_PASSWORD"),
            ),
          },
        },
        definition.label,
      );
    }
    return {
      providerId,
      status: "connected",
      message: `${definition.label} accepted the configured credentials.`,
      capabilities: definition.capabilities,
      evidenceState: "observed",
      latencyMs: Date.now() - startedAt,
    };
  } catch (error) {
    return {
      providerId,
      status: "error",
      message:
        error instanceof Error
          ? error.message
          : `${definition.label} connection test failed.`,
      capabilities: definition.capabilities,
      evidenceState: "not-measured",
      latencyMs: Date.now() - startedAt,
    };
  }
}

const dateOnly = (date: Date) => date.toISOString().slice(0, 10);

type SearchConsoleDimension = "query" | "page" | "device" | "country";

type SearchConsoleApiRow = {
  keys?: string[];
  clicks?: number;
  impressions?: number;
  ctr?: number;
  position?: number;
};

export type SearchConsoleMetricRow = {
  dimensions: Partial<Record<SearchConsoleDimension, string>>;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number | null;
};

export type SearchConsoleCanonicalDataset = {
  property: string;
  permissionLevel: string;
  periodStart: string;
  periodEnd: string;
  dataState: "final";
  searchType: "web";
  summary: SearchConsoleMetricRow;
  queryRows: SearchConsoleMetricRow[];
  pageRows: SearchConsoleMetricRow[];
  deviceRows: SearchConsoleMetricRow[];
  countryRows: SearchConsoleMetricRow[];
  queryPageRows: SearchConsoleMetricRow[];
  coverage: {
    mode: "top-rows-not-guaranteed-exhaustive";
    queryLimit: number;
    pageLimit: number;
    deviceLimit: number;
    countryLimit: number;
    queryPageLimit: number;
    queryCount: number;
    pageCount: number;
    deviceCount: number;
    countryCount: number;
    queryPageCount: number;
  };
};

export type SearchConsoleCredential = {
  accessToken: string;
  property?: string;
};

type SearchConsoleSiteEntry = {
  siteUrl?: string;
  permissionLevel?: string;
};

const SEARCH_CONSOLE_DETAIL_LIMITS = Object.freeze({
  query: 250,
  page: 250,
  device: 10,
  country: 100,
  queryPage: 500,
});

function normalizeSearchConsoleRow(
  row: SearchConsoleApiRow | undefined,
  dimensions: SearchConsoleDimension[],
): SearchConsoleMetricRow {
  const keys = row?.keys || [];
  return {
    dimensions: Object.fromEntries(
      dimensions.map((dimension, index) => [dimension, String(keys[index] || "")]),
    ) as Partial<Record<SearchConsoleDimension, string>>,
    clicks: Number(row?.clicks || 0),
    impressions: Number(row?.impressions || 0),
    ctr: Number(row?.ctr || 0),
    position:
      row?.position === null || row?.position === undefined
        ? null
        : Number(row.position),
  };
}

async function fetchSearchConsoleRows(input: {
  accessToken: string;
  property: string;
  periodStart: string;
  periodEnd: string;
  dimensions?: SearchConsoleDimension[];
  rowLimit: number;
  providerLabel: string;
}) {
  const dimensions = input.dimensions || [];
  const body: Record<string, unknown> = {
    startDate: input.periodStart,
    endDate: input.periodEnd,
    rowLimit: input.rowLimit,
    dataState: "final",
  };
  if (dimensions.length) body.dimensions = dimensions;
  const response = await checkedFetch(
    `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(input.property)}/searchAnalytics/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
    input.providerLabel,
  );
  const payload = (await response.json()) as { rows?: SearchConsoleApiRow[] };
  return (payload.rows || []).map((row) => normalizeSearchConsoleRow(row, dimensions));
}

export function searchConsolePropertyScore(siteUrl: string, website: URL) {
  if (!siteUrl) return -1;
  if (siteUrl.startsWith("sc-domain:")) {
    const domain = siteUrl.slice("sc-domain:".length).toLowerCase().replace(/^www\./, "");
    const host = website.hostname.toLowerCase().replace(/^www\./, "");
    return host === domain || host.endsWith(`.${domain}`) ? 700 + domain.length : -1;
  }
  try {
    const propertyUrl = new URL(siteUrl);
    if (website.href.startsWith(propertyUrl.href)) {
      const exactOrigin = propertyUrl.origin === website.origin && propertyUrl.pathname === "/";
      return (exactOrigin ? 1000 : 800) + propertyUrl.href.length;
    }
  } catch {
    return -1;
  }
  return -1;
}

export async function resolveSearchConsoleProperty(input: {
  accessToken: string;
  business: Business;
  providerLabel?: string;
}) {
  const configured = runtimeValue("SEARCH_CONSOLE_SITE_URL");
  const website = new URL(businessWebsite(input.business));
  if (configured) {
    if (searchConsolePropertyScore(configured, website) < 0) {
      throw new Error(
        `Configured Search Console property ${configured} does not match ${website.hostname}. Refusing to attach another business's first-party measurements.`,
      );
    }
    return { property: configured, permissionLevel: "configured" };
  }
  const response = await checkedFetch(
    "https://searchconsole.googleapis.com/webmasters/v3/sites",
    {
      headers: { Authorization: `Bearer ${input.accessToken}` },
    },
    input.providerLabel || "Search Console",
  );
  const payload = (await response.json()) as { siteEntry?: SearchConsoleSiteEntry[] };
  const candidates = (payload.siteEntry || [])
    .filter((entry) => entry.siteUrl && entry.permissionLevel !== "siteUnverifiedUser")
    .map((entry) => ({
      property: String(entry.siteUrl || ""),
      permissionLevel: String(entry.permissionLevel || "unknown"),
      score: searchConsolePropertyScore(String(entry.siteUrl || ""), website),
    }))
    .filter((entry) => entry.score >= 0)
    .sort((a, b) => b.score - a.score);
  if (!candidates.length) {
    throw new Error(
      `No accessible Search Console property matches ${website.hostname}. Configure SEARCH_CONSOLE_SITE_URL only when an authorized property should be selected explicitly.`,
    );
  }
  return {
    property: candidates[0].property,
    permissionLevel: candidates[0].permissionLevel,
  };
}

export async function syncSearchConsoleMeasurements(
  business: Business,
  credential?: SearchConsoleCredential,
): Promise<{
  check: ProviderCheckResult;
  measurements: ProviderMeasurementInput[];
  canonical: SearchConsoleCanonicalDataset;
}> {
  const definition = providerDefinition("search-console");
  const accessToken = credential?.accessToken || runtimeValue("SEARCH_CONSOLE_ACCESS_TOKEN");
  if (!accessToken) {
    throw new Error(
      "Search Console is not connected for this business and SEARCH_CONSOLE_ACCESS_TOKEN is not configured. No Search Console measurements were created.",
    );
  }
  const end = new Date(Date.now() - 2 * 86_400_000);
  const start = new Date(end.getTime() - 27 * 86_400_000);
  const periodStart = dateOnly(start);
  const periodEnd = dateOnly(end);
  const startedAt = Date.now();
  const selected = credential?.property
    ? { property: credential.property, permissionLevel: "authorized-selected-property" }
    : await resolveSearchConsoleProperty({
        accessToken,
        business,
        providerLabel: definition.label,
      });

  // Summary is intentionally queried without a grouping dimension. Google notes that
  // grouped Search Analytics responses are top-row bounded and may omit rows, so totals
  // must not be reconstructed by summing query rows.
  const [summaryRows, queryRows, pageRows, deviceRows, countryRows, queryPageRows] =
    await Promise.all([
      fetchSearchConsoleRows({
        accessToken,
        property: selected.property,
        periodStart,
        periodEnd,
        rowLimit: 1,
        providerLabel: definition.label,
      }),
      fetchSearchConsoleRows({
        accessToken,
        property: selected.property,
        periodStart,
        periodEnd,
        dimensions: ["query"],
        rowLimit: SEARCH_CONSOLE_DETAIL_LIMITS.query,
        providerLabel: definition.label,
      }),
      fetchSearchConsoleRows({
        accessToken,
        property: selected.property,
        periodStart,
        periodEnd,
        dimensions: ["page"],
        rowLimit: SEARCH_CONSOLE_DETAIL_LIMITS.page,
        providerLabel: definition.label,
      }),
      fetchSearchConsoleRows({
        accessToken,
        property: selected.property,
        periodStart,
        periodEnd,
        dimensions: ["device"],
        rowLimit: SEARCH_CONSOLE_DETAIL_LIMITS.device,
        providerLabel: definition.label,
      }),
      fetchSearchConsoleRows({
        accessToken,
        property: selected.property,
        periodStart,
        periodEnd,
        dimensions: ["country"],
        rowLimit: SEARCH_CONSOLE_DETAIL_LIMITS.country,
        providerLabel: definition.label,
      }),
      fetchSearchConsoleRows({
        accessToken,
        property: selected.property,
        periodStart,
        periodEnd,
        dimensions: ["query", "page"],
        rowLimit: SEARCH_CONSOLE_DETAIL_LIMITS.queryPage,
        providerLabel: definition.label,
      }),
    ]);

  const summary =
    summaryRows[0] || normalizeSearchConsoleRow(undefined, []);
  const topQueries = queryRows.slice(0, 10).map((row) => ({
    query: row.dimensions.query || "",
    clicks: row.clicks,
    impressions: row.impressions,
    ctr: row.ctr,
    position: row.position,
  }));
  const canonical: SearchConsoleCanonicalDataset = {
    property: selected.property,
    permissionLevel: selected.permissionLevel,
    periodStart,
    periodEnd,
    dataState: "final",
    searchType: "web",
    summary,
    queryRows,
    pageRows,
    deviceRows,
    countryRows,
    queryPageRows,
    coverage: {
      mode: "top-rows-not-guaranteed-exhaustive",
      queryLimit: SEARCH_CONSOLE_DETAIL_LIMITS.query,
      pageLimit: SEARCH_CONSOLE_DETAIL_LIMITS.page,
      deviceLimit: SEARCH_CONSOLE_DETAIL_LIMITS.device,
      countryLimit: SEARCH_CONSOLE_DETAIL_LIMITS.country,
      queryPageLimit: SEARCH_CONSOLE_DETAIL_LIMITS.queryPage,
      queryCount: queryRows.length,
      pageCount: pageRows.length,
      deviceCount: deviceRows.length,
      countryCount: countryRows.length,
      queryPageCount: queryPageRows.length,
    },
  };
  const shared = {
    providerId: "search-console",
    periodStart,
    periodEnd,
    evidenceState: "measured" as const,
    source: "Google Search Console Search Analytics API",
    metadata: {
      property: selected.property,
      permissionLevel: selected.permissionLevel,
      topQueries,
      detailCoverage: canonical.coverage,
    },
  };
  const measurements: ProviderMeasurementInput[] = [
    { ...shared, metric: "search_clicks", value: summary.clicks, unit: "count" },
    {
      ...shared,
      metric: "search_impressions",
      value: summary.impressions,
      unit: "count",
    },
    {
      ...shared,
      metric: "search_ctr",
      value: summary.ctr,
      unit: "ratio",
    },
  ];
  if (summary.position !== null) {
    measurements.push({
      ...shared,
      metric: "average_position",
      value: summary.position,
      unit: "position",
    });
  }
  return {
    check: {
      providerId: "search-console",
      status: "connected",
      message: `Imported Google first-party Search Console evidence for ${periodStart}–${periodEnd}: ${queryRows.length} query rows, ${pageRows.length} page rows, ${deviceRows.length} device rows, ${countryRows.length} country rows, and ${queryPageRows.length} query/page rows. Detail rows are explicitly top-row bounded; summary totals come from an ungrouped query.`,
      capabilities: definition.capabilities,
      evidenceState: "measured",
      latencyMs: Date.now() - startedAt,
    },
    measurements,
    canonical,
  };
}

export type WordPressDraftInput = {
  title: string;
  content: string;
  excerpt: string;
};

export type WordPressDraftResult = {
  id: string;
  link: string;
  status: "draft";
  modifiedAt: string;
  source: "WordPress REST API";
};

export type GoogleBusinessProfilePostInput = {
  languageCode: string;
  summary: string;
  topicType: "STANDARD";
  callToAction?: {
    actionType:
      | "ACTION_TYPE_UNSPECIFIED"
      | "BOOK"
      | "ORDER"
      | "SHOP"
      | "LEARN_MORE"
      | "SIGN_UP"
      | "CALL";
    url?: string;
  };
};

export type GoogleBusinessProfilePostResult = {
  id: string;
  name: string;
  searchUrl: string;
  state: string;
  createdAt: string;
  source: "Google Business Profile API";
};

export type GoogleBusinessProfileReviewRecord = {
  name: string;
  reviewId: string;
  reviewer?: {
    profilePhotoUrl?: string;
    displayName?: string;
    isAnonymous?: boolean;
  };
  starRating?:
    | "STAR_RATING_UNSPECIFIED"
    | "ONE"
    | "TWO"
    | "THREE"
    | "FOUR"
    | "FIVE";
  comment?: string;
  createTime?: string;
  updateTime?: string;
  reviewReply?: {
    comment?: string;
    updateTime?: string;
    reviewReplyState?: string;
    policyViolation?: string;
  };
  reviewReplyUrl?: string;
};

export type GoogleBusinessProfileReviewSyncResult = {
  reviews: GoogleBusinessProfileReviewRecord[];
  averageRating: number | null;
  totalReviewCount: number;
  truncated: boolean;
  observedAt: string;
  locationName: string;
  source: "Google Business Profile API";
};

export type GoogleBusinessProfileReviewReplyResult = {
  comment: string;
  updateTime: string;
  reviewReplyState: string;
  policyViolation: string;
  source: "Google Business Profile API";
};

export type GoogleBusinessProfileCredential = {
  accessToken: string;
  locationName: string;
};

function googleBusinessProfileCredentials(
  credential?: GoogleBusinessProfileCredential,
) {
  if (credential) {
    const locationName = credential.locationName.replace(/^\/+|\/+$/g, "");
    if (!credential.accessToken || !locationName) {
      throw new Error("The selected Google Business Profile connection is incomplete.");
    }
    if (!/^accounts\/[^/]+\/locations\/[^/]+$/.test(locationName)) {
      throw new Error(
        "The selected Google Business Profile location has an invalid resource name.",
      );
    }
    return { accessToken: credential.accessToken, locationName };
  }
  const accessToken = runtimeValue("GOOGLE_BUSINESS_PROFILE_ACCESS_TOKEN");
  const locationName = runtimeValue(
    "GOOGLE_BUSINESS_PROFILE_LOCATION_NAME",
  ).replace(/^\/+|\/+$/g, "");
  if (!accessToken || !locationName) {
    throw new Error(
      "Google Business Profile is not configured. Add GOOGLE_BUSINESS_PROFILE_ACCESS_TOKEN and GOOGLE_BUSINESS_PROFILE_LOCATION_NAME for a location you own or are authorized to manage, then verify the connection.",
    );
  }
  if (!/^accounts\/[^/]+\/locations\/[^/]+$/.test(locationName)) {
    throw new Error(
      "GOOGLE_BUSINESS_PROFILE_LOCATION_NAME must use accounts/{accountId}/locations/{locationId}.",
    );
  }
  return { accessToken, locationName };
}


export async function getGoogleBusinessProfilePost(
  postName: string,
  credential?: GoogleBusinessProfileCredential,
) {
  const { accessToken, locationName } = googleBusinessProfileCredentials(credential);
  const prefix = `${locationName}/localPosts/`;
  const exactName = String(postName || "").replace(/^\/+|\/+$/g, "");
  if (!exactName.startsWith(prefix) || exactName.slice(prefix.length).includes("/")) {
    throw new Error("The selected local post does not belong to the configured Google Business Profile location.");
  }
  const response = await checkedFetch(
    `https://mybusiness.googleapis.com/v4/${exactName}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "X-GOOG-API-FORMAT-VERSION": "2",
      },
    },
    "Google Business Profile",
  );
  const payload = (await response.json()) as {
    name?: string;
    languageCode?: string;
    summary?: string;
    topicType?: string;
    state?: string;
    createTime?: string;
    updateTime?: string;
    searchUrl?: string;
    callToAction?: { actionType?: string; url?: string };
  };
  if (!payload.name) throw new Error("Google Business Profile verification did not return the requested local post.");
  return {
    name: payload.name,
    languageCode: payload.languageCode || "",
    summary: payload.summary || "",
    topicType: payload.topicType || "",
    state: payload.state || "",
    createTime: payload.createTime || "",
    updateTime: payload.updateTime || "",
    searchUrl: safeWordPressLink(payload.searchUrl, ""),
    callToAction: payload.callToAction || null,
    observedAt: new Date().toISOString(),
    source: "Google Business Profile API GET",
  };
}

export async function getGoogleBusinessProfileReview(
  reviewName: string,
  credential?: GoogleBusinessProfileCredential,
) {
  const { accessToken, locationName } = googleBusinessProfileCredentials(credential);
  const prefix = `${locationName}/reviews/`;
  const exactName = String(reviewName || "").replace(/^\/+|\/+$/g, "");
  if (!exactName.startsWith(prefix) || exactName.slice(prefix.length).includes("/")) {
    throw new Error("The selected review does not belong to the configured Google Business Profile location.");
  }
  const response = await checkedFetch(
    `https://mybusiness.googleapis.com/v4/${exactName}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "X-GOOG-API-FORMAT-VERSION": "2",
      },
    },
    "Google Business Profile",
  );
  const payload = (await response.json()) as {
    name?: string;
    reviewId?: string;
    updateTime?: string;
    reviewReply?: { comment?: string; updateTime?: string };
  };
  if (!payload.name) throw new Error("Google Business Profile verification did not return the requested review.");
  return {
    name: payload.name,
    reviewId: payload.reviewId || payload.name.split("/").pop() || "",
    updateTime: payload.updateTime || "",
    replyComment: payload.reviewReply?.comment || "",
    replyUpdateTime: payload.reviewReply?.updateTime || "",
    observedAt: new Date().toISOString(),
    source: "Google Business Profile API GET",
  };
}

export async function syncGoogleBusinessProfileReviews(
  credential?: GoogleBusinessProfileCredential,
): Promise<GoogleBusinessProfileReviewSyncResult> {
  const { accessToken, locationName } = googleBusinessProfileCredentials(credential);
  const reviews: GoogleBusinessProfileReviewRecord[] = [];
  let pageToken = "";
  let averageRating: number | null = null;
  let totalReviewCount = 0;
  const maximumPages = 5;
  for (let page = 0; page < maximumPages; page += 1) {
    const params = new URLSearchParams({
      pageSize: "50",
      orderBy: "updateTime desc",
      ...(pageToken ? { pageToken } : {}),
    });
    const response = await checkedFetch(
      `https://mybusiness.googleapis.com/v4/${locationName}/reviews?${params}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "X-GOOG-API-FORMAT-VERSION": "2",
        },
      },
      "Google Business Profile",
    );
    const payload = (await response.json()) as {
      reviews?: GoogleBusinessProfileReviewRecord[];
      averageRating?: number;
      totalReviewCount?: number;
      nextPageToken?: string;
    };
    if (typeof payload.averageRating === "number") {
      averageRating = payload.averageRating;
    }
    if (typeof payload.totalReviewCount === "number") {
      totalReviewCount = payload.totalReviewCount;
    }
    for (const review of payload.reviews || []) {
      if (
        review.name?.startsWith(`${locationName}/reviews/`) &&
        !review.name.slice(`${locationName}/reviews/`.length).includes("/")
      ) {
        reviews.push(review);
      }
    }
    pageToken = payload.nextPageToken || "";
    if (!pageToken) break;
  }
  return {
    reviews,
    averageRating,
    totalReviewCount,
    truncated: Boolean(pageToken),
    observedAt: new Date().toISOString(),
    locationName,
    source: "Google Business Profile API",
  };
}

export async function publishGoogleBusinessProfileReviewReply(
  reviewName: string,
  comment: string,
  credential?: GoogleBusinessProfileCredential,
): Promise<GoogleBusinessProfileReviewReplyResult> {
  const { accessToken, locationName } = googleBusinessProfileCredentials(credential);
  const prefix = `${locationName}/reviews/`;
  const reviewId = reviewName.startsWith(prefix)
    ? reviewName.slice(prefix.length)
    : "";
  if (!reviewId || reviewId.includes("/")) {
    throw new Error(
      "The selected review does not belong to the configured Google Business Profile location.",
    );
  }
  const exactComment = comment.replace(/\r\n?/g, "\n").trim();
  const bytes = new TextEncoder().encode(exactComment).byteLength;
  if (!exactComment || bytes > 4_096) {
    throw new Error("A Google review reply must contain 1–4096 UTF-8 bytes.");
  }
  const response = await checkedFetch(
    `https://mybusiness.googleapis.com/v4/${reviewName}/reply`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "X-GOOG-API-FORMAT-VERSION": "2",
      },
      body: JSON.stringify({ comment: exactComment }),
    },
    "Google Business Profile",
  );
  const payload = (await response.json()) as {
    comment?: string;
    updateTime?: string;
    reviewReplyState?: string;
    policyViolation?: string;
  };
  if (!payload.comment || !payload.updateTime) {
    throw new Error(
      "Google Business Profile did not return the persisted review reply. Growth OS recorded no confirmed publication.",
    );
  }
  return {
    comment: payload.comment,
    updateTime: payload.updateTime,
    reviewReplyState: payload.reviewReplyState || "REVIEW_REPLY_STATE_UNSPECIFIED",
    policyViolation: payload.policyViolation || "",
    source: "Google Business Profile API",
  };
}

export async function publishGoogleBusinessProfilePost(
  input: GoogleBusinessProfilePostInput,
  credential?: GoogleBusinessProfileCredential,
): Promise<GoogleBusinessProfilePostResult> {
  const { accessToken, locationName } = googleBusinessProfileCredentials(credential);
  const response = await checkedFetch(
    `https://mybusiness.googleapis.com/v4/${locationName}/localPosts`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "X-GOOG-API-FORMAT-VERSION": "2",
      },
      body: JSON.stringify(input),
    },
    "Google Business Profile",
  );
  const payload = (await response.json()) as {
    name?: string;
    searchUrl?: string;
    state?: string;
    createTime?: string;
  };
  if (!payload.name) {
    throw new Error(
      "Google Business Profile did not return a local-post identifier. Growth OS recorded no publication.",
    );
  }
  return {
    id: payload.name.split("/").pop() || payload.name,
    name: payload.name,
    searchUrl: safeWordPressLink(payload.searchUrl, ""),
    state: payload.state || "PROCESSING",
    createdAt: payload.createTime || new Date().toISOString(),
    source: "Google Business Profile API",
  };
}

export async function publishWordPressDraft(
  input: WordPressDraftInput,
): Promise<WordPressDraftResult> {
  const wordpressUrl = runtimeValue("WORDPRESS_URL");
  const username = runtimeValue("WORDPRESS_USERNAME");
  const password = runtimeValue("WORDPRESS_APPLICATION_PASSWORD");
  if (!wordpressUrl || !username || !password) {
    throw new Error(
      "WordPress is not configured. Add WORDPRESS_URL, WORDPRESS_USERNAME and WORDPRESS_APPLICATION_PASSWORD, then verify the connection.",
    );
  }
  const root = normalizedUrl(wordpressUrl).replace(/\/$/, "");
  const response = await checkedFetch(
    `${root}/wp-json/wp/v2/posts`,
    {
      method: "POST",
      headers: {
        Authorization: basicAuthorization(username, password),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: input.title,
        content: input.content,
        excerpt: input.excerpt,
        // This workflow deliberately cannot make a public post. Publication
        // remains a separate editorial decision inside WordPress.
        status: "draft",
      }),
    },
    "WordPress",
  );
  const payload = (await response.json()) as {
    id?: number | string;
    link?: string;
    status?: string;
    modified_gmt?: string;
  };
  if (payload.id === undefined || payload.status !== "draft") {
    throw new Error(
      "WordPress did not confirm a draft. Growth OS recorded no delivery.",
    );
  }
  return {
    id: String(payload.id),
    link: safeWordPressLink(payload.link, root),
    status: "draft",
    modifiedAt: payload.modified_gmt || new Date().toISOString(),
    source: "WordPress REST API",
  };
}


export async function getWordPressPost(postId: string) {
  const wordpressUrl = runtimeValue("WORDPRESS_URL");
  const username = runtimeValue("WORDPRESS_USERNAME");
  const password = runtimeValue("WORDPRESS_APPLICATION_PASSWORD");
  const safeId = String(postId || "").trim();
  if (!wordpressUrl || !username || !password) {
    throw new Error(
      "WordPress is not configured. Add WORDPRESS_URL, WORDPRESS_USERNAME and WORDPRESS_APPLICATION_PASSWORD, then verify the connection.",
    );
  }
  if (!safeId || !/^\d+$/.test(safeId)) throw new Error("A concrete WordPress post ID is required for verification.");
  const root = normalizedUrl(wordpressUrl).replace(/\/$/, "");
  const response = await checkedFetch(
    `${root}/wp-json/wp/v2/posts/${encodeURIComponent(safeId)}?context=edit`,
    {
      method: "GET",
      headers: { Authorization: basicAuthorization(username, password) },
    },
    "WordPress",
  );
  const payload = (await response.json()) as {
    id?: number | string;
    link?: string;
    status?: string;
    modified_gmt?: string;
    title?: { raw?: string; rendered?: string };
    content?: { raw?: string; rendered?: string };
    excerpt?: { raw?: string; rendered?: string };
  };
  if (payload.id === undefined) throw new Error("WordPress verification did not return the requested post.");
  return {
    id: String(payload.id),
    link: safeWordPressLink(payload.link, root),
    status: payload.status || "",
    modifiedAt: payload.modified_gmt || "",
    title: String(payload.title?.raw ?? payload.title?.rendered ?? ""),
    content: String(payload.content?.raw ?? payload.content?.rendered ?? ""),
    excerpt: String(payload.excerpt?.raw ?? payload.excerpt?.rendered ?? ""),
    observedAt: new Date().toISOString(),
    source: "WordPress REST API GET",
  };
}

function safeWordPressLink(value: unknown, fallbackRoot: string) {
  if (typeof value !== "string" || !value.trim()) return fallbackRoot;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol)
      ? url.toString()
      : fallbackRoot;
  } catch {
    return fallbackRoot;
  }
}
