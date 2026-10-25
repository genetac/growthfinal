# Reusable client backend: source audit and integration model

Growth OS stays the research, planning and project-management platform. A client website gets a separate Node or PHP runtime with a selected set of modules. New visual designs and the future admin panel connect to those modules through the same versioned contract. Selecting PHP does not translate Node code.

This release adds a working profile compiler and a module selector in the dossier delivery plan. It does **not** extract or deploy either client runtime. No client source, database, secrets, customer records or uploaded media was copied into Growth OS. The inventory below is a read-only source audit, not a production certification.

## 1. What was inspected

| Supplied package | Inventory | Observed role |
| --- | --- | --- |
| almachaab-website-v1.12.0-rc.6.zip | 566 archive entries; 346 safely prepared source/document files | Next.js/React frontend, Node APIs, Prisma schema, PHP port, build/export scripts and deployment instructions |
| almachaab-getspace-upload-v1.12.0-rc.6.zip | 306 entries; 169 safely prepared source/document files | Generated public pages in public_html and private PHP application in almachaab-app |

The private PHP application in the first package and the deployment package have **38 identical files**. The remaining `shared.json` differs only in `defaultNavigation`. Both sides have the same filenames. These are related runtime variants with deliberate API compatibility, not unrelated websites. Generated navigation already shows why one source of defaults and contract tests matter.

The Node source has **55 API route files and 82 explicit method/path pairs**. PHP has **78 registered method/regex pairs**, including one regex covering two stream paths that intentionally return a fallback. Counts describe registration syntax; they do not prove semantic parity. The Prisma schema has **16 models**, with additional CMS, staff, configuration and history records stored under `Setting` keys.

The adjacent `ALMA-BACKEND-INVENTORY-2026-10-22.json` records archive hashes, route inventory, schema names and hashes of representative inspected files. Private config/database entries were excluded. No dependencies from either supplied project were installed, no client code or database was executed, and no SMTP/payment/OAuth account was contacted.

## 2. Backend capability map

“Present” means implementation was found and inspected. Configuration, correct credentials and runtime acceptance are separate states.

| Capability | Node source | PHP source | Reusable boundary / representative source |
| --- | --- | --- | --- |
| Business configuration | Present | Present | Identity, hours, theme, currency, tax, opening state and external ordering links; `src/lib/settings.ts`, PHP `Settings.php` |
| Owner and staff access | Present | Present | Signed sessions, password hashing, revocation, owner/editor/kitchen roles and permission gates; `auth.ts`, `staff.ts`, PHP `Auth.php`, `Staff.php` |
| Customer accounts | Present | Present | Password registration/login, own orders, loyalty and push; `userauth.ts`, auth/me routes, PHP `CustomerApi.php` |
| Social sign-in | Google/Facebook/Telegram implementations | Explicitly disabled | Node NextAuth/Telegram/account-linking adapters; PHP `PublicApi::socialConfig` returns disabled providers |
| CMS and articles | Present | Present; static publishing boundary | Draft/published records, optimistic revision conflict, history, restore and redirect-aware pages; `cms.ts`, `cms-schema.ts`, PHP `Cms.php`, `CmsApi.php` |
| Design tokens and structured blocks | Present | Same document family | Theme colors/fonts/radius; paragraph, heading, quote, list, markdown, image, button, visitor, people and business blocks |
| Media | Present | Present | Re-encoded image uploads, library metadata and safe serving; Node sharp vs PHP GD; upload/files routes, `Images.php` |
| Menu | Present | Present | Categories, sorting, prices, availability, dietary display/review and branch references; menu API, `public-menu.ts`, PHP `Menu.php` |
| Pickup and tracking | Present | Present | Server-owned prices, tax/fee totals, random tracking credential, order history and kitchen status; `orders.ts`, `/api/orders`, PHP `Orders.php`, `PublicApi.php` |
| Restaurant reservations | Present | Present | Reservation requests use the order table; not verified appointment scheduling, capacity allocation or service calendars |
| Branch settings | Present | Present | Location CRUD and default-branch tax/delivery-fee resolution; `locations.ts`, PHP `OrdersApi.php` |
| Online payments | Stripe and PayPal implementations | Explicitly disabled | Node checkout, Stripe signature verification, PayPal capture and fulfilment; PHP payment config advertises false |
| Transactional email | Present | Present | SMTP configuration and editable templates for order/reservation events; `mail.ts`, `email-templates.ts`, PHP `Mail.php`, `Smtp.php` |
| Browser push | Present | Present | Owner/customer subscriptions and VAPID; `push.ts`, PHP `Push.php` |
| Loyalty | Present; pilot gate | Present; pilot gate | Profiles, transactions, rewards, redemption and order-linked deduplication; `loyalty.ts`, PHP `Loyalty.php` |
| Dormant-customer follow-up | Push workflow; email blocked | Same restriction | `crm.ts` and PHP `Loyalty::winBack` reject marketing email until consent/unsubscribe work is implemented. Transactional receipts are separate |
| Recommendations | Present; no AI required | Present; no AI required | Order co-occurrence and category fallback; `recommendations.ts`, PHP `PublicApi::recommendations` |
| Live kitchen/tracking updates | In-process SSE | Polling fallback | `events.ts`, stream routes; PHP `PublicApi::noStream` returns 204 to stop EventSource, with polling in clients |
| Rating display | Manual/hidden and optional Places fetch | Manual/hidden; no automatic fetch | Node `src/app/page.tsx` fetches Places when auto mode/key/place ID are configured; optional, separate from Growth OS public discovery |
| SEO | Dynamic rendering/generation | Generated static HTML plus live hydration | Metadata, JSON-LD, robots and sitemap; `schema.ts`, app metadata routes, static build/export scripts |
| Publishing and operations | Build/runtime deployment scripts | API-triggered GitHub rebuild + static upload | PHP `Publish.php` includes dispatch state and sanitized build snapshot; an accepted dispatch is not a completed deployment |
| Health, scheduled work and throttling | Mixed scripts and in-process state | Dedicated health/CLI, persistent rate limits | PHP `Health.php`, `cron.php`, `RateLimit.php`; validate runtime-specific operational contracts |

### Storage and content shape

The shared schema covers `Setting`, `Settings`, `User`, `Account`, `Category`, `MenuItem`, `Order`, `Media`, `Location`, `PushSubscription`, `LoyaltyProfile`, `LoyaltyTransaction`, `Reward`, `RewardRedemption`, `Article`, and `RateLimit`.

`Setting` also stores versioned CMS documents, content/theme/hours, staff, metadata and operation state. Copying only the 16 table definitions would lose part of the application contract. PHP deliberately handles Prisma-style timestamp, Boolean and ID representation in its DB helpers. Schema similarity does not certify that moving a live SQLite file between runtimes is safe; migrations and a restore drill must prove compatibility.

## 3. Recommended backbone

Use one core contract and two runtime adapters. Reuse the existing backend domain logic after sanitizing and testing it. Keep public design components and admin navigation replaceable.

```mermaid
flowchart TD
  P["Client profile"] --> C["Module compiler"]
  C --> N["Node adapter"]
  C --> H["PHP adapter"]
  N --> A["Versioned client API"]
  H --> A
  A --> D["Public design"]
  A --> M["Admin interface"]
  N --> E["Durable event outbox"]
  H --> E
  E --> O["Approved automations"]
```

The compiler now exists. The extracted runtime adapters, common executable API validator and durable outbox are the next implementation stages.

| Layer | Owns | Must not own |
| --- | --- | --- |
| Client profile | ID, display name, origin, market/locale/time zone/currency, runtime, design ID and enabled modules | API keys, customer data, database snapshots or copied client defaults |
| Core modules | Business config, access, CMS, media and technical SEO contracts | Hardcoded Alma branding, restaurant-specific copy or another tenant’s records |
| Vertical modules | Restaurant menu, pickup, reservation requests, kitchen, loyalty and order-based recommendations | Assumed support for dentists, salons, inventory logistics or arbitrary appointments |
| Runtime adapter | Storage, sessions, uploads, provider execution, document rendering, build/publish and health | Decisions based solely on design labels or an AI success claim |
| Design | Layout, tokens and components bound to published data and declared slots | Server pricing, payment settlement, secrets, permission decisions or direct DB writes |
| Admin | Navigation and forms for enabled modules, previews and understandable status | A second content authority or client-only authorization |
| Growth OS | Evidence, planning, project references, reviewed changes and verified operation receipts | Direct reuse of the website’s private DB as a SaaS-wide customer database |

Start with **one isolated runtime, database, upload store and set of credentials per client**. Existing singleton settings and unscoped records are a single-business implementation. Converting these apps into a shared multi-tenant database is a separate migration, not a config flag. Growth OS itself retains its workspace boundaries.

The existing Node/PHP runtime is also not the same execution target as Growth OS’s hosted Worker. Node packages, native image processing, local SQLite and PHP execution need appropriate hosts or explicit remote adapters. Do not bundle client runtimes into the Worker and assume they execute unchanged.

### Stable public and admin integration

The compiled design bindings declare business, page, metadata, image, catalog, checkout, tracking, reservations, account, rewards and optional provider slots. Concrete adapters validate actual payloads before a design consumes them. `adapter:` entries in the specification deliberately mark operations without one shared legacy URL; they are **not callable endpoints**. Paths refer to the **client runtime’s API**, not Growth OS routes.

CMS writes retain the inspected `PUT /api/admin/cms` shape: `key`, `value`, `revision`, `mode`. A revision mismatch is 409. Publishing additionally requires publish permission. Document keys and block types are declared in the compiler output. Public pages read published projections; CMS drafts and vault data stay private.

An enabled module produces proposed admin navigation with the actual endpoint permission family (including owner-only sections). Hiding a menu item is presentation; the server must keep enforcing its existing guards. Build the redesigned admin against this same module/permission definition, not a duplicated list of every possible page.

### Automation boundary

The Node event bus is ephemeral. PHP deferred work runs after the response and logs failures, but neither mechanism is a durable integration queue. For reusable automation, add a transactionally written outbox with event ID, client ID, aggregate version, type, occurrence time, correlation ID and a private payload reference. Consumers deduplicate event IDs, record retries and delivery results, and respect authorizations.

Separate `order.created`, `payment.verified`, `reservation.requested`, `content.published`, and confirmed external delivery. The compiler proposes these names; it does not claim those versioned events are already emitted. Never use a page redirect as a payment receipt, a successful order as an email receipt, or a GitHub dispatch as proof of published content.

## 4. Gaps to resolve before extracting the production templates

1. **Client-specific defaults.** Identity, origin, people, author, cuisine, text, order prefix, time zone and branded URLs appear in code/defaults/scripts. Replace them with an approved profile and blank per-client bootstrap. Generate PHP shared defaults from one sanitized source; prevent the observed navigation drift with contract checks.
2. **Concurrent order numbers.** Node `nextOrderNumber()` reads and updates the settings counter separately; order creation occurs later. This is a possible concurrent allocation race. PHP wraps counter and insert in `Db::tx` with `BEGIN IMMEDIATE`. Make the Node allocation/create operation atomic and test simultaneous orders before standardizing it.
3. **Stock and reservation semantics.** Both price-cart implementations reject zero/negative stock but do not compare the requested quantity to a positive `stockCount` in that function. Quantities, duplicate lines, inventory reservation and capacity/time rules need explicit acceptance tests. A request-based table reservation must not become a guaranteed appointment.
4. **Payment concurrency.** Node fulfilment first reads payment status then updates and triggers side effects. The sequential already-paid check is useful but is not proof of concurrency-safe settlement. Add atomic transition/event deduplication and tests for repeated and parallel callbacks, expected amount/currency/order and failed notifications.
5. **Durable events and shared state.** Replace process-local SSE/event state and applicable login/request throttles before scaling Node over multiple instances. Retain PHP polling where suitable. Add receipt-backed jobs rather than silently treating deferred notifications as completed delivery.
6. **Explicit runtime parity.** PHP cannot activate existing Node payment, OAuth, SSE or Places-fetch code by changing a toggle. Build adapters or show unavailable. Preserve the intentional marketing-email block until the missing opt-in/unsubscribe flow is implemented and verified.
7. **Publishing freshness.** PHP live endpoints can update hydrated content before the static rebuild finishes. Expose saved → rebuild requested → built → deployed → verified states; check indexable HTML, sitemap and redirects after deployment.
8. **Portable operations.** Validate chosen PHP extensions, Node build/tooling assumptions, trusted proxy/session configuration, stable encryption, fresh owner setup, persistent storage, backup restore, scheduled work and rollback on the actual host. Do not reuse a factory login, repo token or historical DB as a new client bootstrap.

These are source-observed integration risks and missing portability work. They are not claims that production orders or accounts were attacked or that a particular live client deployment is broken.

## 5. What works in Growth OS now

- `lib/client-backbone.ts` is the sole runtime/module catalog and deterministic compiler. It resolves dependencies, validates a versioned profile, distinguishes source presence from runtime verification, rejects secret-bearing extra fields, identifies missing business inputs and blocks unsupported runtime/vertical modules.
- The dossier’s delivery plan uses this catalog. Its collapsible module selector, runtime limits, blockers, proposed admin sections and design slots all describe the same compiled plan. Brief download/copy includes that specification. Client-profile download provides a smaller reusable input.
- `examples/client-backbone/restaurant.json` and `general.json` are synthetic profiles; neither includes Alma client data. A general business starts with content/admin/SEO, not restaurant operations.
- The CLI creates the same specification without starting a server, installing client code, calling a provider, changing a DB or deploying. Connections remain unverified until real client-runtime checks succeed.

## 6. Local use

Open the folder containing `package.json` and `package-lock.json`. For the updated Growth OS app, run each command separately in PowerShell:

```powershell
Set-Location -LiteralPath 'C:\Users\multi billionaire\Desktop\GrowthOS'
npm.cmd ci
node .\node_modules\@playwright\test\cli.js install chromium
npm.cmd run doctor
npm.cmd run local:start
```

The launcher prints the actual local URL and starts the standalone collector. In a dossier, open the **Plan** section, choose the runtime, then open **Reusable client backend**. This works without Scout.

To use the backbone planner on its own:

```powershell
npm.cmd run backbone:plan -- --profile examples/client-backbone/restaurant.json --out restaurant-integration-plan.json
npm.cmd run backbone:plan -- --profile examples/client-backbone/general.json --out business-integration-plan.json
npm.cmd run test:backbone
```

Copy an example profile for a new client, set the approved facts/runtime/design/modules and compile it. Use a new output filename: the CLI refuses to overwrite an existing file. A plan containing blockers is still a valid specification; its status explains the work needed and never authorizes execution. Connection entries are logical private-config handles, not environment variables to paste into the browser. Existing provider secrets remain in the client runtime’s vault/configuration.

## 7. Implementation sequence and acceptance gates

| Stage | Deliverable | Acceptance before moving on |
| --- | --- | --- |
| 1 — complete here | Source inventory, runtime/module catalog, profile schema/compiler, dossier selector and exports | Deterministic dependency closure; unsupported PHP/vertical combinations visibly blocked; no credential values in profiles; focused Growth OS checks |
| 2 — extract one golden Node runtime | Sanitized core and restaurant modules with blank fresh-client bootstrap; fixes for allocation/settlement races | Runtime builds; CMS revision/permissions, server-priced checkout, simultaneous orders, stock/capacity and duplicate callbacks tested; no Alma defaults/customers/secrets |
| 3 — bind PHP to the same contract | PHP adapter, shared generated defaults, polling and static-build receipts | Equivalent supported flows pass on a compatible PHP host; unsupported integrations stay disabled; live/static content and SEO verified |
| 4 — design and admin kits | Replaceable design tokens/slots and module-driven admin; start with one validated restaurant and one general business design | Switching designs preserves content/order/customer contracts; disabled modules have no active UI; server permissions remain authoritative |
| 5 — automation and maintenance | Transactional outbox, client-scoped connectors, staging/build/deploy receipts, monitoring and rollback | Retry/deduplication/isolation tests; verified delivery; explicit project authorization; backup restore and rollback exercised |
| 6 — self-service packaging | Guided onboarding, usage/spend limits, subscriptions/tokens and paid assistance | Fresh tenant onboarding and billing/isolation tested end to end; configured/verified/deployed states always come from evidence |

This order reuses what already exists while keeping new designs, future admin work and client onboarding independent of runtime-specific details.

## 8. Verification

TypeScript, the production Worker build and all 104 focused checks pass. The eight new backbone checks are included in that total. Supported browser QA verified the PHP capability change, explicit payment blocker, collapsible module details and the downloaded profile while the dossier stayed open. The screenshot uses a labelled synthetic business, not live Alma evidence.

The broader historical suite was not rerun for this bounded catalog/UI change; its preceding release recorded 577 passes and 51 failures. No Node/PHP client runtime, provider account, Windows installation or real client deployment was certified here. See `CLIENT-BACKBONE-VERIFICATION-2026-10-22.json` for the exact verification boundaries.
