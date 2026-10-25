# Growth OS research workspace refactor — 21 October 2026

Subsequent connection work and current verification: [Connected pipeline audit](GROWTH-OS-CONNECTED-PIPELINE-AUDIT-2026-10-21.md).

The immediate runtime failure was `redirect: 'error'` on credential-bearing discovery fetches. Workerd rejects that option. Both the browser-collector and Places paths now use manual redirects and refuse HTTP 3xx before parsing the body. Credentials never follow a redirect. A real Miniflare/workerd test reproduces the former error and verifies the replacement. The same unsupported option was removed from webhook delivery; non-success responses still fail delivery.

## The primary flow

1. Choose **One business**, **Businesses in an area**, or **Website audit** in one research desk.
2. Discovery saves observed candidates. Website discovery now uses the same persisted discovery lease, terminal states, error recording and retry rules as Maps discovery.
3. Each result displays its name, address, rating, review count, public business phone, source and classified website/ordering link. Source details and correction controls start collapsed.
4. **Confirm & start research** performs selection and explicit confirmation in one server action. **Reject** remains separate. No result is automatically confirmed.
5. The accepted durable job collects public evidence and compiles the deterministic plan. The workspace keeps jobs moving while the Businesses view or another search is open. Dossier content appears in the same research page and refreshes when job status changes.
6. Area results remain available. Each accepted listing has its own child request, identity revision and job. Confirmation retries reuse that child; rejecting another result does not cancel accepted research.

The sticky inbox shows saved searches, pending result counts, running jobs and source progress. Navigation also shows pending confirmations and active research. Activity and reports are collapsed secondary controls. The inbox currently reads the existing latest-50 request history endpoint; full pagination and global counts beyond that window remain future work.

## Source collection

- Growth OS's local launcher starts its own authenticated collector. It does not load Scout or read a separately opened Maps tab.
- The collector keeps the search results tab while using a second tab for bounded profile enrichment. Area searches perform at most four bounded feed scrolls and return up to ten observed listings. Readable card observations survive a slow or unavailable detail page.
- Ratings across the observed result set remain intact. No exact-rating filter is added to the query. Compact review counts such as `1.2K` remain unknown as exact measurements rather than becoming a false count of 12.
- Consent, verification, unreadable markup, failed navigation and explicit empty searches remain distinct. The operator handles consent or CAPTCHA in the collector browser and explicitly retries.
- Live progress is read from the authenticated collector health endpoint through Growth OS. Browser-origin access and arbitrary URL collection remain disabled.
- Cancel targets the current collection run and invalidates its request revision. Closing the collector pages interrupts active navigation; late source results cannot create candidates or jobs after cancellation. A browser launch already in progress may finish before it observes cancellation.
- The collector profile is excluded from Vite's watcher so Chrome's changing profile files do not trigger app reloads. Profile-lock errors now identify the previous collector window instead of always recommending a browser installation.

## One dossier

Accepted area listings expose the other observed listings from that same search in the business dossier. Different ratings are preserved, and rejected identity matches are excluded. These records are labelled observed area listings: geographic distance, competitor relevance and website ownership are not asserted. This context is separate from the canonical competitor evidence and does not silently grant action authority.

Public website redirects retain their final public URL, and non-HTML pages fail discovery. Wolt and other ordering platforms retain their functional classification. They do not become verified official websites.

## Data and compatibility

`0070_market_research_links.sql` adds the durable parent/child association. Runtime setup and the migration match byte for byte. The full 69-file discovered migration chain and upgrade tests pass. Previous migration files remain unchanged. Existing single-business requests and dossiers remain readable; the old select/confirm API operations are retained for compatibility.

The Windows source ZIP now places the package files and launcher directly at its root, avoiding the earlier extra nested project folder. See `WINDOWS_START_HERE.md` for startup and data-preserving updates.

## Verification

- TypeScript passes.
- Focused discovery, collector, identity, dossier, migration and actual workerd checks: **59 passed, zero failed**.
- Available-checkout broad run: **540 passed, 51 failed** across 591 tests. The 51 failure names match the preceding baseline; no new failure name remains. Historical missing fixtures/docs, old UI assertions and Scout packaging/permission failures remain documented in the previous inventory. This is not a green whole-product certification.
- Production packaging runs the existing worker, client-asset and artifact checks before pushing the source and creating the deployment archive.
- No real Google Maps session, Windows launcher journey, or Scout crash reproduction was executed in this environment. DOM fixtures, HTTP collector protocol tests and workerd tests are explicitly controlled verification. Browser QA is unavailable in the supported environment; no substitute browser session was launched.
- No live business candidate was confirmed and no production business or scan was created by these controlled tests.

Exact test inventory: `GROWTH-OS-RESEARCH-TESTS-2026-10-21.json`.

## Remaining work

The local download provides the independent collector path. The hosted private workspace still requires a hosted collector or explicitly enabled Places configuration; its server cannot access the browser on a user's PC through localhost. No paid provider was silently enabled.

Public evidence collection and deterministic planning run after confirmation. Complete keyword-volume/ranking datasets, backlinks, licensed registry enrichment and AI-generated analyses still require their existing providers and actual execution. Automatic provider/model orchestration and budget controls need a separate, source-verified implementation phase. Search volume or backlinks cannot be invented from AI text.

Before release certification, exercise real single-business, area and website journeys on Windows; confirm the returned identity; verify public research reaches the dossier; and check consent, cancellation and restart behavior. Scout remains a separate follow-up; its reported crash has not been declared fixed by this Growth OS change.
