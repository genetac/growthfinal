/**
 * Response security headers applied by the worker to every response.
 *
 * - HTML pages get a nonce-based Content-Security-Policy. vinext reads the
 *   nonce from the request's `content-security-policy` header and stamps it on
 *   the scripts it renders, so no `'unsafe-inline'` is needed for scripts.
 * - A response that already sets its own CSP (the sandboxed site previews)
 *   keeps it; these headers never widen an existing policy.
 * - Static assets (including the client demo frame HTML) get the base headers
 *   only, because they are not rendered and cannot carry a nonce.
 * - HSTS is sent only over HTTPS on a non-local host.
 *
 * Turnstile is allowed in the policy only when a site key is configured.
 */

export const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';
/** Root-layout meta tag that carries the public Turnstile site key to forms. */
export const BOT_CHECK_META = 'growth-bot-check-site-key';

export type SecurityHeaderOptions = {
  nonce: string;
  /** Loopback installation (dev server or local launcher). */
  local: boolean;
  /** The request arrived over HTTPS. */
  https: boolean;
  /** Turnstile is configured, so its script and frame are allowed. */
  turnstile?: boolean;
  /** Static asset response: base headers only. Asset HTML (the client demo frame) is not rendered with a nonce. */
  staticAsset?: boolean;
};

/** 128 random bits as hex: valid in a CSP nonce source and free of HTML-escape characters. */
export function createCspNonce(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function contentSecurityPolicy(options: SecurityHeaderOptions): string {
  if (!/^[A-Za-z0-9+/=]{16,64}$/.test(options.nonce)) throw new Error('A CSP nonce must be base64.');
  const turnstile = options.turnstile ? ` ${TURNSTILE_ORIGIN}` : '';
  // The local dev server streams module updates over a websocket on the same host.
  const connect = options.local ? "'self' ws: wss:" : "'self'";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${options.nonce}' 'strict-dynamic'${turnstile}`,
    // React renders `style` attributes; styles cannot run code.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src ${connect}`,
    `frame-src 'self'${turnstile}`,
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    ...(options.local ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

export const BASE_SECURITY_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-Frame-Options': 'SAMEORIGIN',
});

const HSTS = 'max-age=31536000; includeSubDomains';

/** Give the app renderer the policy so it can read the nonce. */
export function requestWithCsp(request: Request, options: SecurityHeaderOptions): Request {
  const headers = new Headers(request.headers);
  headers.set('content-security-policy', contentSecurityPolicy(options));
  return new Request(request, { headers });
}

function isHtml(response: Response) {
  return (response.headers.get('content-type') || '').toLowerCase().includes('text/html');
}

export function withSecurityHeaders(response: Response, options: SecurityHeaderOptions): Response {
  // Protocol switches and opaque responses must be returned untouched.
  if (response.status === 101 || response.type === 'opaqueredirect') return response;
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(BASE_SECURITY_HEADERS)) {
    if (!headers.has(name)) headers.set(name, value);
  }
  const ownPolicy = headers.has('content-security-policy');
  if (isHtml(response) && !ownPolicy && !options.staticAsset) headers.set('Content-Security-Policy', contentSecurityPolicy(options));
  if (options.https && !options.local) headers.set('Strict-Transport-Security', HSTS);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
