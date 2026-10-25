import type { BusinessLookupPlan } from "./types";

const googleMapsHost =
  /^(?:www\.|maps\.)?google\.(?:com|[a-z]{2}|com\.[a-z]{2}|co\.[a-z]{2})$/i;

function compact(value: unknown, limit: number) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

export function cleanBusinessLookupCompanyName(value: unknown) {
  return compact(value, 180)
    .replace(
      /&(?:quot|apos|ldquo|rdquo|bdquo|laquo|raquo|#0*34|#0*39);/gi,
      " ",
    )
    .replace(/["“”„‟«»‹›'’‘`‛❛❜❝❞]+/g, " ")
    .replace(/[,:;|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeBusinessLookupMapsUrl(rawUrl: unknown) {
  const value = compact(rawUrl, 2_000);
  if (!value) return "";
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("Paste a complete HTTPS Google Maps URL.");
  }
  const isGoogleMaps =
    googleMapsHost.test(parsed.hostname) && /^\/maps(?:\/|$)/i.test(parsed.pathname);
  const isGoogleShortLink =
    (parsed.hostname.toLowerCase() === "maps.app.goo.gl" &&
      parsed.pathname.length > 1) ||
    (parsed.hostname.toLowerCase() === "goo.gl" &&
      /^\/maps\//i.test(parsed.pathname));
  if (parsed.protocol !== "https:" || (!isGoogleMaps && !isGoogleShortLink)) {
    throw new Error(
      "Use a Google Maps listing/search URL or a Google Maps share link.",
    );
  }
  parsed.hash = "";
  return parsed.toString();
}

export function normalizeBusinessLookupSourceUrl(rawUrl: unknown) {
  const value = compact(rawUrl, 2_000);
  if (!value) return "";
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("Paste a complete public HTTPS business, Facebook, Instagram, or Google Maps URL.");
  }
  const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
  const privateIpv4 = /^(?:10\.|127\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host);
  if (
    !["http:", "https:"].includes(parsed.protocol) ||
    !parsed.hostname ||
    parsed.username ||
    parsed.password ||
    host === "localhost" ||
    host === "::1" ||
    host.endsWith(".local") ||
    privateIpv4
  ) {
    throw new Error("Use a public business, Facebook, Instagram, or Google Maps URL without login details.");
  }
  parsed.hash = "";
  return parsed.toString();
}

export function businessLookupSearchUrl(name: string, city = "", country = "") {
  const query = [
    cleanBusinessLookupCompanyName(name),
    compact(city, 100),
    compact(country, 100),
  ]
    .filter(Boolean)
    .join(", ");
  if (!query) throw new Error("Enter a company name or paste a Google Maps URL.");
  return `https://www.google.com/maps/search/?${new URLSearchParams({
    api: "1",
    query,
  }).toString()}`;
}

export function prepareBusinessLookup(input: {
  companyName?: unknown;
  mapsUrl?: unknown;
  sourceUrl?: unknown;
  city?: unknown;
  country?: unknown;
}): BusinessLookupPlan {
  const companyName = cleanBusinessLookupCompanyName(input.companyName);
  const city = compact(input.city, 100);
  const country = compact(input.country, 100);
  const suppliedUrl = compact(input.sourceUrl || input.mapsUrl, 2_000);
  let suppliedMapsUrl = "";
  let suppliedSourceUrl = "";
  if (suppliedUrl) {
    try {
      suppliedMapsUrl = normalizeBusinessLookupMapsUrl(suppliedUrl);
    } catch {
      suppliedSourceUrl = normalizeBusinessLookupSourceUrl(suppliedUrl);
    }
  }
  if (!companyName && !suppliedMapsUrl && !suppliedSourceUrl) {
    throw new Error("Enter a company name or paste a public business/Google Maps URL.");
  }
  const mapsUrl =
    suppliedMapsUrl ||
    (companyName ? businessLookupSearchUrl(companyName, city, country) : "");
  return {
    mode: suppliedMapsUrl ? "maps-url" : suppliedSourceUrl ? "source-url" : "name-search",
    companyName,
    city,
    country,
    query: suppliedMapsUrl
      ? "Exact operator-supplied Google Maps target"
      : suppliedSourceUrl
        ? "Operator-supplied public business source; Scout resolves its name to live Maps candidates"
      : [companyName, city, country].filter(Boolean).join(", "),
    mapsUrl,
    sourceUrl: suppliedSourceUrl,
    evidenceState: "not-measured",
    source: "Growth OS live Google Maps browser handoff",
    message: suppliedMapsUrl
      ? "Growth OS will resolve this Maps URL. A listing URL scans that exact business; a search URL returns observed candidates for explicit selection."
      : suppliedSourceUrl
        ? "Scout will read only publicly visible identity/contact signals from the supplied URL, open a live Maps name search, and require an explicit business match. Enter the company name too if the social platform hides its page title."
      : "Growth OS will open this quote-free live Maps name search. One unique exact-name result can be identity-locked for read-only Rekvizitai research; ambiguous results still require your selection.",
  };
}
