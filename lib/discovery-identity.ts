// Shared by browser capture and server persistence. A brand/domain is not a location.
export type DiscoveryObservation = {
  name: string; category: string; city: string; country: string; address: string;
  phone: string; website: string; placeId: string; mapsUrl: string; sourceUrl: string;
  observedAt: string; rating: number | null; reviewCount: number | null;
  websiteState: string; identityUncertainty: string;
  socialProfiles?:string[];
};
const text = (value: unknown, max = 500) => typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
const normalized = (value: unknown) => text(value).normalize("NFKC").toLocaleLowerCase("lt");
const publicUrl = (value: unknown) => {
  try { const url = new URL(text(value)); return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : ""; } catch { return ""; }
};
const number = (value: unknown) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;

export function normalizeDiscoveryObservation(raw: Record<string, unknown>, market: { category?: string; city?: string; country?: string } = {}, receivedAt = new Date().toISOString()): DiscoveryObservation {
  const observed = raw.observedAt ?? raw.capturedAt;
  const date = observed ? new Date(typeof observed === "number" ? observed : String(observed)) : null;
  const website = publicUrl(raw.website || raw.mapsWebsite);
  const placeId = text(raw.placeId || raw.place_id, 300);
  const sourceUrl = publicUrl(raw.sourceUrl);
  const mapsSource = (() => { try { const url = new URL(sourceUrl); return /(^|\.)google\.(com|lt|co\.uk)$/.test(url.hostname) && (url.pathname.includes('/maps/place/') || url.searchParams.has('cid') || url.searchParams.has('query_place_id')) ? sourceUrl : ''; } catch { return ''; } })();
  const mapsUrl = publicUrl(raw.mapsUrl) || mapsSource;
  const address = text(raw.address, 300);
  const knownStates = ["observed-working", "observed-unreachable", "not-listed-on-observed-profile", "unknown", "not-checked", "observed-url"];
  return {
    name: text(raw.name, 180), category: text(raw.category || market.category, 160) || "Maps discovery",
    city: text(raw.city || market.city, 120), country: text(raw.country || market.country, 120), address,
    phone: text(raw.phone, 80), website, placeId, mapsUrl, sourceUrl: publicUrl(raw.sourceUrl) || mapsUrl,
    ...(Array.isArray(raw.socialProfiles)?{socialProfiles:[...new Set(raw.socialProfiles.slice(0,24).map(publicUrl).filter(Boolean))]}:{}),
    observedAt: date && Number.isFinite(date.getTime()) ? date.toISOString() : receivedAt,
    rating: number(raw.rating), reviewCount: number(raw.reviewCount),
    websiteState: knownStates.includes(String(raw.websiteState)) ? String(raw.websiteState) : website ? "observed-url" : "unknown",
    identityUncertainty: text(raw.identityUncertainty, 500) || (!placeId && !mapsUrl && !address ? "Location not independently anchored; confirm the exact business." : "Awaiting operator confirmation."),
  };
}

/** An OpenStreetMap element (node, way or relation) anchors a mapped place the way a Maps place id does. */
export function osmElementOf(sourceUrl: unknown): string {
  try {
    const url = new URL(text(sourceUrl));
    return url.protocol === "https:" && url.hostname === "www.openstreetmap.org" && /^\/(node|way|relation)\/[1-9]\d{0,15}$/.test(url.pathname) && !url.search ? url.pathname.slice(1) : "";
  } catch { return ""; }
}

export function discoveryIdentityKey(candidate: Partial<DiscoveryObservation>): string {
  if (candidate.placeId) return `maps-place:${candidate.placeId}`;
  if (candidate.mapsUrl) return `maps-url:${candidate.mapsUrl}`;
  const osm = osmElementOf(candidate.sourceUrl);
  if (osm) return `osm:${osm}`;
  if (candidate.name && candidate.address) return `location:${JSON.stringify([candidate.name, candidate.country, candidate.city, candidate.address].map(normalized))}`;
  return "";
}

// Weak observations can be retried/deduplicated, but never establish a confirmed identity.
export function discoveryObservationKey(candidate: Partial<DiscoveryObservation>): string {
  return discoveryIdentityKey(candidate) || `unconfirmed:${JSON.stringify([candidate.name, candidate.country, candidate.city, candidate.address, candidate.phone, candidate.website].map(normalized))}`;
}

export function sameBusinessLocation(a: Partial<DiscoveryObservation>, b: Partial<DiscoveryObservation>): boolean {
  if (a.placeId && b.placeId) return a.placeId === b.placeId;
  if (a.mapsUrl && b.mapsUrl) return a.mapsUrl === b.mapsUrl;
  const osmA = osmElementOf(a.sourceUrl), osmB = osmElementOf(b.sourceUrl);
  if (osmA && osmB) return osmA === osmB;
  for (const field of ["country", "city", "address"] as const) {
    if (a[field] && b[field] && normalized(a[field]) !== normalized(b[field])) return false;
  }
  if (!a.name || normalized(a.name) !== normalized(b.name)) return false;
  if (a.address && b.address) return normalized(a.address) === normalized(b.address);
  return false;
}

export function readDiscoveryObservation(json: string): Partial<DiscoveryObservation> {
  try { const value = JSON.parse(json); return value && typeof value === "object" && !Array.isArray(value) ? value : {}; } catch { return {}; }
}
