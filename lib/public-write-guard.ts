/**
 * Abuse protection for the unauthenticated write endpoints (intake, upload,
 * public website check, order and plan requests, proposal and dossier
 * replies, analytics beacons).
 *
 * - Rate limits: fixed per-minute and per-hour windows per client, counted in
 *   D1 (`public_rate_limits`). The client key is a SHA-256 of the bucket, the
 *   connecting IP and the hour, so raw addresses are never stored. Rows older
 *   than two hours are purged by the scheduled task.
 * - Bot check: when `GROWTH_OS_TURNSTILE_SECRET_KEY` is configured, the routes
 *   marked `turnstile` require a Cloudflare Turnstile token in the
 *   `x-turnstile-token` header, verified server-side. Without the key the
 *   rate limits still apply and system readiness reports the check as not
 *   configured; it is never reported as active.
 *
 * Rate limiting is an availability control, not an access control: if the
 * counter cannot be written the request continues and the failure is logged.
 * A configured bot check fails closed.
 */

export type PublicWriteRule = {
  bucket: string;
  perMinute: number;
  perHour: number;
  turnstile: boolean;
};

export type GuardDb = {
  prepare(query: string): { bind(...args: unknown[]): { first<T = Record<string, unknown>>(): Promise<T | null> } };
};

export type GuardResult =
  | { ok: true; counted: boolean }
  | { ok: false; status: 429 | 403; code: 'rate_limited' | 'bot_check_required' | 'bot_check_failed'; message: string; retryAfter?: number };

export const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
export const TURNSTILE_HEADER = 'x-turnstile-token';

const SEGMENT = '[A-Za-z0-9_:-]+';

/** The rule for an unauthenticated write, or null when the route is not one. */
export function publicWriteRule(method: string, path: string): PublicWriteRule | null {
  if (method !== 'POST') return null;
  if (path === '/api/welcome-intake') return { bucket: 'welcome-intake', perMinute: 5, perHour: 30, turnstile: true };
  if (path === '/api/welcome-upload') return { bucket: 'welcome-upload', perMinute: 30, perHour: 200, turnstile: false };
  if (path === '/api/website-assessment/public') return { bucket: 'public-assessment', perMinute: 3, perHour: 20, turnstile: true };
  if (path === '/api/orders/submit') return { bucket: 'order-submit', perMinute: 5, perHour: 30, turnstile: true };
  if (/^\/api\/client-plan\/[A-Za-z0-9_-]{40,160}\/request$/.test(path)) return { bucket: 'client-plan-request', perMinute: 5, perHour: 30, turnstile: true };
  if (path === '/api/proposals/respond') return { bucket: 'proposal-respond', perMinute: 10, perHour: 60, turnstile: false };
  if (new RegExp(`^/api/dossier/${SEGMENT}/feedback$`).test(path)) return { bucket: 'dossier-feedback', perMinute: 10, perHour: 60, turnstile: false };
  if (path === '/api/analytics/events') return { bucket: 'analytics', perMinute: 120, perHour: 2000, turnstile: false };
  return null;
}

/** The connecting address as Cloudflare reports it; locally there is none. */
export function clientAddress(request: Request): string {
  const value = (request.headers.get('cf-connecting-ip') || '').trim();
  return /^[0-9A-Fa-f:.]{2,45}$/.test(value) ? value : 'local';
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function rateWindows(at: Date) {
  const iso = at.toISOString();
  return { minute: iso.slice(0, 16), hour: iso.slice(0, 13) };
}

/** Count one hit in both windows; refuse once either limit is passed. */
export async function countPublicWrite(db: GuardDb, rule: PublicWriteRule, address: string, at = new Date()): Promise<GuardResult> {
  const windows = rateWindows(at);
  const key = (await sha256Hex(`${rule.bucket}|${address}|${windows.hour}`)).slice(0, 40);
  const upsert = 'INSERT INTO public_rate_limits (bucket_key,window_start,hits,expires_at) VALUES (?,?,1,?) ON CONFLICT(bucket_key,window_start) DO UPDATE SET hits=hits+1 RETURNING hits';
  const expires = new Date(at.getTime() + 2 * 3_600_000).toISOString();
  try {
    // Each upsert is atomic on its own; the two windows do not need to change together.
    const minute = await db.prepare(upsert).bind(`${rule.bucket}:${key}`, `m:${windows.minute}`, expires).first<{ hits: number }>();
    const hour = await db.prepare(upsert).bind(`${rule.bucket}:${key}`, `h:${windows.hour}`, expires).first<{ hits: number }>();
    const minuteHits = Number(minute?.hits || 0);
    const hourHits = Number(hour?.hits || 0);
    if (minuteHits > rule.perMinute) return limited(60 - at.getUTCSeconds());
    if (hourHits > rule.perHour) return limited(3600 - at.getUTCMinutes() * 60 - at.getUTCSeconds());
    return { ok: true, counted: true };
  } catch (error) {
    console.error('growth-os public write counter unavailable', { bucket: rule.bucket, error: error instanceof Error ? error.message : String(error) });
    return { ok: true, counted: false };
  }
}

function limited(retryAfter: number): GuardResult {
  return { ok: false, status: 429, code: 'rate_limited', message: 'Too many requests from this connection. Wait a moment, then try again.', retryAfter: Math.max(1, retryAfter) };
}

export type TurnstileFetch = (url: string, init: RequestInit) => Promise<Response>;

/** Verify a Turnstile token server-side. Missing, malformed or rejected tokens fail closed. */
export async function verifyTurnstile(input: { secret: string; token: string; address: string; fetcher?: TurnstileFetch }): Promise<GuardResult> {
  const token = input.token.trim();
  if (!token) return { ok: false, status: 403, code: 'bot_check_required', message: 'Complete the security check, then send again.' };
  if (token.length > 2048 || /[^\x21-\x7e]/.test(token)) return { ok: false, status: 403, code: 'bot_check_failed', message: 'The security check could not be confirmed. Reload the page and try again.' };
  const body = new FormData();
  body.set('secret', input.secret);
  body.set('response', token);
  if (input.address !== 'local') body.set('remoteip', input.address);
  try {
    const response = await (input.fetcher || fetch)(TURNSTILE_VERIFY_URL, { method: 'POST', body });
    const result = await response.json() as { success?: unknown };
    if (response.ok && result.success === true) return { ok: true, counted: false };
  } catch (error) {
    console.error('growth-os turnstile verification unavailable', { error: error instanceof Error ? error.message : String(error) });
  }
  return { ok: false, status: 403, code: 'bot_check_failed', message: 'The security check could not be confirmed. Reload the page and try again.' };
}

/** Rate limit, then (when configured and required) verify the bot check. */
export async function guardPublicWrite(input: {
  request: Request;
  db: GuardDb;
  turnstileSecret: string;
  fetcher?: TurnstileFetch;
  at?: Date;
}): Promise<GuardResult | null> {
  const path = new URL(input.request.url).pathname;
  const rule = publicWriteRule(input.request.method, path);
  if (!rule) return null;
  const address = clientAddress(input.request);
  const counted = await countPublicWrite(input.db, rule, address, input.at);
  if (!counted.ok) return counted;
  if (rule.turnstile && input.turnstileSecret) {
    const verified = await verifyTurnstile({ secret: input.turnstileSecret, token: input.request.headers.get(TURNSTILE_HEADER) || '', address, fetcher: input.fetcher });
    if (!verified.ok) return verified;
  }
  return counted;
}

export function guardRefusal(result: Extract<GuardResult, { ok: false }>): Response {
  return Response.json({ error: result.message, code: result.code }, {
    status: result.status,
    headers: { 'Cache-Control': 'no-store', ...(result.retryAfter ? { 'Retry-After': String(result.retryAfter) } : {}) },
  });
}

export async function purgeExpiredRateLimits(db: { prepare(query: string): { bind(...args: unknown[]): { run(): Promise<unknown> } } }, at = new Date()) {
  await db.prepare('DELETE FROM public_rate_limits WHERE expires_at < ?').bind(at.toISOString()).run();
}
