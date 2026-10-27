# Growth OS rc40.7 — a business solutions platform

This is the rc40.7 implementation/support boundary. For the current cross-product implementation order, use the [unified plan v3](integration-plan-v2/Growth-OS-Unified-Integration-Master-Plan.md); its sequence supersedes older roadmap sections below.
25 October 2026. The product now has a shared, typed library of 61 solution areas across nine categories and 12 industry starter sets. The library covers every functional row in the supplied gym implementation reference. The reference prices and headline deal value are not used as pricing evidence or imported into the service catalog.

## The product model

Growth OS owns the confirmed business profile, research, proposed scope, selected providers, commercial estimate, approval history and delivery evidence. Specialist providers can supply messaging, payments, scheduling, CRM, POS and other operational systems. Each implementation still needs the client's permissions, appropriate account plan, data mapping and acceptance tests.

Clients select outcomes in **Dossier → Explore business solutions**. They can search, browse nine categories, choose an industry starter, select up to 24 explicit areas and propose providers. Required scope dependencies are added to the review automatically. Those dependencies are planning requirements; they do not connect accounts or execute work. A gym's membership selection cannot silently activate the restaurant checkout backend.

The proposed areas, dependencies and provider preferences appear in the proposed 30-day plan, JSON/HTML presentation and agency request record. The client can download their current choices rather than only the original operator snapshot. Confirmation remains tied to the exact business and snapshot, with server-validated solution/provider pairs and server-calculated service prices. Changing scope under the same submitted operation key is rejected rather than overwriting an earlier request.

**Source available**, **engine source**, **integration project** and **managed service** are different readiness states. None is a claim of a live, verified customer deployment. Vendor documentation and dated checks support feasibility, not a promise that every vendor plan, country or existing installation is compatible.

The 30-day presentation is a proposed sequence for the agreed website scope. A large ERP, multi-location rollout, mobile app or hardware project requires its own schedule and statement of work; selection in this interface is not a universal 30-day delivery guarantee.

## Current module scope and work desk extension

The welcome module guide now uses one shared 61-entry specification across Selection guide, Preview module, What connects, Kit coverage and How we verify. It explains finite proposed units, concrete inputs, existing source, implementation work, required/conditional/bundled dependencies, extra-scope triggers and completion evidence. Every one of the 16 partial areas has an individual build/verification plan. Research is a delivered Core service, not an outside-kit installation. Catalogue classification is now seven in-kit, 16 partial, 19 not-in-kit, 11 services and eight outside this review; it is not a deployment completion count.

The default admin work desk connects incoming orders, original contacts/selections, confirmed-business evidence, internal tasks/contact history, deterministic reviews and narrow worker grants. Its implementation library can turn explicit work items into tasks and save versioned module briefs. API entries remain specifications only. The customer status capability exposes safe progress and approved updates, with expiry and rotation/revocation; owner-private Site access still applies. See [agency operations](../AGENCY_GOD_MODE.md).

The uploaded 27 October price review remains an internal draft reference. Current €2,499 and 50/50 Core terms, individual prices and existing accepted agreements are preserved. Standard ecommerce includes its catalogue/payment unit, memberships include their one billing connection, managed care includes basic hosting/enhanced recovery, and reserved engineering includes managed care; the cart prevents duplicate billing of the same output. Additional gateways, hardware, bespoke migration and larger units require a reviewed scope. No missing client integration is made live merely by explaining it here.

## Sender implementation

Settings now includes encrypted, workspace-specific Sender credentials and a read-only account test. It calls only `GET https://api.sender.net/v2/groups?page=1&limit=1`. The endpoint is fixed, redirects are not followed, the response is bounded, and no returned group/contact information is exposed or imported. Errors do not reflect upstream account details or tokens. Restricted business-scoped team members cannot manage or test this workspace-wide account. Sender credentials cannot fall back to a shared deployment token.

Sender's published pricing currently includes a branded free email tier with 2,500 subscribers and 15,000 emails a month. SMS plan eligibility and credit charges are separate. The UI records the check date and links to the current official terms. Live credentials were not used during development.

This release does not implement campaign sends, contact sync, SMS execution or marketing workflows. Before enabling them, implement per-business audience routing, permission evidence, suppression/unsubscribe synchronization, frequency and quiet-hour rules, approved content, usage caps, an outbox, delivery callbacks, duplicate protection and a human escalation path. A workspace account check is not sufficient authorization to contact a client's audience.

## Commercial structure

Keep three commercial layers visible:

1. **Implementation:** discovery, configuration, migration, integration, testing and training, with clear deliverables and exclusions.
2. **Provider and infrastructure charges:** subscriptions, seats, phone numbers, messages, AI tokens/minutes, transactions, devices, hosting and storage. Confirm current terms for the client's country and account plan.
3. **Managed operation:** agreed support hours, monitoring, backups, updates, reporting and improvement work. State response targets, capacity and escalation explicitly.

Only active, publicly orderable services from the agency's real catalog produce price totals. Broader solution requests remain quote-required unless their deliverables are explicitly included. The system does not add fictional prices, label unpriced work free, or treat the screenshot as a benchmark for what a client should pay.

Useful service families are a researched website foundation, acquisition and conversion, sales and customer relationships, operational systems, retention and communications, and managed operation. A particular client should receive a coherent subset with one accountable delivery owner, rather than an indiscriminate list of everything available.

## Integration contract for the next implementation

Every executable adapter should declare capability, provider API/version, required scopes, business-level identity, consent/purpose, input/output schema, data authority, costs, budgets, event IDs, deduplication, retry/uncertainty handling, callback verification, human approval, acceptance tests, monitoring and rollback. Provider and implementation readiness must be recorded separately from credentials being configured.

Keep the existing Node/PHP client-runtime support matrix. Generic bookings, membership billing, payroll, door access and mobile apps need their own implementations. Restaurant reservations and checkout cannot be relabelled to cover those workflows. The engine's agency CRM/proposal code also needs explicit client adaptation before selling it as a client's own CRM.

## Next implementation sequence

| Priority | Delivery | Completion gate |
| --- | --- | --- |
| 1 | Bind priced services to included solution areas, backend modules, page limits and explicit exclusions | Changing a bundle updates scope and estimate together; custom work remains quote-required |
| 2 | Sender permissioned audience sync, campaign drafts, suppression, outbox and receipts | Per-business isolation, opt-out replay, consent checks, budgets and approved test audience pass |
| 3 | Generic booking and inbound voice/chat pilot | Resource/time-zone/capacity tests, verified language behavior, staff transfer and outage fallback pass |
| 4 | CRM, accounting/POS and inventory adapter pilot | Owner-approved mapping, licensing/API access, reconciliation, refunds and restore pass |
| 5 | Fitness memberships, classes, member app and physical access | Billing entitlements, cancellations, device compatibility, offline/safety review and staged rollout pass |
| 6 | Ongoing managed service and broader SaaS access | Staffed support, usage reconciliation, incident ownership, restore drill and tenant lifecycle pass |

Country-specific payroll, fiscal POS, sensitive health/HR data and physical access require specialist review of the actual implementation. Do not advertise a country, safety or compliance certification on the basis of a catalog entry.

## Use and local launch

The hosted workspace retains its private audience. Configure an agency catalog before issuing priced client order links. Open a business dossier, expand **Explore business solutions**, choose a starter or individual areas, choose proposed providers, then save. Reissue a client link when changing its saved operator plan. Client-side adjustments are recorded when the service request is confirmed; an offline file cannot send a request.

For local use, extract the rc40.7 ZIP, enter the folder containing `package.json`, then run these lines separately in regular PowerShell:

```powershell
npm.cmd ci
npx.cmd playwright install chromium
npm.cmd run local:start
```

Keep the terminal open and use the printed URL. Preserve the previous local workspace and take a backup before restoring its database, configuration or encrypted key into a new folder. Scout and Google Places remain optional for standalone browser collection. Hosted Maps research still needs a reachable configured collector or supported provider.

## Sources and verification boundaries

The accompanying `ALL-IN-ONE-CATALOG.md` is generated from the same definitions used by the app. `SOLUTIONS-VERIFICATION.json` records the executed checks. Controlled tests and synthetic browser previews do not certify live vendor accounts, messages, a Windows installation, a hardware rollout or a real client deployment. Earlier open security/operations audit gates remain applicable.

Official provider references checked on 25 October 2026:

- Sender pricing: https://www.sender.net/pricing/
- Sender API and group list: https://api.sender.net/ and https://api.sender.net/groups/list-all/
- Twilio Voice: https://www.twilio.com/docs/voice/api
- Stripe subscriptions: https://docs.stripe.com/billing/subscriptions/overview
- Cal.com API: https://cal.com/docs/api-reference/v2/introduction
- HubSpot API: https://developers.hubspot.com/docs/api-reference/latest/overview
- Odoo POS: https://www.odoo.com/app/point-of-sale-features
- WhatsApp onboarding: https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started
- n8n webhooks: https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook

These are scoped provider options and implementation paths. No external account was connected and no campaign, email, SMS, call, payment or deployment to a client's business was executed during this release work.

## Welcome, cart and administration — 26 October 2026

The current customer entry is **/welcome**. Its 66 offers comprise five bundles plus the 61 existing solution areas, available through a guided nine-category explorer after the opening delivery/support page and bilingual agreement showcase. EUR prices are editable starting-price proposals with dated indicative USD conversions; existing saved agency prices remain authoritative until reviewed. EUR/USD are supported during administrator review. These are proposals, never inferred vendor fees or measured popularity. The operator must review capacity and terms in **/admin?view=offers**, activate the canonical agency catalog and use the returned capability URL. GROWTH_OS_WELCOME_PORTAL_TOKEN optionally selects that profile for the default page. A missing profile leaves registration disabled with an explanation; prices and roadmap planning still work.

Four stages connect actual selected IDs to the visual roadmap. Every service has inline preview, connections and acceptance tabs; category search and four-module pages bound the visible catalog, while all cart names remain accessible. Bundles replace overlapping individual selections rather than charging twice. Carts accept at most 12 offers and enforce the existing 24-solution contract. One-time/monthly estimates remain separate; quote-only items remain unpriced. Session storage keeps catalog-bound service IDs and allowlisted presentation preferences with a 24-hour lifetime; contact details are not stored there.

Business details propose a roadmap. Submission validates live prices and saves the exact original quote and scope in existing agency intake/inbox records; a lost-response retry returns that receipt even if prices later change. Altered details under the same key and new submissions against stale prices are rejected. No provider or research job starts from public registration. The operator opens the request, confirms identity in its canonical research record and explicitly applies reviewed Node/PHP scope. Existing dossier choices are preserved, dependencies expand the saved proposal, and runtime/price conflicts require review.

ZIP/RAR uploads use 24-hour request-bound encrypted tickets and private write-once R2 objects, capped at 8 MiB with filename/signature validation. They are never unpacked or executed. Reads require workspace-wide approval and current retention metadata; intended expiry is 30 days. A failed upload receipt preserves an already accepted object and can recover through a same-file retry. Cleanup handles one page of 100 objects with continuation; actual host scheduling remains an acceptance gate. This is a manual review flow, not automatic source installation or malware certification.

The same protected **/admin** now contains research, dossiers, system readiness, offers, registered projects, settings and AI routing. Existing system-readiness remains a configuration/check-history projection, not an end-to-end automation runner. The customer callback is a 1–2 working hour target during staffed hours, with actual follow-up to be verified operationally. New terms propose 30-day delivery after deposit, scope approval and required inputs, 50/50 payments and 30-day support after final payment, alongside a separate two-month technical warranty after acceptance. Earlier accepted agreements and saved terms remain intact. New features/designs and third-party costs require a quote.

The owner-private hosted audience is preserved. New public routes have their own capability checks and do not bypass private administrator authorization. No Alma client launch, live provider action, actual external notification or production offer activation is represented by these changes. The current audit fixes and open collector/client-runtime/operations gates are recorded in [the alignment review](BACKEND-VISUAL-ALIGNMENT.md).

The actual Node client UI is compiled for presentation by `node presentation-demos/build.mjs` (maintainer dependency: existing esbuild plus Python 3 ZIP reading). The committed static frame requires neither Python nor a client backend at hosted runtime. Its provenance lists the archive SHA, 68 source hashes, adapted CRM explanation, exact script hash and generated HTML hash. The Node/Getspace/Render client archives and PHP capability limits remain unchanged. This preview is not a new generic implementation backend.

New intake snapshots include validated voice/content/measurement preferences, service terms and integer-cent deposit/balance figures. Operator adoption retains them in the confirmed business dossier, and JSON/client-plan selections preserve them. No credentials or provider capabilities are issued by selecting a presentation option.


## Showcase, itemized pricing and restaurant journeys — 26 October 2026

The explorer retains all 61 areas across nine categories. Category counts, expanded child modules on desktop, visible category buttons on mobile and a module breadcrumb expose the hierarchy. Four compact suggested plan cards follow the explorer. An optional searchable price table covers all modules and retains the same selection, overlap and maximum-scope rules as the cart.

`lib/module-pricing.ts` contains explicit proposed implementation starting points. `lib/price-display.ts` owns a dated display-only ECB conversion: EUR 1 = USD 1.1188, 26 October 2026. The administrator's existing saved price and currency stay authoritative. Individual monthly services and one-time work remain separate; providers, usage, hardware, dependencies and tax treatment require reviewed scope. The optional partner website proposal is €2,490 for its defined website/content/handover scope; it does not purchase the full integration catalog. No production offer profile was activated.

Accessibility, restaurant menu, pickup and table reservations open the actual pinned `MenuBrowser` and `Checkout` components with synthetic dishes. The phone view shows the original category rail and tap controls. Table-only, table-with-menu and pickup paths are available. Successful sample submissions remain in memory and show the synthetic staff dashboard. Payment methods and real accounts remain disabled.

Visual editor opens the actual `VisualSiteEditor`, its section inspector, device frames, rich text, page/document editors and Puck block tools. It also exposes the requested full-kit link. The bundled frame includes 68 source files, exact script-hash CSP, network denial and opaque-origin sandboxing; about: srcdoc frames support nested device previews. CMS drafts use synthetic revision checks. This is a demonstration of existing frontend source, not another live customer backend.

The generated catalog now includes 66 itemized offers, 21 reusable Node/PHP backend modules, 29 grouped named connection entries (including ten AI endpoint options), eight specialist provider options and all 20 functional rows in the supplied reference image. Entries explicitly distinguish available source, configuration, partial runtime support and projects requiring implementation. Full checks and limitations are in [validation](VALIDATION.md); a catalog entry never certifies a live provider.


## Alma-only coverage and reviewed references — 26 October 2026

All nine existing categories, 61 solution IDs, offer IDs and prices are retained. The design update improves spacing, contrast, card treatment, price alignment and focus states without replacing the module layout. Public cards and the full price table show a source-coverage badge; a Kit coverage tab explains the actual restaurant foundation, runtime differences and remaining work.

The canonical registry is [alma-kit-capabilities.ts](../../lib/alma-kit-capabilities.ts). Its states distinguish seven in-kit foundations, 16 partial capabilities, 19 not-in-kit capabilities, nine scoped services and ten outside-review entries. These are not installation/activation assertions. Nineteen missing catalog capabilities must not be confused with the seven catalog-packaging gaps: six existing reference areas are bundled (CMS, tracking, kitchen, push/email, admin/help and runtime delivery), and optional restaurant AI editing lacks a dedicated offer. No new orderable SKU is fabricated by this map.

The administrator-only offers view has a collapsible reference map, missing-work list and review findings. [The private review reference](../../lib/alma-review-reference.ts) compares Grok, Google Gemini, Lovable and Base44, records both uploaded-input hashes, qualifies 11 material claims and orders four acceptance phases. The private data is projected by welcomeAdminState only after workspace-wide administrator authorization. Public catalog responses and client JavaScript must not contain the internal valuation reference.

The optional restaurant document editing assistant is source-present and remains gated by restaurant-owned provider setup and human draft acceptance. It is separate from the excluded AI OS automation layer. The review does not adopt automated provisioning, multi-tenant architecture, generic dispatch or AI OS subscription valuation. Base44's module grouping is a reference only; the existing categories stay authoritative. Review pricing, mandatory care, geographic multipliers and floors are not new approved offers. No provider, campaign, payment or restaurant deployment is executed by this map.

## Guided delivery and isolated representations

The opening **Delivery & support** page explains the work, handover and support. Its capability exploration is collapsed until opened. **30-day agreement** is the next navigation view, with Lithuanian/English versions of the same scope, four delivery windows, split payment, account ownership, support and warranty terms. **Choose modules** begins with outcome guidance; a category choice reveals the existing explorer. Each module starts with guidance and reveals its preview only on request. Categories and all 61 solution IDs remain intact. Optional starting plans and the full price list are collapsed.

All visible kit branding is **Broader kit**, including sample content, module labels and the protected reference map. The default bundle proposal is **€2,499**, split €1,249.50/€1,249.50. Both complete and partly covered existing foundations are included; extensions, providers and unsupported runtime work are explicit. The offer records 23 included-foundation IDs; intake snapshots them alongside prices/terms. Duplicate complete-foundation charges are denied by the same server/cart validation. Partial areas retain a separate extension review. Saved prices and original agreements remain authoritative.

The demo frame has no admin sidebar or sibling-module navigation. Each preview chooses one allowlisted screen at mount. Booking completion produces a local receipt; it does not navigate to kitchen/admin. Menu and pickup stay in their own modes. The website preview renders inert components with sample content. The full visual editor retains its own editing controls, with no switch to booking or live client link. Original client archives/assets and their hashes remain unchanged; the demo build records neutral-branding adaptations separately. Private review findings remain protected and general AI OS automation remains excluded.

## Module workbench and next delivery increments — 27 October 2026

The operator can open **/admin?view=modules** from the new Module workbench navigation item. Every catalogue module reuses its existing contract and proposed flow, with the current source assessment, next implementation and critical failure case. A proposed arrow, source foundation or local check is not a connection, installation or launch approval. The workbench has English/Lithuanian interface copy; the underlying 61 catalogue titles and technical audit text remain English. No data from the interactive checks is persisted or transmitted. Use synthetic inputs.

| Area | What this increment actually implements | What still needs implementation and acceptance |
| --- | --- | --- |
| SMS and transactional email | A local draft check covers recipient format, a bounded message, event key, operator-recorded permission, suppression and duplicate flags. Provider guidance links to Sender, Brevo and Twilio. | Persistent business-scoped outbox, consent/opt-out and quiet hours, budgets, credential management, actual transport adapters, authenticated inbound and delivery callbacks, reconciliation, retries/unknown outcome, and a real staged provider test. Sender currently has a separate account-read check only. |
| Migration | A bounded in-browser JSON preview maps `source_id`, `name`, `email` to `external_id`, `display_name`, `email`; invalid or duplicated records suppress mapped output. | Authorized source export, target-specific import, evidence and field ownership, secret-safe staging, count/sample reconciliation, restore drill, cutover and rollback. Existing ZIP/RAR intake retains an archive for manual review; it does not extract, execute or install it. |
| Local SEO | An escaped JSON-LD draft builder for restaurant, construction, carpentry, logistics and general businesses uses operator-confirmed facts. It omits invented ratings, hours, menu and coordinates. A non-public location gets an Organization draft. | Confirm page visibility and client ownership; independently validate and approve the draft, publish through the selected site/CMS, re-observe the live page, audit business profiles and measure real search outcomes. Node and PHP release paths need their own tests. |
| Voice receptionist | A reference-only flow shows phone provider, notice/permission, optional recording, speech/translation, staff review and a separately authorized learning experiment. | Provider selection and lawful processing basis, business-scoped access and retention/deletion, documented training permission, actual call/speech adapters, human handoff, interruption/fallback, cost controls and staged evaluation. Recording calls does not automatically create a private voice model. General AI OS orchestration remains deferred. |
| CRM, loyalty and industry adaptation | Existing project/agency CRM and restaurant kit sources remain separately classified; their contract and transfer boundaries are visible in the workbench. | Implement client-owned customer records, roles, consent, reconciliation, reversible rewards and industry-specific workflows. Restaurant orders cannot be assumed to represent trucking dispatch or shipping events. |
| Translation | The delivery/support overview, its nine direction cards, the 30-day agreement and workbench controls have English/Lithuanian copy; the overview passes its selected language to the agreement. | Translate and review the rest of the customer pages, 61 module descriptions and admin, including validation/errors, notices and exports; preserve equivalent routes and complete keyboard/screen-reader and language-specific QA. |
| Weekly reports | Existing project milestone/review records provide a starting point for manual review. | A business-scoped report must collect dated evidence, accepted work, actual outcomes, pending/failed checks, next tasks and human-approved wording; configure a schedule, recipients, permissions and delivery receipts separately. No recurring report was scheduled here. |

### Ordered engineering work after this increment

1. **Project-scoped execution ledger:** connect a selected module to an immutable scope and business, supported adapter/version, environment, secret reference, configuration revision, operator, expected checks and change-triggered invalidation. Keep local simulation, staged provider tests and client acceptance separate. A failed or unrun check must never produce “ready to launch”.
2. **Website and source onboarding:** confirm ownership/delegated access and approved URL/CMS or reviewed archive. Identify compatible stack and modules without executing uploaded code; set strict archive/size/decompression/secret limits and use an isolated inspection environment before any future extraction. Produce a reviewable compatibility report. Arbitrary public websites and archives cannot safely or reliably be auto-connected without an adapter, permissions, build and target-specific acceptance.
3. **First real messaging adapter:** choose one provider per client, provision business-scoped credentials, verify sender/domain and country, implement fixed-endpoint HTTPS transport, durable per-recipient effects, explicit permission and suppression, bounded costs and rate limits, verified inbound/status webhooks, uncertainty reconciliation and staff recovery. Use sandbox/test recipients before a separately approved live campaign. SMTP needs an environment that supports its transport; the current Worker has no raw TCP socket support.
4. **Migration execution:** extend the current sample mapper to versioned field mappings for an explicitly supported source/target pair; dry-run approved export, preserve a recoverable backup, validate unique identity and relations, quarantine rejected rows, compare totals and samples, rehearse restore, and require an approved cutover and a rollback owner.
5. **Search and content:** bind confirmed business facts and provenance to schema/content drafts, supported article templates, canonical URLs, robots/sitemap checks and internal links. Distinguish crawl restrictions from index restrictions, track revisions, require review before publishing and recheck the exact destination. Restaurants, carpenters and construction/logistics businesses need different factual templates. Do not fabricate reviews, locations, prices or competitor claims; do not promise AI recommendations or ranking.
6. **Client CRM and loyalty:** separate agency sales records from each client’s data. Specify lead/contact/company ownership, role scopes, activity, consent and deletions, then adapt the restaurant loyalty ledger with configurable reward rules, reversal/expiry and duplicate-event tests. Add trucking/shipping job and dispatch models as separate extensions, with their own statuses and integrations.
7. **Voice reference to pilot:** explicitly scope inbound phone and language support, the notice and data purpose, optional recordings, transcripts/translations with provenance and review, separate tenant-scoped storage and deletion, human fallback, provider incident handling and cost caps. Any future training dataset requires separate authorization, privacy review, quality labels, evaluation and a reproducible model lifecycle; it is not a switch that removes provider dependence.
8. **Language and reporting:** localize all customer/admin strings and business-generated text with reviewed LT/EN translations and equivalent route state; test forms, errors, focus and accessibility. Build a project-scoped weekly report from real evidence and delivery records, then add a separately configured schedule and approved recipient/delivery path.

Follow the per-module inputs, source paths, dependencies, failure cases and planned paired tests in [the 55-module build plan](MODULE-BUILD-PLAN.md). This workbench increment does not change that plan's completion states, client agreements or provider credentials.

Current official references: [Google AI-search guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide), [LocalBusiness structured data](https://developers.google.com/search/docs/appearance/structured-data/local-business), [review snippet policies](https://developers.google.com/search/docs/appearance/structured-data/review-snippet), [robots.txt and indexing](https://developers.google.com/search/docs/crawling-indexing/robots/intro), [Brevo API](https://developers.brevo.com/), and [Twilio incoming-message webhook](https://www.twilio.com/docs/messaging/tutorials/how-to-receive-and-reply/node-js). Google does not require a special schema for its AI-search features, and self-serving local-business ratings are ineligible for its review-star feature. These references do not establish rankings or provider readiness.

## Business map and modular delivery path — 27 October 2026

The project desk now presents a business-centred map. Immutable request selections and Broader kit foundations are shown beside separately saved operator proposals. Lines describe the documented required, bundled or conditional relationships; they are not connected-provider receipts. A customer can open a read-only map of their current selections. A website link prefills the existing research form, and an authorized project approver can retain one ZIP/RAR for manual review. The separate archive endpoint is project/workspace scoped, write-once with identical-byte retries, bounded to 8 MiB and available for at most 30 days; the existing retention cleanup must actually run on the intended host. No uploaded code is unpacked, executed or automatically attached to a website.

The map can suggest related work from a module's declared conditions and create an explicit internal review task. The CRM proposal screen now receives the scoped marketplace and can be opened for an explicitly selected business. An operator must still confirm identity, classification, a current evidence-backed opportunity, active catalog price and proposal scope. The suggestion is not automatically a quote line, a purchase or an indication that another system is missing.

### Path from the current kit to independently deliverable modules

1. **Stabilize the project manifest.** Bind each requested area, kit foundation and proposed addition to a client, contract version, runtime, configuration and exact evidence ledger. Distinguish dependencies satisfied by a compatible client system from separately commissioned services. Keep historic accepted prices and selections immutable.
2. **Define module boundaries.** For each of the 55 in-scope areas, specify versioned inputs/outputs, events, required permissions, data authority, supported runtime, dependencies, failure/rollback behavior, configuration schema and finite acceptance checks. Use the per-module source references and test-pair plans in [the build plan](MODULE-BUILD-PLAN.md). A catalog ID alone is not an independently installable module.
3. **Extract the Broader kit incrementally.** Identify shared business/admin/content infrastructure, then isolate restaurant menu, reservation, order, customer, email, loyalty and other source foundations behind explicit interfaces. Remove pilot facts and customer data from generated clients; keep Node and PHP implementations independently qualified. Preserve a coherent all-in-one package alongside independently selectable modules.
4. **Build and test packaging.** Produce reproducible module manifests and artifacts, include only explicitly supported assets and dependencies, run isolated installation/upgrade/removal and compatibility checks, then verify intended-host startup, role denial, backup/restore and rollback. The current selected-backbone compiler and client generator are foundations; they do not yet prove that every individual module is physically separable or ready to ship.
5. **Connect sources and providers deliberately.** Review the authorized website/CMS or quarantined archive, identify the supported stack and permissions, and create a compatibility report before changing anything. Implement a named provider adapter with business-scoped secrets, idempotent effects, bounded retries, verified callbacks, recovery ownership and actual test receipts. Universal one-click import or deployment is not implemented.
6. **Complete each workflow in dependency order.** Start with the reusable client journey and foundations, then commerce/measurement and finally staff/membership/specialist integrations. For each module, execute the behavior/boundary pair, integration and intended-runtime tests, provider sandbox tests where relevant, and separate client acceptance. Update the map from recorded evidence only when a trustworthy connection/verification projection exists.
7. **Develop reviewed additional-scope proposals.** Record why a recommendation applies, its source/date and any existing compatible coverage. Match it to an approved current catalog item and price, avoid charging twice for included foundations, then create a reviewable proposal with explicit exclusions, provider costs and change impact. Customer approval and any external message remain separate actions.
8. **Close operational gaps.** Finish bilingual customer/admin copy, accessible keyboard and phone flows, real weekly reports from project evidence, provider monitoring, archive cleanup, restoration drills and role-based handover. These remain open until executed on the intended runtime and client environment.
