/**
 * robots.txt policy for public website collection (RFC 9309; ticket W0-02).
 *
 * A robots.txt that cannot be retrieved is never read as permission:
 *  - 2xx: the first 500 KiB (complete lines only) are parsed and obeyed, whatever the
 *    declared content type, because a wrong type must not hide real rules. A body that
 *    is not text (it contains a NUL byte) cannot be read as rules and blocks collection.
 *  - "unavailable" (4xx other than 429, or more than five redirects): no rules apply.
 *  - "unreachable" (5xx, 429, a transport failure, a timeout, a spent deadline or a
 *    redirect that cannot be followed): complete disallow.
 * Rules use RFC 9309 group selection (case-insensitive product token, merged groups,
 * "*" only when no group names the token), "*" and "$" patterns, and the longest
 * match, with allow winning a tie. The Scrapling sidecar
 * (scrapling-service/server.py) applies the same contract in Python.
 */

export const ROBOTS_PARSE_LIMIT_BYTES = 500 * 1024;
export const ROBOTS_MAX_REDIRECTS = 5;
export const ROBOTS_TIMEOUT_MS = 12_000;
/** Product token of the public website collector's User-Agent (collector/public-fetch.mjs). */
export const COLLECTOR_PRODUCT_TOKEN = 'GrowthOS-Public-Website-Collector';

export type RobotsAvailability = 'available' | 'unavailable' | 'unreachable';
export type RobotsDecision = {
  robotsUrl: string;
  availability: RobotsAvailability;
  allowed: boolean;
  reason: string;
  httpStatus: number | null;
  finalUrl: string | null;
  contentType: string | null;
  truncated: boolean;
  rule: string | null;
};
export type RobotsRule = { allow: boolean; pattern: string; source: string; minLength: number };
export type RobotsGroup = { agents: string[]; global: boolean; rules: RobotsRule[] };
export type RobotsVerdict = { allowed: boolean; reason: string; rule: string | null };
/** Reads one URL without following redirects, like fetchPublicWebsite; throws on transport failure. */
export type RobotsFetch = (url: string, signal: AbortSignal) => Promise<Response>;
export type RobotsPolicy = {
  origin: string;
  robotsUrl: string;
  availability: RobotsAvailability;
  reason: string;
  httpStatus: number | null;
  finalUrl: string | null;
  contentType: string | null;
  truncated: boolean;
  text: string;
  decision(url: string): RobotsDecision;
  allows(url: string): boolean;
};

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
// RFC 3986 unreserved and reserved characters stay as they are; everything else is percent-encoded.
const RAW_CHARACTERS = new Set(
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~:/?#[]@!$&'()*+,;=",
);
const UNRESERVED_CHARACTERS = new Set('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~');
const HEX = '0123456789ABCDEF';
const isHex = (byte: number) =>
  (byte >= 0x30 && byte <= 0x39) || (byte >= 0x41 && byte <= 0x46) || (byte >= 0x61 && byte <= 0x66);
const trimLine = (value: string) => value.replace(/^[ \t\v\f]+|[ \t\v\f]+$/g, '');

/** Percent-encoding normalisation before matching (RFC 9309 section 2.2.2). */
export function normalizeRobotsPath(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let out = '';
  for (let index = 0; index < bytes.length; index += 1) {
    const byte = bytes[index];
    if (byte === 0x25 && index + 2 < bytes.length && isHex(bytes[index + 1]) && isHex(bytes[index + 2])) {
      const escape = String.fromCharCode(bytes[index + 1], bytes[index + 2]).toUpperCase();
      const decoded = String.fromCharCode(parseInt(escape, 16));
      out += UNRESERVED_CHARACTERS.has(decoded) ? decoded : `%${escape}`;
      index += 2;
    } else if (byte < 0x80 && byte !== 0x25 && RAW_CHARACTERS.has(String.fromCharCode(byte))) {
      out += String.fromCharCode(byte);
    } else {
      out += `%${HEX[byte >> 4]}${HEX[byte & 15]}`;
    }
  }
  return out;
}

function userAgentToken(value: string) {
  if (value === '*' || /^\*[ \t\v\f]/.test(value)) return '*';
  return (/^[A-Za-z_-]+/.exec(value)?.[0] || '').toLowerCase();
}

/** Groups and rules of a robots.txt body (RFC 9309 sections 2.1 and 2.2). */
export function parseRobotsTxt(text: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let collectingAgents = false;
  for (const rawLine of text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) {
    const hash = rawLine.indexOf('#');
    const line = trimLine(hash >= 0 ? rawLine.slice(0, hash) : rawLine);
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const key = trimLine(line.slice(0, colon)).toLowerCase();
    const value = trimLine(line.slice(colon + 1));
    if (key === 'user-agent') {
      if (!current || !collectingAgents) {
        current = { agents: [], global: false, rules: [] };
        groups.push(current);
        collectingAgents = true;
      }
      const agent = userAgentToken(value);
      if (agent === '*') current.global = true;
      else if (agent) current.agents.push(agent);
    } else if (key === 'allow' || key === 'disallow') {
      collectingAgents = false;
      if (!current || !value) continue;
      const pattern = normalizeRobotsPath(value);
      current.rules.push({
        allow: key === 'allow',
        pattern,
        source: `${key === 'allow' ? 'Allow' : 'Disallow'}: ${value}`,
        minLength: pattern.length - (pattern.split('*').length - 1) - (pattern.endsWith('$') ? 1 : 0),
      });
    }
  }
  return groups;
}

/** "*" matches any sequence and a final "$" anchors the end; otherwise a rule is a prefix match. */
export function robotsPatternMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$');
  const segments = (anchored ? pattern.slice(0, -1) : pattern).split('*');
  const first = segments[0];
  if (!path.startsWith(first)) return false;
  if (segments.length === 1) return !anchored || path.length === first.length;
  let position = first.length;
  for (const segment of segments.slice(1, -1)) {
    if (!segment) continue;
    const found = path.indexOf(segment, position);
    if (found < 0) return false;
    position = found + segment.length;
  }
  const last = segments[segments.length - 1];
  if (anchored) return path.length - last.length >= position && path.endsWith(last);
  return !last || path.indexOf(last, position) >= 0;
}

function robotsTarget(url: string) {
  const parsed = new URL(url);
  return normalizeRobotsPath(`${parsed.pathname || '/'}${parsed.search}`);
}

/** The verdict of parsed rules for one URL and product token. */
export function evaluateRobotsRules(groups: RobotsGroup[], url: string, productToken = COLLECTOR_PRODUCT_TOKEN): RobotsVerdict {
  const target = robotsTarget(url);
  if (target === '/robots.txt') return { allowed: true, reason: 'robots-txt', rule: null };
  const token = productToken.toLowerCase();
  let selected = groups.filter(group => group.agents.includes(token));
  if (!selected.length) selected = groups.filter(group => group.global);
  let best: RobotsRule | null = null;
  for (const group of selected) {
    for (const rule of group.rules) {
      if (rule.minLength > target.length || !robotsPatternMatches(rule.pattern, target)) continue;
      if (!best || rule.pattern.length > best.pattern.length || (rule.pattern.length === best.pattern.length && rule.allow && !best.allow)) best = rule;
    }
  }
  if (!best) return { allowed: true, reason: 'no-matching-rule', rule: null };
  return { allowed: best.allow, reason: best.allow ? 'rule-allows' : 'rule-disallows', rule: best.source };
}

type PolicyDetails = { httpStatus?: number | null; finalUrl?: string | null; contentType?: string | null; truncated?: boolean; text?: string };

function buildPolicy(origin: string, robotsUrl: string, token: string, availability: RobotsAvailability, reason: string, details: PolicyDetails = {}): RobotsPolicy {
  const text = availability === 'available' ? details.text || '' : '';
  const groups = availability === 'available' ? parseRobotsTxt(text) : [];
  const base = {
    robotsUrl, availability, httpStatus: details.httpStatus ?? null, finalUrl: details.finalUrl ?? null,
    contentType: details.contentType ?? null, truncated: details.truncated ?? false,
  };
  const decision = (url: string): RobotsDecision => {
    let sameOrigin = false;
    try { sameOrigin = new URL(url).origin === origin; } catch { sameOrigin = false; }
    if (!sameOrigin) return { ...base, allowed: false, reason: 'other-origin', rule: null };
    if (availability !== 'available') return { ...base, allowed: availability === 'unavailable', reason, rule: null };
    return { ...base, ...evaluateRobotsRules(groups, url, token) };
  };
  return { origin, ...base, reason, text, decision, allows: url => decision(url).allowed };
}

async function readRobotsWindow(response: Response) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  let truncated = false;
  const reader = response.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
    if (size > ROBOTS_PARSE_LIMIT_BYTES) {
      truncated = true;
      await reader.cancel().catch(() => undefined);
      break;
    }
  }
  const joined = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { joined.set(chunk, offset); offset += chunk.byteLength; }
  let bytes = joined.subarray(0, Math.min(size, ROBOTS_PARSE_LIMIT_BYTES));
  // Past the parse limit, only complete lines count: a cut rule could widen an allow.
  if (truncated) bytes = bytes.subarray(0, Math.max(bytes.lastIndexOf(0x0a), bytes.lastIndexOf(0x0d)) + 1);
  return { bytes, truncated };
}

/**
 * Reads the robots.txt of the target's origin once and returns its policy.
 * Redirects are followed for at most five hops (across hosts too); the rules then
 * apply to the initial origin.
 */
export async function fetchRobotsPolicy(
  target: string,
  fetchPage: RobotsFetch,
  options: { productToken?: string; timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<RobotsPolicy> {
  let origin = '';
  try { origin = new URL(target).origin; } catch { origin = ''; }
  const robotsUrl = `${origin}/robots.txt`;
  const token = options.productToken || COLLECTOR_PRODUCT_TOKEN;
  const policy = (availability: RobotsAvailability, reason: string, details?: PolicyDetails) =>
    buildPolicy(origin, robotsUrl, token, availability, reason, details);
  if (!/^https?:\/\//.test(origin)) return policy('unreachable', 'invalid-url');
  if (options.signal?.aborted) return policy('unreachable', 'deadline-exceeded');
  const timeout = AbortSignal.timeout(options.timeoutMs ?? ROBOTS_TIMEOUT_MS);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const failure = () => (options.signal?.aborted ? 'deadline-exceeded' : timeout.aborted ? 'timeout' : 'network-error');
  let current = robotsUrl;
  for (let hop = 0; ; hop += 1) {
    let response: Response;
    try { response = await fetchPage(current, signal); } catch { return policy('unreachable', failure(), { finalUrl: current }); }
    const status = response.status;
    const details: PolicyDetails = { httpStatus: status, finalUrl: current, contentType: response.headers.get('content-type') };
    if (status >= 200 && status < 300) {
      let window: { bytes: Uint8Array; truncated: boolean };
      try { window = await readRobotsWindow(response); } catch { return policy('unreachable', failure(), details); }
      if (window.bytes.includes(0)) return policy('unreachable', 'not-text', { ...details, truncated: window.truncated });
      return policy('available', 'parsed', { ...details, truncated: window.truncated, text: new TextDecoder().decode(window.bytes) });
    }
    await response.body?.cancel().catch(() => undefined);
    if (REDIRECT_STATUSES.has(status)) {
      let next: URL | null = null;
      try { next = new URL(response.headers.get('location') || '', current); } catch { next = null; }
      if (!response.headers.get('location') || !next || !/^https?:$/.test(next.protocol)) return policy('unreachable', 'unfollowable-redirect', details);
      if (hop >= ROBOTS_MAX_REDIRECTS) return policy('unavailable', 'redirect-limit', details);
      current = next.href;
      continue;
    }
    if (status >= 300 && status < 400) return policy('unreachable', 'unfollowable-redirect', details);
    if (status >= 400 && status < 500 && status !== 429) return policy('unavailable', `http-${status}`, details);
    return policy('unreachable', `http-${status}`, details);
  }
}
