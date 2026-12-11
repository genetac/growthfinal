# Growth OS Scrapling research service

This service adds Scrapling as the public-web evidence layer beneath Scout.

- Google Search / Maps remain visible browser evidence surfaces.
- Scrapling handles target websites, competitor websites, public page discovery and observed market language.
- The extension falls back to its existing browser crawler when the service is unavailable.
- `robots.txt` is respected by the service and fails closed (RFC 9309, ticket W0-02): a `robots.txt` that cannot be retrieved blocks the crawl. See [robots.txt](#robotstxt-rfc-9309-ticket-w0-02).
- **F-06 hardening:** every non-public endpoint authenticates the caller, every outbound fetch passes an SSRF egress guard, and every resource dimension (pages, body size, redirects, response bytes, crawl duration, concurrency) is bounded server-side. See `docs/SECURITY.md` for the trust-boundary statement.

## Trust boundary and deployment model

The service is a **local sidecar by default**: `python scrapling-service/server.py`
binds `127.0.0.1:8765` and is reachable only from the same machine.

1. **Loopback local mode (default).** No credential is required, but the HTTP
   layer still rejects anything a browser cross-origin drive-by could do
   (strict `application/json` content type, explicit-origin CORS — wildcard
   CORS was removed in F-06).
2. **Credential mode (recommended, and REQUIRED for any non-loopback bind).**
   Set `SCRAPLING_AUTH_TOKEN` on the service and configure the same value in
   the extension via `globalThis.__GROWTH_OS_SCRAPLING_AUTH_TOKEN`. Requests
   must carry `Authorization: Bearer <token>`; verification is constant-time
   and missing/invalid credentials fail closed with HTTP 401.
3. **Fail-closed bind rule.** The server refuses to boot when
   `SCRAPLING_HOST` is a non-loopback address and no credential is configured
   (exit code 2). A remote deployment therefore cannot exist without the
   service credential, and CORS is never the boundary.
4. **Container mode.** `scrapling-service/Dockerfile` runs as an
   unprivileged user and binds `0.0.0.0` inside the container namespace;
   exposure is governed by the port publication. Use
   `scrapling-service/docker-compose.yml`, which publishes the port on host
   loopback only, requires `.env` with `SCRAPLING_AUTH_TOKEN`, drops all
   Linux capabilities, enables `no-new-privileges`, and caps memory/CPU/PIDs.
   Keep outbound egress restricted at the network layer where practical — the
   application guard is the first boundary, not the only one.

## Setup (local)

Python 3.10+ is required.

```bash
python -m venv .venv
# Windows
.venv\\Scripts\\activate
# macOS/Linux
source .venv/bin/activate
pip install -r scrapling-service/requirements.txt
scrapling install
SCRAPLING_AUTH_TOKEN=$(openssl rand -hex 32) python scrapling-service/server.py
```

Health check: `http://127.0.0.1:8765/health` (public, minimal payload).

The integration deliberately does not crawl Google or Maps through Scrapling.

## Security regression tests

```bash
python3 scrapling-service/tests/test_security_f06.py   # 63 behavioral tests
node --test tests/scrapling-security-f06.test.mjs      # runs the suite + client tests
```

The suite exercises the real request-to-network decision path with a stub
origin and injected DNS; no external network access is needed.

`npm run test:pair -- robots-fail-closed` checks the robots.txt policy of this
service and of the Worker website collector against a local stand-in origin.

## robots.txt (RFC 9309, ticket W0-02)

`robots_policy(url)` reads the robots.txt of the URL's origin once per crawl
(and again for the final origin when the home page redirects to another one).
`robots_allowed(url)` is the same decision for a single URL.

| robots.txt outcome | Availability | Crawl |
|---|---|---|
| 2xx | available | the first 500 KiB are parsed (complete lines only) and obeyed, whatever the content type; a body containing a NUL byte is not text and blocks |
| 4xx other than 429 (404, 410, 401, 403 …) | unavailable | no rules: allowed |
| more than 5 redirects (also a self-redirect) | unavailable | no rules: allowed |
| 5xx, 429, network error, timeout, spent deadline, a 3xx that cannot be followed, a guard rejection | unreachable | complete disallow: `status: "blocked"` |

A blocked result carries `robotsStatus: "blocked"` and `robotsDecision`
(availability, reason code such as `http-503` or `deadline-exceeded`, HTTP
status, final URL, content type, matched rule). A complete result carries
`robotsDecision` for the home page; `robots.status` stays `available`,
`missing` or `error`. Groups are selected by the product token of
`SCRAPLING_USER_AGENT` (case-insensitive, merged groups, `*` only as the
fallback), with `*` and `$` patterns, percent-encoding normalisation and the
longest match (allow wins a tie). The rules decide the candidate pages, the
internal link checks and the sitemap URL redirect probes.

Origin-level probes (sitemap XML files, favicon/manifest, the deliberate 404
probe, the `http://` and `www.` host variants) are not matched against the
rules yet; they remain part of the open W0-02 collector work, as do the
stealth/browser fallback in `fetch_page`, pacing and a robots cache across
crawls.

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `SCRAPLING_HOST` | `127.0.0.1` | Bind address. Non-loopback requires `SCRAPLING_AUTH_TOKEN` (boot fails closed otherwise). |
| `SCRAPLING_PORT` | `8765` | Listen port. |
| `SCRAPLING_AUTH_TOKEN` | unset | Shared service credential (bearer). Required for non-loopback binds; recommended everywhere. |
| `SCRAPLING_ALLOWED_ORIGINS` | bundled extension origin | Comma-separated explicit CORS allowlist. Wildcard is not supported. |
| `SCRAPLING_MAX_PAGES` | `25` | Default page count when a request omits `maxPages`. |
| `SCRAPLING_SERVER_MAX_PAGES` | `25` | Hard server maximum; client values are clamped down, never up (absolute ceiling 50). |
| `SCRAPLING_CRAWL_TIMEOUT_SECONDS` | `170` | Per-crawl deadline; outstanding work is cancelled at expiry (ceiling 600). |
| `SCRAPLING_MAX_BODY_BYTES` | `65536` | Request-body cap (ceiling 1 MiB). |
| `SCRAPLING_MAX_CONCURRENT_CRAWLS` | `2` | Concurrent-crawl ceiling (ceiling 8). |
| `SCRAPLING_QUEUE_WAIT_SECONDS` | `2` | Bounded queueing window before HTTP 429 (ceiling 30). |
| `SCRAPLING_DELAY` | `0.35` | Politeness delay between page fetches. |
| `SCRAPLING_USER_AGENT` | `GrowthOS-Scout-PublicResearch/1.0` | Outbound user agent. |

## Endpoint contract (documented behavior preserved)

- `POST /v1/crawl/business` `{url, businessName?, address?, phone?, mode?, maxPages?, useStealth?, includeMarkdown?}`
- `POST /v1/crawl/competitors` `{urls[<=8], mode?, maxPages?, useStealth?}`
- `POST /v1/analyze/language` `{urls[<=8], maxPages?, useStealth?}`
- `GET /health` — public, minimal.

Unknown fields, wrong types, oversized bodies/URLs, and prohibited
destinations are rejected with safe 4xx messages. Batch responses report a
blocked entry as `{status: "failed", error}` without echoing addresses.
Responses keep the rc.31–rc.34 contract (`status`, `requestedUrl`, `finalUrl`,
`pages`, `maxPagesRequested`, `maxPagesApplied`, `limits.robotsRespected`,
`evidenceBoundary`, …); a deadline-expired crawl returns `status:
"cancelled"` and the extension falls back to its browser crawler as before.

## Egress guard (`guard.py`)

- Strict http(s)-only URLs; embedded credentials, control characters, and
  over-long URLs rejected; robust parsing (numeric/hex/octal host forms are
  resolved and checked, not string-matched).
- Destinations resolved for IPv4 **and** IPv6; loopback, private, link-local
  (incl. cloud metadata), unspecified, multicast, reserved, CGNAT,
  documentation, ULA, Teredo blocked; IPv4-mapped IPv6, NAT64 and 6to4
  embedded IPv4 decoded and checked. A hostname resolving to several
  addresses is allowed only if **every** address is allowed; resolution
  failure fails closed.
- Redirects: every hop re-validated (scheme + resolved addresses) and
  connected to the addresses validated for its own host; explicit limit of 5
  (a redirect to the same URL counts too, then `redirect-limit`); unsupported
  schemes and credentials in redirect targets rejected.
- DNS rebinding: the transport connects to the validated address (pinning)
  while TLS keeps verifying the original hostname certificate.
- Response bytes capped (120 KB for metadata probes, 500 KiB for
  `/robots.txt`); decompression avoided (`Accept-Encoding: identity`) on
  guarded fetches.

## RC33 site-excellence audit

The business crawl now also inspects robots.txt, XML sitemaps, favicon/manifest, Open Graph metadata, hreflang, analytics signals, image alt coverage, bounded internal-link health, a deliberate 404 probe, homepage response timing and selected security headers. The extension compiles these observations into a deterministic Site Excellence Audit and a copyable implementation prompt.

## RC34 observation contract

RC34 consumes the service output through `scout-site-observation.js`. The service echoes `maxPagesRequested`/`maxPagesApplied`, bounded crawl limits, robots-respected status, technical probes, sitemap reconciliation, page graph data and evidence boundaries. Missing provider-only metrics remain `NOT_MEASURED`; the service never synthesizes Search Console, Core Web Vitals or backlink metrics.

## Residual risks (documented honestly)

- The Scrapling engine fetches (`Fetcher`/`DynamicFetcher`/`StealthyFetcher`)
  follow their own redirects inside the browser/HTTP engine; entry and
  candidate URLs are fully validated, but those engine-internal hops are not
  transport-pinned. Compensating control: run the container with a network
  egress policy (e.g. an allowlisting proxy or nftables rule set) so the
  process cannot reach prohibited networks even if an engine hop evades the
  application guard.
- The container image needs Playwright/Camoufox OS libraries for the
  browser-based fetchers; the base image may require extra `apt` packages in
  some environments (pre-existing limitation, unchanged by F-06).
