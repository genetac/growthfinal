import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { evidenceClaims } from "@/db/schema";
import type { CanonicalEvidenceInput } from "./canonical-evidence";

export type EntityConsistencyStatus = "MATCH" | "MISMATCH" | "MISSING" | "UNKNOWN";

type EvidenceRow = typeof evidenceClaims.$inferSelect;

type EvidenceSide = {
  label: string;
  values: unknown[];
  providers: string[];
  claimIds: string[];
  sourceUrls: string[];
};

export type EntityConsistencyComparison = {
  id: string;
  dimension: string;
  status: EntityConsistencyStatus;
  left: EvidenceSide;
  right: EvidenceSide;
  normalization: string;
  note: string;
  evidenceClaimIds: string[];
};

export type EntityConsistencyBundle = {
  schemaVersion: "1.0";
  runId: string;
  generatedAt: string;
  comparisons: EntityConsistencyComparison[];
  counts: Record<EntityConsistencyStatus, number>;
  boundary: string;
};

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function text(value: unknown) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function valuesFor(rows: EvidenceRow[], field: string, input: { provider?: string; scanId?: string } = {}) {
  return rows
    .filter((row) => row.field === field)
    .filter((row) => !input.provider || row.provider === input.provider)
    .filter((row) => !input.scanId || row.scanId === input.scanId)
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
}

function side(label: string, rows: EvidenceRow[], projector: (value: unknown) => unknown = (value) => value): EvidenceSide {
  const values: unknown[] = [];
  const providers = new Set<string>();
  const claimIds: string[] = [];
  const sourceUrls = new Set<string>();
  const seen = new Set<string>();
  for (const row of rows) {
    const raw = parseJson<unknown>(row.valueJson, row.valueText);
    const projected = projector(raw);
    const list = Array.isArray(projected) ? projected : projected === null || projected === undefined || projected === "" ? [] : [projected];
    for (const item of list) {
      const key = JSON.stringify(item);
      if (seen.has(key)) continue;
      seen.add(key);
      values.push(item);
    }
    providers.add(row.provider);
    claimIds.push(row.id);
    if (row.sourceUrl) sourceUrls.add(row.sourceUrl);
  }
  return {
    label,
    values,
    providers: [...providers],
    claimIds: [...new Set(claimIds)],
    sourceUrls: [...sourceUrls],
  };
}

function ascii(value: unknown) {
  return text(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function normalizeName(value: unknown) {
  return ascii(value)
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizePhone(value: unknown) {
  let digits = text(value).replace(/\D/g, "");
  if (digits.length === 9 && digits.startsWith("8")) digits = `370${digits.slice(1)}`;
  if (digits.length === 8 && digits.startsWith("6")) digits = `370${digits}`;
  return digits;
}

function normalizeDomain(value: unknown) {
  const raw = text(value);
  if (!raw) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return url.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function normalizeSocial(value: unknown) {
  const raw = text(value);
  if (!raw) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const path = url.pathname.replace(/\/+$/, "").toLowerCase();
    return `${host}${path}`;
  } catch {
    return "";
  }
}

function normalizeAddress(value: unknown) {
  const normalized = ascii(value)
    .replace(/\b(g|g-v|gatve)\.?\b/g, " gatve ")
    .replace(/\b(pr|prospektas)\.?\b/g, " prospektas ")
    .replace(/\b(pl|plentas)\.?\b/g, " plentas ")
    .replace(/\b(lt|lietuva|lithuania)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const tokens = [...new Set(normalized.split(" ").filter(Boolean))];
  const numberTokens = tokens.filter((token) => /\d/.test(token));
  return { normalized, tokens, numberTokens };
}

function addressEqual(a: unknown, b: unknown) {
  const left = normalizeAddress(a);
  const right = normalizeAddress(b);
  if (!left.normalized || !right.normalized) return false;
  if (left.normalized === right.normalized) return true;
  if (left.numberTokens.length && right.numberTokens.length) {
    if (left.numberTokens.join("|") !== right.numberTokens.join("|")) return false;
  }
  const leftSet = new Set(left.tokens);
  const rightSet = new Set(right.tokens);
  const intersection = [...leftSet].filter((token) => rightSet.has(token)).length;
  const union = new Set([...leftSet, ...rightSet]).size;
  return union > 0 && intersection / union >= 0.85;
}

const DAY_CODES: Array<[RegExp, string]> = [
  [/\b(?:monday|mon|pirmadienis|pirm)\b/i, "mo"],
  [/\b(?:tuesday|tue|antradienis|antr)\b/i, "tu"],
  [/\b(?:wednesday|wed|treciadienis|treciadienis|trec)\b/i, "we"],
  [/\b(?:thursday|thu|ketvirtadienis|ketv)\b/i, "th"],
  [/\b(?:friday|fri|penktadienis|penkt)\b/i, "fr"],
  [/\b(?:saturday|sat|sestadienis|sest)\b/i, "sa"],
  [/\b(?:sunday|sun|sekmadienis|sekm)\b/i, "su"],
];

function normalizeHours(values: unknown[]) {
  const rows: string[] = [];
  for (const raw of values) {
    const value = ascii(raw).replace(/[–—]/g, "-");
    const segments = value.split(/[\n;|]+/).map((item) => item.trim()).filter(Boolean);
    for (const segment of segments) {
      const dayMatches = DAY_CODES.filter(([pattern]) => pattern.test(segment)).map(([, code]) => code);
      const times = [...segment.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)].map((match) => `${match[1].padStart(2, "0")}:${match[2]}`);
      const closed = /\b(?:closed|uzdaryta|nedirba)\b/i.test(segment);
      if (!dayMatches.length || (!closed && times.length < 2)) continue;
      for (const day of dayMatches) rows.push(`${day}:${closed ? "closed" : `${times[0]}-${times[1]}`}`);
    }
  }
  return [...new Set(rows)].sort();
}

function scalarMatch(leftValues: unknown[], rightValues: unknown[], normalizer: (value: unknown) => string) {
  const left = leftValues.map(normalizer).filter(Boolean);
  const right = rightValues.map(normalizer).filter(Boolean);
  if (!left.length && !right.length) return "UNKNOWN" as const;
  if (!left.length || !right.length) return "MISSING" as const;
  return left.some((value) => right.includes(value)) ? "MATCH" as const : "MISMATCH" as const;
}

function addressMatch(leftValues: unknown[], rightValues: unknown[]) {
  const left = leftValues.filter((value) => text(value));
  const right = rightValues.filter((value) => text(value));
  if (!left.length && !right.length) return "UNKNOWN" as const;
  if (!left.length || !right.length) return "MISSING" as const;
  return left.some((a) => right.some((b) => addressEqual(a, b))) ? "MATCH" as const : "MISMATCH" as const;
}

function hoursMatch(leftValues: unknown[], rightValues: unknown[]) {
  const leftRaw = leftValues.filter((value) => text(value));
  const rightRaw = rightValues.filter((value) => text(value));
  if (!leftRaw.length && !rightRaw.length) return "UNKNOWN" as const;
  if (!leftRaw.length || !rightRaw.length) return "MISSING" as const;
  const left = normalizeHours(leftRaw);
  const right = normalizeHours(rightRaw);
  if (!left.length || !right.length) return "UNKNOWN" as const;
  return JSON.stringify(left) === JSON.stringify(right) ? "MATCH" as const : "MISMATCH" as const;
}

function comparison(input: {
  id: string;
  dimension: string;
  left: EvidenceSide;
  right: EvidenceSide;
  status: EntityConsistencyStatus;
  normalization: string;
  note: string;
}): EntityConsistencyComparison {
  return {
    ...input,
    evidenceClaimIds: [...new Set([...input.left.claimIds, ...input.right.claimIds])],
  };
}

function businessEntityRows(rows: EvidenceRow[], scanId?: string) {
  const candidates = valuesFor(rows, "website.schema.entity", { scanId });
  const preferred = candidates.filter((row) => {
    const value = parseJson<Record<string, unknown>>(row.valueJson, {});
    const types = Array.isArray(value.types) ? value.types.map((item) => String(item).toLowerCase()) : [];
    return types.some((type) =>
      /localbusiness|organization|restaurant|store|professionalservice|medicalbusiness|foodestablishment|corporation|dentist|legalservice|homeandconstructionbusiness|healthandbeautybusiness|automotivebusiness/i.test(type),
    );
  });
  return preferred;
}

function schemaPropertySide(label: string, rows: EvidenceRow[], property: string): EvidenceSide {
  return side(label, rows, (value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return [];
    const record = value as Record<string, unknown>;
    const raw = record[property];
    return Array.isArray(raw) ? raw : raw === null || raw === undefined || raw === "" ? [] : [raw];
  });
}

function sameAsStatus(website: EvidenceSide, schema: EvidenceSide) {
  const left = website.values.map(normalizeSocial).filter(Boolean);
  const right = schema.values.map(normalizeSocial).filter(Boolean);
  if (!left.length && !right.length) return "UNKNOWN" as const;
  if (!left.length) return "UNKNOWN" as const;
  if (!right.length) return "MISSING" as const;
  const covered = left.filter((value) => right.includes(value)).length;
  return covered === left.length ? "MATCH" as const : "MISMATCH" as const;
}

export function buildEntityConsistencyBundle(input: {
  rows: EvidenceRow[];
  runId: string;
  websiteScanId?: string;
  generatedAt?: string;
}): EntityConsistencyBundle {
  const generatedAt = input.generatedAt || new Date().toISOString();
  const mapsName = side("Google Maps name", valuesFor(input.rows, "identity.name", { provider: "google-maps" }));
  const mapsPhone = side("Google Maps phone", valuesFor(input.rows, "identity.phone", { provider: "google-maps" }));
  const mapsAddress = side("Google Maps address", valuesFor(input.rows, "identity.address", { provider: "google-maps" }));
  const mapsHours = side("Google Maps opening hours", valuesFor(input.rows, "local.openingHours", { provider: "google-maps" }));
  const mapsDomain = side("Google Maps declared website", valuesFor(input.rows, "identity.domain", { provider: "google-maps" }));

  const websiteRows = (field: string) => input.websiteScanId ? valuesFor(input.rows, field, { scanId: input.websiteScanId }) : [];
  const websiteName = side("Website explicit site name", websiteRows("website.entity.siteName"));
  const websitePhone = side("Website observed phone", websiteRows("website.contact.phone"));
  const websiteAddress = side("Website explicit address", websiteRows("website.entity.address"));
  const websiteHours = side("Website explicit opening hours", websiteRows("website.entity.openingHours"));
  const websiteSocial = side("Website observed social profiles", websiteRows("website.entity.socialProfile"));
  const websiteFinalUrl = side("Observed website URL", websiteRows("website.finalUrl"));

  const schemaRows = input.websiteScanId ? businessEntityRows(input.rows, input.websiteScanId) : [];
  const schemaName = schemaPropertySide("JSON-LD business name", schemaRows, "name");
  const schemaPhone = schemaPropertySide("JSON-LD telephone", schemaRows, "telephone");
  const schemaAddress = schemaPropertySide("JSON-LD address", schemaRows, "address");
  const schemaHours = schemaPropertySide("JSON-LD opening hours", schemaRows, "openingHours");
  const schemaUrl = schemaPropertySide("JSON-LD business URL", schemaRows, "url");
  const schemaSameAs = schemaPropertySide("JSON-LD sameAs", schemaRows, "sameAs");
  const schemaDescription = schemaPropertySide("JSON-LD description", schemaRows, "description");
  const schemaTypes = schemaPropertySide("JSON-LD @type", schemaRows, "types");

  const comparisons: EntityConsistencyComparison[] = [
    comparison({ id: "name.maps-vs-website", dimension: "Business name · Maps ↔ website", left: mapsName, right: websiteName, status: scalarMatch(mapsName.values, websiteName.values, normalizeName), normalization: "Unicode-folded lowercase name with punctuation collapsed; legal/public brand aliases are not invented.", note: "MATCH requires an explicit website site-name observation; an H1 is not silently treated as the company name." }),
    comparison({ id: "name.maps-vs-schema", dimension: "Business name · Maps ↔ JSON-LD", left: mapsName, right: schemaName, status: scalarMatch(mapsName.values, schemaName.values, normalizeName), normalization: "Unicode-folded lowercase name with punctuation collapsed.", note: "Public brand and structured entity name are compared literally after normalization." }),
    comparison({ id: "name.website-vs-schema", dimension: "Business name · website ↔ JSON-LD", left: websiteName, right: schemaName, status: scalarMatch(websiteName.values, schemaName.values, normalizeName), normalization: "Unicode-folded lowercase name with punctuation collapsed.", note: "Only an explicit website site-name observation is used as the visible-site identity side." }),
    comparison({ id: "phone.maps-vs-website", dimension: "Phone · Maps ↔ website", left: mapsPhone, right: websitePhone, status: scalarMatch(mapsPhone.values, websitePhone.values, normalizePhone), normalization: "Digits only; Lithuanian 8/6-prefixed local forms normalize to +370 where unambiguous.", note: "Only actually observed click-to-call/public website numbers are compared." }),
    comparison({ id: "phone.maps-vs-schema", dimension: "Phone · Maps ↔ JSON-LD", left: mapsPhone, right: schemaPhone, status: scalarMatch(mapsPhone.values, schemaPhone.values, normalizePhone), normalization: "Digits only with conservative Lithuanian normalization.", note: "Schema telephone is read only from valid JSON-LD." }),
    comparison({ id: "phone.website-vs-schema", dimension: "Phone · website ↔ JSON-LD", left: websitePhone, right: schemaPhone, status: scalarMatch(websitePhone.values, schemaPhone.values, normalizePhone), normalization: "Digits only with conservative Lithuanian normalization.", note: "Checks whether the website's observed public phone and structured telephone agree." }),
    comparison({ id: "address.maps-vs-website", dimension: "Address · Maps ↔ website", left: mapsAddress, right: websiteAddress, status: addressMatch(mapsAddress.values, websiteAddress.values), normalization: "Unicode-folded address tokens, common Lithuanian street abbreviations normalized, numeric address tokens must agree, ≥85% token overlap for MATCH.", note: "Website address must come from an explicit <address> block; free text is not guessed as an address." }),
    comparison({ id: "address.maps-vs-schema", dimension: "Address · Maps ↔ JSON-LD", left: mapsAddress, right: schemaAddress, status: addressMatch(mapsAddress.values, schemaAddress.values), normalization: "Structured address object rendered to street/locality/region/postcode/country and compared with conservative token matching.", note: "A differing house number prevents MATCH." }),
    comparison({ id: "address.website-vs-schema", dimension: "Address · website ↔ JSON-LD", left: websiteAddress, right: schemaAddress, status: addressMatch(websiteAddress.values, schemaAddress.values), normalization: "Same conservative address-token comparison.", note: "Checks explicit visible <address> evidence against JSON-LD address." }),
    comparison({ id: "hours.maps-vs-website", dimension: "Opening hours · Maps ↔ website", left: mapsHours, right: websiteHours, status: hoursMatch(mapsHours.values, websiteHours.values), normalization: "Only weekday + 24-hour HH:MM intervals that can be deterministically parsed are compared.", note: "If one side uses a format that cannot be safely normalized, status is UNKNOWN rather than a guessed mismatch." }),
    comparison({ id: "hours.maps-vs-schema", dimension: "Opening hours · Maps ↔ JSON-LD", left: mapsHours, right: schemaHours, status: hoursMatch(mapsHours.values, schemaHours.values), normalization: "Weekday/open/close intervals from Maps text and JSON-LD openingHours/openingHoursSpecification.", note: "No AI conversion is used." }),
    comparison({ id: "hours.website-vs-schema", dimension: "Opening hours · website ↔ JSON-LD", left: websiteHours, right: schemaHours, status: hoursMatch(websiteHours.values, schemaHours.values), normalization: "Weekday/open/close intervals only when both sides are deterministically parseable.", note: "Unparseable human text remains UNKNOWN." }),
    comparison({ id: "domain.maps-vs-website", dimension: "Website domain · Maps ↔ observed site", left: mapsDomain, right: websiteFinalUrl, status: scalarMatch(mapsDomain.values, websiteFinalUrl.values, normalizeDomain), normalization: "Hostname comparison; scheme, path and www prefix ignored.", note: "Confirms that the site actually fetched by Growth OS is the domain declared on Maps." }),
    comparison({ id: "domain.maps-vs-schema", dimension: "Website domain · Maps ↔ JSON-LD", left: mapsDomain, right: schemaUrl, status: scalarMatch(mapsDomain.values, schemaUrl.values, normalizeDomain), normalization: "Hostname comparison; scheme, path and www prefix ignored.", note: "A Google-search website suggestion is not upgraded to a confirmed Maps website for this comparison." }),
    comparison({ id: "domain-website-vs-schema", dimension: "Website domain · observed site ↔ JSON-LD", left: websiteFinalUrl, right: schemaUrl, status: scalarMatch(websiteFinalUrl.values, schemaUrl.values, normalizeDomain), normalization: "Hostname comparison; scheme, path and www prefix ignored.", note: "Compares the actually fetched website with the structured entity URL." }),
    comparison({ id: "sameas.website-vs-schema", dimension: "Social identity · website links ↔ JSON-LD sameAs", left: websiteSocial, right: schemaSameAs, status: sameAsStatus(websiteSocial, schemaSameAs), normalization: "Social hostname + normalized profile path; tracking/query fragments ignored.", note: "MATCH means every observed website social profile is represented in sameAs. Absence of observable website social links remains UNKNOWN." }),
    comparison({ id: "schema.business-entity", dimension: "Structured business entity present", left: websiteFinalUrl, right: schemaTypes, status: websiteFinalUrl.values.length ? (schemaRows.length ? "MATCH" : "MISSING") : "UNKNOWN", normalization: "Valid JSON-LD only.", note: "MATCH means at least one business/organization-like JSON-LD entity was parsed. It does not claim rich-result eligibility or ranking impact." }),
    comparison({ id: "schema.local-business-type", dimension: "Local-business structured type present", left: websiteFinalUrl, right: schemaTypes, status: websiteFinalUrl.values.length ? (schemaTypes.values.some((value) => /localbusiness|restaurant|store|professionalservice|medicalbusiness|foodestablishment|dentist|legalservice|homeandconstructionbusiness|healthandbeautybusiness|automotivebusiness/i.test(text(value))) ? "MATCH" : "MISSING") : "UNKNOWN", normalization: "Valid JSON-LD @type only.", note: "A generic Organization alone is not relabeled as a LocalBusiness subtype." }),
    comparison({ id: "schema.description", dimension: "Structured business description present", left: schemaTypes, right: schemaDescription, status: schemaRows.length ? (schemaDescription.values.some((value) => text(value)) ? "MATCH" : "MISSING") : "UNKNOWN", normalization: "Non-empty JSON-LD description property.", note: "This is a deterministic answer-readiness checklist item, not a measured AI-answer visibility signal." }),
  ];

  const counts: Record<EntityConsistencyStatus, number> = { MATCH: 0, MISMATCH: 0, MISSING: 0, UNKNOWN: 0 };
  for (const item of comparisons) counts[item.status] += 1;
  return {
    schemaVersion: "1.0",
    runId: input.runId,
    generatedAt,
    comparisons,
    counts,
    boundary: "Deterministic entity consistency only. MATCH/MISMATCH/MISSING/UNKNOWN are calculated from stored source evidence. No GEO ranking, AI citation, answer-engine visibility, traffic or causal impact is inferred.",
  };
}

export function entityConsistencyClaims(bundle: EntityConsistencyBundle): CanonicalEvidenceInput[] {
  const claims: CanonicalEvidenceInput[] = bundle.comparisons.map((item) => ({
    field: `entity.consistency.${item.id}`,
    value: item,
    provenance: "calculated",
    qualityState: item.status === "UNKNOWN" ? "unknown" : "supported",
    provider: "growth-os-entity-consistency",
    observedAt: bundle.generatedAt,
    evidenceIds: item.evidenceClaimIds,
    scope: { runId: bundle.runId, comparisonId: item.id, dimension: item.dimension },
    note: item.note,
  }));
  claims.push({
    field: "entity.consistency.run",
    value: {
      schemaVersion: bundle.schemaVersion,
      counts: bundle.counts,
      comparisonCount: bundle.comparisons.length,
      boundary: bundle.boundary,
    },
    provenance: "calculated",
    qualityState: "supported",
    provider: "growth-os-entity-consistency",
    observedAt: bundle.generatedAt,
    evidenceIds: [...new Set(bundle.comparisons.flatMap((item) => item.evidenceClaimIds))],
    scope: { runId: bundle.runId },
    note: bundle.boundary,
  });
  return claims;
}

export async function buildEntityConsistencyForBusiness(input: {
  businessId: string;
  runId: string;
  websiteScanId?: string;
  generatedAt?: string;
}) {
  const rows = await getDb().query.evidenceClaims.findMany({
    where: eq(evidenceClaims.businessId, input.businessId),
    orderBy: [desc(evidenceClaims.observedAt)],
  });
  return buildEntityConsistencyBundle({ rows, runId: input.runId, websiteScanId: input.websiteScanId, generatedAt: input.generatedAt });
}
