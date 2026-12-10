/**
 * Lead finder: finds businesses of any type in bulk, from OpenStreetMap or from a list the owner supplies,
 * keeps each one with its source and licence, checks their own websites politely, and hands the chosen
 * ones to the existing discovery approval queue (businesses with status "pending-approval").
 *
 * Sources follow decision U-10: owner lists and OpenStreetMap (ODbL) in bulk; Google Places is not used
 * here. Everything stored is an observed fact with its source; fit suggestions are computed on read and
 * labelled as inferred. Nothing here contacts a business.
 */
import { classifyBusinessLink, type BusinessLink } from './business-link-classification';
import { customLeadSelector, leadType, leadTypes, type LeadSelector } from './lead-finder-types';
import { parseCsv, toCsv } from './lead-finder-csv';
import { robotsVerdict } from './lead-finder-robots';
import { industryStarters } from './solution-catalog';

export const LEAD_FINDER_AGENT = 'GrowthOS-LeadFinder';
export const LEAD_FINDER_USER_AGENT = 'GrowthOS-LeadFinder/1.0';
export const OSM_LICENSE = 'ODbL-1.0';
export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';
export const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';
export const DEFAULT_OVERPASS_ENDPOINT = 'https://overpass-api.de/api/interpreter';
export const LEAD_LIMIT_MAX = 1000;
export const RUNS_PER_DAY = 40;
export const SITE_CHECKS_PER_DAY = 300;
export const SITE_CHECKS_PER_CALL = 8;
export const MAX_CRAWL_DELAY_SECONDS = 10;
const OVERPASS_MAX_BYTES = 12_000_000;
const PAGE_MAX_BYTES = 1_000_000;
const ROBOTS_MAX_BYTES = 500_000;
const SITE_TIMEOUT_MS = 8_000;
const BBOX_MAX_SPAN = 1;
const ID = /^lead_[A-Za-z0-9-]{8,64}$/;

type Statement = { bind(...values: unknown[]): BoundStatement };
type BoundStatement = {
  all(): Promise<{ results: Record<string, unknown>[] }> | { results: Record<string, unknown>[] };
  first(): Promise<Record<string, unknown> | null> | Record<string, unknown> | null;
  run(): Promise<{ meta?: { changes?: number } }> | { meta?: { changes?: number } };
};
export type LeadFinderDb = { prepare(sql: string): Statement; batch(statements: BoundStatement[]): Promise<unknown[]> };
export type LeadFinderContext = {
  db: LeadFinderDb;
  workspaceId: string;
  actor: string;
  now?: () => Date;
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  sleep?: (milliseconds: number) => Promise<void>;
  endpoint?: string;
};

export class LeadFinderError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export type LeadSource = 'openstreetmap' | 'owner-list';
export type LeadObservation = {
  sourceKey: string; source: LeadSource; typeId: string; name: string; category: string;
  address: string; city: string; postcode: string; country: string;
  phone: string; email: string; website: string; links: BusinessLink[]; openingHours: string;
  lat: number | null; lon: number | null; sourceUrl: string; license: string; attribution: string;
  observedAt: string; tags: Record<string, string>;
};
export type LeadArea = { kind: 'name'; name: string; country: string } | { kind: 'bbox'; south: number; west: number; north: number; east: number };
export type FindInput = { typeId: string; customTag: string; area: LeadArea; limit: number };
export type LeadStatus = 'new' | 'shortlisted' | 'rejected' | 'promoted';
export type SiteState = 'not-checked' | 'observed-working' | 'observed-error' | 'observed-unreachable' | 'robots-disallowed' | 'no-website' | 'skipped';

const clock = (ctx: LeadFinderContext) => (ctx.now ? ctx.now() : new Date());
const dayStart = (date: Date) => date.toISOString().slice(0, 10) + 'T00:00:00.000Z';
const clean = (value: unknown, max = 300) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const fold = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const digits = (value: string) => value.replace(/\D/g, '');
async function sha256(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
async function all(statement: BoundStatement) { return (await statement.all()).results; }
async function first(statement: BoundStatement) { return (await statement.first()) ?? null; }
async function changes(statement: BoundStatement) { return Number((await statement.run()).meta?.changes ?? 0); }

/* ----------------------------------------------------------------------------------------------- */
/* Input                                                                                           */
/* ----------------------------------------------------------------------------------------------- */

const AREA_NAME = /^[\p{L}\p{M}\p{N} .'()/-]{2,100}$/u;

export function normalizeFindInput(raw: unknown): FindInput {
  const input = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const typeId = clean(input.typeId, 40);
  const customTag = clean(input.customTag, 120);
  if (Boolean(typeId) === Boolean(customTag)) throw new LeadFinderError('Choose one business type, or type one OpenStreetMap tag.');
  if (typeId && !leadType(typeId)) throw new LeadFinderError('Unknown business type.');
  if (customTag) customLeadSelector(customTag);
  const area = input.area && typeof input.area === 'object' ? input.area as Record<string, unknown> : {};
  let normalizedArea: LeadArea;
  if (area.kind === 'bbox') {
    const [south, west, north, east] = ['south', 'west', 'north', 'east'].map(key => Number(area[key]));
    if (![south, west, north, east].every(Number.isFinite) || south < -90 || north > 90 || west < -180 || east > 180 || south >= north || west >= east) {
      throw new LeadFinderError('The map box needs south < north and west < east, in degrees.');
    }
    if (north - south > BBOX_MAX_SPAN || east - west > BBOX_MAX_SPAN) throw new LeadFinderError(`The map box may span at most ${BBOX_MAX_SPAN} degree in each direction.`);
    normalizedArea = { kind: 'bbox', south, west, north, east };
  } else {
    const name = clean(area.name, 120);
    const country = clean(area.country, 10).toUpperCase();
    if (!AREA_NAME.test(name)) throw new LeadFinderError('Name a town or district as it is written on the map, for example Vilnius or Kaunas.');
    if (country && !/^[A-Z]{2}$/.test(country)) throw new LeadFinderError('The country must be a two-letter code such as LT.');
    normalizedArea = { kind: 'name', name, country };
  }
  const limit = input.limit === undefined || input.limit === '' ? 200 : Number(input.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > LEAD_LIMIT_MAX) throw new LeadFinderError(`The result limit must be a whole number from 1 to ${LEAD_LIMIT_MAX}.`);
  return { typeId, customTag: customTag ? customLeadSelector(customTag).filter(part => part !== null).join('=') : '', area: normalizedArea, limit };
}

function selectorsOf(input: FindInput): readonly LeadSelector[] {
  return input.typeId ? leadType(input.typeId)!.selectors : [customLeadSelector(input.customTag)];
}

/** Overpass QL for one search. Every interpolated value has passed a strict character check above. */
export function buildOverpassQuery(input: FindInput): string {
  const lines = ['[out:json][timeout:90];'];
  let filter: string;
  if (input.area.kind === 'name') {
    lines.push(`area["name"="${input.area.name}"]["boundary"="administrative"]->.searchArea;`);
    filter = '(area.searchArea)';
    if (input.area.country) {
      lines.push(`area["ISO3166-1"="${input.area.country}"]["admin_level"="2"]->.countryArea;`);
      filter += '(area.countryArea)';
    }
  } else {
    const { south, west, north, east } = input.area;
    filter = `(${[south, west, north, east].map(value => value.toFixed(6)).join(',')})`;
  }
  lines.push('(');
  for (const [key, value] of selectorsOf(input)) lines.push(`  nwr["${key}"${value === null ? '' : `="${value}"`}]["name"]${filter};`);
  lines.push(');');
  lines.push(`out tags center ${input.limit + 1};`);
  return lines.join('\n');
}

/* ----------------------------------------------------------------------------------------------- */
/* Normalising observations                                                                        */
/* ----------------------------------------------------------------------------------------------- */

const KEPT_TAG = /^(name(:[a-z]{2})?|amenity|shop|craft|office|tourism|leisure|healthcare|cuisine|opening_hours|phone|email|website|url|brand|operator|takeaway|delivery|reservation|outdoor_seating|wheelchair|internet_access|smoking|capacity|stars|rooms|diet:[a-z_]+|payment:[a-z_]+|contact:[a-z_]+|addr:[a-z_]+)$/;

function keptTags(tags: Record<string, unknown>) {
  const kept: Record<string, string> = {};
  for (const [key, value] of Object.entries(tags).slice(0, 400)) {
    if (Object.keys(kept).length >= 60) break;
    if (KEPT_TAG.test(key) && typeof value === 'string') kept[key] = clean(value, 255);
  }
  return kept;
}

function asUrl(value: string, key = '') {
  const text = clean(value, 500);
  if (!text) return '';
  const handle = /^@?([A-Za-z0-9_.-]{1,80})$/.exec(text);
  if (handle && /facebook$/.test(key)) return `https://www.facebook.com/${handle[1]}`;
  if (handle && /instagram$/.test(key)) return `https://www.instagram.com/${handle[1]}`;
  const candidate = /^https?:\/\//i.test(text) ? text : /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(\/.*)?$/i.test(text) ? `https://${text}` : '';
  try {
    const url = new URL(candidate);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

function linksFrom(values: Array<[string, string]>): { website: string; links: BusinessLink[] } {
  let website = '';
  const links: BusinessLink[] = [];
  for (const [key, raw] of values) {
    for (const part of raw.split(';').slice(0, 3)) {
      const link = classifyBusinessLink(asUrl(part, key));
      if (!link) continue;
      if (link.kind === 'website-candidate' && !website) website = link.url;
      else if (link.url !== website && !links.some(row => row.url === link.url)) links.push(link);
    }
  }
  return { website, links: links.slice(0, 12) };
}

const firstOf = (value: string, max = 80) => clean(value.split(';')[0] || '', max);
function emailOf(value: string) {
  const email = firstOf(value, 254).toLowerCase().replace(/^mailto:/, '');
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email) ? email : '';
}

function categoryOf(tags: Record<string, string>, typeLabel: string) {
  const primary = ['amenity', 'shop', 'craft', 'office', 'tourism', 'leisure', 'healthcare'].find(key => tags[key]);
  return clean([typeLabel, primary ? `${primary}=${tags[primary]}` : '', tags.cuisine ? `cuisine ${tags.cuisine.replace(/;/g, ', ')}` : ''].filter(Boolean).join(' · '), 160);
}

type ParseContext = { typeId: string; typeLabel: string; areaLabel: string; country: string; observedAt: string };

export function leadFromOsmElement(element: Record<string, unknown>, context: ParseContext): LeadObservation | null {
  const type = element.type;
  const id = Number(element.id);
  if (!['node', 'way', 'relation'].includes(String(type)) || !Number.isSafeInteger(id) || id <= 0) return null;
  const rawTags = element.tags && typeof element.tags === 'object' && !Array.isArray(element.tags) ? element.tags as Record<string, unknown> : {};
  const tags = keptTags(rawTags);
  const name = clean(tags.name || tags['name:lt'] || tags['name:en'] || '', 180);
  if (!name) return null;
  const center = element.center && typeof element.center === 'object' ? element.center as Record<string, unknown> : element;
  const lat = Number(center.lat), lon = Number(center.lon);
  const street = clean([tags['addr:street'] || tags['addr:place'] || '', tags['addr:housenumber'] || ''].join(' '), 200);
  const postcode = clean(tags['addr:postcode'] || '', 20);
  const city = clean(tags['addr:city'] || context.areaLabel, 120);
  const address = clean(tags['addr:full'] || [street, [postcode, tags['addr:city'] || ''].filter(Boolean).join(' ')].filter(Boolean).join(', '), 300);
  const { website, links } = linksFrom(['website', 'contact:website', 'url', 'contact:facebook', 'facebook', 'contact:instagram', 'instagram', 'contact:tripadvisor']
    .filter(key => tags[key]).map(key => [key, tags[key]] as [string, string]));
  return {
    sourceKey: `osm:${type}/${id}`,
    source: 'openstreetmap',
    typeId: context.typeId,
    name,
    category: categoryOf(tags, context.typeLabel),
    address, city, postcode,
    country: clean(tags['addr:country'] || context.country, 2).toUpperCase(),
    phone: firstOf(tags.phone || tags['contact:phone'] || tags['contact:mobile'] || ''),
    email: emailOf(tags.email || tags['contact:email'] || ''),
    website, links,
    openingHours: clean(tags.opening_hours || '', 255),
    lat: Number.isFinite(lat) && Math.abs(lat) <= 90 ? lat : null,
    lon: Number.isFinite(lon) && Math.abs(lon) <= 180 ? lon : null,
    sourceUrl: `https://www.openstreetmap.org/${type}/${id}`,
    license: OSM_LICENSE,
    attribution: OSM_ATTRIBUTION,
    observedAt: context.observedAt,
    tags,
  };
}

export type OverpassParse = { leads: LeadObservation[]; truncated: boolean; sourceTimestamp: string; elementCount: number };

export function parseOverpass(payload: unknown, input: FindInput, receivedAt: string): OverpassParse {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new LeadFinderError('OpenStreetMap returned something other than a search result.', 502);
  const body = payload as Record<string, unknown>;
  const remark = clean(body.remark, 400);
  if (/runtime error|timed out|out of memory|runtime remark/i.test(remark)) throw new LeadFinderError(`OpenStreetMap could not finish this search: ${remark}. Try a smaller area or a lower limit.`, 502);
  if (!Array.isArray(body.elements)) throw new LeadFinderError('OpenStreetMap returned a result without elements.', 502);
  const osm3s = body.osm3s && typeof body.osm3s === 'object' ? body.osm3s as Record<string, unknown> : {};
  const stamp = new Date(String(osm3s.timestamp_osm_base || ''));
  const observedAt = Number.isFinite(stamp.getTime()) ? stamp.toISOString() : receivedAt;
  const type = input.typeId ? leadType(input.typeId)! : null;
  const context: ParseContext = {
    typeId: input.typeId || 'custom:' + input.customTag,
    typeLabel: type ? type.label : input.customTag,
    areaLabel: input.area.kind === 'name' ? input.area.name : '',
    country: input.area.kind === 'name' ? input.area.country : '',
    observedAt,
  };
  const seen = new Set<string>();
  const leads: LeadObservation[] = [];
  for (const element of body.elements.slice(0, LEAD_LIMIT_MAX + 1)) {
    if (!element || typeof element !== 'object') continue;
    const lead = leadFromOsmElement(element as Record<string, unknown>, context);
    if (!lead || seen.has(lead.sourceKey)) continue;
    seen.add(lead.sourceKey);
    leads.push(lead);
  }
  return { leads: leads.slice(0, input.limit), truncated: body.elements.length > input.limit, sourceTimestamp: observedAt, elementCount: body.elements.length };
}

const HEADER_ALIASES: Record<string, string[]> = {
  name: ['name', 'business', 'business name', 'company', 'company name', 'pavadinimas', 'imone', 'imones pavadinimas', 'imones pav'],
  address: ['address', 'street', 'street address', 'adresas', 'gatve'],
  city: ['city', 'town', 'miestas', 'vietove'],
  postcode: ['postcode', 'post code', 'postal code', 'zip', 'pasto kodas'],
  country: ['country', 'salis'],
  phone: ['phone', 'telephone', 'tel', 'tel nr', 'mobile', 'telefonas', 'telefono nr', 'mob'],
  email: ['email', 'e mail', 'el pastas', 'elektroninis pastas'],
  website: ['website', 'web', 'site', 'url', 'svetaine', 'internetine svetaine', 'tinklalapis'],
  category: ['category', 'type', 'kategorija', 'veikla', 'sritis'],
};

export async function leadsFromCsv(csv: string, options: { typeId: string; listName: string; country: string; observedAt: string }) {
  const rows = parseCsv(csv);
  if (rows.length < 2) throw new LeadFinderError('The list needs a header row and at least one business.');
  const header = rows[0].map(cell => fold(cell));
  const column: Record<string, number> = {};
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    const index = header.findIndex(cell => aliases.includes(cell));
    if (index >= 0) column[field] = index;
  }
  if (column.name === undefined) throw new LeadFinderError('The list needs a name column (for example "name" or "pavadinimas").');
  const type = options.typeId ? leadType(options.typeId) : undefined;
  if (options.typeId && !type) throw new LeadFinderError('Unknown business type.');
  const leads: LeadObservation[] = [];
  const skipped: Array<{ row: number; reason: string }> = [];
  const seen = new Set<string>();
  for (const [offset, row] of rows.slice(1).entries()) {
    const cell = (field: string) => (column[field] === undefined ? '' : clean(row[column[field]] || '', 300));
    const name = clean(cell('name'), 180);
    if (!name) { skipped.push({ row: offset + 2, reason: 'no name' }); continue; }
    const { website, links } = linksFrom(cell('website') ? [['website', cell('website')]] : []);
    const lead: LeadObservation = {
      sourceKey: '', source: 'owner-list', typeId: type?.id || '', name,
      category: clean(cell('category') || type?.label || 'Owner list', 160),
      address: cell('address'), city: clean(cell('city'), 120), postcode: clean(cell('postcode'), 20),
      country: (/^[A-Za-z]{2}$/.test(cell('country')) ? cell('country') : options.country).toUpperCase(),
      phone: firstOf(cell('phone')), email: emailOf(cell('email')), website, links,
      openingHours: '', lat: null, lon: null, sourceUrl: '',
      license: 'owner-supplied', attribution: clean(`Owner list: ${options.listName || 'unnamed list'}`, 200),
      observedAt: options.observedAt, tags: {},
    };
    const fingerprint = [lead.name, lead.address, lead.city, digits(lead.phone), lead.website].map(value => fold(value)).join('|');
    lead.sourceKey = 'list:' + (await sha256(fingerprint)).slice(0, 32);
    if (seen.has(lead.sourceKey)) { skipped.push({ row: offset + 2, reason: 'repeats an earlier row' }); continue; }
    seen.add(lead.sourceKey);
    leads.push(lead);
  }
  return { leads, skipped };
}

/* ----------------------------------------------------------------------------------------------- */
/* Persistence                                                                                     */
/* ----------------------------------------------------------------------------------------------- */

type BusinessRow = { id: string; name: string; city: string; phone: string; website: string };
const hostOf = (value: string) => { try { return new URL(value).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };

export function possibleDuplicate(lead: Pick<LeadObservation, 'name' | 'city' | 'phone' | 'website'>, businesses: BusinessRow[]) {
  const phone = digits(lead.phone).slice(-8);
  const host = hostOf(lead.website);
  const name = fold(lead.name), city = fold(lead.city);
  for (const business of businesses) {
    if (phone.length >= 7 && digits(business.phone || '').slice(-8) === phone) return { id: business.id, reason: 'Possible duplicate: same phone number' };
    if (host && host === hostOf(business.website || '')) return { id: business.id, reason: 'Possible duplicate: same website' };
    if (name && name === fold(business.name || '') && (!city || !business.city || city === fold(business.city))) return { id: business.id, reason: 'Possible duplicate: same name in the same town' };
  }
  return null;
}

async function workspaceBusinesses(ctx: LeadFinderContext): Promise<BusinessRow[]> {
  return await all(ctx.db.prepare('SELECT id, name, city, phone, website FROM businesses WHERE workspace_id = ?1').bind(ctx.workspaceId)) as BusinessRow[];
}

/** Lower case without accents, so "zalias" or "žalias" finds "Žalias": SQLite LIKE folds ASCII letters only. */
const UNFOLDED: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };
export function searchFold(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[ßæœøłđðþı]/g, char => UNFOLDED[char]).replace(/\s+/g, ' ').trim();
}

/** "1 business", "3 businesses". */
export const countOf = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

const UPSERT_LEADS = `INSERT INTO lead_finder_leads (id, workspace_id, source, source_key, first_run_id, last_run_id, type_id, name, category, address, city, postcode, country, phone, email, website, links_json, opening_hours, lat, lon, source_url, license, attribution, observed_at, tags_json, search_text, duplicate_business_id, duplicate_reason, created_at, updated_at)
SELECT json_extract(value, '$.id'), ?1, json_extract(value, '$.source'), json_extract(value, '$.sourceKey'), ?2, ?2, json_extract(value, '$.typeId'), json_extract(value, '$.name'), json_extract(value, '$.category'), json_extract(value, '$.address'), json_extract(value, '$.city'), json_extract(value, '$.postcode'), json_extract(value, '$.country'), json_extract(value, '$.phone'), json_extract(value, '$.email'), json_extract(value, '$.website'), json_extract(value, '$.linksJson'), json_extract(value, '$.openingHours'), json_extract(value, '$.lat'), json_extract(value, '$.lon'), json_extract(value, '$.sourceUrl'), json_extract(value, '$.license'), json_extract(value, '$.attribution'), json_extract(value, '$.observedAt'), json_extract(value, '$.tagsJson'), json_extract(value, '$.searchText'), json_extract(value, '$.duplicateBusinessId'), json_extract(value, '$.duplicateReason'), ?3, ?3
FROM json_each(?4) WHERE true
ON CONFLICT(workspace_id, source_key) DO UPDATE SET
  last_run_id = excluded.last_run_id, type_id = excluded.type_id, name = excluded.name, category = excluded.category,
  address = excluded.address, city = excluded.city, postcode = excluded.postcode, country = excluded.country,
  phone = excluded.phone, email = excluded.email, links_json = excluded.links_json, opening_hours = excluded.opening_hours,
  search_text = excluded.search_text, lat = excluded.lat, lon = excluded.lon, source_url = excluded.source_url, license = excluded.license, attribution = excluded.attribution,
  observed_at = excluded.observed_at, tags_json = excluded.tags_json,
  site_state = CASE WHEN lead_finder_leads.website = excluded.website THEN lead_finder_leads.site_state ELSE 'not-checked' END,
  website = excluded.website,
  duplicate_business_id = CASE WHEN lead_finder_leads.status = 'promoted' THEN lead_finder_leads.duplicate_business_id ELSE excluded.duplicate_business_id END,
  duplicate_reason = CASE WHEN lead_finder_leads.status = 'promoted' THEN lead_finder_leads.duplicate_reason ELSE excluded.duplicate_reason END,
  updated_at = excluded.updated_at`;

const INSERT_RUN = `INSERT INTO lead_finder_runs (id, workspace_id, source, type_id, query_json, query_text, endpoint, status, detail, result_count, new_count, truncated, response_sha256, source_timestamp, license, attribution, requested_by, created_at, finished_at)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19)`;

type RunRecord = {
  id: string; source: LeadSource; typeId: string; queryJson: string; queryText: string; endpoint: string;
  status: 'succeeded' | 'failed'; detail: string; resultCount: number; newCount: number; truncated: boolean;
  responseSha256: string; sourceTimestamp: string; license: string; attribution: string; createdAt: string; finishedAt: string;
};

function runStatement(ctx: LeadFinderContext, run: RunRecord) {
  return ctx.db.prepare(INSERT_RUN).bind(run.id, ctx.workspaceId, run.source, run.typeId, run.queryJson, run.queryText, run.endpoint, run.status, run.detail.slice(0, 1000), run.resultCount, run.newCount, run.truncated ? 1 : 0, run.responseSha256, run.sourceTimestamp, run.license, run.attribution, ctx.actor, run.createdAt, run.finishedAt);
}

async function storeLeads(ctx: LeadFinderContext, run: RunRecord, leads: LeadObservation[]) {
  const stamp = run.finishedAt;
  const keys = leads.map(lead => lead.sourceKey);
  const existing = new Set((await all(ctx.db.prepare('SELECT source_key FROM lead_finder_leads WHERE workspace_id = ?1 AND source_key IN (SELECT value FROM json_each(?2))').bind(ctx.workspaceId, JSON.stringify(keys)))).map(row => String(row.source_key)));
  const businesses = await workspaceBusinesses(ctx);
  const rows = leads.map(lead => {
    const duplicate = possibleDuplicate(lead, businesses);
    return {
      id: 'lead_' + crypto.randomUUID(), source: lead.source, sourceKey: lead.sourceKey, typeId: lead.typeId, name: lead.name, category: lead.category,
      address: lead.address, city: lead.city, postcode: lead.postcode, country: lead.country, phone: lead.phone, email: lead.email,
      website: lead.website, linksJson: JSON.stringify(lead.links), openingHours: lead.openingHours, lat: lead.lat, lon: lead.lon,
      sourceUrl: lead.sourceUrl, license: lead.license, attribution: lead.attribution, observedAt: lead.observedAt,
      tagsJson: JSON.stringify(lead.tags), searchText: searchFold([lead.name, lead.address, lead.city, lead.postcode, lead.category].join(' ')),
      duplicateBusinessId: duplicate?.id ?? null, duplicateReason: duplicate?.reason ?? '',
    };
  });
  run.newCount = keys.filter(key => !existing.has(key)).length;
  run.resultCount = leads.length;
  const statements: BoundStatement[] = [];
  for (let index = 0; index < rows.length; index += 250) statements.push(ctx.db.prepare(UPSERT_LEADS).bind(ctx.workspaceId, run.id, stamp, JSON.stringify(rows.slice(index, index + 250))));
  statements.push(runStatement(ctx, run));
  await ctx.db.batch(statements);
}

async function runsToday(ctx: LeadFinderContext, source: LeadSource) {
  const row = await first(ctx.db.prepare('SELECT COUNT(*) AS n FROM lead_finder_runs WHERE workspace_id = ?1 AND source = ?2 AND created_at >= ?3').bind(ctx.workspaceId, source, dayStart(clock(ctx))));
  return Number(row?.n ?? 0);
}

/* ----------------------------------------------------------------------------------------------- */
/* Fetching                                                                                        */
/* ----------------------------------------------------------------------------------------------- */

async function readCapped(response: Response, maxBytes: number) {
  const reader = response.body?.getReader();
  if (!reader) return { text: '', truncated: false, bytes: 0 };
  const chunks: Uint8Array[] = [];
  let size = 0, truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.byteLength > maxBytes) {
      chunks.push(value.subarray(0, maxBytes - size));
      size = maxBytes;
      truncated = true;
      await reader.cancel().catch(() => undefined);
      break;
    }
    chunks.push(value);
    size += value.byteLength;
  }
  const merged = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
  return { text: new TextDecoder().decode(merged), truncated, bytes: size };
}

function fetcher(ctx: LeadFinderContext) {
  return ctx.fetch ?? ((input: string, init?: RequestInit) => fetch(input, init));
}

export function overpassEndpoint(value: string) {
  const text = clean(value, 300) || DEFAULT_OVERPASS_ENDPOINT;
  let url: URL;
  try { url = new URL(text); } catch { throw new LeadFinderError('The OpenStreetMap search endpoint is not a valid URL.', 500); }
  if (url.protocol !== 'https:' || url.username || url.password) throw new LeadFinderError('The OpenStreetMap search endpoint must be an https URL without credentials.', 500);
  return url.href;
}

/* ----------------------------------------------------------------------------------------------- */
/* Commands                                                                                        */
/* ----------------------------------------------------------------------------------------------- */

export async function findBusinesses(ctx: LeadFinderContext, raw: unknown) {
  const input = normalizeFindInput(raw);
  if (await runsToday(ctx, 'openstreetmap') >= RUNS_PER_DAY) throw new LeadFinderError(`This workspace has used today's ${RUNS_PER_DAY} map searches. Try again tomorrow.`, 429);
  const endpoint = overpassEndpoint(ctx.endpoint || '');
  const query = buildOverpassQuery(input);
  const createdAt = clock(ctx).toISOString();
  const run: RunRecord = {
    id: 'lfr_' + crypto.randomUUID(), source: 'openstreetmap', typeId: input.typeId || 'custom:' + input.customTag,
    queryJson: JSON.stringify(input), queryText: query, endpoint, status: 'failed', detail: '', resultCount: 0, newCount: 0,
    truncated: false, responseSha256: '', sourceTimestamp: '', license: OSM_LICENSE, attribution: OSM_ATTRIBUTION, createdAt, finishedAt: createdAt,
  };
  let parsed: OverpassParse | null = null;
  try {
    let response: Response;
    try {
      response = await fetcher(ctx)(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8', accept: 'application/json', 'user-agent': LEAD_FINDER_USER_AGENT },
        body: 'data=' + encodeURIComponent(query),
        redirect: 'manual',
        signal: AbortSignal.timeout(120_000),
      });
    } catch (error) {
      throw new LeadFinderError(`OpenStreetMap search could not be reached: ${error instanceof Error ? error.message.slice(0, 200) : 'network error'}.`, 502);
    }
    if (response.status === 429) throw new LeadFinderError('OpenStreetMap search is busy (HTTP 429). Wait a minute and try again.', 502);
    if (response.status === 504) throw new LeadFinderError('OpenStreetMap search timed out (HTTP 504). Try a smaller area or a lower limit.', 502);
    if (!response.ok) throw new LeadFinderError(`OpenStreetMap search returned HTTP ${response.status}.`, 502);
    const body = await readCapped(response, OVERPASS_MAX_BYTES);
    if (body.truncated) throw new LeadFinderError('The OpenStreetMap result was too large. Try a smaller area or a lower limit.', 502);
    run.responseSha256 = await sha256(body.text);
    let payload: unknown;
    try { payload = JSON.parse(body.text); } catch { throw new LeadFinderError('OpenStreetMap returned a result that is not JSON.', 502); }
    parsed = parseOverpass(payload, input, createdAt);
    run.status = 'succeeded';
    run.truncated = parsed.truncated;
    run.sourceTimestamp = parsed.sourceTimestamp;
    run.detail = parsed.leads.length
      ? `${countOf(parsed.leads.length, 'business', 'businesses')} with a name found${parsed.truncated ? `; more exist than the limit of ${input.limit}` : ''}.`
      : 'No named businesses of this type were found. Check that the area is written as on the map (for example Vilnius), or draw a map box.';
  } catch (error) {
    run.status = 'failed';
    run.detail = error instanceof Error ? error.message : 'The search failed.';
  }
  run.finishedAt = clock(ctx).toISOString();
  if (run.status === 'succeeded' && parsed) await storeLeads(ctx, run, parsed.leads);
  else await runStatement(ctx, run).run();
  return { run: runView(run, ctx.actor) };
}

export async function importLeadList(ctx: LeadFinderContext, raw: unknown) {
  const input = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  if (typeof input.csv !== 'string' || !input.csv.trim()) throw new LeadFinderError('Paste the list or choose a CSV file.');
  if (await runsToday(ctx, 'owner-list') >= RUNS_PER_DAY) throw new LeadFinderError(`This workspace has imported ${RUNS_PER_DAY} lists today. Try again tomorrow.`, 429);
  const country = clean(input.country, 10).toUpperCase();
  if (country && !/^[A-Z]{2}$/.test(country)) throw new LeadFinderError('The country must be a two-letter code such as LT.');
  const createdAt = clock(ctx).toISOString();
  const listName = clean(input.listName, 120) || 'Owner list';
  let parsed: Awaited<ReturnType<typeof leadsFromCsv>>;
  try {
    parsed = await leadsFromCsv(input.csv, { typeId: clean(input.typeId, 40), listName, country, observedAt: createdAt });
  } catch (error) {
    throw error instanceof LeadFinderError ? error : new LeadFinderError(error instanceof Error ? error.message : 'The list could not be read.');
  }
  const run: RunRecord = {
    id: 'lfr_' + crypto.randomUUID(), source: 'owner-list', typeId: clean(input.typeId, 40), queryJson: JSON.stringify({ listName, country, rows: parsed.leads.length + parsed.skipped.length }),
    queryText: '', endpoint: '', status: 'succeeded',
    detail: `${countOf(parsed.leads.length, 'business', 'businesses')} read from the list${parsed.skipped.length ? `; ${countOf(parsed.skipped.length, 'row', 'rows')} skipped` : ''}.`,
    resultCount: 0, newCount: 0, truncated: false, responseSha256: await sha256(input.csv), sourceTimestamp: createdAt,
    license: 'owner-supplied', attribution: `Owner list: ${listName}`, createdAt, finishedAt: clock(ctx).toISOString(),
  };
  await storeLeads(ctx, run, parsed.leads);
  return { run: runView(run, ctx.actor), skipped: parsed.skipped.slice(0, 50) };
}

function runView(run: RunRecord, actor: string) {
  return {
    id: run.id, source: run.source, typeId: run.typeId, status: run.status, detail: run.detail, resultCount: run.resultCount, newCount: run.newCount,
    truncated: run.truncated, responseSha256: run.responseSha256, sourceTimestamp: run.sourceTimestamp, license: run.license, attribution: run.attribution,
    query: JSON.parse(run.queryJson), requestedBy: actor, createdAt: run.createdAt, finishedAt: run.finishedAt,
  };
}

/* ----------------------------------------------------------------------------------------------- */
/* Reading                                                                                         */
/* ----------------------------------------------------------------------------------------------- */

export type LeadFilters = { runId?: string; status?: string; typeId?: string; website?: string; search?: string; limit?: number; offset?: number };

function whereOf(ctx: LeadFinderContext, filters: LeadFilters) {
  const clauses = ['workspace_id = ?1'];
  const values: unknown[] = [ctx.workspaceId];
  const add = (sql: string, value: unknown) => { values.push(value); clauses.push(sql.replace('?', '?' + values.length)); };
  if (filters.runId) add('last_run_id = ?', clean(filters.runId, 80));
  if (filters.status) {
    if (!['new', 'shortlisted', 'rejected', 'promoted'].includes(filters.status)) throw new LeadFinderError('Unknown lead status.');
    add('status = ?', filters.status);
  }
  if (filters.typeId) add('type_id = ?', clean(filters.typeId, 120));
  if (filters.website === 'with') clauses.push("website != ''");
  else if (filters.website === 'without') clauses.push("website = ''");
  else if (filters.website === 'checked') clauses.push("site_state != 'not-checked'");
  else if (filters.website && filters.website !== 'any') throw new LeadFinderError('Unknown website filter.');
  const search = searchFold(clean(filters.search, 80));
  if (search) add("search_text LIKE ? ESCAPE '\\'", '%' + search.replace(/[\\%_]/g, char => '\\' + char) + '%');
  return { where: clauses.join(' AND '), values };
}

const LEAD_COLUMNS = 'id, source, source_key, first_run_id, last_run_id, type_id, name, category, address, city, postcode, country, phone, email, website, links_json, opening_hours, lat, lon, source_url, license, attribution, observed_at, tags_json, status, business_id, duplicate_business_id, duplicate_reason, site_state, site_json, site_checked_at, decided_by, decided_at, created_at, updated_at';

const parseJson = <T>(value: unknown, fallback: T): T => { try { const parsed = JSON.parse(String(value ?? '')); return parsed ?? fallback; } catch { return fallback; } };

export function leadView(row: Record<string, unknown>) {
  const tags = parseJson<Record<string, string>>(row.tags_json, {});
  const site = parseJson<Record<string, unknown>>(row.site_json, {});
  const links = parseJson<BusinessLink[]>(row.links_json, []);
  const lead = {
    id: String(row.id), source: String(row.source) as LeadSource, sourceKey: String(row.source_key), runId: String(row.last_run_id), firstRunId: String(row.first_run_id),
    typeId: String(row.type_id), name: String(row.name), category: String(row.category), address: String(row.address), city: String(row.city),
    postcode: String(row.postcode), country: String(row.country), phone: String(row.phone), email: String(row.email), website: String(row.website),
    links, openingHours: String(row.opening_hours), lat: row.lat === null ? null : Number(row.lat), lon: row.lon === null ? null : Number(row.lon),
    sourceUrl: String(row.source_url), license: String(row.license), attribution: String(row.attribution), observedAt: String(row.observed_at), tags,
    status: String(row.status) as LeadStatus, businessId: row.business_id ? String(row.business_id) : null,
    duplicateBusinessId: row.duplicate_business_id ? String(row.duplicate_business_id) : null, duplicateReason: String(row.duplicate_reason || ''),
    siteState: String(row.site_state) as SiteState, site, siteCheckedAt: row.site_checked_at ? String(row.site_checked_at) : null,
    decidedBy: String(row.decided_by || ''), decidedAt: row.decided_at ? String(row.decided_at) : null, updatedAt: String(row.updated_at),
  };
  return { ...lead, fit: leadFit(lead) };
}
export type LeadView = ReturnType<typeof leadView>;

/** Inferred, never observed: which modules fit, from the business type and what was seen. */
export function leadFit(lead: { source?: string; typeId: string; website: string; phone: string; links: BusinessLink[]; tags: Record<string, string>; siteState: string; site: Record<string, unknown> }) {
  const type = leadType(lead.typeId);
  const industry = industryStarters.find(row => row.id === type?.industry) || industryStarters.find(row => row.id === 'general')!;
  const reasons: Array<{ solution: string; reason: string }> = [];
  const add = (solution: string, reason: string) => { if (!reasons.some(row => row.solution === solution)) reasons.push({ solution, reason }); };
  // What was seen can rule a module out; industry defaults never add back what an observation covered.
  const covered = new Set<string>();
  const decide = (solution: string, missing: boolean, reason: string) => (missing ? add(solution, reason) : covered.add(solution));
  const social = lead.links.some(link => link.kind === 'social-profile');
  if (!lead.website) add('website', social ? 'Only a social profile is listed, no own website' : lead.source === 'owner-list' ? 'No website is given in the list' : 'No website is listed on the map');
  else decide('website', lead.siteState === 'observed-working' && lead.site.mobileViewport === false, 'The home page has no mobile viewport setting');
  if (industry.id === 'restaurant') {
    decide('table-reservations', lead.tags.reservation !== 'yes' && lead.site.bookingSignal !== true, 'No online booking seen');
    decide('pickup-delivery', lead.site.orderingSignal !== true && !lead.links.some(link => link.kind === 'ordering-platform'), 'No online ordering seen');
    decide('restaurant-menu', lead.site.menuSignal !== true, 'No menu page seen');
  }
  if (lead.phone) add('voice-receptionist', 'Takes calls: a phone number is listed');
  for (const id of industry.ids) if (!covered.has(id)) add(id, `Usual for ${industry.label.toLowerCase()}`);
  return { industry: industry.id, inferred: true as const, suggestions: reasons.slice(0, 6) };
}

export async function listLeads(ctx: LeadFinderContext, filters: LeadFilters = {}) {
  const { where, values } = whereOf(ctx, filters);
  const limit = Math.min(Math.max(Math.trunc(Number(filters.limit) || 100), 1), 500);
  const offset = Math.max(Math.trunc(Number(filters.offset) || 0), 0);
  const rows = await all(ctx.db.prepare(`SELECT ${LEAD_COLUMNS} FROM lead_finder_leads WHERE ${where} ORDER BY updated_at DESC, name ASC LIMIT ${limit} OFFSET ${offset}`).bind(...values));
  const total = Number((await first(ctx.db.prepare(`SELECT COUNT(*) AS n FROM lead_finder_leads WHERE ${where}`).bind(...values)))?.n ?? 0);
  return { leads: rows.map(leadView), total, limit, offset };
}

export async function leadFinderOverview(ctx: LeadFinderContext) {
  const runs = await all(ctx.db.prepare('SELECT id, source, type_id, query_json, status, detail, result_count, new_count, truncated, source_timestamp, license, attribution, requested_by, created_at FROM lead_finder_runs WHERE workspace_id = ?1 ORDER BY created_at DESC LIMIT 20').bind(ctx.workspaceId));
  const counts = await all(ctx.db.prepare('SELECT status, COUNT(*) AS n FROM lead_finder_leads WHERE workspace_id = ?1 GROUP BY status').bind(ctx.workspaceId));
  const today = dayStart(clock(ctx));
  const checks = Number((await first(ctx.db.prepare('SELECT COUNT(*) AS n FROM lead_finder_site_checks WHERE workspace_id = ?1 AND checked_at >= ?2').bind(ctx.workspaceId, today)))?.n ?? 0);
  return {
    types: leadTypes,
    runs: runs.map(row => ({ id: String(row.id), source: String(row.source), typeId: String(row.type_id), query: parseJson(row.query_json, {}), status: String(row.status), detail: String(row.detail), resultCount: Number(row.result_count), newCount: Number(row.new_count), truncated: Number(row.truncated) === 1, sourceTimestamp: String(row.source_timestamp), license: String(row.license), attribution: String(row.attribution), requestedBy: String(row.requested_by), createdAt: String(row.created_at) })),
    counts: Object.fromEntries(['new', 'shortlisted', 'rejected', 'promoted'].map(status => [status, Number(counts.find(row => row.status === status)?.n ?? 0)])),
    budget: { mapSearchesToday: await runsToday(ctx, 'openstreetmap'), mapSearchesPerDay: RUNS_PER_DAY, siteChecksToday: checks, siteChecksPerDay: SITE_CHECKS_PER_DAY },
    attribution: { text: OSM_ATTRIBUTION, license: OSM_LICENSE, url: OSM_COPYRIGHT_URL },
  };
}

function leadIds(raw: unknown, max: number) {
  const ids = Array.isArray(raw) ? [...new Set(raw.map(value => String(value)))] : [];
  if (!ids.length) throw new LeadFinderError('Select at least one business.');
  if (ids.length > max) throw new LeadFinderError(`Select at most ${max} businesses at a time.`);
  if (!ids.every(id => ID.test(id))) throw new LeadFinderError('A selected business id is not valid.');
  return ids;
}

/** The workspace's leads among ids, in the order the ids were given. */
async function leadsByIds(ctx: LeadFinderContext, ids: string[]) {
  const rows = (await all(ctx.db.prepare(`SELECT ${LEAD_COLUMNS} FROM lead_finder_leads WHERE workspace_id = ?1 AND id IN (SELECT value FROM json_each(?2))`).bind(ctx.workspaceId, JSON.stringify(ids)))).map(leadView);
  return rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}

export async function decideLeads(ctx: LeadFinderContext, rawIds: unknown, rawDecision: unknown) {
  const ids = leadIds(rawIds, 500);
  const decision = String(rawDecision);
  if (!['shortlisted', 'rejected', 'new'].includes(decision)) throw new LeadFinderError('The decision must be shortlisted, rejected or new.');
  const stamp = clock(ctx).toISOString();
  const changed = await changes(ctx.db.prepare("UPDATE lead_finder_leads SET status = ?1, decided_by = ?2, decided_at = ?3, updated_at = ?3 WHERE workspace_id = ?4 AND status != 'promoted' AND id IN (SELECT value FROM json_each(?5))")
    .bind(decision, ctx.actor, stamp, ctx.workspaceId, JSON.stringify(ids)));
  return { changed, unchanged: ids.length - changed };
}

const countryNames = (() => { try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch { return null; } })();

export function leadCandidate(lead: LeadView): Record<string, unknown> {
  const social = lead.links.filter(link => link.kind === 'social-profile').map(link => link.url);
  return {
    name: lead.name, category: lead.category, city: lead.city,
    country: lead.country ? (countryNames?.of(lead.country) || lead.country) : '',
    address: lead.address, phone: lead.phone, website: lead.website, sourceUrl: lead.sourceUrl, observedAt: lead.observedAt,
    ...(social.length ? { socialProfiles: social } : {}),
    websiteState: lead.siteState === 'observed-working' ? 'observed-working' : lead.siteState === 'observed-unreachable' ? 'observed-unreachable' : lead.website ? 'observed-url' : 'unknown',
    identityUncertainty: lead.source === 'openstreetmap'
      ? 'Found on OpenStreetMap (ODbL); confirm it is the same business before research.'
      : 'From an owner-supplied list; confirm the exact business before research.',
  };
}

export type PersistCandidates = (candidates: Array<Record<string, unknown>>) => Promise<{ acknowledgements: Array<{ key: string; businessId?: string; status: string; error?: string }> }>;

/** Hands the chosen leads to the discovery approval queue. Approval of each business stays with an owner or admin there. */
export async function promoteLeads(ctx: LeadFinderContext, rawIds: unknown, persist: PersistCandidates) {
  const ids = leadIds(rawIds, 100);
  const rows = await leadsByIds(ctx, ids);
  const results: Array<{ leadId: string; status: string; businessId?: string; error?: string }> = ids.filter(id => !rows.some(row => row.id === id)).map(leadId => ({ leadId, status: 'not-found' }));
  const ready = rows.filter(row => {
    if (row.status === 'promoted') { results.push({ leadId: row.id, status: 'already-promoted', businessId: row.businessId || undefined }); return false; }
    if (row.status === 'rejected') { results.push({ leadId: row.id, status: 'rejected', error: 'Move a rejected business back to new before sending it to research.' }); return false; }
    return true;
  });
  if (ready.length) {
    const { acknowledgements } = await persist(ready.map(leadCandidate));
    const stamp = clock(ctx).toISOString();
    const updates: BoundStatement[] = [];
    ready.forEach((lead, index) => {
      const ack = acknowledgements[index];
      if (ack && (ack.status === 'persisted' || ack.status === 'existing') && ack.businessId) {
        updates.push(ctx.db.prepare("UPDATE lead_finder_leads SET status = 'promoted', business_id = ?1, decided_by = ?2, decided_at = ?3, updated_at = ?3 WHERE workspace_id = ?4 AND id = ?5 AND status != 'promoted'")
          .bind(ack.businessId, ctx.actor, stamp, ctx.workspaceId, lead.id));
        results.push({ leadId: lead.id, status: ack.status === 'existing' ? 'linked-existing' : 'queued', businessId: ack.businessId });
      } else results.push({ leadId: lead.id, status: 'failed', error: ack?.error || 'The business could not be queued.' });
    });
    if (updates.length) await ctx.db.batch(updates);
  }
  return { results };
}

/* ----------------------------------------------------------------------------------------------- */
/* Website check                                                                                   */
/* ----------------------------------------------------------------------------------------------- */

/** The public-website guard from lib/providers.ts (normalizedUrl), applied to every hop. */
export function publicWebsiteUrl(raw: string) {
  const value = raw.trim();
  const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new LeadFinderError('Only public http or https websites can be checked.');
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(host);
  if (!host || host.includes(':') || ipv4 || (url.port !== '' && !['80', '443'].includes(url.port)) || host === 'localhost' || /\.(localhost|local|internal|lan|home|arpa)$/.test(host) || !host.includes('.')) {
    throw new LeadFinderError('Only public internet websites can be checked.');
  }
  url.hash = '';
  return url.href;
}

const sameSite = (a: string, b: string) => new URL(a).hostname.replace(/^www\./, '') === new URL(b).hostname.replace(/^www\./, '');

class StopCheck extends Error {
  state: SiteState;
  finalUrl: string;
  constructor(state: SiteState, message: string, finalUrl = '') {
    super(message);
    this.state = state;
    this.finalUrl = finalUrl;
  }
}

async function guardedGet(ctx: LeadFinderContext, url: string) {
  let current = publicWebsiteUrl(url);
  for (let hop = 0; hop <= 3; hop += 1) {
    let response: Response;
    try {
      response = await fetcher(ctx)(current, { method: 'GET', redirect: 'manual', headers: { 'user-agent': LEAD_FINDER_USER_AGENT, accept: 'text/html,text/plain;q=0.9,*/*;q=0.1' }, signal: AbortSignal.timeout(SITE_TIMEOUT_MS) });
    } catch (error) {
      throw new StopCheck('observed-unreachable', `Could not reach ${new URL(current).hostname}: ${error instanceof Error ? error.message.slice(0, 160) : 'network error'}`, current);
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      await response.body?.cancel().catch(() => undefined);
      if (!location) return { response, finalUrl: current };
      let next: string;
      try { next = publicWebsiteUrl(new URL(location, current).href); } catch { throw new StopCheck('skipped', 'The site redirects to an address that is not a public website.', current); }
      if (!sameSite(next, current)) throw new StopCheck('skipped', `The site redirects to another site (${new URL(next).hostname}); it was not followed.`, next);
      current = next;
      continue;
    }
    return { response, finalUrl: current };
  }
  throw new StopCheck('observed-error', 'The site redirected too many times.', current);
}

const decode = (value: string) => value.replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)));

/** Facts seen on one home page. Keyword signals say a word appeared, nothing more. */
export function pageFacts(html: string, finalUrl: string) {
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
  const meta = (name: string) => new RegExp(`<meta[^>]+name=["']${name}["'][^>]*content=["']([^"']{0,400})["']`, 'i').exec(html)?.[1] ?? new RegExp(`<meta[^>]+content=["']([^"']{0,400})["'][^>]*name=["']${name}["']`, 'i').exec(html)?.[1] ?? null;
  const hrefs = [...html.matchAll(/href\s*=\s*["']([^"']{1,500})["']/gi)].slice(0, 3000).map(match => match[1]);
  const links: BusinessLink[] = [];
  for (const href of hrefs) {
    let absolute = '';
    try { absolute = new URL(decode(href), finalUrl).href; } catch { continue; }
    const link = classifyBusinessLink(absolute);
    if (link && link.kind !== 'website-candidate' && !links.some(row => row.url === link.url)) links.push(link);
    if (links.length >= 20) break;
  }
  const words = text.toLowerCase();
  return {
    title: clean(decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || ''), 200),
    language: /<html[^>]*\blang=["']?([A-Za-z-]{2,12})/i.exec(html)?.[1] || '',
    https: finalUrl.startsWith('https:'),
    mobileViewport: meta('viewport') !== null,
    metaDescription: Boolean(meta('description')),
    generator: clean(meta('generator') || '', 120),
    structuredData: /application\/ld\+json/i.test(html),
    phoneLink: hrefs.some(href => /^tel:/i.test(href)),
    emailLink: hrefs.some(href => /^mailto:/i.test(href)),
    menuSignal: /\b(menu|meniu|valgiaraštis|valgiarastis)\b/i.test(words),
    bookingSignal: links.some(link => link.kind === 'reservation-platform') || /(rezervuo|rezervacij|staliuk|book a table|reserve a table|reservation)/i.test(words),
    orderingSignal: links.some(link => link.kind === 'ordering-platform') || /(order online|užsakyk|uzsakyk|užsakym|uzsakym|išsinešim|issinesim|pristatym|takeaway|delivery)/i.test(words),
    links,
  };
}

type CheckOutcome = { state: SiteState; detail: string; finalUrl: string; robotsStatus: number | null; robotsRule: string; pageStatus: number | null; facts: Record<string, unknown>; contentSha256: string; crawlDelay: number | null };

async function checkSite(ctx: LeadFinderContext, website: string): Promise<CheckOutcome> {
  const outcome: CheckOutcome = { state: 'observed-error', detail: '', finalUrl: '', robotsStatus: null, robotsRule: '', pageStatus: null, facts: {}, contentSha256: '', crawlDelay: null };
  const sleep = ctx.sleep ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)));
  try {
    const home = publicWebsiteUrl(website);
    const robotsUrl = new URL('/robots.txt', home).href;
    let robotsText = '';
    try {
      const robots = await guardedGet(ctx, robotsUrl);
      outcome.robotsStatus = robots.response.status;
      if (robots.response.ok) robotsText = (await readCapped(robots.response, ROBOTS_MAX_BYTES)).text;
      else {
        await robots.response.body?.cancel().catch(() => undefined);
        if (![404, 410].includes(robots.response.status)) throw new StopCheck('robots-disallowed', `robots.txt answered HTTP ${robots.response.status}; read as "do not crawl".`);
      }
    } catch (error) {
      // W0-02: a robots.txt that cannot be read means "do not crawl". An unreachable host is reported as such.
      if (error instanceof StopCheck && (error.state === 'robots-disallowed' || error.state === 'observed-unreachable')) throw error;
      throw new StopCheck('robots-disallowed', `robots.txt could not be read (${error instanceof Error ? error.message.slice(0, 160) : 'error'}); read as "do not crawl".`);
    }
    const verdict = robotsVerdict(robotsText, LEAD_FINDER_AGENT, home);
    outcome.robotsRule = robotsText ? verdict.rule : 'no robots.txt';
    outcome.crawlDelay = verdict.crawlDelay;
    if (!verdict.allowed) throw new StopCheck('robots-disallowed', `robots.txt does not allow the home page (${verdict.rule}).`);
    if ((verdict.crawlDelay ?? 0) > MAX_CRAWL_DELAY_SECONDS) throw new StopCheck('skipped', `robots.txt asks for ${verdict.crawlDelay} s between requests; the home page was not fetched.`);
    await sleep(Math.max(1000, (verdict.crawlDelay ?? 0) * 1000));
    const page = await guardedGet(ctx, home);
    outcome.pageStatus = page.response.status;
    outcome.finalUrl = page.finalUrl;
    if (!page.response.ok) {
      await page.response.body?.cancel().catch(() => undefined);
      throw new StopCheck('observed-error', `The home page answered HTTP ${page.response.status}.`, page.finalUrl);
    }
    const type = page.response.headers.get('content-type') || '';
    if (type && !/html|xhtml/i.test(type)) {
      await page.response.body?.cancel().catch(() => undefined);
      throw new StopCheck('observed-error', `The home page is not HTML (${type.slice(0, 60)}).`, page.finalUrl);
    }
    const body = await readCapped(page.response, PAGE_MAX_BYTES);
    outcome.contentSha256 = await sha256(body.text);
    outcome.facts = { ...pageFacts(body.text, page.finalUrl), bytesRead: body.bytes, truncated: body.truncated };
    outcome.state = 'observed-working';
    outcome.detail = 'Home page read' + (body.truncated ? ' (first 1 MB)' : '') + '.';
  } catch (error) {
    if (error instanceof StopCheck) {
      outcome.state = error.state;
      outcome.detail = error.message;
      if (error.finalUrl) outcome.finalUrl = error.finalUrl;
    } else if (error instanceof LeadFinderError) {
      outcome.state = 'skipped';
      outcome.detail = error.message;
    } else {
      outcome.state = 'observed-error';
      outcome.detail = error instanceof Error ? error.message.slice(0, 300) : 'The check failed.';
    }
  }
  return outcome;
}

/** Checks the own websites of up to SITE_CHECKS_PER_CALL leads, one site at a time, robots.txt first. */
export async function checkLeadWebsites(ctx: LeadFinderContext, rawIds: unknown) {
  const ids = leadIds(rawIds, SITE_CHECKS_PER_CALL);
  const today = dayStart(clock(ctx));
  const used = Number((await first(ctx.db.prepare('SELECT COUNT(*) AS n FROM lead_finder_site_checks WHERE workspace_id = ?1 AND checked_at >= ?2').bind(ctx.workspaceId, today)))?.n ?? 0);
  if (used + ids.length > SITE_CHECKS_PER_DAY) throw new LeadFinderError(`This workspace has ${Math.max(SITE_CHECKS_PER_DAY - used, 0)} website checks left today.`, 429);
  const rows = await leadsByIds(ctx, ids);
  const results: Array<{ leadId: string; state: SiteState | 'not-found'; detail: string }> = ids.filter(id => !rows.some(row => row.id === id)).map(leadId => ({ leadId, state: 'not-found', detail: 'No such business in this workspace.' }));
  const byHost = new Map<string, CheckOutcome>();
  for (const lead of rows) {
    let outcome: CheckOutcome;
    if (!lead.website) outcome = { state: 'no-website', detail: 'No own website is listed.', finalUrl: '', robotsStatus: null, robotsRule: '', pageStatus: null, facts: {}, contentSha256: '', crawlDelay: null };
    else {
      const host = hostOf(lead.website);
      outcome = byHost.get(host) ?? await checkSite(ctx, lead.website);
      byHost.set(host, outcome);
    }
    const stamp = clock(ctx).toISOString();
    await ctx.db.batch([
      ctx.db.prepare('INSERT INTO lead_finder_site_checks (id, workspace_id, lead_id, requested_url, final_url, robots_status, robots_rule, page_status, state, detail, facts_json, content_sha256, checked_by, checked_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)')
        .bind('lfc_' + crypto.randomUUID(), ctx.workspaceId, lead.id, lead.website, outcome.finalUrl, outcome.robotsStatus, outcome.robotsRule, outcome.pageStatus, outcome.state, outcome.detail.slice(0, 500), JSON.stringify(outcome.facts), outcome.contentSha256, ctx.actor, stamp),
      ctx.db.prepare('UPDATE lead_finder_leads SET site_state = ?1, site_json = ?2, site_checked_at = ?3, updated_at = ?3 WHERE workspace_id = ?4 AND id = ?5')
        .bind(outcome.state, JSON.stringify({ ...outcome.facts, detail: outcome.detail, finalUrl: outcome.finalUrl, robotsRule: outcome.robotsRule }), stamp, ctx.workspaceId, lead.id),
    ]);
    results.push({ leadId: lead.id, state: outcome.state, detail: outcome.detail });
  }
  return { results };
}

/* ----------------------------------------------------------------------------------------------- */
/* Export                                                                                          */
/* ----------------------------------------------------------------------------------------------- */

export async function exportLeadsCsv(ctx: LeadFinderContext, filters: LeadFilters = {}) {
  const { where, values } = whereOf(ctx, filters);
  const rows = (await all(ctx.db.prepare(`SELECT ${LEAD_COLUMNS} FROM lead_finder_leads WHERE ${where} ORDER BY name ASC LIMIT 5000`).bind(...values))).map(leadView);
  return toCsv(
    ['name', 'type', 'category', 'address', 'city', 'postcode', 'country', 'phone', 'email', 'website', 'other_links', 'opening_hours', 'latitude', 'longitude', 'status', 'website_check', 'suggested_modules_inferred', 'source', 'source_url', 'licence', 'attribution', 'observed_at'],
    rows.map(lead => [lead.name, leadType(lead.typeId)?.label || lead.typeId, lead.category, lead.address, lead.city, lead.postcode, lead.country, lead.phone, lead.email, lead.website,
      lead.links.map(link => link.url).join(' '), lead.openingHours, lead.lat ?? '', lead.lon ?? '', lead.status, lead.siteState,
      lead.fit.suggestions.map(row => row.solution).join(' '), lead.source, lead.sourceUrl, lead.license, lead.attribution, lead.observedAt]),
  );
}
