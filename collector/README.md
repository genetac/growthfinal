# Growth OS standalone browser collector

This is an application service, not a Chrome extension. Growth OS's local launcher starts it automatically and passes an ephemeral shared token to the app and collector. A separate persistent browser profile is used; it never loads Scout. Search inputs become Google Maps searches, not arbitrary navigation URLs. Profile visits are bounded, serialized, and limited to Google Maps place links. Authentication is required even for `/health`; browser-origin requests are refused.

## Local Windows use

From the project root, run `node scripts/start-local.mjs`. Use the app URL printed by the launcher. On the first Maps search the collector opens its dedicated browser in headless mode and shows an interactive live view inside Growth OS. If Chromium is absent it tries installed Chrome. If neither is available, run `npm.cmd ci`, then install the pinned browser once with `node .\node_modules\@playwright\test\cli.js install chromium`. The missing-browser message is returned to Growth OS; no results are fabricated.

Consent or verification can be completed manually in the live Maps panel. Consent waits up to 45 seconds within the bounded discovery; if it finishes in time, the same search continues. Otherwise use **Continue saved search · read this view** after the choice. This reads the open Maps page without navigating away. No consent option or CAPTCHA is chosen automatically. Opening Maps in a separate normal browser does not transfer its cookies or source observations to the collector. The collector keeps a project-local `.growth-os-collector-profile` directory, excluded from source archives. Stop the launcher to stop both services. Set `GROWTH_OS_COLLECTOR_HEADLESS=false` to also expose its native window if needed.

`GET /v1/browser/frame` and `POST /v1/browser/input` are authenticated server-to-server operations. The local application owner accesses them through `/api/discovery/browser`; credentials never go to the client. JPEG frames are transient and are not persisted. Inputs are limited to bounded clicks, scrolling, text and an allowlist of keys, tied to the currently displayed page. Controls are locked during listing collection, except consent/verification. Only public `www.google.com/maps`, `consent.google.com` and Google's verification paths can be displayed or controlled. There is no arbitrary navigation/evaluation endpoint, no Google login support and no direct browser-origin access to the collector.

## Hosted service

Cloudflare Workers cannot run this local Node/Chromium process. Host the collector container on a service with a browser-capable runtime and HTTPS. From the repository root build with `docker build -f collector/Dockerfile -t growth-os-collector .`. The image build installs the exact Playwright version and its browser dependencies.

Set a strong `GROWTH_OS_COLLECTOR_TOKEN` (at least 32 characters) on both the collector and Growth OS. On Growth OS set `GROWTH_OS_COLLECTOR_URL=https://<your-collector-origin>`. Set the collector's `PORT` or `GROWTH_OS_COLLECTOR_PORT` as required by its host. Do not expose an unauthenticated browser service. Health means authenticated transport availability, not certification that Maps currently renders readable results. The app's live-browser proxy is disabled in hosted mode: a server-global browser is not a tenant-isolated SaaS session.

An alternative hosted adapter uses the official Places Text Search API. Configure `GOOGLE_PLACES_API_KEY` and explicitly set `GROWTH_OS_PLACES_ENABLED=true`. This adapter uses one bounded call per attempt, has no automatic pagination/failover, and can incur provider charges. Configure appropriate account quotas, key restrictions, data usage and attribution requirements before offering it to customers. Both adapters return observations to the same persisted identity gate and never auto-confirm a branch.

## Public website collection

The authenticated `/v1/fetch` endpoint makes one bounded HTTP(S) request. It resolves all addresses, refuses mixed public/private answers and pins the request to a validated address. The lookup callback supports both scalar and array shapes used by current Node socket family selection. Redirects are returned for the calling workflow to validate; they are never automatically followed by this endpoint.

Identity, gzip, deflate and Brotli bodies are supported. Both encoded and decoded bytes are bounded (1.5 MB default); corrupt/truncated or unknown encodings fail. The website assessment applies its smaller 512 KiB page bound and same-origin page limit after decoding. This transport does not run page JavaScript or bypass access restrictions.

Failures return safe codes for prohibited targets, oversized responses, busy collection, timeout, DNS, TLS and unavailable sites. The application also distinguishes a missing URL/token, unreachable collector, authentication mismatch and an outdated endpoint. Use `npm.cmd run local:start` on Windows so the app and collector share the same configuration.

## Verification boundary

Protocol/authentication/serialization and the server discovery-to-dossier chain are covered by controlled tests. No live Maps or installed Windows browser journey was certified in this environment. Maps DOM selectors can change; unreadable results, consent and CAPTCHA return an action-required state. Do not treat a blank page as an observed empty search.
