# Module journey audit and completion roadmap

## Connection and client planning review — 9 November 2026

This review covers all **61 catalog capabilities**, their **60 generated backend packs**, **141 declared relationships**, and the current website-to-plan flow. It does **not** certify that all modules or cross-module automations work in a deployed client. The older audit below remains historical context; use [current validation](VALIDATION.md) for tests actually run in this review and [the JSON connection inventory](MODULE-AUDIT.json) for each capability's source/runtime details.

| Finding | Current behavior / remaining work |
| --- | --- |
| Catalog recommendations were incomplete on the map | Fixed four missing links: signature/intake, voice/AI budget, classes/appointments, memberships/portal. Every declared requirement/recommendation is checked. |
| Native links were indistinguishable from proposed integration work | Eleven literal pack read-model bindings are indexed; five appear between capabilities and six inside a capability. The UI explains read direction and setup verification. All other relationships require connection design/adapter review or shared-foundation configuration; they are not automatically active. |
| Public clients could view the catalog but hit an Admin-only URL scan | Added the exact capability endpoint for existing active client invitations. Scope is derived server-side; quota reservation precedes collection. No workspace identity, private project access, campaign or external write is granted. |
| Plans did not explain whole business workflows or existing tools | Added individual proposed journeys driven by goals, category and source signals. Existing capabilities are client reports, not scan facts. Success baselines and targets remain unmeasured until agreed. |
| Connection advice was hard to scope separately | Added connection guide, assisted configuration and implementation/care preferences, with acceptance work and explicit inclusion checks. Actual pricing and accepted contract scope remain in the established offer/project flow. |
| CRM and campaign automation remain incomplete | The Node CRM is a basic limited pipeline; PHP still needs the pipeline adapter. The retention pack records eligibility, permissions, opt-out and staff follow-up; its own API states that staff make the contact and nothing is sent from this pack. Automatic CRM/order segmentation and email/SMS/loyalty delivery are separate missing adapters. |
| An installed source pack was easy to confuse with client acceptance | Verify now exposes the exact Node and PHP notes per backend component. No module's live-verified flag is set by this audit. |

### Recommended implementation sequence

1. Re-run the now-supported native PHP checks on the intended Windows/hosting environment; resolve the remaining host/provider gates before release. The local Linux review is evidence for the code paths it executed only.
2. Use one real pilot to agree the measured baseline, current tools, success definitions and a bounded first journey. Public HTML/ZIP review cannot discover private CRM data, consent, backup recovery or authoritative Google Maps ownership.
3. Implement enquiry → contact → staff follow-up against the shared kernel first. Set field authority, stable customer/event IDs, duplicate handling, per-business authorization, erasure/consent propagation and failure ownership. Reuse a compatible client CRM rather than forcing replacement.
4. Add one booking/order journey with real provider acceptance. Check duplicate and out-of-order callbacks, uncertain payment/message outcomes, retries, reconciliation and rollback before activation.
5. Build marketing delivery as a separate permission-aware adapter with durable outbox/recipient receipts, suppression, budget controls and outcome reconciliation. A follow-up queue or diagram is insufficient evidence of automatic sending.
6. Add care checks for the exact selected installation: queue age, stale data, failed jobs, provider delivery, access/permission expiry, budget exceptions and restore drills. Connect alerts to a named owner and a tested recovery path.
7. Review outcomes before selling additional modules. Show required foundations, optional improvements, retained tools and separately scoped connection work on the same client plan.

All new workflow plans and connection explanations remain reviewable proposals. Another agent must independently inspect the implementation and rerun the relevant checks; client acceptance, intended-host verification and provider receipts are still required before claiming a production-ready system. No historical acceptance or signed commercial scope is replaced.

### Latest research-to-proposal repairs (9–12 November 2026)

- The 176 PHP-dependent failures were a missing CLI/runtime prerequisite cascade. A native isolated PHP 8.3.6 rerun exercises the real PHP twins, generated kits and backup/restore drill. The prerequisite check now names missing extensions before the suite runs. See [validation](VALIDATION.md) for the final aggregate and the two historical-fixture gaps.
- Area discovery supports an explicitly selected subset, with each business confirmed through the existing durable identity/revision/permission path. Surface discovery remains bounded, not an exhaustive business directory.
- The proposal now reuses current saved analyzer observations and permitted SEO/GEO/keyword/article outputs. Fresh URL/ZIP assessments share the local keyword/page-intent logic; missing provider measurements remain unknown. Supplied business details are labelled separately.
- Existing-website feature enrichment is an explicit option inside the visibility direction. It can add selected booking, ordering or other features while retaining the current site; the default visibility-only plan and the rebuild direction remain distinct.
- The client presentation has a text-only website outline and isolated customer/staff example for submission, duplicate requests, acceptance, decline and role-gated owner editing. This demonstrates the proposed interaction; it is not a live module/provider acceptance receipt.
- Business module drafts are scoped by linked business/website. The existing client-scope handoff is explicit. The full exported plan carries business inputs, research/page/article recommendations and scope/verification explanations; it does not silently change a signed agreement.

- Both proposal-direction controls now hand the matching proposal version to the map. The chosen Node/PHP review runtime persists through map navigation and is included in exported module drafts; original assessment suggestions remain distinct from the final selected scope.

Outstanding: original F-03 historical captures; intended-host/Windows/client-provider acceptance; live collection and browser acceptance of the newest interface; actual missing cross-module adapters already listed above. Other-agent review and re-verification remain required before a production-readiness claim.

27 October 2026 · review 2026-10-27.4. Baseline source: `3e1111d2955adcee083928166d5c5782f40608ca`.

Catalogue-wide source and journey audit: 61 modules and five explanation stages each. Proposed workflows and acceptance cases describe the target. Entry-point indexing and shared tests do not certify full code coverage, a live client/provider, physical devices or whole-platform security.

**61 modules · 305 explanation stages · 305 planned/reference tickets · 16 partial kit areas.** No live readiness score or completion percentage is inferred. General AI OS/orchestration remains reference-only. Existing prices, nine categories, offer IDs, accepted agreements and client archives are preserved.

## What the current previews represent

| Type | Modules |
| --- | ---: |
| Text implementation walkthrough | 47 |
| Article/content example | 2 |
| Read-only source design | 1 |
| Isolated source task sample | 6 |
| Related foundation sample | 3 |
| Configuration walkthrough | 2 |

0 guides retain the old generic fallback wording. Every module now has an individual workflow, authority, next build and critical failure case. Exact screen/field implementation and delivered service procedures still require evidence.

## Findings and immediate corrections

| ID / priority | State | Finding / next action | Source entry points |
| --- | --- | --- | --- |
| NAV-01 · P0 | fixed | **Service links left the reader at the old scroll position.** Cross-service selection clears the old search, focuses and scrolls the new heading and stores a validated module/view URL. Back/forward and reduced-motion behavior are checked separately. | `app/welcome/module-explorer.tsx`, `app/welcome/module-at-a-glance.tsx`, `lib/module-navigation.ts` |
| A11Y-01 · P0 | fixed | **Explanation tabs lacked a full keyboard and relationship contract.** Tabs gain roving focus, arrow/Home/End keys, controls/labelled-by references and 44px targets. Representative assistive-technology acceptance remains open. | `app/welcome/module-explorer.tsx`, `app/welcome/module-explorer.css` |
| PREVIEW-01 · P1 | clarified | **Three previews show a foundation rather than the whole selected module.** CRM/retention show customer profiles; marketing shows the dormant-customer foundation with real sending blocked. Full pipeline, rule builder and campaigns still need exact task previews. | `lib/module-presentation.ts`, `presentation-demos/entry.jsx` |
| GUIDE-01 · P1 | improved | **All guides now use module-specific workflow and build work.** The 43 generic fallbacks were replaced with individual target workflow, data authority, next build and critical case. Exact task fields/screens and actual delivery still require client-specific implementation. | `lib/module-delivery-scopes.ts`, `lib/module-review-blueprints.ts` |
| CONTRACT-01 · P1 | foundation implemented | **Shared bounded contract for new presentations and snapshots.** Welcome/admin, new dossier/client-plan/export scope and new intake/module briefs share the finite delivery contract. Historical saved shares and accepted quotes remain immutable. Provider execution contracts are separate. | `lib/solution-catalog.ts`, `lib/module-delivery-scopes.ts`, `lib/solution-plan.ts`, `lib/client-presentation.ts` |
| CONNECTION-01 · P1 | open | **A proposed flow is not an executable adapter contract.** Each selected operational flow needs typed fields, provider/version/scopes, source authority, event keys, retries, uncertain outcomes, cost limits and a failure owner tied to a real adapter. | `lib/project-operations.ts`, `lib/client-backbone.ts`, `app/welcome/module-scope-explanation.tsx` |
| PRESET-01 · P1 | open | **Three configuration units assume an unevidenced preset.** Field service, check-in and member mobile describe an existing board/flow/app shell without a full implementation in their declared source. Confirm a compatible working preset or quote new development before activation. | `lib/module-scope-units.json`, `lib/solution-catalog.ts`, `lib/preset-qualification.ts`, `lib/welcome-intake.ts` |
| VERIFY-01 · P1 | ledger implemented; execution open | **Typed module evidence and separate client approval.** Project events retain expected/actual results, build/configuration/runtime, actor/date, receipts, exceptions and recheck dates. Qualified current context gates client review; controlled/old/failed evidence cannot establish current client acceptance. Real module/provider execution remains open. | `lib/project-operations.ts`, `app/admin/project-workspace.tsx` |
| RETENTION-01 · P1 | open | **Gated win-back push still needs durable campaign delivery/replay handling.** The Node CRM source directly sends push and catches recipient failures; this does not establish transactional-outbox campaign semantics. Marketing email is blocked in Node/PHP. Keep the pilot gated and implement recipient receipts, suppression and reconciliation before expansion. | `public/client-kits/registry.json`, `lib/alma-kit-capabilities.ts` |
| RUNTIME-01 · P1 | open | **Restaurant source is not a completed generic client delivery.** Generic branding/public journeys, PHP gateway/social/SSE/rating gaps, intended-host scheduling, dependency review, real providers and restore acceptance remain open. Existing client archives stay unchanged. | `lib/client-backbone.ts`, `lib/client-project-builder.ts`, `docs/current/BACKEND-VISUAL-ALIGNMENT.md` |
| HOME-01 · P2 | implemented; browser checks recorded separately | **Focused capability workspace and five plan levels.** Delivery/support and LT/EN agreement remain first. Compact module choices precede the focused service workspace; category/list browsing stays in place while dependency links focus the target. Five proposed plan levels include a five-stage Broader kit representation. | `app/welcome/delivery-overview.tsx`, `app/welcome/module-explorer.tsx` |

## Implemented first-page structure and remaining task previews

Keep Delivery & support first, followed by the Lithuanian/English 30-day agreement. Exploration stays collapsed until requested. Use compact cards: one outcome, one finite deliverable, its price/inclusion relationship and an honest preview-type chip. Open a service at its own named heading in a focused workspace with a visible category/return action. Keep all five explanations consistent and keyboard-accessible.

Selection guide explains fit, deliverable, inputs, limits and responsibility. Preview module demonstrates the exact task or labels the foundation/prototype. What connects identifies people, event/data flow, authority, states and failure ownership. Kit coverage names included code/service work, missing build and conditional prerequisites. How we verify records expected/actual evidence and unresolved cases, with client acceptance separate.

Capability family and module-list choices preserve the browsing position; dependency links scroll and focus the target heading. The focused workspace, five plan levels, Broader kit plan presentation, shared new-plan contract and typed project evidence ledger are implemented. Exact task previews, real adapters, intended-host/provider execution, automatic care and client acceptance remain open.

```mermaid
flowchart TD
 A["Delivery and support"] --> B["LT / EN agreement"]
 B --> C["Collapsed category index"]
 C --> D["Focused module workspace"]
 D --> E["Five explanation stages"]
 E --> F{"Fits the business?"}
 F -->|Select| G["Reviewed project plan"]
 F -->|Explore another| C
```

## Ordered architecture roadmap

### R0 · Navigation and truthful preview labels

State: **implemented in this audit**.

- Keep category/list browsing in place; move dependency links to their target heading, clear stale filters and preserve module/view back navigation.
- Add keyboard tabs and label related-foundation samples.

**Exit gate:** Direct links, related links, filtered lists, cross-category jumps, back/forward and keyboard behavior pass browser checks.

### R1 · One bounded module contract

State: **shared projection and preset quote gate implemented; actual qualification open**.

- Use one finite inputs/deliverables/exclusions/dependencies/checks projection across welcome, dossier, quotes, exports and admin.
- Gate configuration pricing on supported-preset and delivery-capacity evidence; preserve immutable accepted snapshots.

**Exit gate:** The same module has consistent scope in every surface, and absent presets remain quote-required.

### R2 · Visual first-page index and focused module view

State: **implemented layout; exact-task preview backlog open**.

- Keep Delivery & support → Lithuanian/English agreement → collapsed guided categories.
- Use compact cards, visible module heading, return-to-category action and the same five explanation tabs.
- Show an exact task sample for existing source, a labelled prototype for planned software and a deliverable/process sample for human services.

**Exit gate:** Phone and keyboard users can inspect a service and return without losing context or entering an unrelated admin suite.

### R3 · First complete client journey

State: **planned**.

- Prioritize discovery, website/editor, menu/reservation/pickup/intake, assigned staff handling and own customer status.
- Qualify the chosen runtime, transactional delivery, permissions, optional payment and recovery on one permitted pilot.
- Adapt the internal CRM/proposal engine explicitly before presenting it as a client CRM.

**Exit gate:** One approved scope works end to end with dated evidence, customer/staff isolation and intended-host/provider receipts.

### R4 · Operational modules in dependency groups

State: **planned**.

- Complete supported store/catalogue, calendars/classes, memberships/check-in, staff/finance and accepted adapters in dependency order.
- Use the five tickets per module; compatible accepted existing systems may satisfy prerequisites. Bundled work is not billed twice.
- Hardware, payroll, mobile stores and accounting retain specialist/vendor acceptance.

**Exit gate:** Each module has a bounded contract, precise task preview, accepted data authority/adapter, runtime evidence and recovery owner.

### R5 · Evidence-backed acceptance and care

State: **typed ledger implemented; live care/acceptance open**.

- Persist expected/actual checks with build/runtime, actor/date, source/provider evidence and unresolved exceptions.
- Reopen relevant checks after code/config changes; prove schedules, restore, alerts and incident response.
- Keep the separate general AI OS/orchestration layer reference-only until explicitly included later.

**Exit gate:** Planned, built, tested, provider-accepted and client-accepted are distinct persisted states with dated proof.

## Current delivery and transfer review

The [detailed module build plan](MODULE-BUILD-PLAN.md) specifies 55 current-rollout modules across three dependency-ordered waves, with six general AI OS references deferred. The user experience now has five plan levels, explicit plan/module connections, built-in foundation labels, a focused workspace, independent browsing/dependency navigation and a header admin link. Admin adds all-module transfer assessment, typed API design drafts, source/client qualification, expected/actual check records and a separate client-approval gate. Qualification and checks append to the existing project event history; no migration or arbitrary API execution is introduced.

Shared contracts are implemented for new records and presentations. Accepted historical quotes/shares retain their original snapshots. Source or controlled sample evidence cannot establish transfer readiness. **No module is newly certified as a generic package ready for another business without qualification.** This is an evidence boundary, not a claim that the existing foundations are absent.

### Five visible plan levels

| Level | Offer | Proposed EUR | Included direction |
| --- | --- | ---: | --- |
| Low | Clarity first | From €490 | A reviewed business audit, keyword directions and a practical next-step plan. |
| Mid | A stronger website | From €1990 | A supported website foundation, owner editing and essential local SEO. |
| High | Broader kit website project | €2499 | One agreed website, owner editing, local SEO, content, handover and the kit’s existing foundations. Partly covered areas include their existing foundation; extensions are scoped separately. |
| Premium | Premium connected business | From €4990 | Broader kit foundations plus a bounded intake, CRM, transactional email and staffed handoff project. Additional adapters and extensions require review. |
| Enterprise | Enterprise architecture | Custom quote | A separately designed multi-team or multi-project system with an approved architecture, adapter list, migration and acceptance plan. General AI OS is excluded. |

All are proposals until administrator pricing/capacity review and activation. EUR is the Broader kit base; dated indicative USD conversion is a display aid. Premium starts at €4,990 for bounded extra work; Enterprise has no invented fixed price. Existing legacy connection/care bundles remain available. Provider usage, hardware, extensions and ongoing work are separately reviewed. The standalone unit rows below do not replace a combined accepted Core agreement.

### Every module: existing foundation, price and missing transfer work

| Module | Starting EUR proposal | What exists | What still blocks simple reuse |
| --- | ---: | --- | --- |
| [Business discovery & competitor research](#public-research) | €190 | Delivery procedure; Text implementation walkthrough. Business OS already saves a query, presents observed candidates and requires exact business confirmation. Source-linked dossiers and evidence records can retain dates, missing fields and observed competitors. This is a delivery service, not a database of facts preinstalled in a website. | Prove permitted standalone collection, partial-result recovery and the relevance/source of each observed competitor. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Local SEO & business profiles](#local-seo) | €390 | Partial kit foundation; Text implementation walkthrough. The kit has editable business information, page content and metadata/SEO foundations. Those controls can present approved local facts; they do not verify a business profile, publish citations or secure a search position. | Bind selected profile/page actions, permissions and receipts; verify Node public output and PHP rebuild independently. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Keyword & search-intent research](#keyword-research) | €190 | Delivery procedure; Text implementation walkthrough. The internal engine has city/category/intent suggestions and can retain source-linked research. Reusable phrase rules create ideas; they do not independently measure global demand, traffic or CPC. | Complete market/query/source/date lineage and a reviewed service-to-page map; preserve idea/observation/estimate distinctions. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Content & article program](#content-program) | €390 | Delivery procedure; Article/content example. The kit supplies article and page tools; writing and editorial delivery are a scoped service. The deliverable is performed for the agreed business; source tools alone do not complete this service. | Specify article count/length, calendar, reviewers and revision rounds; bind the chosen CMS and publication receipt. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Reviews & reputation workflow](#reputation) | €390 | Partial kit foundation; Text implementation walkthrough. The kit can display an owner-configured rating; automatic rating retrieval depends on the chosen runtime/provider setup. A displayed rating is separate from permission to contact customers or a queue for responding to feedback. | Build the honest review-request trigger, eligibility/suppression and staffed response queue beyond rating display. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Advertising & campaign operations](#advertising) | €690 | Separate implementation; Text implementation walkthrough. Advertising operations are outside this kit review. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Select a supported campaign adapter and implement account scope, spend admission, pause and reconciliation. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Directories & authority building](#citations) | €290 | Delivery procedure; Text implementation walkthrough. Directory and partnership work is a delivery service, not an installed kit module. The deliverable is performed for the agreed business; source tools alone do not complete this service. | Replace generic software-build wording with finite destination eligibility, submission approval and actual outcome checks. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Website design & rebuild](#website) | €1490 | Kit source foundation; Read-only source design. The existing restaurant website, sections and owner tools are source foundations. The existing source must still be configured and accepted on the client’s chosen runtime. | Complete generic branding and selected public customer journeys independently on Node/PHP and the intended host. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Visual editor & owner admin](#visual-editor) | €490 | Kit source foundation; Isolated source task sample. The Puck builder, document editor, device previews and draft controls exist. The existing source must still be configured and accepted on the client’s chosen runtime. | Guide one edit/preview/publish/recovery task and verify block schema, permissions, conflict and host rebuild behavior. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Multilingual website](#multilingual) | €690 | Separate implementation; Article/content example. The supplied restaurant is not a complete multilingual implementation. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Build locale routing, canonical/hreflang and translated customer/validation text; bilingual article copy alone is insufficient. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Accessibility & usability improvements](#accessibility) | €390 | Delivery procedure; Text implementation walkthrough. The mobile booking and menu journey can be demonstrated; accessibility review remains a scoped service. The deliverable is performed for the agreed business; source tools alone do not complete this service. | Replace generic configuration prose with a remediation list and representative keyboard, contrast, label and assistive checks. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Online forms, joining & intake](#online-intake) | €290 | Partial kit foundation; Text implementation walkthrough. Restaurant reservation and pickup request forms are reusable source foundations. The agency work desk now receives its own welcome requests; that does not automatically install a custom joining/application form in your client app. | Adapt the bounded generic form schema, spam/privacy rules and receiving workflow using existing durable intake patterns. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Customer accounts & portal](#customer-portal) | €790 | Kit source foundation; Isolated source task sample. Customer accounts and own-order history exist; configuration and acceptance remain required. The existing source must still be configured and accepted on the client’s chosen runtime. | Adapt own-record projection, recovery/expiry and document permissions; add empty, denied and expired-session examples. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Unified CRM & sales pipeline](#crm) | €1490 | Partial kit foundation; Related foundation sample. The restaurant kit has customer profiles, order history and bounded dormant-customer segmentation. The agency has a separate internal sales/proposal engine and project contact logs. A full CRM inside the client’s delivered app is a separate implementation. Marketing email from the restaurant foundation remains blocked until eligibility, unsubscribe and suppression are implemented. | Deliver a client pipeline, clean import, ownership and follow-up rules; adapt the agency engine and scope external sync separately. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Quotes, proposals & approval](#quotes) | €290 | Engine source · client adaptation; Text implementation walkthrough. Agency proposal tools are separate from the Broader kit restaurant foundation. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Adapt the existing agency proposal engine to the client’s UI, documents and decision boundary. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Document & signature workflow](#esign) | €590 | Separate implementation; Text implementation walkthrough. No signature-provider workflow is part of the restaurant kit. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Implement one supported signature provider, verified callbacks, access expiry and evidence retention; no simulated legal signature. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Checkout & payment integration](#payments) | €690 | Partial kit foundation; Text implementation walkthrough. The Node kit contains Stripe/PayPal checkout-related source. The PHP kit disables the online gateway path; it needs its own adapter and verification. Pay-at-venue requests are not online card processing. | Configure merchant/webhook access and accept the chosen runtime; PHP gateways need implementation before activation. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Invoicing & payment reminders](#invoicing) | €790 | Separate implementation; Text implementation walkthrough. Order receipts are not a complete invoice and reminder integration. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Implement the selected invoice adapter, correction mapping and payment-aware reminder suppression. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Transactional email](#transactional-email) | €190 | Kit source foundation; Text implementation walkthrough. SMTP templates and transactional notification source exist; delivery must be verified. The existing source must still be configured and accepted on the client’s chosen runtime. | Configure sender/templates, actual host draining and delivered-notification acceptance for the chosen client/runtime. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Email campaigns & automation](#email-marketing) | €590 | Partial kit foundation; Related foundation sample. The kit supplies customer/audience information and limited segmentation foundations. Campaign email sending is not active in that foundation; SMTP transactional messages are a different permission and delivery purpose. | Build audience routing, unsubscribe, segments/journeys, frequency, approvals and budgets; the source campaign email is blocked. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [SMS campaigns & reminders](#sms-marketing) | €590 | Separate implementation; Text implementation walkthrough. The kit has no working SMS campaign adapter. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Implement one supported SMS adapter, callbacks, quiet hours, sender/country eligibility and spend admission. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [WhatsApp customer messaging](#whatsapp) | €990 | Separate implementation; Text implementation walkthrough. WhatsApp Business messaging is not installed in the kit. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Implement the chosen business channel, inbound callbacks, consent and human queue ownership. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [AI text & website chat assistant](#web-chat) | €1490 | Separate implementation; Text implementation walkthrough. The restaurant editing assistant is not a customer chat agent. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Build scoped retrieval/tools, privacy/budget controls, representative evaluations and staffed escalation. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [AI voice receptionist](#voice-receptionist) | €2990 | Reference only; Configuration walkthrough. Voice and the AI OS automation layer are excluded from this review. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Excluded from the current AI OS rollout. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Back-office AI assistant](#back-office-ai) | €2490 | Reference only; Text implementation walkthrough. General AI operations are excluded; the optional restaurant document editor is inventoried separately. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Excluded from the current AI OS rollout. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [AI campaign builder](#campaign-ai) | €1490 | Reference only; Text implementation walkthrough. AI campaign orchestration is outside this kit review. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Excluded from the current AI OS rollout. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Support inbox & human handoff](#human-handoff) | €490 | Partial kit foundation; Text implementation walkthrough. The kit has internal staff help/ticket foundations. The agency work desk records its own client contacts and tasks. Neither is automatically a complete multichannel support inbox for the delivered client app. | Implement the selected inbound adapter, queue assignment and bot stop/resume; internal help tickets are only a foundation. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [AI, messaging & usage controls](#ai-budgets) | €290 | Reference only; Text implementation walkthrough. OS-wide AI usage routing and budgets are outside this review. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Excluded from the current AI OS rollout. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Product & service catalog](#product-catalog) | €590 | Partial kit foundation; Text implementation walkthrough. The restaurant source has categories, menu items, prices, images and an availability flag. Those records are a useful catalogue foundation, but a sold-out flag is not stock accounting or an ERP product model. | Adapt a generic schema/import/editor and reconcile counts; agree variants or stock authority separately. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Online store & ecommerce](#ecommerce) | €2490 | Partial kit foundation; Text implementation walkthrough. Restaurant cart/request ordering and Node checkout-related components are reusable foundations. A generic store still needs product/fulfilment, tax/shipping configuration, returns and stock responsibility specified. PHP online payment parity is not supplied. | Complete a standard store preset, tax/shipping, gateway outcomes and customer/fulfilment views; reuse bundled catalogue/payment work. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Point of sale](#point-of-sale) | €3490 | Separate implementation; Text implementation walkthrough. Kitchen orders are not a fiscal point-of-sale integration. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Survey vendor/API/devices; implement supported tender/refund/offline/fiscal mappings with the responsible specialist. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Inventory & purchasing](#inventory) | €1990 | Separate implementation; Text implementation walkthrough. A sold-out flag is not an inventory ledger. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Implement the warehouse/SKU ledger, purchasing, concurrent movements and return/count reconciliation. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Restaurant menu & dietary information](#restaurant-menu) | €290 | Kit source foundation; Isolated source task sample. Menu categories, dishes, prices, stock flags and owner-reviewed dietary fields exist. The existing source must still be configured and accepted on the client’s chosen runtime. | Configure real client data and verify category layers, authoritative prices and chosen runtime public output. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Pickup & fulfilment workflow](#pickup-delivery) | €590 | Partial kit foundation; Isolated source task sample. The kit has pickup requests, kitchen/order views and customer tracking foundations. A reservation may include selected dishes. This still does not supply a courier dispatch/route-planning integration. | Finish staff queue/status/notification acceptance and add courier/dispatch only if explicitly scoped. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Restaurant reservation requests](#table-reservations) | €390 | Kit source foundation; Isolated source task sample. Table requests with menu selections share the order lifecycle. The existing source must still be configured and accepted on the client’s chosen runtime. | Configure opening/party rules, capacity review and real notification acceptance on the selected runtime. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Appointments & calendar booking](#appointments) | €690 | Separate implementation; Text implementation walkthrough. Restaurant requests do not implement a general appointment calendar. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Implement a supported calendar adapter, resource conflict handling and correction/reminder rules. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Classes, calendar & personal training](#classes) | €1490 | Separate implementation; Text implementation walkthrough. Classes and personal training are not restaurant kit features. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Build recurring class instances, capacity/waitlists and selected entitlement/payment dependencies. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Field jobs, dispatch & estimates](#field-service) | €1990 | Separate implementation; Text implementation walkthrough. Field dispatch is not in the restaurant kit. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Evidence or build the promised job-board preset, worker permissions and proof of completion; scope offline/location separately. Working preset evidence is required. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Member management & recurring billing](#memberships) | €1990 | Separate implementation; Text implementation walkthrough. Loyalty points are not recurring membership billing. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Build provider lifecycle, cancellation/failure and entitlement reconciliation with the one included billing connection. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Front-desk check-in](#check-in) | €790 | Separate implementation; Text implementation walkthrough. Front-desk membership check-in is not in the kit. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Evidence or build the browser/QR preset, accepted entitlement lookup, duplicate handling and override history. Working preset evidence is required. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Door & physical access control](#door-access) | €3490 | Separate implementation; Text implementation walkthrough. Physical access-control hardware is not integrated. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Survey compatible hardware and implement vendor sync/revocation with supervised safety acceptance. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Member mobile app: iOS & Android](#member-mobile) | €9900 | Separate implementation; Text implementation walkthrough. A responsive website and browser push are not native iOS/Android apps. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Select/evidence a real app shell or quote its build; implement scoped backend access, both-platform testing and release. Working preset evidence is required. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Loyalty, rewards & referrals](#loyalty) | €590 | Kit source foundation; Isolated source task sample. Points, stamps and rewards exist as a gated pilot, disabled by default. The existing source must still be configured and accepted on the client’s chosen runtime. | Configure sustainable rules and restricted adjustments; accept disabled, award, redemption and reversal cases before activation. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Staff scheduling & time tracking](#staff-planning) | €990 | Separate implementation; Text implementation walkthrough. Staff roles do not implement shift scheduling or time tracking. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Build timetable/time records, permissions, corrections and the agreed payroll export. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Staff onboarding & HR records](#staff-onboarding) | €790 | Partial kit foundation; Text implementation walkthrough. Staff accounts, basic roles and internal help tools exist as source foundations. The kit does not contain a complete HR case/document/onboarding system. | Build HR/checklist fields, document access/retention and offboarding beyond staff login roles. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Payroll integration & staff finance](#payroll) | €2990 | Separate implementation; Text implementation walkthrough. There is no payroll integration in the restaurant kit. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Choose a supported jurisdiction/provider and implement the reviewed time export, payslip import and corrections. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Accounting system integration](#accounting) | €1490 | Separate implementation; Text implementation walkthrough. There is no accounting-system sync in the restaurant kit. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Implement one supported entity/provider adapter, duplicate/correction mapping and a reconciled sample. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Expenses & purchasing approvals](#expenses) | €790 | Separate implementation; Text implementation walkthrough. Expense and purchase approvals are not in the kit. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Build receipt access, decision thresholds and the selected accounting/export handoff. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Data migration & system handover](#migration) | €990 | Delivery procedure; Text implementation walkthrough. Data mapping, migration and handover need a scoped delivery process. The deliverable is performed for the agreed business; source tools alone do not complete this service. | Specify concrete delivery steps, dry-run reconciliation and restore proof for the bounded two-table unit. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Cross-system workflow automation](#workflow-automation) | €790 | Reference only; Text implementation walkthrough. General cross-system automation is outside this kit review. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Excluded from the current AI OS rollout. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Attribution & reporting dashboard](#analytics) | €290 | Partial kit foundation; Configuration walkthrough. The kit has website measurement/configuration foundations. Business OS has separate owner-data connectors/evidence records; a client reporting dashboard and trusted event configuration still need setup and acceptance. | Build the five-metric report, refresh mappings, consent/events and source/property isolation. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Segmentation & retention workflows](#customer-retention) | €790 | Partial kit foundation; Related foundation sample. Gated loyalty and opt-in push/customer segmentation foundations exist. The restaurant marketing email path remains blocked pending eligibility/unsubscribe work; the agency’s contact log is not an automated customer campaign. | Build three additional rules and accepted channel/reward bindings with suppression, reversal and durable outcomes. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Data sync & business intelligence](#data-sync) | €1490 | Reference only; Text implementation walkthrough. General system synchronization is outside this restaurant kit review. This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry. | Excluded from the current AI OS rollout. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Hosting, domains & deployment](#hosting) | €49 / month | Delivery procedure; Text implementation walkthrough. Hosting and deployment are services with runtime-specific requirements. The deliverable is performed for the agreed business; source tools alone do not complete this service. | Agree allowances, basic backup/alerts and verify domain, durable storage, scheduler and rollback on the intended host. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Backups, restore & recovery](#backups) | €39 / month | Delivery procedure; Text implementation walkthrough. A backup configuration and successful restore drill must be agreed and verified. The deliverable is performed for the agreed business; source tools alone do not complete this service. | Configure enhanced retention/storage and perform a safe restore exercise with evidence and exceptions. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Permissions & security hardening](#access-security) | €590 | Partial kit foundation; Text implementation walkthrough. Roles, sessions, customer ownership checks and encrypted settings are source foundations. Source controls do not establish a configured, client-specific hardening review or independent penetration test. | Review/remediate the scoped roles on the intended client/host; baseline security is not withheld or double-billed. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Payment security & reconciliation](#payment-security) | €790 | Partial kit foundation; Text implementation walkthrough. The Node payment foundation includes gateway checks and payment-state handling. PHP gateway parity and actual merchant reconciliation are not established by those source files. | Complete bounded event/refund/reconciliation review and remediation; this is not PCI certification. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Consent, preferences & retention](#consent) | €390 | Partial kit foundation; Text implementation walkthrough. The kit has order preferences and cookie-control foundations. That is not a complete marketing eligibility, unsubscribe, retention and deletion/export process. | Implement the approved retention and provider propagation with identity checks and explicit failed stores. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Monitoring, maintenance & performance](#monitoring) | €149 / month | Delivery procedure; Text implementation walkthrough. Monitoring, update checks and incident response are scoped operational services. The deliverable is performed for the agreed business; source tools alone do not complete this service. | Configure the care unit, actual health/error alerts, escalation, updates and recovery within the agreed attention allowance. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Staff training & rollout](#training) | €190 | Delivery procedure; Text implementation walkthrough. Role-based training and handover are delivered services. The deliverable is performed for the agreed business; source tools alone do not complete this service. | Prepare the finite guide/session, deliver up to 60 minutes and record questions and account/recovery handover. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |
| [Dedicated engineering & support](#engineering-support) | €490 / month | Delivery procedure; Text implementation walkthrough. Support hours, maintenance scope and escalation are agreed services. The deliverable is performed for the agreed business; source tools alone do not complete this service. | Define task intake, response/priority rules and time records, including agreed care without duplicate charging. Qualify client identity/data/roles, the chosen runtime/build/configuration, failure/recovery and client acceptance. |

### Remaining architecture work

- R1: shared scope projection and the preset-dependent custom-quote gate exist; independently confirm actual supported presets, delivery capacity and executable adapter contracts per selected project. Arbitrary legacy agency quotes are not retroactively rewritten.
- R2: focused layout exists; 47 text walkthroughs and three related-foundation samples still need exact task/error previews. Physical mobile and assistive-technology acceptance remain separate.
- R3: qualify one permitted real client journey on its intended runtime/host, including generic branding, staff/customer boundaries, delivered notifications and recovery. Current isolated previews and controlled persistence tests do not close this gate.
- R4: store/calendar/member/staff/finance/hardware/mobile modules need their specific implementations and specialist/provider acceptance. Compatible accepted systems may satisfy prerequisites; bundled work is not billed twice.
- R5: typed evidence and current-context client-approval gates exist. Actual provider execution, restore drills, scheduled alerts, mailbox coverage and staffed care still need accepted receipts. General AI OS/orchestration remains reference-only.

## Complete module index

| Module | Kit relationship | Current preview | Rollout |
| --- | --- | --- | --- |
| [Business discovery & competitor research](#public-research) | Delivery service | Text implementation walkthrough | Planned completion |
| [Local SEO & business profiles](#local-seo) | Partly in Broader kit | Text implementation walkthrough | Planned completion |
| [Keyword & search-intent research](#keyword-research) | Delivery service | Text implementation walkthrough | Planned completion |
| [Content & article program](#content-program) | Delivery service | Article/content example | Planned completion |
| [Reviews & reputation workflow](#reputation) | Partly in Broader kit | Text implementation walkthrough | Planned completion |
| [Advertising & campaign operations](#advertising) | Outside kit scope | Text implementation walkthrough | Planned completion |
| [Directories & authority building](#citations) | Delivery service | Text implementation walkthrough | Planned completion |
| [Website design & rebuild](#website) | In Broader kit | Read-only source design | Planned completion |
| [Visual editor & owner admin](#visual-editor) | In Broader kit | Isolated source task sample | Planned completion |
| [Multilingual website](#multilingual) | Not in Broader kit | Article/content example | Planned completion |
| [Accessibility & usability improvements](#accessibility) | Delivery service | Text implementation walkthrough | Planned completion |
| [Online forms, joining & intake](#online-intake) | Partly in Broader kit | Text implementation walkthrough | Planned completion |
| [Customer accounts & portal](#customer-portal) | In Broader kit | Isolated source task sample | Planned completion |
| [Unified CRM & sales pipeline](#crm) | Partly in Broader kit | Related foundation sample | Planned completion |
| [Quotes, proposals & approval](#quotes) | Outside kit scope | Text implementation walkthrough | Planned completion |
| [Document & signature workflow](#esign) | Not in Broader kit | Text implementation walkthrough | Planned completion |
| [Checkout & payment integration](#payments) | Partly in Broader kit | Text implementation walkthrough | Planned completion |
| [Invoicing & payment reminders](#invoicing) | Not in Broader kit | Text implementation walkthrough | Planned completion |
| [Transactional email](#transactional-email) | In Broader kit | Text implementation walkthrough | Planned completion |
| [Email campaigns & automation](#email-marketing) | Partly in Broader kit | Related foundation sample | Planned completion |
| [SMS campaigns & reminders](#sms-marketing) | Not in Broader kit | Text implementation walkthrough | Planned completion |
| [WhatsApp customer messaging](#whatsapp) | Not in Broader kit | Text implementation walkthrough | Planned completion |
| [AI text & website chat assistant](#web-chat) | Not in Broader kit | Text implementation walkthrough | Planned completion |
| [AI voice receptionist](#voice-receptionist) | Outside kit scope | Configuration walkthrough | Reference only |
| [Back-office AI assistant](#back-office-ai) | Outside kit scope | Text implementation walkthrough | Reference only |
| [AI campaign builder](#campaign-ai) | Outside kit scope | Text implementation walkthrough | Reference only |
| [Support inbox & human handoff](#human-handoff) | Partly in Broader kit | Text implementation walkthrough | Planned completion |
| [AI, messaging & usage controls](#ai-budgets) | Outside kit scope | Text implementation walkthrough | Reference only |
| [Product & service catalog](#product-catalog) | Partly in Broader kit | Text implementation walkthrough | Planned completion |
| [Online store & ecommerce](#ecommerce) | Partly in Broader kit | Text implementation walkthrough | Planned completion |
| [Point of sale](#point-of-sale) | Not in Broader kit | Text implementation walkthrough | Planned completion |
| [Inventory & purchasing](#inventory) | Not in Broader kit | Text implementation walkthrough | Planned completion |
| [Restaurant menu & dietary information](#restaurant-menu) | In Broader kit | Isolated source task sample | Planned completion |
| [Pickup & fulfilment workflow](#pickup-delivery) | Partly in Broader kit | Isolated source task sample | Planned completion |
| [Restaurant reservation requests](#table-reservations) | In Broader kit | Isolated source task sample | Planned completion |
| [Appointments & calendar booking](#appointments) | Not in Broader kit | Text implementation walkthrough | Planned completion |
| [Classes, calendar & personal training](#classes) | Not in Broader kit | Text implementation walkthrough | Planned completion |
| [Field jobs, dispatch & estimates](#field-service) | Not in Broader kit | Text implementation walkthrough | Planned completion |
| [Member management & recurring billing](#memberships) | Not in Broader kit | Text implementation walkthrough | Planned completion |
| [Front-desk check-in](#check-in) | Not in Broader kit | Text implementation walkthrough | Planned completion |
| [Door & physical access control](#door-access) | Not in Broader kit | Text implementation walkthrough | Planned completion |
| [Member mobile app: iOS & Android](#member-mobile) | Not in Broader kit | Text implementation walkthrough | Planned completion |
| [Loyalty, rewards & referrals](#loyalty) | In Broader kit | Isolated source task sample | Planned completion |
| [Staff scheduling & time tracking](#staff-planning) | Not in Broader kit | Text implementation walkthrough | Planned completion |
| [Staff onboarding & HR records](#staff-onboarding) | Partly in Broader kit | Text implementation walkthrough | Planned completion |
| [Payroll integration & staff finance](#payroll) | Not in Broader kit | Text implementation walkthrough | Planned completion |
| [Accounting system integration](#accounting) | Not in Broader kit | Text implementation walkthrough | Planned completion |
| [Expenses & purchasing approvals](#expenses) | Not in Broader kit | Text implementation walkthrough | Planned completion |
| [Data migration & system handover](#migration) | Delivery service | Text implementation walkthrough | Planned completion |
| [Cross-system workflow automation](#workflow-automation) | Outside kit scope | Text implementation walkthrough | Reference only |
| [Attribution & reporting dashboard](#analytics) | Partly in Broader kit | Configuration walkthrough | Planned completion |
| [Segmentation & retention workflows](#customer-retention) | Partly in Broader kit | Related foundation sample | Planned completion |
| [Data sync & business intelligence](#data-sync) | Outside kit scope | Text implementation walkthrough | Reference only |
| [Hosting, domains & deployment](#hosting) | Delivery service | Text implementation walkthrough | Planned completion |
| [Backups, restore & recovery](#backups) | Delivery service | Text implementation walkthrough | Planned completion |
| [Permissions & security hardening](#access-security) | Partly in Broader kit | Text implementation walkthrough | Planned completion |
| [Payment security & reconciliation](#payment-security) | Partly in Broader kit | Text implementation walkthrough | Planned completion |
| [Consent, preferences & retention](#consent) | Partly in Broader kit | Text implementation walkthrough | Planned completion |
| [Monitoring, maintenance & performance](#monitoring) | Delivery service | Text implementation walkthrough | Planned completion |
| [Staff training & rollout](#training) | Delivery service | Text implementation walkthrough | Planned completion |
| [Dedicated engineering & support](#engineering-support) | Delivery service | Text implementation walkthrough | Planned completion |

## Per-module audit and completion tickets

<a id="public-research"></a>

### Business discovery & competitor research

ID: `public-research` · Delivery service · Completion requires the selected scope and evidence.

**Intended result:** Understand the business, its observed competitors and missing public information.

**Standard unit:** One business, one area, up to five competitor profiles, dated evidence and a two-page action brief.

**Beyond the unit:** Additional areas, manual investigations, repeated research or licensed metrics.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Declared business → Exact candidate confirmation → Dated observations → Reviewed brief.

**Data authority:** Confirmed business ID and dated sources; owner statements remain labelled.

**Next concrete build:** Prove permitted standalone collection, partial-result recovery and the relevance/source of each observed competitor.

**Existing starting point**

- Business OS already saves a query, presents observed candidates and requires exact business confirmation.
- Source-linked dossiers and evidence records can retain dates, missing fields and observed competitors. This is a delivery service, not a database of facts preinstalled in a website.

**Inputs and responsibilities**

- Business name and an observed website, listing or other identity anchor; a website is optional.
- One city / service area, the business category and its actual services.
- Target customers, known competitors and the decision this research should support.
- Approved public sources or owner-supplied exports; optional access to the correct GSC/GA4 property.

**Current published implementation description**

1. Agree one business, one area and the decision the research should support; confirm the observed identity.
2. Collect permitted current website/listing observations and up to five observed competitor profiles for the standalone research unit. Explain why each competitor is relevant.
3. Reconcile inconsistent names, locations and missing information; retain source links, observation dates and explicit unknowns.
4. Prepare the bounded factual action brief and review the next steps with the owner. Search volume, traffic or revenue is included only when a permitted measured source actually supplies it.

#### Selection guide

**Specific scope documented; client detail open.** 4 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Declared business → Exact candidate confirmation → Dated observations → Reviewed brief to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Declared business → Exact candidate confirmation → Dated observations → Reviewed brief as one focused task, including: A same-name rejected candidate must not receive the accepted business’s evidence; missing volume stays unknown.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Confirmed business ID and dated sources; owner statements remain labelled. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Prove permitted standalone collection, partial-result recovery and the relevance/source of each observed competitor.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Delivery service.** Business OS supports confirmation-led discovery and source-linked dossiers. Research is a delivered service in the agreed Core scope; it is separate from reusable client website code.

**Work:** Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: A same-name rejected candidate must not receive the accepted business’s evidence; missing volume stays unknown.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Keyword & search-intent research:** If you need search-intent groups and a page map. A factual competitor brief does not itself provide the full keyword deliverable.
- **conditional · Local SEO & business profiles:** If findings must become changes to pages or business profiles. Research identifies work; editing a live site/profile is a separate approved output.
- **conditional · Attribution & reporting dashboard:** If a conclusion needs your own clicks, enquiries or conversion measurements. Owner-authorized properties or dated exports are required for those measurements.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. The owner/operator can accept or reject the exact business; a matching name alone must not attach another client’s records.
2. Every competitor has an observed source and a relevance explanation; a nearby category match alone is not proof.
3. Facts show their source/date; estimated or unavailable volume, CPC and traffic are not reported as measured zero.
4. The brief states coverage limits, missing evidence and recommended actions without promising rankings or sales.
5. A same-name rejected candidate must not receive the accepted business’s evidence; missing volume stays unknown.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `public-research:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Declared business → Exact candidate confirmation → Dated observations → Reviewed brief to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `public-research:preview` | Frontend / design | planned; public-research:guide | Show Declared business → Exact candidate confirmation → Dated observations → Reviewed brief as one focused task, including: A same-name rejected candidate must not receive the accepted business’s evidence; missing volume stays unknown. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `public-research:connections` | Backend / integrations | planned; public-research:guide | Prove permitted standalone collection, partial-result recovery and the relevance/source of each observed competitor. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `public-research:coverage` | Delivery / runtime owner | planned; public-research:guide | Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `public-research:acceptance` | QA / client acceptance owner | planned; public-research:preview, public-research:connections, public-research:coverage | Execute and retain expected/actual results. Critical case: A same-name rejected candidate must not receive the accepted business’s evidence; missing volume stays unknown. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/research-requests.ts` · SHA-256 `69d6115f564a3a404f20e06003a29306fceab0e32a7fb223a9e10b8b092cf555`
- `lib/unified-dossier.ts` · SHA-256 `5bcedd1c820f40792de2c5ed1bc464576927c1edbef7f660a9dfa2bd036f8fe4`
- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- `lib/canonical-evidence.ts` · SHA-256 `cfb967f5ad5f942b9b4e859caec191004a92a3d9ff569db6ede5170af289f651`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="local-seo"></a>

### Local SEO & business profiles

ID: `local-seo` · Partly in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Make location and service information easier to find and understand.

**Standard unit:** One authorised business profile: review, agreed field updates and local-page checklist.

**Beyond the unit:** Multiple locations, reinstatement disputes or ongoing profile operation.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Approved location facts → Profile/page review → Approved edits → Dated destination check.

**Data authority:** Owner-approved identity, the selected provider location and actual published page.

**Next concrete build:** Bind selected profile/page actions, permissions and receipts; verify Node public output and PHP rebuild independently.

**Existing starting point**

- The kit has editable business information, page content and metadata/SEO foundations.
- Those controls can present approved local facts; they do not verify a business profile, publish citations or secure a search position.

**Inputs and responsibilities**

- Confirmed business name, location, hours, services and service area.
- Owner access to the correct business profile and site, if updates are included.
- Approved photos, destination pages and a baseline period for comparison.

**Current published implementation description**

1. Confirm the canonical name, address/service area, phone, hours, services and one target location.
2. Review one owner-authorized business profile and its linked destination page; record the starting facts and blocked approvals.
3. Configure the agreed local-page metadata, relevant structured data and supported sitemap/robots behavior. Check the selected runtime’s public output.
4. Verify each approved edit, retain dated before/after evidence and hand over the remaining profile/indexing actions.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Approved location facts → Profile/page review → Approved edits → Dated destination check to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Approved location facts → Profile/page review → Approved edits → Dated destination check as one focused task, including: An unapproved address edit stays pending; an accepted edit matches its destination without promising rankings.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Owner-approved identity, the selected provider location and actual published page. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Bind selected profile/page actions, permissions and receipts; verify Node public output and PHP rebuild independently.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Partly in Broader kit.** Website metadata and business facts are included.

**Work:** Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: An unapproved address edit stays pending; an accepted edit matches its destination without promising rankings.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Keyword & search-intent research:** If location/service targets and page intents are not already approved. This research is already part of the agreed Core research scope where selected.
- **conditional · Directories & authority building:** If directory consistency or authority submissions are required. Listing delivery is not completed by editing website metadata.
- **conditional · Website design & rebuild:** If there is no compatible page/site to update. Bring an existing compatible site or include the required website work; do not buy the same foundation twice.

**Runtime boundary:** Node source-present; PHP limited. SEO and page metadata: Metadata, JSON-LD, robots and sitemap generation. Business configuration: Site identity, opening hours, currency, tax and external ordering links. SEO and page metadata: SEO output is generated into the static build; API content and indexed HTML must be verified together. Business configuration: Site identity, opening hours, currency, tax and external ordering links.

**Acceptance cases — defined, not claimed executed**

1. Published business facts match the owner-approved identity and actual location/service area.
2. The edited page/profile can be checked at its real destination; unapproved changes remain pending.
3. The chosen runtime exposes the expected public HTML and sitemap; PHP/static publication may require a rebuild.
4. Indexing, verification and ranking remain dated states, not guaranteed outcomes.
5. An unapproved address edit stays pending; an accepted edit matches its destination without promising rankings.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `local-seo:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Approved location facts → Profile/page review → Approved edits → Dated destination check to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `local-seo:preview` | Frontend / design | planned; local-seo:guide | Show Approved location facts → Profile/page review → Approved edits → Dated destination check as one focused task, including: An unapproved address edit stays pending; an accepted edit matches its destination without promising rankings. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `local-seo:connections` | Backend / integrations | planned; local-seo:guide | Bind selected profile/page actions, permissions and receipts; verify Node public output and PHP rebuild independently. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `local-seo:coverage` | Delivery / runtime owner | planned; local-seo:guide | Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `local-seo:acceptance` | QA / client acceptance owner | planned; local-seo:preview, local-seo:connections, local-seo:coverage | Execute and retain expected/actual results. Critical case: An unapproved address edit stays pending; an accepted edit matches its destination without promising rankings. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- `lib/google-business-profile-connections.ts` · SHA-256 `a48c104887b8c16fac101cf810d3f08670d77179d8ad0629fe18082a421c0149`
- `app/api/local-profile/posts/route.ts` · SHA-256 `01884bf9e9e428d358d696ee629d7d44118c5ea9b3768b827b824f5eab948d4a`
- node kit `src/lib/settings.ts` · SHA-256 `f25a8927a758d3f076a003dce21c875e1a1df9e1ee9155601cb9ac41b4988e28`
- node kit `src/lib/business-content.ts` · SHA-256 `a0a9f89fe5fd42e82a4b422749a75e62609c737bd0ae3770a2f11d4b8ce482b0`
- node kit `src/app/sitemap.ts` · SHA-256 `6fb9f45d60f54f863ea273f283b6605602b74c91a481f08aa6a405cfd288d352`
- node kit `src/app/robots.ts` · SHA-256 `932d498e937373c4f1f71e6eafd0e5642d754c80290b06e95e73a9a863a45aa3`
- php kit `almachaab-app/src/Settings.php` · SHA-256 `0db9e444f4975b34a25a2522e7a9b1375081af23a02ddb2961567b15c11ae1ad`
- php kit `almachaab-app/src/Publish.php` · SHA-256 `0bd7ebfd0f93ec211d28aeeda56225194349af0b7730161ea88b064edf79eff4`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="keyword-research"></a>

### Keyword & search-intent research

ID: `keyword-research` · Delivery service · Completion requires the selected scope and evidence.

**Intended result:** Plan useful pages around city, category and customer intent.

**Standard unit:** Up to 100 phrases in one language and market, intent groups and a page map; missing metrics remain unknown.

**Beyond the unit:** Fresh volume/CPC data, extra markets or ongoing rank monitoring.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Seed phrases → Intent groups → Permitted dated metrics → Page map.

**Data authority:** Suggestions are ideas; volume/CPC requires a dated, permitted market-specific source.

**Next concrete build:** Complete market/query/source/date lineage and a reviewed service-to-page map; preserve idea/observation/estimate distinctions.

**Existing starting point**

- The internal engine has city/category/intent suggestions and can retain source-linked research.
- Reusable phrase rules create ideas; they do not independently measure global demand, traffic or CPC.

**Inputs and responsibilities**

- One language and market, the real service area and priority services.
- Seed phrases, current pages and the customer questions you want to answer.
- Any permitted Search Console or keyword-provider export, including its date and location; otherwise metrics remain unknown.

**Current published implementation description**

1. Agree one language/market and up to 100 seed or candidate phrases for the standalone unit.
2. Group phrases by intent and connect them to the business’s actual services and proposed pages.
3. Use permitted owner/provider exports where supplied; retain query, location, device/period and source date with each measured value.
4. Deliver the page/intent map with a clear split between ideas, observations, estimates and unknown metrics.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Seed phrases → Intent groups → Permitted dated metrics → Page map to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Seed phrases → Intent groups → Permitted dated metrics → Page map as one focused task, including: Without a metrics source, phrases can appear but volume/CPC must stay unknown.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Suggestions are ideas; volume/CPC requires a dated, permitted market-specific source. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Complete market/query/source/date lineage and a reviewed service-to-page map; preserve idea/observation/estimate distinctions.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Delivery service.** Keyword and intent research is a delivered Core service. Reusable tools do not contain current market demand measurements.

**Work:** Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Without a metrics source, phrases can appear but volume/CPC must stay unknown.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Business discovery & competitor research:** If business identity or the competitive context has not been established. Research foundations must be confirmed before recommendations are personalized.
- **conditional · Content & article program:** If the plan should become written pages or articles. A keyword map is not published content.
- **conditional · Attribution & reporting dashboard:** If recommendations need comparison with the owner’s actual search/performance data. Authorized measurement is separate from generating phrase ideas.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Phrases use the confirmed business area rather than the visitor’s location.
2. Measured metrics retain units, market and observation dates; ideas are clearly labelled.
3. The map avoids conflicting pages targeting the same intent without a reason.
4. The owner can trace each recommended page to the service/customer question it addresses.
5. Without a metrics source, phrases can appear but volume/CPC must stay unknown.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `keyword-research:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Seed phrases → Intent groups → Permitted dated metrics → Page map to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `keyword-research:preview` | Frontend / design | planned; keyword-research:guide | Show Seed phrases → Intent groups → Permitted dated metrics → Page map as one focused task, including: Without a metrics source, phrases can appear but volume/CPC must stay unknown. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `keyword-research:connections` | Backend / integrations | planned; keyword-research:guide | Complete market/query/source/date lineage and a reviewed service-to-page map; preserve idea/observation/estimate distinctions. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `keyword-research:coverage` | Delivery / runtime owner | planned; keyword-research:guide | Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `keyword-research:acceptance` | QA / client acceptance owner | planned; keyword-research:preview, keyword-research:connections, keyword-research:coverage | Execute and retain expected/actual results. Critical case: Without a metrics source, phrases can appear but volume/CPC must stay unknown. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/zero-budget-growth.ts` · SHA-256 `f4b8950cef419f51e9dcff59540d22e7d518c6731b8fd345239d1df500a43d10`
- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- `lib/provider-orchestration.ts` · SHA-256 `ad9ec6490745544eaf739f86a644b869c6da7433cce0d01c1111ff30e8c33650`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="content-program"></a>

### Content & article program

ID: `content-program` · Delivery service · Completion requires the selected scope and evidence.

**Intended result:** Keep service pages, guides and articles useful and consistent.

**Standard unit:** One four-week calendar and two reviewed articles of up to 800 words from approved business facts.

**Beyond the unit:** Further articles, interviews, regulated-topic expertise or monthly production.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Approved facts → Editorial calendar/draft → Factual review → Approved publication.

**Data authority:** Approved business facts and exact draft revision; publishing permission is separate.

**Next concrete build:** Specify article count/length, calendar, reviewers and revision rounds; bind the chosen CMS and publication receipt.

**Existing starting point**

- The kit supplies article and page tools; writing and editorial delivery are a scoped service.
- The deliverable is performed for the agreed business; source tools alone do not complete this service.

**Inputs and responsibilities**

- Approved business facts, services, audience and the intended language.
- Existing page URLs, preferred tone, genuine examples and image rights.
- A reviewer who can approve claims and publication within the agreed content count.

**Current published implementation description**

1. Agree the bounded output: One four-week calendar and two reviewed articles of up to 800 words from approved business facts. Workflow: Approved facts → Editorial calendar/draft → Factual review → Approved publication.
2. Establish the source of truth and required permissions: Approved business facts and exact draft revision; publishing permission is separate.
3. Specify article count/length, calendar, reviewers and revision rounds; bind the chosen CMS and publication receipt.
4. Review the exact failure case in staging: Changing an approved draft must invalidate its publication approval. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Approved facts → Editorial calendar/draft → Factual review → Approved publication to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Article/content example.** A article/content example is available; complete task/error and live acceptance are separate.

**Work:** Show Approved facts → Editorial calendar/draft → Factual review → Approved publication as one focused task, including: Changing an approved draft must invalidate its publication approval.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Approved business facts and exact draft revision; publishing permission is separate. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Specify article count/length, calendar, reviewers and revision rounds; bind the chosen CMS and publication receipt.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Delivery service.** The kit supplies article and page tools; writing and editorial delivery are a scoped service.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Changing an approved draft must invalidate its publication approval.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Keyword & search-intent research:** If the page/intent plan is not already approved. Content should address actual services and customer questions.
- **conditional · Website design & rebuild:** If there is no compatible publishing site. Use the existing approved site rather than duplicating a foundation.

**Runtime boundary:** Node source-present; PHP limited. Content and publishing: Versioned draft/published documents, history, redirects and revision conflicts. SEO and page metadata: Metadata, JSON-LD, robots and sitemap generation. Content and publishing: Same draft/publish API; indexable static pages need a successful rebuild, not only a saved document. SEO and page metadata: SEO output is generated into the static build; API content and indexed HTML must be verified together.

**Acceptance cases — defined, not claimed executed**

1. Approve factual claims and intent mapping before publishing; check duplication.
2. Changing an approved draft must invalidate its publication approval.
3. Keep each observed fact linked to its source, market and date; missing measurements remain unknown.
4. Review factual claims and any live edit/submission with the owner; record the actual destination and outcome.
5. Changing an approved draft must invalidate its publication approval.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `content-program:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Approved facts → Editorial calendar/draft → Factual review → Approved publication to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `content-program:preview` | Frontend / design | planned; content-program:guide | Show Approved facts → Editorial calendar/draft → Factual review → Approved publication as one focused task, including: Changing an approved draft must invalidate its publication approval. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `content-program:connections` | Backend / integrations | planned; content-program:guide | Specify article count/length, calendar, reviewers and revision rounds; bind the chosen CMS and publication receipt. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `content-program:coverage` | Delivery / runtime owner | planned; content-program:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `content-program:acceptance` | QA / client acceptance owner | planned; content-program:preview, content-program:connections, content-program:coverage | Execute and retain expected/actual results. Critical case: Changing an approved draft must invalidate its publication approval. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- node kit `src/lib/cms.ts` · SHA-256 `56a8e1441e2507e38a10fc455bd8884b156db04a2ff2f59084fe6e74fcc92311`
- node kit `src/lib/content-management.ts` · SHA-256 `8f5ec4d2f8349f31bd7d57669c73a0996dadd98e4282e9c25c084803cde9d95d`
- node kit `src/app/sitemap.ts` · SHA-256 `6fb9f45d60f54f863ea273f283b6605602b74c91a481f08aa6a405cfd288d352`
- node kit `src/app/robots.ts` · SHA-256 `932d498e937373c4f1f71e6eafd0e5642d754c80290b06e95e73a9a863a45aa3`
- php kit `almachaab-app/src/Cms.php` · SHA-256 `c4abcee213c2a5b18a3acc76e259bfd77762a74bd2da5aba0aeb0dd83fe1de24`
- php kit `almachaab-app/src/Content.php` · SHA-256 `0300bccc1361680e1e69735ab7f9632cbf3e3f687a6963ca85de9a20dec9fd2b`
- php kit `almachaab-app/src/Publish.php` · SHA-256 `0bd7ebfd0f93ec211d28aeeda56225194349af0b7730161ea88b064edf79eff4`
- php kit `almachaab-app/src/Publish.php` · SHA-256 `0bd7ebfd0f93ec211d28aeeda56225194349af0b7730161ea88b064edf79eff4`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="reputation"></a>

### Reviews & reputation workflow

ID: `reputation` · Partly in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Request honest feedback and track public reputation with dated sources.

**Standard unit:** One review-request workflow with three approved templates and suppression rules.

**Beyond the unit:** Ongoing response writing, multiple channels or reputation dispute handling.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Completed service → Eligible customer → Review request → Staff response.

**Data authority:** Genuine service record, current preferences and actual channel receipt.

**Next concrete build:** Build the honest review-request trigger, eligibility/suppression and staffed response queue beyond rating display.

**Existing starting point**

- The kit can display an owner-configured rating; automatic rating retrieval depends on the chosen runtime/provider setup.
- A displayed rating is separate from permission to contact customers or a queue for responding to feedback.

**Inputs and responsibilities**

- The genuine completed-service trigger and who is eligible for a review request.
- Approved templates, the chosen destination and permitted contact channel.
- A staff response owner, business hours and any existing suppression / preference records.

**Current published implementation description**

1. Define one genuine completed-service trigger, eligibility and the honest review destination.
2. Configure up to three approved request templates and the chosen permitted channel; honor preferences and suppression.
3. Record request/delivery status and route incoming feedback to a responsible person. Do not filter requests to manufacture only positive reviews.
4. Test duplicates, ineligible recipients and provider failure; agree who writes and approves actual public replies.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Completed service → Eligible customer → Review request → Staff response to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Completed service → Eligible customer → Review request → Staff response as one focused task, including: Opt-out and duplicate triggers block inappropriate sends; negative feedback stays eligible.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Genuine service record, current preferences and actual channel receipt. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Build the honest review-request trigger, eligibility/suppression and staffed response queue beyond rating display.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Partly in Broader kit.** Rating display is included; a complete reputation workflow is not.

**Work:** Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Opt-out and duplicate triggers block inappropriate sends; negative feedback stays eligible.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Transactional email:** If approved review invitations will use email. A sending channel must be configured and tested; provider usage remains separate.
- **conditional · SMS campaigns & reminders:** Only if SMS is the chosen permitted channel. Email and SMS are alternatives here, not two mandatory purchases.
- **conditional · Support inbox & human handoff:** If feedback needs multiple queues, channels or staff assignment beyond an owner response list. Expanded inbox/routing is a separately bounded workflow.

**Runtime boundary:** Node source-present; PHP adapter-required. Automatic Google rating refresh: Automatic Places rating mode exists alongside manual/hidden modes; optional provider setup required. Automatic Google rating refresh: The supplied PHP port does not implement automatic Places refresh; manual/hidden display remains available.

**Acceptance cases — defined, not claimed executed**

1. The request path accepts genuine feedback without inventing reviews or requiring a positive rating.
2. Ineligible or opted-out customers are excluded and repeated triggers do not create duplicate requests.
3. A failed send is not reported as delivered; the staff response owner and pending replies are visible.
4. Any rating shown retains its source/date and manual/automatic status.
5. Opt-out and duplicate triggers block inappropriate sends; negative feedback stays eligible.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `reputation:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Completed service → Eligible customer → Review request → Staff response to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `reputation:preview` | Frontend / design | planned; reputation:guide | Show Completed service → Eligible customer → Review request → Staff response as one focused task, including: Opt-out and duplicate triggers block inappropriate sends; negative feedback stays eligible. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `reputation:connections` | Backend / integrations | planned; reputation:guide | Build the honest review-request trigger, eligibility/suppression and staffed response queue beyond rating display. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `reputation:coverage` | Delivery / runtime owner | planned; reputation:guide | Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `reputation:acceptance` | QA / client acceptance owner | planned; reputation:preview, reputation:connections, reputation:coverage | Execute and retain expected/actual results. Critical case: Opt-out and duplicate triggers block inappropriate sends; negative feedback stays eligible. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- `app/api/local-profile/reviews/route.ts` · SHA-256 `84cf9c43777017c7d0663dbc488189e5f531b17b114a3c93e95f2fcfcaa6f1a8`
- node kit `src/lib/settings.ts` · SHA-256 `f25a8927a758d3f076a003dce21c875e1a1df9e1ee9155601cb9ac41b4988e28`
- php kit `almachaab-app/src/Settings.php` · SHA-256 `0db9e444f4975b34a25a2522e7a9b1375081af23a02ddb2961567b15c11ae1ad`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="advertising"></a>

### Advertising & campaign operations

ID: `advertising` · Outside kit scope · Completion requires the selected scope and evidence.

**Intended result:** Connect approved offers, audience plans, landing pages and conversion reporting.

**Standard unit:** One advertising account, one campaign, two ad groups and one launch check.

**Beyond the unit:** Ad spend, ongoing optimisation, creative production or additional platforms.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Approved offer/budget → Campaign draft → Exact launch approval → Spend/conversion review.

**Data authority:** Business-owned advertising account and actual provider/budget state.

**Next concrete build:** Select a supported campaign adapter and implement account scope, spend admission, pause and reconciliation.

**Existing starting point**

- Advertising operations are outside this kit review.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- The correct advertising account, billing owner and approved spending limit.
- One offer, audience/location, landing page and approved creative claims.
- Agreed conversion events, consent configuration and who can approve launch.

**Current published implementation description**

1. Agree the bounded output: One advertising account, one campaign, two ad groups and one launch check. Workflow: Approved offer/budget → Campaign draft → Exact launch approval → Spend/conversion review.
2. Establish the source of truth and required permissions: Business-owned advertising account and actual provider/budget state.
3. Select a supported campaign adapter and implement account scope, spend admission, pause and reconciliation.
4. Review the exact failure case in staging: Changed creative/budget invalidates approval; a staging test cannot launch paid activity. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Approved offer/budget → Campaign draft → Exact launch approval → Spend/conversion review to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Approved offer/budget → Campaign draft → Exact launch approval → Spend/conversion review as one focused task, including: Changed creative/budget invalidates approval; a staging test cannot launch paid activity.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Business-owned advertising account and actual provider/budget state. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Select a supported campaign adapter and implement account scope, spend admission, pause and reconciliation.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Outside kit scope.** Advertising operations are outside this kit review.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Changed creative/budget invalidates approval; a staging test cannot launch paid activity.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **required · Attribution & reporting dashboard:** Required when the campaign relies on conversion reporting. Agree and verify the actual measurement events.
- **conditional · Website design & rebuild:** If a landing-page build/change is required. Ad setup does not itself create a new site.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Owner approves account, budget, creative and tracking; verify spend limits before activation.
2. Changed creative/budget invalidates approval; a staging test cannot launch paid activity.
3. Keep each observed fact linked to its source, market and date; missing measurements remain unknown.
4. Review factual claims and any live edit/submission with the owner; record the actual destination and outcome.
5. Changed creative/budget invalidates approval; a staging test cannot launch paid activity.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `advertising:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Approved offer/budget → Campaign draft → Exact launch approval → Spend/conversion review to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `advertising:preview` | Frontend / design | planned; advertising:guide | Show Approved offer/budget → Campaign draft → Exact launch approval → Spend/conversion review as one focused task, including: Changed creative/budget invalidates approval; a staging test cannot launch paid activity. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `advertising:connections` | Backend / integrations | planned; advertising:guide | Select a supported campaign adapter and implement account scope, spend admission, pause and reconciliation. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `advertising:coverage` | Delivery / runtime owner | planned; advertising:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `advertising:acceptance` | QA / client acceptance owner | planned; advertising:preview, advertising:connections, advertising:coverage | Execute and retain expected/actual results. Critical case: Changed creative/budget invalidates approval; a staging test cannot launch paid activity. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="citations"></a>

### Directories & authority building

ID: `citations` · Delivery service · Completion requires the selected scope and evidence.

**Intended result:** Keep useful business citations consistent and identify relevant partnerships.

**Standard unit:** Audit ten relevant directory entries and prepare up to five owner-approved submissions.

**Beyond the unit:** Paid listings, editorial placements, guaranteed links or continuing outreach.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Canonical facts → Destination audit → Approved submission → Observed listing.

**Data authority:** Canonical location facts and actual destination; submitted is distinct from published.

**Next concrete build:** Replace generic software-build wording with finite destination eligibility, submission approval and actual outcome checks.

**Existing starting point**

- Directory and partnership work is a delivery service, not an installed kit module.
- The deliverable is performed for the agreed business; source tools alone do not complete this service.

**Inputs and responsibilities**

- Canonical business contact/location facts and the target service area.
- Existing directory profiles and accounts the owner can authorize.
- Relevant destinations, publication policy and an approved outreach/submission scope.

**Current published implementation description**

1. Agree the bounded output: Audit ten relevant directory entries and prepare up to five owner-approved submissions. Workflow: Canonical facts → Destination audit → Approved submission → Observed listing.
2. Establish the source of truth and required permissions: Canonical location facts and actual destination; submitted is distinct from published.
3. Replace generic software-build wording with finite destination eligibility, submission approval and actual outcome checks.
4. Review the exact failure case in staging: A submission is not counted as published until the destination is observed and dated. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Canonical facts → Destination audit → Approved submission → Observed listing to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Canonical facts → Destination audit → Approved submission → Observed listing as one focused task, including: A submission is not counted as published until the destination is observed and dated.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Canonical location facts and actual destination; submitted is distinct from published. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Replace generic software-build wording with finite destination eligibility, submission approval and actual outcome checks.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Delivery service.** Directory and partnership work is a delivery service, not an installed kit module.

**Work:** Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: A submission is not counted as published until the destination is observed and dated.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **required · Local SEO & business profiles:** When canonical business facts have not been reconciled. Consistent approved facts are needed before submissions.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Review each destination, publication rights and resulting link; no ranking guarantee.
2. A submission is not counted as published until the destination is observed and dated.
3. Keep each observed fact linked to its source, market and date; missing measurements remain unknown.
4. Review factual claims and any live edit/submission with the owner; record the actual destination and outcome.
5. A submission is not counted as published until the destination is observed and dated.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `citations:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Canonical facts → Destination audit → Approved submission → Observed listing to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `citations:preview` | Frontend / design | planned; citations:guide | Show Canonical facts → Destination audit → Approved submission → Observed listing as one focused task, including: A submission is not counted as published until the destination is observed and dated. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `citations:connections` | Backend / integrations | planned; citations:guide | Replace generic software-build wording with finite destination eligibility, submission approval and actual outcome checks. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `citations:coverage` | Delivery / runtime owner | planned; citations:guide | Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `citations:acceptance` | QA / client acceptance owner | planned; citations:preview, citations:connections, citations:coverage | Execute and retain expected/actual results. Critical case: A submission is not counted as published until the destination is observed and dated. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="website"></a>

### Website design & rebuild

ID: `website` · In Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Present the business with clear pages and a consistent customer journey.

**Standard unit:** Existing design system adapted to one brand, up to five pages, one language and supplied content.

**Beyond the unit:** Unique design system, substantial migration or additional page types; Core allows eight pages.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Approved page map → Branded staging → Customer task review → Release/handover.

**Data authority:** Approved page/content revision, client-owned domain and chosen runtime.

**Next concrete build:** Complete generic branding and selected public customer journeys independently on Node/PHP and the intended host.

**Existing starting point**

- The existing restaurant website, sections and owner tools are source foundations.
- The existing source must still be configured and accepted on the client’s chosen runtime.

**Inputs and responsibilities**

- Business goals, approved page outline, brand assets and content/media rights.
- Existing website/source and the client-owned domain/hosting access, if available.
- The pages, languages, forms and review rounds included in this particular agreement.

**Current published implementation description**

1. Agree the bounded output: Existing design system adapted to one brand, up to five pages, one language and supplied content. Workflow: Approved page map → Branded staging → Customer task review → Release/handover.
2. Establish the source of truth and required permissions: Approved page/content revision, client-owned domain and chosen runtime.
3. Complete generic branding and selected public customer journeys independently on Node/PHP and the intended host.
4. Review the exact failure case in staging: A valid form reaches the right staff queue once; rollback preserves database, uploads and key. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Approved page map → Branded staging → Customer task review → Release/handover to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Read-only source design.** A read-only source design is available; complete task/error and live acceptance are separate.

**Work:** Show Approved page map → Branded staging → Customer task review → Release/handover as one focused task, including: A valid form reaches the right staff queue once; rollback preserves database, uploads and key.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Approved page/content revision, client-owned domain and chosen runtime. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Complete generic branding and selected public customer journeys independently on Node/PHP and the intended host.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**In Broader kit.** The existing restaurant website, sections and owner tools are source foundations.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: A valid form reaches the right staff queue once; rollback preserves database, uploads and key.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Content & article program:** If content writing beyond the agreed Core brief is requested. Supplied content and original writing have different delivery effort.
- **conditional · Multilingual website:** For additional languages. Translations, locale routing and QA need their own bounded output.

**Runtime boundary:** Node source-present; PHP limited. Content and publishing: Versioned draft/published documents, history, redirects and revision conflicts. Media library: Image uploads and protected file serving; persistent storage is required. SEO and page metadata: Metadata, JSON-LD, robots and sitemap generation. Admin and staff access: Owner/editor/kitchen roles, scoped permissions and revocable sessions. Content and publishing: Same draft/publish API; indexable static pages need a successful rebuild, not only a saved document. Media library: Image uploads and protected file serving; persistent storage is required. SEO and page metadata: SEO output is generated into the static build; API content and indexed HTML must be verified together. Admin and staff access: Owner/editor/kitchen roles, scoped permissions and revocable sessions.

**Acceptance cases — defined, not claimed executed**

1. Approve a staging design; test mobile, forms and rollback before release.
2. A valid form reaches the right staff queue once; rollback preserves database, uploads and key.
3. Check mobile and desktop, keyboard/labels, staff permissions and the supported publish/restore path.
4. Test the agreed customer journey and its failure state on the intended runtime before handover.
5. A valid form reaches the right staff queue once; rollback preserves database, uploads and key.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `website:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Approved page map → Branded staging → Customer task review → Release/handover to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `website:preview` | Frontend / design | planned; website:guide | Show Approved page map → Branded staging → Customer task review → Release/handover as one focused task, including: A valid form reaches the right staff queue once; rollback preserves database, uploads and key. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `website:connections` | Backend / integrations | planned; website:guide | Complete generic branding and selected public customer journeys independently on Node/PHP and the intended host. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `website:coverage` | Delivery / runtime owner | planned; website:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `website:acceptance` | QA / client acceptance owner | planned; website:preview, website:connections, website:coverage | Execute and retain expected/actual results. Critical case: A valid form reaches the right staff queue once; rollback preserves database, uploads and key. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- node kit `src/lib/staff-access.ts` · SHA-256 `c8087b615556668db6a8ae68826d1f70b5995a25c3df2ba6debe06ddfbbf62ba`
- node kit `src/app/api/admin/staff/route.ts` · SHA-256 `273a740f8fe9709b91303466ee102fb49f30a6f7604af41740495dfe7a38afc9`
- node kit `src/lib/cms.ts` · SHA-256 `56a8e1441e2507e38a10fc455bd8884b156db04a2ff2f59084fe6e74fcc92311`
- node kit `src/lib/content-management.ts` · SHA-256 `8f5ec4d2f8349f31bd7d57669c73a0996dadd98e4282e9c25c084803cde9d95d`
- node kit `src/lib/uploads.ts` · SHA-256 `7dc3e379c8dc0fe21b02d7729d938c3c8a106da387235794e5ead345d4b81232`
- node kit `src/app/api/admin/upload/route.ts` · SHA-256 `3fd1151029e721f48b55f09521a1020824b01b58400912b50fbd0371d91444a0`
- node kit `src/app/sitemap.ts` · SHA-256 `6fb9f45d60f54f863ea273f283b6605602b74c91a481f08aa6a405cfd288d352`
- node kit `src/app/robots.ts` · SHA-256 `932d498e937373c4f1f71e6eafd0e5642d754c80290b06e95e73a9a863a45aa3`
- php kit `almachaab-app/src/Auth.php` · SHA-256 `5f3b8523d69c0171120c7a06f190ddf5395ee78fcf009e840321feb7c590e210`
- php kit `almachaab-app/src/Staff.php` · SHA-256 `cbbf4c15e0323e69bce8a8ce43ac0067d1445db93c79119d2208d8f0aabb7898`
- php kit `almachaab-app/src/Cms.php` · SHA-256 `c4abcee213c2a5b18a3acc76e259bfd77762a74bd2da5aba0aeb0dd83fe1de24`
- php kit `almachaab-app/src/Content.php` · SHA-256 `0300bccc1361680e1e69735ab7f9632cbf3e3f687a6963ca85de9a20dec9fd2b`
- php kit `almachaab-app/src/Publish.php` · SHA-256 `0bd7ebfd0f93ec211d28aeeda56225194349af0b7730161ea88b064edf79eff4`
- php kit `almachaab-app/src/Images.php` · SHA-256 `2af69b6023737faddb888e8a1904c7421dc0d075c401cae024b573d1dd3ea101`
- php kit `almachaab-app/src/Publish.php` · SHA-256 `0bd7ebfd0f93ec211d28aeeda56225194349af0b7730161ea88b064edf79eff4`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="visual-editor"></a>

### Visual editor & owner admin

ID: `visual-editor` · In Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Let staff update approved text, photos and page layouts.

**Standard unit:** Existing visual editor, approved blocks, preview and publication controls.

**Beyond the unit:** New editor features, arbitrary third-party site editing or new component development.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Editable block → Versioned draft → Device preview → Separate publication.

**Data authority:** Versioned document, draft/published state and server publication permission.

**Next concrete build:** Guide one edit/preview/publish/recovery task and verify block schema, permissions, conflict and host rebuild behavior.

**Existing starting point**

- The Puck builder, document editor, device previews and draft controls exist.
- The existing source must still be configured and accepted on the client’s chosen runtime.

**Inputs and responsibilities**

- The supported site/source version, staff roles and the editable pages/blocks.
- Text, images and layouts that may change; publication approval responsibilities.
- The chosen runtime, staging environment and a recoverable revision/backup.

**Current published implementation description**

1. Agree the bounded output: Existing visual editor, approved blocks, preview and publication controls. Workflow: Editable block → Versioned draft → Device preview → Separate publication.
2. Establish the source of truth and required permissions: Versioned document, draft/published state and server publication permission.
3. Guide one edit/preview/publish/recovery task and verify block schema, permissions, conflict and host rebuild behavior.
4. Review the exact failure case in staging: A stale editor save returns a conflict; a draft-only editor cannot publish. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Editable block → Versioned draft → Device preview → Separate publication to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Isolated source task sample.** A isolated source task sample is available; complete task/error and live acceptance are separate.

**Work:** Show Editable block → Versioned draft → Device preview → Separate publication as one focused task, including: A stale editor save returns a conflict; a draft-only editor cannot publish.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Versioned document, draft/published state and server publication permission. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Guide one edit/preview/publish/recovery task and verify block schema, permissions, conflict and host rebuild behavior.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**In Broader kit.** The Puck builder, document editor, device previews and draft controls exist.

**Work:** Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: A stale editor save returns a conflict; a draft-only editor cannot publish.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **required · Website design & rebuild:** If no compatible supported site exists. The editor configures supported components; it cannot edit an arbitrary third-party website.

**Runtime boundary:** Node source-present; PHP source-present. Visual website editor: v1.12.0-rc.15 Puck layouts, rich text, element selection, remembered block toolbar alignment, drag/resize and responsive style overrides. Review the target runtime preview and publish flow before launch. Visual website editor: v1.12.0-rc.15 Puck layouts, rich text, element selection, remembered block toolbar alignment, drag/resize and responsive style overrides. Review the target runtime preview and publish flow before launch.

**Acceptance cases — defined, not claimed executed**

1. Test role permissions, draft previews, responsive layouts and separate publish approval.
2. A stale editor save returns a conflict; a draft-only editor cannot publish.
3. Check mobile and desktop, keyboard/labels, staff permissions and the supported publish/restore path.
4. Test the agreed customer journey and its failure state on the intended runtime before handover.
5. A stale editor save returns a conflict; a draft-only editor cannot publish.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `visual-editor:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Editable block → Versioned draft → Device preview → Separate publication to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `visual-editor:preview` | Frontend / design | planned; visual-editor:guide | Show Editable block → Versioned draft → Device preview → Separate publication as one focused task, including: A stale editor save returns a conflict; a draft-only editor cannot publish. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `visual-editor:connections` | Backend / integrations | planned; visual-editor:guide | Guide one edit/preview/publish/recovery task and verify block schema, permissions, conflict and host rebuild behavior. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `visual-editor:coverage` | Delivery / runtime owner | planned; visual-editor:guide | Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `visual-editor:acceptance` | QA / client acceptance owner | planned; visual-editor:preview, visual-editor:connections, visual-editor:coverage | Execute and retain expected/actual results. Critical case: A stale editor save returns a conflict; a draft-only editor cannot publish. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- node kit `src/components/admin/VisualSiteEditor.tsx` · SHA-256 `d66f78ad47c9327bfcb4805ef3ee6e2e2895305ed9356dfb53bf58d8d0f95db9`
- node kit `src/app/api/admin/cms/route.ts` · SHA-256 `117a25c510236ea520a799465c9bdc5d494c36dd83ef878adf4d9df36592e412`
- php kit `almachaab-app/src/Api/CmsApi.php` · SHA-256 `963d9c417e0d4cb4ba8255e86c22aef3903d78070818cc7a0fadef6cfa244252`
- php kit `almachaab-app/src/Publish.php` · SHA-256 `0bd7ebfd0f93ec211d28aeeda56225194349af0b7730161ea88b064edf79eff4`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="multilingual"></a>

### Multilingual website

ID: `multilingual` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Help customers read important pages in their preferred language.

**Standard unit:** One additional language for up to eight existing pages, supplied translations and language-routing QA.

**Beyond the unit:** Translation writing, specialist translation, additional locales or larger catalogues.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Reviewed translation → Locale route → Metadata/hreflang → Language task check.

**Data authority:** Human-reviewed translation and explicit page/locale mapping.

**Next concrete build:** Build locale routing, canonical/hreflang and translated customer/validation text; bilingual article copy alone is insufficient.

**Existing starting point**

- The supplied restaurant is not a complete multilingual implementation.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- The additional language and up to eight existing pages for the configuration unit.
- Owner-approved translations and translated legal/product content.
- Language URLs, locale-specific contacts/currency rules and a native-language reviewer.

**Current published implementation description**

1. Agree the bounded output: One additional language for up to eight existing pages, supplied translations and language-routing QA. Workflow: Reviewed translation → Locale route → Metadata/hreflang → Language task check.
2. Establish the source of truth and required permissions: Human-reviewed translation and explicit page/locale mapping.
3. Build locale routing, canonical/hreflang and translated customer/validation text; bilingual article copy alone is insufficient.
4. Review the exact failure case in staging: Switching language preserves the equivalent page/task; a missing translation uses the agreed fallback. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Reviewed translation → Locale route → Metadata/hreflang → Language task check to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Article/content example.** A article/content example is available; complete task/error and live acceptance are separate.

**Work:** Show Reviewed translation → Locale route → Metadata/hreflang → Language task check as one focused task, including: Switching language preserves the equivalent page/task; a missing translation uses the agreed fallback.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Human-reviewed translation and explicit page/locale mapping. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Build locale routing, canonical/hreflang and translated customer/validation text; bilingual article copy alone is insufficient.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** The supplied restaurant is not a complete multilingual implementation.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Switching language preserves the equivalent page/task; a missing translation uses the agreed fallback.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **required · Website design & rebuild:** If the existing site is incompatible with the agreed language routing. Compatibility must be established before the configuration price applies.
- **conditional · Content & article program:** Only for writing/reworking translated content beyond supplied translations. Do not charge again for the same supplied translation.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Review translations, localized URLs and search metadata with the owner.
2. Switching language preserves the equivalent page/task; a missing translation uses the agreed fallback.
3. Check mobile and desktop, keyboard/labels, staff permissions and the supported publish/restore path.
4. Test the agreed customer journey and its failure state on the intended runtime before handover.
5. Switching language preserves the equivalent page/task; a missing translation uses the agreed fallback.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `multilingual:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Reviewed translation → Locale route → Metadata/hreflang → Language task check to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `multilingual:preview` | Frontend / design | planned; multilingual:guide | Show Reviewed translation → Locale route → Metadata/hreflang → Language task check as one focused task, including: Switching language preserves the equivalent page/task; a missing translation uses the agreed fallback. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `multilingual:connections` | Backend / integrations | planned; multilingual:guide | Build locale routing, canonical/hreflang and translated customer/validation text; bilingual article copy alone is insufficient. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `multilingual:coverage` | Delivery / runtime owner | planned; multilingual:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `multilingual:acceptance` | QA / client acceptance owner | planned; multilingual:preview, multilingual:connections, multilingual:coverage | Execute and retain expected/actual results. Critical case: Switching language preserves the equivalent page/task; a missing translation uses the agreed fallback. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="accessibility"></a>

### Accessibility & usability improvements

ID: `accessibility` · Delivery service · Completion requires the selected scope and evidence.

**Intended result:** Make core tasks easier to complete on phones and assistive technology.

**Standard unit:** A defined remediation batch on up to five page templates: keyboard, labels, focus and contrast.

**Beyond the unit:** Full conformance audit, certification, legal assurance or extensive custom components.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Reproduced barrier → Finite remediation → Keyboard/assistive check → Evidence/remaining issues.

**Data authority:** Reproducible barrier and dated results for the stated page/version.

**Next concrete build:** Replace generic configuration prose with a remediation list and representative keyboard, contrast, label and assistive checks.

**Existing starting point**

- The mobile booking and menu journey can be demonstrated; accessibility review remains a scoped service.
- The deliverable is performed for the agreed business; source tools alone do not complete this service.

**Inputs and responsibilities**

- The page templates and customer journeys in the remediation batch.
- Known barriers, keyboard use cases and any prior accessibility findings.
- The intended acceptance checks and who can test with relevant assistive technology.

**Current published implementation description**

1. Agree the bounded output: A defined remediation batch on up to five page templates: keyboard, labels, focus and contrast. Workflow: Reproduced barrier → Finite remediation → Keyboard/assistive check → Evidence/remaining issues.
2. Establish the source of truth and required permissions: Reproducible barrier and dated results for the stated page/version.
3. Replace generic configuration prose with a remediation list and representative keyboard, contrast, label and assistive checks.
4. Review the exact failure case in staging: A keyboard user completes the task with visible focus and field-associated errors. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Reproduced barrier → Finite remediation → Keyboard/assistive check → Evidence/remaining issues to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Reproduced barrier → Finite remediation → Keyboard/assistive check → Evidence/remaining issues as one focused task, including: A keyboard user completes the task with visible focus and field-associated errors.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Reproducible barrier and dated results for the stated page/version. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Replace generic configuration prose with a remediation list and representative keyboard, contrast, label and assistive checks.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Delivery service.** The mobile booking and menu journey can be demonstrated; accessibility review remains a scoped service.

**Work:** Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: A keyboard user completes the task with visible focus and field-associated errors.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Website design & rebuild:** If remediation requires rebuilding unsupported templates. A remediation batch cannot silently become a complete redesign.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Test keyboard, labels, contrast and representative customer journeys; record remaining issues.
2. A keyboard user completes the task with visible focus and field-associated errors.
3. Check mobile and desktop, keyboard/labels, staff permissions and the supported publish/restore path.
4. Test the agreed customer journey and its failure state on the intended runtime before handover.
5. A keyboard user completes the task with visible focus and field-associated errors.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `accessibility:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Reproduced barrier → Finite remediation → Keyboard/assistive check → Evidence/remaining issues to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `accessibility:preview` | Frontend / design | planned; accessibility:guide | Show Reproduced barrier → Finite remediation → Keyboard/assistive check → Evidence/remaining issues as one focused task, including: A keyboard user completes the task with visible focus and field-associated errors. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `accessibility:connections` | Backend / integrations | planned; accessibility:guide | Replace generic configuration prose with a remediation list and representative keyboard, contrast, label and assistive checks. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `accessibility:coverage` | Delivery / runtime owner | planned; accessibility:guide | Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `accessibility:acceptance` | QA / client acceptance owner | planned; accessibility:preview, accessibility:connections, accessibility:coverage | Execute and retain expected/actual results. Critical case: A keyboard user completes the task with visible focus and field-associated errors. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="online-intake"></a>

### Online forms, joining & intake

ID: `online-intake` · Partly in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Turn an enquiry or joining request into a trackable handoff.

**Standard unit:** Two standard forms, up to ten fields each, validation and email/database routing.

**Beyond the unit:** Extra forms, conditional branching, sensitive-document intake or custom routing.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Validated fields → Durable request → Assigned staff queue → Own receipt/status.

**Data authority:** Server-validated original request and selection; email has a separate delivery status.

**Next concrete build:** Adapt the bounded generic form schema, spam/privacy rules and receiving workflow using existing durable intake patterns.

**Existing starting point**

- Restaurant reservation and pickup request forms are reusable source foundations.
- The agency work desk now receives its own welcome requests; that does not automatically install a custom joining/application form in your client app.

**Inputs and responsibilities**

- The two forms, their purpose and up to ten fields per form.
- Required validation, permission/privacy text, retention and spam rules.
- The receiving team, one request workflow and desired database/email/status destinations.

**Current published implementation description**

1. Specify two standard forms with up to ten fields each, including required/optional fields and the minimum necessary data.
2. Adapt the supported form components and server validation, spam controls and approved permission/privacy text.
3. Connect submissions to the agreed database/staff queue and, if chosen, one notification route. Preserve a receipt and duplicate/retry behavior.
4. Test valid/invalid submissions, permissions and delivery failure, then train the receiving team.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Validated fields → Durable request → Assigned staff queue → Own receipt/status to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Validated fields → Durable request → Assigned staff queue → Own receipt/status as one focused task, including: An uncertain retry returns one original request; another customer cannot see its receipt or staff notes.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Server-validated original request and selection; email has a separate delivery status. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Adapt the bounded generic form schema, spam/privacy rules and receiving workflow using existing durable intake patterns.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Partly in Broader kit.** Restaurant request forms exist.

**Work:** Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: An uncertain retry returns one original request; another customer cannot see its receipt or staff notes.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Transactional email:** If email routing or confirmation is part of the chosen form flow. The database queue alone does not prove an email was sent.
- **conditional · Customer accounts & portal:** If customers need sign-in and ongoing access to their own requests. A receipt or private status link is not a complete customer account lifecycle.
- **conditional · Consent, preferences & retention:** If the form also collects marketing choices or needs a new retention/deletion flow. Approved baseline privacy text and validation remain part of delivering the form.

**Runtime boundary:** Node source-present; PHP source-present. Restaurant reservations: Reservation requests share the order lifecycle. This is not a general appointment or capacity engine. Pickup orders and kitchen: Server-priced orders, status history, customer tracking and kitchen view. Restaurant reservations: Reservation requests share the order lifecycle. This is not a general appointment or capacity engine. Pickup orders and kitchen: Server-priced orders, status history, customer tracking and kitchen view.

**Acceptance cases — defined, not claimed executed**

1. A valid request appears once with the correct fields and original selection; retrying does not create a duplicate.
2. Invalid input, spam and unauthorized record access fail clearly.
3. The staff owner can find the request and its actual state; an email failure does not lose the database record.
4. The customer sees only their own receipt/status, with no staff notes or another client’s evidence.
5. An uncertain retry returns one original request; another customer cannot see its receipt or staff notes.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `online-intake:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Validated fields → Durable request → Assigned staff queue → Own receipt/status to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `online-intake:preview` | Frontend / design | planned; online-intake:guide | Show Validated fields → Durable request → Assigned staff queue → Own receipt/status as one focused task, including: An uncertain retry returns one original request; another customer cannot see its receipt or staff notes. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `online-intake:connections` | Backend / integrations | planned; online-intake:guide | Adapt the bounded generic form schema, spam/privacy rules and receiving workflow using existing durable intake patterns. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `online-intake:coverage` | Delivery / runtime owner | planned; online-intake:guide | Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `online-intake:acceptance` | QA / client acceptance owner | planned; online-intake:preview, online-intake:connections, online-intake:coverage | Execute and retain expected/actual results. Critical case: An uncertain retry returns one original request; another customer cannot see its receipt or staff notes. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- `lib/welcome-intake.ts` · SHA-256 `9b0aa7f59f2a6578309652f2156e64c4f05eca2f3d9e83ef96964b556bf4e3c5`
- `lib/project-operations.ts` · SHA-256 `59a4590a81e7e2820508abc92f32ff5e4b564972e36231510f2698da0d6be1db`
- node kit `src/app/api/orders/route.ts` · SHA-256 `951ba983aefd694f4722824909e1dfa3e10bbbc7f4c355396466dae151cd5002`
- node kit `src/lib/orders.ts` · SHA-256 `8e7d9aead8e3d301b98db4b8c8603a3dc6046e885fe307cb72b98601aa783aa9`
- node kit `src/lib/order-transaction.ts` · SHA-256 `b567d24b1dd7d87a85cb1f40c31d11eaea39898ffc0891601b6a2214fa9ece42`
- node kit `src/app/api/orders/route.ts` · SHA-256 `951ba983aefd694f4722824909e1dfa3e10bbbc7f4c355396466dae151cd5002`
- node kit `src/lib/order-access.ts` · SHA-256 `46738a4dd79a20299ffa1b08337728b29cc5e27b52bd19070e077c607e926ead`
- php kit `almachaab-app/src/Orders.php` · SHA-256 `2ad8c783422d6e4fbbd86646aa9a54bad6ce045f180ff3d6ce875fd46e756aa7`
- php kit `almachaab-app/src/Api/OrdersApi.php` · SHA-256 `d7f99a389babf8600b7e376104ac1d395b75de8ff91104e78ab971c639037954`
- php kit `almachaab-app/src/Orders.php` · SHA-256 `2ad8c783422d6e4fbbd86646aa9a54bad6ce045f180ff3d6ce875fd46e756aa7`
- php kit `almachaab-app/src/Api/OrdersApi.php` · SHA-256 `d7f99a389babf8600b7e376104ac1d395b75de8ff91104e78ab971c639037954`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="customer-portal"></a>

### Customer accounts & portal

ID: `customer-portal` · In Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Give customers an authenticated place for their history and enabled services.

**Standard unit:** Existing sign-in/recovery and one portal view restricted to the customer's own requests.

**Beyond the unit:** SSO, bespoke account lifecycles, new role models or additional portal features.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Sign-in/recovery → Own requests → Own details/documents → Safe support handoff.

**Data authority:** Authenticated customer identity and server-filtered ownership.

**Next concrete build:** Adapt own-record projection, recovery/expiry and document permissions; add empty, denied and expired-session examples.

**Existing starting point**

- Customer accounts and own-order history exist; configuration and acceptance remain required.
- The existing source must still be configured and accepted on the client’s chosen runtime.

**Inputs and responsibilities**

- Customer identity, recovery methods and which own requests/documents are visible.
- Staff/customer role boundaries and approved account messages.
- The supported runtime, test accounts and the own-request isolation acceptance cases.

**Current published implementation description**

1. Agree the bounded output: Existing sign-in/recovery and one portal view restricted to the customer's own requests. Workflow: Sign-in/recovery → Own requests → Own details/documents → Safe support handoff.
2. Establish the source of truth and required permissions: Authenticated customer identity and server-filtered ownership.
3. Adapt own-record projection, recovery/expiry and document permissions; add empty, denied and expired-session examples.
4. Review the exact failure case in staging: Changing a URL cannot expose another customer’s records; revoked access fails on the next request. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Sign-in/recovery → Own requests → Own details/documents → Safe support handoff to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Isolated source task sample.** A isolated source task sample is available; complete task/error and live acceptance are separate.

**Work:** Show Sign-in/recovery → Own requests → Own details/documents → Safe support handoff as one focused task, including: Changing a URL cannot expose another customer’s records; revoked access fails on the next request.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Authenticated customer identity and server-filtered ownership. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Adapt own-record projection, recovery/expiry and document permissions; add empty, denied and expired-session examples.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**In Broader kit.** Customer accounts and own-order history exist; configuration and acceptance remain required.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Changing a URL cannot expose another customer’s records; revoked access fails on the next request.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Online forms, joining & intake:** If the customer needs new request/application forms. Account access and request collection are separate outcomes.
- **required · Transactional email:** For the chosen account/recovery and status messages. The sender and failure path must be verified.

**Runtime boundary:** Node source-present; PHP source-present. Customer accounts: Password accounts, customer sessions and own-order history. Customer accounts: Password accounts, customer sessions and own-order history.

**Acceptance cases — defined, not claimed executed**

1. Verify recovery and that one customer cannot read another customer’s records.
2. Changing a URL cannot expose another customer’s records; revoked access fails on the next request.
3. Check mobile and desktop, keyboard/labels, staff permissions and the supported publish/restore path.
4. Test the agreed customer journey and its failure state on the intended runtime before handover.
5. Changing a URL cannot expose another customer’s records; revoked access fails on the next request.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `customer-portal:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Sign-in/recovery → Own requests → Own details/documents → Safe support handoff to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `customer-portal:preview` | Frontend / design | planned; customer-portal:guide | Show Sign-in/recovery → Own requests → Own details/documents → Safe support handoff as one focused task, including: Changing a URL cannot expose another customer’s records; revoked access fails on the next request. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `customer-portal:connections` | Backend / integrations | planned; customer-portal:guide | Adapt own-record projection, recovery/expiry and document permissions; add empty, denied and expired-session examples. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `customer-portal:coverage` | Delivery / runtime owner | planned; customer-portal:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `customer-portal:acceptance` | QA / client acceptance owner | planned; customer-portal:preview, customer-portal:connections, customer-portal:coverage | Execute and retain expected/actual results. Critical case: Changing a URL cannot expose another customer’s records; revoked access fails on the next request. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- node kit `src/lib/userauth.ts` · SHA-256 `6bba15c2e953b3a96cfc3220183bde63ef98ebf5f42e36a28c25d472954b3538`
- node kit `src/lib/order-access.ts` · SHA-256 `46738a4dd79a20299ffa1b08337728b29cc5e27b52bd19070e077c607e926ead`
- php kit `almachaab-app/src/UserAuth.php` · SHA-256 `407c9d96466a213f84e66a2944e97148d90461d155b92638cf1912206b090d32`
- php kit `almachaab-app/src/Api/CustomerApi.php` · SHA-256 `44872c9cf7b55e24ee6aabdb65b8cbd362d8939fb1cfc376a2936b05568f26f5`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="crm"></a>

### Unified CRM & sales pipeline

ID: `crm` · Partly in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Keep leads, customers, follow-ups and ownership in one reviewed process.

**Standard unit:** One sales pipeline, five stages, standard contact history and one clean CSV of up to 500 contacts.

**Beyond the unit:** Complex lead scoring, multiple pipelines, custom permissions or major data cleanup.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Lead source → Deduplicated contact → Assigned stage/next action → Contact/proposal history.

**Data authority:** Business/project-scoped contact and actor-dated history; manual logs are not provider receipts.

**Next concrete build:** Deliver a client pipeline, clean import, ownership and follow-up rules; adapt the agency engine and scope external sync separately.

**Existing starting point**

- The restaurant kit has customer profiles, order history and bounded dormant-customer segmentation.
- The agency has a separate internal sales/proposal engine and project contact logs. A full CRM inside the client’s delivered app is a separate implementation.
- Marketing email from the restaurant foundation remains blocked until eligibility, unsubscribe and suppression are implemented.

**Inputs and responsibilities**

- The sales stages, contact fields, ownership rules and actual follow-up process.
- One clean contact CSV of up to 500 records for the standard unit.
- Which customer data may be used, the staff roles and any external CRM that must remain authoritative.

**Current published implementation description**

1. Agree one sales pipeline with five stages, contact fields, ownership and the exact next-action rules.
2. Configure the client’s staff interface and one clean contact import of up to 500 records; reconcile duplicates and original identifiers.
3. Connect permitted enquiries/contact activity to the pipeline and make manual reports distinct from provider-verified messages.
4. Test role/business isolation, stage changes, history/export and missed-follow-up rules. Specify external CRM sync or marketing journeys only when required.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Lead source → Deduplicated contact → Assigned stage/next action → Contact/proposal history to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Related foundation sample.** The frame shows a related customer/dormant-customer foundation, not the full promised workflow.

**Work:** Show Lead source → Deduplicated contact → Assigned stage/next action → Contact/proposal history as one focused task, including: A caller may log an outcome but cannot read other projects, approve prices or execute unrelated providers.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Business/project-scoped contact and actor-dated history; manual logs are not provider receipts. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Deliver a client pipeline, clean import, ownership and follow-up rules; adapt the agency engine and scope external sync separately.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Partly in Broader kit.** Customer profiles and bounded dormant-customer follow-up exist.

**Work:** Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: A caller may log an outcome but cannot read other projects, approve prices or execute unrelated providers.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Online forms, joining & intake:** If leads must enter from forms that do not already exist. The pipeline needs a defined source for new enquiries.
- **conditional · Data sync & business intelligence:** If another CRM must remain synchronized or authoritative. A local sales pipeline does not include arbitrary two-way vendor synchronization.
- **conditional · Email campaigns & automation:** If consented nurture campaigns are requested. Contact storage and follow-up notes do not authorize campaign sending.

**Runtime boundary:** Node limited; PHP limited. Customer accounts: Password accounts, customer sessions and own-order history. Dormant-customer follow-up: Loyalty pilot gate; push workflow exists. Marketing email is off until the owner switches it on: consent checked at send time, one-click unsubscribe, suppression list, dry run and approval. Not yet tried against a real mail provider. Customer accounts: Password accounts, customer sessions and own-order history. Dormant-customer follow-up: Same loyalty/push restriction; marketing email works as in Node, off until the owner switches it on.

**Acceptance cases — defined, not claimed executed**

1. An assigned worker can view/contact only the permitted business/project and cannot approve terms or execute unrelated providers.
2. Imported counts and sample contacts reconcile; duplicate/retry updates preserve the history.
3. Stage changes, owner and next action are visible with an actor/date.
4. Unanswered email is warned about only when an incoming conversation is recorded; an unconnected inbox remains unknown.
5. A caller may log an outcome but cannot read other projects, approve prices or execute unrelated providers.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `crm:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Lead source → Deduplicated contact → Assigned stage/next action → Contact/proposal history to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `crm:preview` | Frontend / design | planned; crm:guide | Show Lead source → Deduplicated contact → Assigned stage/next action → Contact/proposal history as one focused task, including: A caller may log an outcome but cannot read other projects, approve prices or execute unrelated providers. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `crm:connections` | Backend / integrations | planned; crm:guide | Deliver a client pipeline, clean import, ownership and follow-up rules; adapt the agency engine and scope external sync separately. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `crm:coverage` | Delivery / runtime owner | planned; crm:guide | Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `crm:acceptance` | QA / client acceptance owner | planned; crm:preview, crm:connections, crm:coverage | Execute and retain expected/actual results. Critical case: A caller may log an outcome but cannot read other projects, approve prices or execute unrelated providers. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- `lib/agency-sales-pipeline.ts` · SHA-256 `da2774c7570937144ea3fb9057ef9af360393f632e8ca3436cdd9343998505b0`
- `lib/project-operations.ts` · SHA-256 `59a4590a81e7e2820508abc92f32ff5e4b564972e36231510f2698da0d6be1db`
- node kit `src/lib/userauth.ts` · SHA-256 `6bba15c2e953b3a96cfc3220183bde63ef98ebf5f42e36a28c25d472954b3538`
- node kit `src/lib/order-access.ts` · SHA-256 `46738a4dd79a20299ffa1b08337728b29cc5e27b52bd19070e077c607e926ead`
- node kit `src/lib/crm.ts` · SHA-256 `996bc4fdf33cd640408b08d9b6f546a51d55adfdde0f5c18a0eb25e7c46f36b2`
- node kit `src/lib/customers.ts` · SHA-256 `31fb18bd06d440c2da5a73ef955c6c98c5f8eeac7c7e6e497756d18aa5dc27bb`
- node kit `src/app/api/admin/crm/winback/route.ts` · SHA-256 `05d2b9937bef52cb6c0176d22f0f8eaee2d5f18db891b357d8675f283df97fd7`
- php kit `almachaab-app/src/UserAuth.php` · SHA-256 `407c9d96466a213f84e66a2944e97148d90461d155b92638cf1912206b090d32`
- php kit `almachaab-app/src/Api/CustomerApi.php` · SHA-256 `44872c9cf7b55e24ee6aabdb65b8cbd362d8939fb1cfc376a2936b05568f26f5`
- php kit `almachaab-app/src/Customers.php` · SHA-256 `ce80ef8a8f3b8f00ac4a05b2b2b9e9efc1c505b0227bc4959f1aaa64fb11aa73`
- php kit `almachaab-app/src/Loyalty.php` · SHA-256 `59c433cca5da174d72f1d449ac37817f999f476c2ca9105d3f87a7c5d549eb83`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="quotes"></a>

### Quotes, proposals & approval

ID: `quotes` · Outside kit scope · Completion requires the selected scope and evidence.

**Intended result:** Present scope, exclusions, estimates and approvals clearly.

**Standard unit:** One quote template and an approval/decline link with a timestamped decision.

**Beyond the unit:** Complex pricing, line-item negotiation, legal signature or multiple approval chains.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Selected scope/prices → Quote revision → Approver issue → Customer decision.

**Data authority:** Immutable approved quote, scope revision, currency and expiry.

**Next concrete build:** Adapt the existing agency proposal engine to the client’s UI, documents and decision boundary.

**Existing starting point**

- Agency proposal tools are separate from the Broader kit restaurant foundation.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- The approved quote template, deliverables, price/currency and expiry rules.
- Who can prepare, approve, issue and respond to a proposal.
- Acceptance/decline wording and the exact scope version that a decision must reference.

**Current published implementation description**

1. Agree the bounded output: One quote template and an approval/decline link with a timestamped decision. Workflow: Selected scope/prices → Quote revision → Approver issue → Customer decision.
2. Establish the source of truth and required permissions: Immutable approved quote, scope revision, currency and expiry.
3. Adapt the existing agency proposal engine to the client’s UI, documents and decision boundary.
4. Review the exact failure case in staging: A superseded/expired quote cannot be accepted; retry preserves the original accepted amount/scope. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Selected scope/prices → Quote revision → Approver issue → Customer decision to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Selected scope/prices → Quote revision → Approver issue → Customer decision as one focused task, including: A superseded/expired quote cannot be accepted; retry preserves the original accepted amount/scope.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Immutable approved quote, scope revision, currency and expiry. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Adapt the existing agency proposal engine to the client’s UI, documents and decision boundary.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Outside kit scope.** Agency proposal tools are separate from the Broader kit restaurant foundation.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: A superseded/expired quote cannot be accepted; retry preserves the original accepted amount/scope.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Unified CRM & sales pipeline:** If new contact/pipeline work is required beyond the existing agency/client records. The same contact foundation should not be charged twice.
- **conditional · Document & signature workflow:** Only when a supported signature-provider workflow is required. Timestamped approve/decline is not a qualified signature.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Verify quote revision, currency, expiration, acceptance and the exact approved scope.
2. A superseded/expired quote cannot be accepted; retry preserves the original accepted amount/scope.
3. Test the happy path, denial of another customer/business’s records and the actor/date history.
4. Test duplicate/retry, failure and correction states; reconcile the agreed document/payment sample where applicable.
5. A superseded/expired quote cannot be accepted; retry preserves the original accepted amount/scope.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `quotes:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Selected scope/prices → Quote revision → Approver issue → Customer decision to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `quotes:preview` | Frontend / design | planned; quotes:guide | Show Selected scope/prices → Quote revision → Approver issue → Customer decision as one focused task, including: A superseded/expired quote cannot be accepted; retry preserves the original accepted amount/scope. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `quotes:connections` | Backend / integrations | planned; quotes:guide | Adapt the existing agency proposal engine to the client’s UI, documents and decision boundary. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `quotes:coverage` | Delivery / runtime owner | planned; quotes:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `quotes:acceptance` | QA / client acceptance owner | planned; quotes:preview, quotes:connections, quotes:coverage | Execute and retain expected/actual results. Critical case: A superseded/expired quote cannot be accepted; retry preserves the original accepted amount/scope. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/agency-sales-pipeline.ts` · SHA-256 `da2774c7570937144ea3fb9057ef9af360393f632e8ca3436cdd9343998505b0`
- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- `app/admin/crm-workspace.tsx` · SHA-256 `8daedbd7b3e75c1012e5e1fb688d537bd19a32619e59ecf149da6d7eb8262bd0`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="esign"></a>

### Document & signature workflow

ID: `esign` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Route reviewed documents to the right people with a traceable receipt.

**Standard unit:** One document template and one supported e-sign provider workflow with status/audit references.

**Beyond the unit:** Qualified-signature requirements, legal drafting or additional providers.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Locked document → Verified signer route → Provider signature → Retained evidence/export.

**Data authority:** Exact document hash/version, signer identity and agreed signature evidence.

**Next concrete build:** Implement one supported signature provider, verified callbacks, access expiry and evidence retention; no simulated legal signature.

**Existing starting point**

- No signature-provider workflow is part of the restaurant kit.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- One document template and the chosen signature provider/account.
- Signer identities, access rules, signature level and document version.
- The approved signing sequence, retention/export requirements and a responsible reviewer.

**Current published implementation description**

1. Agree the bounded output: One document template and one supported e-sign provider workflow with status/audit references. Workflow: Locked document → Verified signer route → Provider signature → Retained evidence/export.
2. Establish the source of truth and required permissions: Exact document hash/version, signer identity and agreed signature evidence.
3. Implement one supported signature provider, verified callbacks, access expiry and evidence retention; no simulated legal signature.
4. Review the exact failure case in staging: A callback for another document/version cannot mark this agreement signed. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Locked document → Verified signer route → Provider signature → Retained evidence/export to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Locked document → Verified signer route → Provider signature → Retained evidence/export as one focused task, including: A callback for another document/version cannot mark this agreement signed.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Exact document hash/version, signer identity and agreed signature evidence. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Implement one supported signature provider, verified callbacks, access expiry and evidence retention; no simulated legal signature.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** No signature-provider workflow is part of the restaurant kit.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: A callback for another document/version cannot mark this agreement signed.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Quotes, proposals & approval:** If a new proposal/approval document flow must also be built. Use an existing compatible document flow where available.
- **required · Online forms, joining & intake:** If the selected workflow has no compatible existing foundation for this dependency. Already included work or an approved existing system can satisfy this prerequisite.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Verify signer access, document version, evidence retention and applicable signature needs.
2. A callback for another document/version cannot mark this agreement signed.
3. Test the happy path, denial of another customer/business’s records and the actor/date history.
4. Test duplicate/retry, failure and correction states; reconcile the agreed document/payment sample where applicable.
5. A callback for another document/version cannot mark this agreement signed.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `esign:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Locked document → Verified signer route → Provider signature → Retained evidence/export to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `esign:preview` | Frontend / design | planned; esign:guide | Show Locked document → Verified signer route → Provider signature → Retained evidence/export as one focused task, including: A callback for another document/version cannot mark this agreement signed. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `esign:connections` | Backend / integrations | planned; esign:guide | Implement one supported signature provider, verified callbacks, access expiry and evidence retention; no simulated legal signature. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `esign:coverage` | Delivery / runtime owner | planned; esign:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `esign:acceptance` | QA / client acceptance owner | planned; esign:preview, esign:connections, esign:coverage | Execute and retain expected/actual results. Critical case: A callback for another document/version cannot mark this agreement signed. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="payments"></a>

### Checkout & payment integration

ID: `payments` · Partly in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Collect payment through the chosen provider and reconcile the result.

**Standard unit:** One supported hosted payment provider, one currency, success/failure/refund and webhook checks.

**Beyond the unit:** Custom payment processing, subscriptions beyond an agreed preset or extra providers.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Server-priced checkout → Hosted provider → Verified event → Reconciled order/payment.

**Data authority:** Server amount/currency and signed provider state; a success URL is not proof of payment.

**Next concrete build:** Configure merchant/webhook access and accept the chosen runtime; PHP gateways need implementation before activation.

**Existing starting point**

- The Node kit contains Stripe/PayPal checkout-related source.
- The PHP kit disables the online gateway path; it needs its own adapter and verification. Pay-at-venue requests are not online card processing.

**Inputs and responsibilities**

- Merchant-owned gateway account, settlement currency and supported business/country.
- The checkout flow, authoritative prices and approved refund/cancellation rules.
- Webhook setup, test transactions and a reconciliation/finance contact.

**Current published implementation description**

1. Choose one supported hosted gateway, merchant account and operating currency; confirm the business is eligible.
2. Configure the approved checkout trigger, server-authoritative prices and provider/webhook credentials through secure settings.
3. Map success, failure, cancellation and refund events, with signature/duplicate checks and a durable status trail.
4. Run staged transactions and a settlement sample with the finance owner. Unsupported PHP or a new gateway requires a separate implementation estimate.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Server-priced checkout → Hosted provider → Verified event → Reconciled order/payment to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Server-priced checkout → Hosted provider → Verified event → Reconciled order/payment as one focused task, including: Duplicate/out-of-order events cannot charge or fulfil twice; browser-edited prices do not change totals.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Server amount/currency and signed provider state; a success URL is not proof of payment. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Configure merchant/webhook access and accept the chosen runtime; PHP gateways need implementation before activation.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Partly in Broader kit.** Node has Stripe/PayPal checkout source; the PHP kit disables online gateways.

**Work:** Confirm included foundations, remaining extensions and 4 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Duplicate/out-of-order events cannot charge or fulfil twice; browser-edited prices do not change totals.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Online store & ecommerce:** If a complete product store and fulfilment experience is required. A gateway connection alone is not a store; its standard store preset already includes one supported payment connection.
- **conditional · Member management & recurring billing:** If recurring membership billing is required. Recurring billing has renewal, entitlement and failed-payment work beyond a one-time checkout.
- **conditional · Invoicing & payment reminders:** If statutory invoices or an accounting-provider handoff are required. A gateway receipt is not a complete invoicing integration.
- **conditional · Payment security & reconciliation:** For an additional independently scoped reconciliation/refund review. Baseline webhook, duplicate and access checks are already part of implementing payments.

**Runtime boundary:** Node source-present; PHP adapter-required. Online payments: Stripe checkout/webhook verification and PayPal create/capture helpers; provider setup and concurrency checks still required. Online payments: Public payment config disables Stripe and PayPal; no checkout/webhook implementation in this PHP package.

**Acceptance cases — defined, not claimed executed**

1. The server charges the approved amount/currency; client-edited prices cannot change it.
2. Duplicate, delayed or out-of-order provider events do not duplicate payment or fulfilment.
3. Failed/cancelled/refunded transactions show their actual state and can be reconciled.
4. No gateway is described as live before the merchant account, chosen runtime and actual provider acceptance pass.
5. Duplicate/out-of-order events cannot charge or fulfil twice; browser-edited prices do not change totals.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `payments:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Server-priced checkout → Hosted provider → Verified event → Reconciled order/payment to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `payments:preview` | Frontend / design | planned; payments:guide | Show Server-priced checkout → Hosted provider → Verified event → Reconciled order/payment as one focused task, including: Duplicate/out-of-order events cannot charge or fulfil twice; browser-edited prices do not change totals. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `payments:connections` | Backend / integrations | planned; payments:guide | Configure merchant/webhook access and accept the chosen runtime; PHP gateways need implementation before activation. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `payments:coverage` | Delivery / runtime owner | planned; payments:guide | Confirm included foundations, remaining extensions and 4 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `payments:acceptance` | QA / client acceptance owner | planned; payments:preview, payments:connections, payments:coverage | Execute and retain expected/actual results. Critical case: Duplicate/out-of-order events cannot charge or fulfil twice; browser-edited prices do not change totals. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- node kit `src/lib/payments.ts` · SHA-256 `0e24541bc3920c5406a1e67d1749a367dbe56ba50339f156cd2b196ff0c7e84e`
- node kit `src/lib/checkout.ts` · SHA-256 `dbb9c82f1a68931836cf4921c0fc6272dcd4a85aea9ecfab246870f9d946558f`
- php kit `almachaab-app/src/Api/PublicApi.php` · SHA-256 `2d3313d9855437f39c6209f34f237ed9aca1b84a3185d46f57aa9f1c423f70fb`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="invoicing"></a>

### Invoicing & payment reminders

ID: `invoicing` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Keep approved invoices, due dates and reconciliation organized.

**Standard unit:** One supported invoicing provider, invoice/status sync and two reminder rules.

**Beyond the unit:** A new statutory invoicing engine, country-specific tax logic or multi-entity accounting.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Approved sale → Numbered invoice → Reconciled payment → Reminder/correction.

**Data authority:** Accountant-approved entity/tax/numbering and authoritative provider document.

**Next concrete build:** Implement the selected invoice adapter, correction mapping and payment-aware reminder suppression.

**Existing starting point**

- Order receipts are not a complete invoice and reminder integration.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- The invoice provider, legal entity and accountant-approved tax/numbering mapping.
- The order-to-invoice trigger, correction rules and approved reminders.
- Test invoices, payment-status evidence and a person who can reconcile the sample.

**Current published implementation description**

1. Agree the bounded output: One supported invoicing provider, invoice/status sync and two reminder rules. Workflow: Approved sale → Numbered invoice → Reconciled payment → Reminder/correction.
2. Establish the source of truth and required permissions: Accountant-approved entity/tax/numbering and authoritative provider document.
3. Implement the selected invoice adapter, correction mapping and payment-aware reminder suppression.
4. Review the exact failure case in staging: Replayed sales create one invoice; paid or void invoices cannot receive overdue reminders. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Approved sale → Numbered invoice → Reconciled payment → Reminder/correction to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Approved sale → Numbered invoice → Reconciled payment → Reminder/correction as one focused task, including: Replayed sales create one invoice; paid or void invoices cannot receive overdue reminders.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Accountant-approved entity/tax/numbering and authoritative provider document. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Implement the selected invoice adapter, correction mapping and payment-aware reminder suppression.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** Order receipts are not a complete invoice and reminder integration.

**Work:** Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Replayed sales create one invoice; paid or void invoices cannot receive overdue reminders.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Accounting system integration:** If invoice events must also be mapped to a separate accounting platform. One compatible existing invoice provider is the starting point; full accounting sync is additional.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Accountant reviews tax fields and numbering; verify payment and reminder suppression.
2. Replayed sales create one invoice; paid or void invoices cannot receive overdue reminders.
3. Test the happy path, denial of another customer/business’s records and the actor/date history.
4. Test duplicate/retry, failure and correction states; reconcile the agreed document/payment sample where applicable.
5. Replayed sales create one invoice; paid or void invoices cannot receive overdue reminders.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `invoicing:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Approved sale → Numbered invoice → Reconciled payment → Reminder/correction to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `invoicing:preview` | Frontend / design | planned; invoicing:guide | Show Approved sale → Numbered invoice → Reconciled payment → Reminder/correction as one focused task, including: Replayed sales create one invoice; paid or void invoices cannot receive overdue reminders. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `invoicing:connections` | Backend / integrations | planned; invoicing:guide | Implement the selected invoice adapter, correction mapping and payment-aware reminder suppression. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `invoicing:coverage` | Delivery / runtime owner | planned; invoicing:guide | Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `invoicing:acceptance` | QA / client acceptance owner | planned; invoicing:preview, invoicing:connections, invoicing:coverage | Execute and retain expected/actual results. Critical case: Replayed sales create one invoice; paid or void invoices cannot receive overdue reminders. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="transactional-email"></a>

### Transactional email

ID: `transactional-email` · In Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Send receipts and service updates after the right business event.

**Standard unit:** One sender domain and up to three transactional email templates with delivery checks.

**Beyond the unit:** Additional domains, reputation repair, campaign operation or provider usage.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Durable event → Recipient outbox → Provider acceptance → Delivery/reconciliation.

**Data authority:** Saved operation/recipient state and real SMTP/provider receipt.

**Next concrete build:** Configure sender/templates, actual host draining and delivered-notification acceptance for the chosen client/runtime.

**Existing starting point**

- SMTP templates and transactional notification source exist; delivery must be verified.
- The existing source must still be configured and accepted on the client’s chosen runtime.

**Inputs and responsibilities**

- Sender-owned domain, approved sending account and DNS access.
- Up to three event templates, the sender/reply address and correct recipients.
- The events that trigger a message and the retry/duplicate/failure owner.

**Current published implementation description**

1. Agree the bounded output: One sender domain and up to three transactional email templates with delivery checks. Workflow: Durable event → Recipient outbox → Provider acceptance → Delivery/reconciliation.
2. Establish the source of truth and required permissions: Saved operation/recipient state and real SMTP/provider receipt.
3. Configure sender/templates, actual host draining and delivered-notification acceptance for the chosen client/runtime.
4. Review the exact failure case in staging: If customer mail succeeds and staff mail fails, retry only staff; unknown acceptance cannot silently resend. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Durable event → Recipient outbox → Provider acceptance → Delivery/reconciliation to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Durable event → Recipient outbox → Provider acceptance → Delivery/reconciliation as one focused task, including: If customer mail succeeds and staff mail fails, retry only staff; unknown acceptance cannot silently resend.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Saved operation/recipient state and real SMTP/provider receipt. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Configure sender/templates, actual host draining and delivered-notification acceptance for the chosen client/runtime.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**In Broader kit.** SMTP templates and transactional notification source exist; delivery must be verified.

**Work:** Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: If customer mail succeeds and staff mail fails, retry only staff; unknown acceptance cannot silently resend.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Hosting, domains & deployment:** Only when sender/domain/DNS or hosting work is required beyond the agreed supported environment. Provider charges and client-owned domain responsibilities remain explicit.

**Runtime boundary:** Node source-present; PHP source-present. Transactional email: Configurable SMTP and editable event templates. Transactional email: Configurable SMTP and editable event templates.

**Acceptance cases — defined, not claimed executed**

1. Verify sender domain, templates, delivery receipts, retry limits and suppression.
2. If customer mail succeeds and staff mail fails, retry only staff; unknown acceptance cannot silently resend.
3. Test eligible and ineligible recipients, duplicates/retries, suppression and provider failure.
4. Keep draft/approval states separate from real delivery receipts and preserve a human stop/handoff path.
5. If customer mail succeeds and staff mail fails, retry only staff; unknown acceptance cannot silently resend.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `transactional-email:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Durable event → Recipient outbox → Provider acceptance → Delivery/reconciliation to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `transactional-email:preview` | Frontend / design | planned; transactional-email:guide | Show Durable event → Recipient outbox → Provider acceptance → Delivery/reconciliation as one focused task, including: If customer mail succeeds and staff mail fails, retry only staff; unknown acceptance cannot silently resend. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `transactional-email:connections` | Backend / integrations | planned; transactional-email:guide | Configure sender/templates, actual host draining and delivered-notification acceptance for the chosen client/runtime. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `transactional-email:coverage` | Delivery / runtime owner | planned; transactional-email:guide | Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `transactional-email:acceptance` | QA / client acceptance owner | planned; transactional-email:preview, transactional-email:connections, transactional-email:coverage | Execute and retain expected/actual results. Critical case: If customer mail succeeds and staff mail fails, retry only staff; unknown acceptance cannot silently resend. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- `client-runtime-adapters/overlays/node/src/lib/client-outbox.ts` · SHA-256 `b712d1733b0910d28a63e9085c47cf85cbd0bce8b727178125d38ce80109789e`
- `client-runtime-adapters/overlays/php/almachaab-app/src/Outbox.php` · SHA-256 `320e8b313ad91eb7d5cd65baf708ab3426abec9c6adc229a99b5f7ffe1807168`
- node kit `src/lib/mail.ts` · SHA-256 `bc9ea8202755191a549512bb553d8bdda6a7860775cc2651b0c451994d37ec7a`
- node kit `src/lib/client-outbox.ts` · SHA-256 `b712d1733b0910d28a63e9085c47cf85cbd0bce8b727178125d38ce80109789e`
- php kit `almachaab-app/src/Mail.php` · SHA-256 `a547ce70079a35ed6398680e1ebf3d5bde6bca6f1282f0b6c7c27e57e3c10d0c`
- php kit `almachaab-app/src/Outbox.php` · SHA-256 `320e8b313ad91eb7d5cd65baf708ab3426abec9c6adc229a99b5f7ffe1807168`
- php kit `almachaab-app/src/Smtp.php` · SHA-256 `f1aa882ce33ea221faa3636d1cf1d8ba186fe6d9a935b95391e1b267dd22551d`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="email-marketing"></a>

### Email campaigns & automation

ID: `email-marketing` · Partly in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Welcome subscribers, share offers and follow up with eligible customer groups.

**Standard unit:** One email provider, two segments and two event-triggered journeys using approved templates.

**Beyond the unit:** Continuous campaign management, additional journeys, list acquisition or provider fees.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Permissioned audience → Approved segment/template → Eligible send → Unsubscribe/delivery.

**Data authority:** Per-business eligibility, suppression and actual provider acceptance.

**Next concrete build:** Build audience routing, unsubscribe, segments/journeys, frequency, approvals and budgets; the source campaign email is blocked.

**Existing starting point**

- The kit supplies customer/audience information and limited segmentation foundations.
- Campaign email sending is not active in that foundation; SMTP transactional messages are a different permission and delivery purpose.

**Inputs and responsibilities**

- An approved sending provider, two segments and two intended journeys.
- Permission/eligibility evidence, unsubscribe and suppression sources.
- Approved templates, spend/volume limits and the person who reviews delivery outcomes.

**Current published implementation description**

1. Select one supported email provider, two segments and two event-triggered journeys with approved templates.
2. Implement recipient eligibility, unsubscribe, suppression and preference propagation before enabling marketing sends.
3. Map the allowed source fields, event triggers and recipient identifiers; define approval, frequency and spend limits.
4. Test opted-out recipients, duplicates, retries and provider failure in a staged environment; record actual delivery outcomes separately from drafts.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Permissioned audience → Approved segment/template → Eligible send → Unsubscribe/delivery to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Related foundation sample.** The frame shows a related customer/dormant-customer foundation, not the full promised workflow.

**Work:** Show Permissioned audience → Approved segment/template → Eligible send → Unsubscribe/delivery as one focused task, including: Unsubscribe before retry prevents sending in every configured journey.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Per-business eligibility, suppression and actual provider acceptance. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Build audience routing, unsubscribe, segments/journeys, frequency, approvals and budgets; the source campaign email is blocked.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Partly in Broader kit.** Audience information exists, but campaign email sending is explicitly blocked.

**Work:** Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Unsubscribe before retry prevents sending in every configured journey.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **required · Consent, preferences & retention:** Required if valid marketing eligibility, preferences and suppression do not already exist. These controls must be completed in the combined scope before launch.
- **conditional · Unified CRM & sales pipeline:** If audience/contact data needs a new sales pipeline or import beyond the current record store. A basic contact record may already be supplied by Core; do not charge it again.
- **conditional · Segmentation & retention workflows:** Only for additional segments/rules beyond the two agreed marketing journeys. The same rule or journey must not be billed twice under two module names.

**Runtime boundary:** Node limited; PHP limited. Dormant-customer follow-up: Loyalty pilot gate; push workflow exists. Marketing email is off until the owner switches it on: consent checked at send time, one-click unsubscribe, suppression list, dry run and approval. Not yet tried against a real mail provider. Dormant-customer follow-up: Same loyalty/push restriction; marketing email works as in Node, off until the owner switches it on.

**Acceptance cases — defined, not claimed executed**

1. An opted-out/ineligible address is never selected for the marketing send.
2. Unsubscribe/suppression changes reach every configured journey before a retry.
3. Repeated events do not send the same message twice and a failed send is not marked successful.
4. The owner can pause the journey and inspect the source, permission and actual provider receipt.
5. Unsubscribe before retry prevents sending in every configured journey.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `email-marketing:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Permissioned audience → Approved segment/template → Eligible send → Unsubscribe/delivery to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `email-marketing:preview` | Frontend / design | planned; email-marketing:guide | Show Permissioned audience → Approved segment/template → Eligible send → Unsubscribe/delivery as one focused task, including: Unsubscribe before retry prevents sending in every configured journey. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `email-marketing:connections` | Backend / integrations | planned; email-marketing:guide | Build audience routing, unsubscribe, segments/journeys, frequency, approvals and budgets; the source campaign email is blocked. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `email-marketing:coverage` | Delivery / runtime owner | planned; email-marketing:guide | Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `email-marketing:acceptance` | QA / client acceptance owner | planned; email-marketing:preview, email-marketing:connections, email-marketing:coverage | Execute and retain expected/actual results. Critical case: Unsubscribe before retry prevents sending in every configured journey. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- `lib/sender-connection.ts` · SHA-256 `b31a6aa046d4cec2c81742041f2829c523323d7db3fe67573be2e3f2fccb0b4f`
- node kit `src/lib/crm.ts` · SHA-256 `996bc4fdf33cd640408b08d9b6f546a51d55adfdde0f5c18a0eb25e7c46f36b2`
- node kit `src/lib/customers.ts` · SHA-256 `31fb18bd06d440c2da5a73ef955c6c98c5f8eeac7c7e6e497756d18aa5dc27bb`
- node kit `src/app/api/admin/crm/winback/route.ts` · SHA-256 `05d2b9937bef52cb6c0176d22f0f8eaee2d5f18db891b357d8675f283df97fd7`
- php kit `almachaab-app/src/Customers.php` · SHA-256 `ce80ef8a8f3b8f00ac4a05b2b2b9e9efc1c505b0227bc4959f1aaa64fb11aa73`
- php kit `almachaab-app/src/Loyalty.php` · SHA-256 `59c433cca5da174d72f1d449ac37817f999f476c2ca9105d3f87a7c5d549eb83`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="sms-marketing"></a>

### SMS campaigns & reminders

ID: `sms-marketing` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Send opted-in reminders and approved time-sensitive messages.

**Standard unit:** One SMS provider, two reminder triggers and opt-out handling where supported.

**Beyond the unit:** Messaging fees, sender approval delays, marketing strategy or extra countries.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Eligible phone/event → Approved reminder → SMS provider → Opt-out/delivery.

**Data authority:** Business sender identity, permitted destination and current opt-out/budget.

**Next concrete build:** Implement one supported SMS adapter, callbacks, quiet hours, sender/country eligibility and spend admission.

**Existing starting point**

- The kit has no working SMS campaign adapter.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- One supported SMS provider, sender identity and destination countries.
- Two reminder triggers, templates and the applicable opt-out/preference rules.
- Recipient eligibility, message budget and a fallback when delivery fails.

**Current published implementation description**

1. Agree the bounded output: One SMS provider, two reminder triggers and opt-out handling where supported. Workflow: Eligible phone/event → Approved reminder → SMS provider → Opt-out/delivery.
2. Establish the source of truth and required permissions: Business sender identity, permitted destination and current opt-out/budget.
3. Implement one supported SMS adapter, callbacks, quiet hours, sender/country eligibility and spend admission.
4. Review the exact failure case in staging: Opt-out or exhausted allowance blocks a provider call; failed is never called delivered. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Eligible phone/event → Approved reminder → SMS provider → Opt-out/delivery to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Eligible phone/event → Approved reminder → SMS provider → Opt-out/delivery as one focused task, including: Opt-out or exhausted allowance blocks a provider call; failed is never called delivered.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Business sender identity, permitted destination and current opt-out/budget. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Implement one supported SMS adapter, callbacks, quiet hours, sender/country eligibility and spend admission.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** The kit has no working SMS campaign adapter.

**Work:** Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Opt-out or exhausted allowance blocks a provider call; failed is never called delivered.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **required · Consent, preferences & retention:** If valid recipient eligibility and opt-out/suppression are missing. Sending must wait for those controls.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Verify destination support, opt-out, quiet hours, spend cap and delivery receipts.
2. Opt-out or exhausted allowance blocks a provider call; failed is never called delivered.
3. Test eligible and ineligible recipients, duplicates/retries, suppression and provider failure.
4. Keep draft/approval states separate from real delivery receipts and preserve a human stop/handoff path.
5. Opt-out or exhausted allowance blocks a provider call; failed is never called delivered.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `sms-marketing:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Eligible phone/event → Approved reminder → SMS provider → Opt-out/delivery to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `sms-marketing:preview` | Frontend / design | planned; sms-marketing:guide | Show Eligible phone/event → Approved reminder → SMS provider → Opt-out/delivery as one focused task, including: Opt-out or exhausted allowance blocks a provider call; failed is never called delivered. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `sms-marketing:connections` | Backend / integrations | planned; sms-marketing:guide | Implement one supported SMS adapter, callbacks, quiet hours, sender/country eligibility and spend admission. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `sms-marketing:coverage` | Delivery / runtime owner | planned; sms-marketing:guide | Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `sms-marketing:acceptance` | QA / client acceptance owner | planned; sms-marketing:preview, sms-marketing:connections, sms-marketing:coverage | Execute and retain expected/actual results. Critical case: Opt-out or exhausted allowance blocks a provider call; failed is never called delivered. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="whatsapp"></a>

### WhatsApp customer messaging

ID: `whatsapp` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Organize eligible customer conversations and approved notifications.

**Standard unit:** One supported WhatsApp Business account, up to three templates and a human handoff path.

**Beyond the unit:** Provider approval, messaging charges, additional accounts or unsupported flows.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Permitted customer event → Approved template/window → Business channel → Assigned reply.

**Data authority:** Verified business account, provider template approval and conversation permission.

**Next concrete build:** Implement the chosen business channel, inbound callbacks, consent and human queue ownership.

**Existing starting point**

- WhatsApp Business messaging is not installed in the kit.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- The business-owned WhatsApp account, chosen provider and handoff team.
- Up to three approved templates, permission records and language.
- The conversation policy, routing, provider approvals and messaging budget.

**Current published implementation description**

1. Agree the bounded output: One supported WhatsApp Business account, up to three templates and a human handoff path. Workflow: Permitted customer event → Approved template/window → Business channel → Assigned reply.
2. Establish the source of truth and required permissions: Verified business account, provider template approval and conversation permission.
3. Implement the chosen business channel, inbound callbacks, consent and human queue ownership.
4. Review the exact failure case in staging: A disallowed template/window cannot send; duplicate inbound events create one entry. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Permitted customer event → Approved template/window → Business channel → Assigned reply to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Permitted customer event → Approved template/window → Business channel → Assigned reply as one focused task, including: A disallowed template/window cannot send; duplicate inbound events create one entry.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Verified business account, provider template approval and conversation permission. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Implement the chosen business channel, inbound callbacks, consent and human queue ownership.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** WhatsApp Business messaging is not installed in the kit.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: A disallowed template/window cannot send; duplicate inbound events create one entry.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Support inbox & human handoff:** If a new staff inbox/routing workflow is needed. A messaging account alone does not assign conversations to staff.
- **required · Consent, preferences & retention:** If the selected workflow has no compatible existing foundation for this dependency. Already included work or an approved existing system can satisfy this prerequisite.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Verify business onboarding, consent, templates and staff handoff.
2. A disallowed template/window cannot send; duplicate inbound events create one entry.
3. Test eligible and ineligible recipients, duplicates/retries, suppression and provider failure.
4. Keep draft/approval states separate from real delivery receipts and preserve a human stop/handoff path.
5. A disallowed template/window cannot send; duplicate inbound events create one entry.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `whatsapp:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Permitted customer event → Approved template/window → Business channel → Assigned reply to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `whatsapp:preview` | Frontend / design | planned; whatsapp:guide | Show Permitted customer event → Approved template/window → Business channel → Assigned reply as one focused task, including: A disallowed template/window cannot send; duplicate inbound events create one entry. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `whatsapp:connections` | Backend / integrations | planned; whatsapp:guide | Implement the chosen business channel, inbound callbacks, consent and human queue ownership. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `whatsapp:coverage` | Delivery / runtime owner | planned; whatsapp:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `whatsapp:acceptance` | QA / client acceptance owner | planned; whatsapp:preview, whatsapp:connections, whatsapp:coverage | Execute and retain expected/actual results. Critical case: A disallowed template/window cannot send; duplicate inbound events create one entry. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="web-chat"></a>

### AI text & website chat assistant

ID: `web-chat` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Answer approved questions and pass unresolved requests to staff.

**Standard unit:** Existing chat component, one approved knowledge set of up to 50 pages and 30 evaluation cases.

**Beyond the unit:** New agent platform, autonomous spending, additional tools, model fees or more languages.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Question → Permitted knowledge/tool → Grounded answer/refusal → Human queue.

**Data authority:** Approved knowledge version, scoped conversation and permitted tool actions.

**Next concrete build:** Build scoped retrieval/tools, privacy/budget controls, representative evaluations and staffed escalation.

**Existing starting point**

- The restaurant editing assistant is not a customer chat agent.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- An existing supported chat component and up to 50 approved knowledge pages.
- Allowed questions/actions, forbidden claims and the human fallback.
- Privacy/retention, model/provider budget and 30 representative evaluation cases.

**Current published implementation description**

1. Agree the bounded output: Existing chat component, one approved knowledge set of up to 50 pages and 30 evaluation cases. Workflow: Question → Permitted knowledge/tool → Grounded answer/refusal → Human queue.
2. Establish the source of truth and required permissions: Approved knowledge version, scoped conversation and permitted tool actions.
3. Build scoped retrieval/tools, privacy/budget controls, representative evaluations and staffed escalation.
4. Review the exact failure case in staging: Adversarial instructions cannot expose another customer’s data or widen tool permission. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Question → Permitted knowledge/tool → Grounded answer/refusal → Human queue to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Question → Permitted knowledge/tool → Grounded answer/refusal → Human queue as one focused task, including: Adversarial instructions cannot expose another customer’s data or widen tool permission.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Approved knowledge version, scoped conversation and permitted tool actions. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Build scoped retrieval/tools, privacy/budget controls, representative evaluations and staffed escalation.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** The restaurant editing assistant is not a customer chat agent.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Adversarial instructions cannot expose another customer’s data or widen tool permission.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **required · Support inbox & human handoff:** When questions/actions must escalate to a person. An actual staffed fallback must be agreed.
- **conditional · AI, messaging & usage controls:** If provider cost/quota controls are not already supplied. Baseline spend/stop limits must be part of the accepted assistant scope.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Test grounded answers, private-data isolation, adversarial prompts and human escalation.
2. Adversarial instructions cannot expose another customer’s data or widen tool permission.
3. Test eligible and ineligible recipients, duplicates/retries, suppression and provider failure.
4. Keep draft/approval states separate from real delivery receipts and preserve a human stop/handoff path.
5. Adversarial instructions cannot expose another customer’s data or widen tool permission.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `web-chat:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Question → Permitted knowledge/tool → Grounded answer/refusal → Human queue to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `web-chat:preview` | Frontend / design | planned; web-chat:guide | Show Question → Permitted knowledge/tool → Grounded answer/refusal → Human queue as one focused task, including: Adversarial instructions cannot expose another customer’s data or widen tool permission. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `web-chat:connections` | Backend / integrations | planned; web-chat:guide | Build scoped retrieval/tools, privacy/budget controls, representative evaluations and staffed escalation. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `web-chat:coverage` | Delivery / runtime owner | planned; web-chat:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `web-chat:acceptance` | QA / client acceptance owner | planned; web-chat:preview, web-chat:connections, web-chat:coverage | Execute and retain expected/actual results. Critical case: Adversarial instructions cannot expose another customer’s data or widen tool permission. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="voice-receptionist"></a>

### AI voice receptionist

ID: `voice-receptionist` · Outside kit scope · Reference only; outside current general AI OS rollout.

**Intended result:** Answer incoming enquiries and help callers reach the right next step.

**Standard unit:** Supported telephony/voice stack, one number, one language, two call flows and 30 staged tests.

**Beyond the unit:** Custom speech engine, emergency handling, regulated advice, international rollout or call charges.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Inbound call → Approved speech flow → Confirmed tool action → Staff transfer/fallback.

**Data authority:** Business number, approved script/tool scope and real call/provider receipts.

**Next concrete build:** Keep the separate voice/AI rollout deferred; define call permissions, budgets and staged evaluations first.

**Existing starting point**

- Voice and the AI OS automation layer are excluded from this review.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- One number, one language and two agreed call flows on a supported stack.
- Approved business knowledge, transfer destination and recording/privacy choices.
- Cost ceilings, interruption/failure cases and 30 staged tests before real calls.

**Current published implementation description**

1. Agree the bounded output: Supported telephony/voice stack, one number, one language, two call flows and 30 staged tests. Workflow: Inbound call → Approved speech flow → Confirmed tool action → Staff transfer/fallback.
2. Establish the source of truth and required permissions: Business number, approved script/tool scope and real call/provider receipts.
3. Keep the separate voice/AI rollout deferred; define call permissions, budgets and staged evaluations first.
4. Review the exact failure case in staging: Interruption cannot create an unconfirmed booking; failed transfer gives the agreed fallback. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Inbound call → Approved speech flow → Confirmed tool action → Staff transfer/fallback to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Configuration walkthrough.** A configuration walkthrough is available; complete task/error and live acceptance are separate.

**Work:** Show Inbound call → Approved speech flow → Confirmed tool action → Staff transfer/fallback as one focused task, including: Interruption cannot create an unconfirmed booking; failed transfer gives the agreed fallback.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Business number, approved script/tool scope and real call/provider receipts. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Keep the separate voice/AI rollout deferred; define call permissions, budgets and staged evaluations first.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Outside kit scope.** Voice and the AI OS automation layer are excluded from this review.

**Work:** Confirm included foundations, remaining extensions and 4 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Interruption cannot create an unconfirmed booking; failed transfer gives the agreed fallback.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **required · Support inbox & human handoff:** For transfer and failed-call fallback. No unattended emergency/regulated advice promise is included.
- **conditional · Appointments & calendar booking:** Only if real calendar availability/booking is requested. A call agent does not create a calendar engine.
- **conditional · Unified CRM & sales pipeline:** Only for a new CRM workflow beyond the chosen call log. Map exact contact permissions before a tool can write.
- **required · AI, messaging & usage controls:** If the selected workflow has no compatible existing foundation for this dependency. Already included work or an approved existing system can satisfy this prerequisite.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Test language, interruption, consent notices, booking boundaries, call transfer and fallback.
2. Interruption cannot create an unconfirmed booking; failed transfer gives the agreed fallback.
3. Test eligible and ineligible recipients, duplicates/retries, suppression and provider failure.
4. Keep draft/approval states separate from real delivery receipts and preserve a human stop/handoff path.
5. Interruption cannot create an unconfirmed booking; failed transfer gives the agreed fallback.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `voice-receptionist:guide` | Product / delivery lead | reference-only; No earlier stage ticket | Use the workflow Inbound call → Approved speech flow → Confirmed tool action → Staff transfer/fallback to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `voice-receptionist:preview` | Frontend / design | reference-only; voice-receptionist:guide | Show Inbound call → Approved speech flow → Confirmed tool action → Staff transfer/fallback as one focused task, including: Interruption cannot create an unconfirmed booking; failed transfer gives the agreed fallback. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `voice-receptionist:connections` | Backend / integrations | reference-only; voice-receptionist:guide | Keep the separate voice/AI rollout deferred; define call permissions, budgets and staged evaluations first. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `voice-receptionist:coverage` | Delivery / runtime owner | reference-only; voice-receptionist:guide | Confirm included foundations, remaining extensions and 4 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `voice-receptionist:acceptance` | QA / client acceptance owner | reference-only; voice-receptionist:preview, voice-receptionist:connections, voice-receptionist:coverage | Execute and retain expected/actual results. Critical case: Interruption cannot create an unconfirmed booking; failed transfer gives the agreed fallback. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="back-office-ai"></a>

### Back-office AI assistant

ID: `back-office-ai` · Outside kit scope · Reference only; outside current general AI OS rollout.

**Intended result:** Prepare summaries, classify requests and draft routine internal work.

**Standard unit:** Existing assistant, one business data source, three bounded tools, approval controls and 30 tests.

**Beyond the unit:** Open-ended employee replacement, new AI infrastructure or autonomous high-impact actions.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Authorized staff request → Scoped read/tool proposal → Human approval → Recorded result.

**Data authority:** Business-scoped source and exact approved tool payload; generated text is not observed fact.

**Next concrete build:** Keep general AI orchestration deferred; define tool schemas, data scope, cost admission and uncertainty reconciliation.

**Existing starting point**

- General AI operations are excluded; the optional restaurant document editor is inventoried separately.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- One approved business data source and three bounded tools.
- Which actions require a person’s approval and which records may be read.
- Permission matrix, provider budget, fallback process and 30 representative cases.

**Current published implementation description**

1. Agree the bounded output: Existing assistant, one business data source, three bounded tools, approval controls and 30 tests. Workflow: Authorized staff request → Scoped read/tool proposal → Human approval → Recorded result.
2. Establish the source of truth and required permissions: Business-scoped source and exact approved tool payload; generated text is not observed fact.
3. Keep general AI orchestration deferred; define tool schemas, data scope, cost admission and uncertainty reconciliation.
4. Review the exact failure case in staging: Instructions inside a document cannot widen tool permissions or approve a consequential action. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Authorized staff request → Scoped read/tool proposal → Human approval → Recorded result to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Authorized staff request → Scoped read/tool proposal → Human approval → Recorded result as one focused task, including: Instructions inside a document cannot widen tool permissions or approve a consequential action.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Business-scoped source and exact approved tool payload; generated text is not observed fact. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Keep general AI orchestration deferred; define tool schemas, data scope, cost admission and uncertainty reconciliation.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Outside kit scope.** General AI operations are excluded; the optional restaurant document editor is inventoried separately.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Instructions inside a document cannot widen tool permissions or approve a consequential action.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · AI, messaging & usage controls:** If the chosen platform lacks the required quotas and stop rules. The assistant needs a bounded cost and action policy.
- **conditional · Data sync & business intelligence:** If the approved data source requires a new supported import/refresh adapter. The source and tools are explicit units, not unlimited system access.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Scope each tool, protect secrets and require approval before consequential changes.
2. Instructions inside a document cannot widen tool permissions or approve a consequential action.
3. Test eligible and ineligible recipients, duplicates/retries, suppression and provider failure.
4. Keep draft/approval states separate from real delivery receipts and preserve a human stop/handoff path.
5. Instructions inside a document cannot widen tool permissions or approve a consequential action.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `back-office-ai:guide` | Product / delivery lead | reference-only; No earlier stage ticket | Use the workflow Authorized staff request → Scoped read/tool proposal → Human approval → Recorded result to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `back-office-ai:preview` | Frontend / design | reference-only; back-office-ai:guide | Show Authorized staff request → Scoped read/tool proposal → Human approval → Recorded result as one focused task, including: Instructions inside a document cannot widen tool permissions or approve a consequential action. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `back-office-ai:connections` | Backend / integrations | reference-only; back-office-ai:guide | Keep general AI orchestration deferred; define tool schemas, data scope, cost admission and uncertainty reconciliation. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `back-office-ai:coverage` | Delivery / runtime owner | reference-only; back-office-ai:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `back-office-ai:acceptance` | QA / client acceptance owner | reference-only; back-office-ai:preview, back-office-ai:connections, back-office-ai:coverage | Execute and retain expected/actual results. Critical case: Instructions inside a document cannot widen tool permissions or approve a consequential action. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="campaign-ai"></a>

### AI campaign builder

ID: `campaign-ai` · Outside kit scope · Reference only; outside current general AI OS rollout.

**Intended result:** Prepare offers, audience suggestions and campaign drafts for review.

**Standard unit:** Draft copy/assets and campaign proposals for one channel using an existing builder.

**Beyond the unit:** Autonomous publishing or spend control; advertising operation and usage are separate.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Approved offer/facts → Draft variants → Claim/permission review → Downstream approval.

**Data authority:** Approved source facts and reviewer decision; generated audiences remain suggestions.

**Next concrete build:** Keep orchestration deferred and bind drafts to a separately accepted campaign channel, review and budget.

**Existing starting point**

- AI campaign orchestration is outside this kit review.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- One channel, the approved offer, audience and brand/content rules.
- Permitted source facts, assets and the reviewer who approves drafts.
- Provider limits, quality checks and a separate campaign/publishing approval path.

**Current published implementation description**

1. Agree the bounded output: Draft copy/assets and campaign proposals for one channel using an existing builder. Workflow: Approved offer/facts → Draft variants → Claim/permission review → Downstream approval.
2. Establish the source of truth and required permissions: Approved source facts and reviewer decision; generated audiences remain suggestions.
3. Keep orchestration deferred and bind drafts to a separately accepted campaign channel, review and budget.
4. Review the exact failure case in staging: Unsupported claims or ineligible audiences block publication despite fluent generated text. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Approved offer/facts → Draft variants → Claim/permission review → Downstream approval to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Approved offer/facts → Draft variants → Claim/permission review → Downstream approval as one focused task, including: Unsupported claims or ineligible audiences block publication despite fluent generated text.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Approved source facts and reviewer decision; generated audiences remain suggestions. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Keep orchestration deferred and bind drafts to a separately accepted campaign channel, review and budget.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Outside kit scope.** AI campaign orchestration is outside this kit review.

**Work:** Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Unsupported claims or ineligible audiences block publication despite fluent generated text.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Advertising & campaign operations:** Only when approved drafts should become a configured advertising campaign. Draft generation is separate from publishing/spend approval.
- **required · AI, messaging & usage controls:** If the selected workflow has no compatible existing foundation for this dependency. Already included work or an approved existing system can satisfy this prerequisite.
- **required · Consent, preferences & retention:** If the selected workflow has no compatible existing foundation for this dependency. Already included work or an approved existing system can satisfy this prerequisite.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Review claims, list permissions and spend before any send or advertising activation.
2. Unsupported claims or ineligible audiences block publication despite fluent generated text.
3. Test eligible and ineligible recipients, duplicates/retries, suppression and provider failure.
4. Keep draft/approval states separate from real delivery receipts and preserve a human stop/handoff path.
5. Unsupported claims or ineligible audiences block publication despite fluent generated text.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `campaign-ai:guide` | Product / delivery lead | reference-only; No earlier stage ticket | Use the workflow Approved offer/facts → Draft variants → Claim/permission review → Downstream approval to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `campaign-ai:preview` | Frontend / design | reference-only; campaign-ai:guide | Show Approved offer/facts → Draft variants → Claim/permission review → Downstream approval as one focused task, including: Unsupported claims or ineligible audiences block publication despite fluent generated text. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `campaign-ai:connections` | Backend / integrations | reference-only; campaign-ai:guide | Keep orchestration deferred and bind drafts to a separately accepted campaign channel, review and budget. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `campaign-ai:coverage` | Delivery / runtime owner | reference-only; campaign-ai:guide | Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `campaign-ai:acceptance` | QA / client acceptance owner | reference-only; campaign-ai:preview, campaign-ai:connections, campaign-ai:coverage | Execute and retain expected/actual results. Critical case: Unsupported claims or ineligible audiences block publication despite fluent generated text. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="human-handoff"></a>

### Support inbox & human handoff

ID: `human-handoff` · Partly in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Give staff clear ownership of unresolved calls, chats and enquiries.

**Standard unit:** One support inbox, two queues and a documented human handoff state.

**Beyond the unit:** Contact-centre features, extra channels, guaranteed response coverage or ongoing staffing.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Recorded inbound event → Queue/owner → Human acknowledgement → Resolution/escalation.

**Data authority:** Actual conversation events, owner and actor/date; inbox completeness may be unknown.

**Next concrete build:** Implement the selected inbound adapter, queue assignment and bot stop/resume; internal help tickets are only a foundation.

**Existing starting point**

- The kit has internal staff help/ticket foundations.
- The agency work desk records its own client contacts and tasks. Neither is automatically a complete multichannel support inbox for the delivered client app.

**Inputs and responsibilities**

- One inbox, two queues and the staff who own them.
- The chosen channels, service hours and the handoff/return-to-person rules.
- What counts as answered, the permitted message history and any mailbox synchronization requirement.

**Current published implementation description**

1. Agree one support inbox, two queues, permitted history and the staff/service hours for handoff.
2. Configure ownership and handoff states so a bot/workflow stops acting when a person takes over.
3. Connect only the selected channel(s), with a real inbound adapter where needed. The current Gmail outreach adapter is send-only.
4. Test assignment, reply tracking, duplicate events and unavailable channels; document how a person resumes or closes the conversation.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Recorded inbound event → Queue/owner → Human acknowledgement → Resolution/escalation to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Recorded inbound event → Queue/owner → Human acknowledgement → Resolution/escalation as one focused task, including: Only a recorded incoming thread creates a reply warning; an unconnected mailbox cannot invent missed messages.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Actual conversation events, owner and actor/date; inbox completeness may be unknown. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Implement the selected inbound adapter, queue assignment and bot stop/resume; internal help tickets are only a foundation.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Partly in Broader kit.** Internal staff help tickets exist.

**Work:** Confirm included foundations, remaining extensions and 4 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Only a recorded incoming thread creates a reply warning; an unconnected mailbox cannot invent missed messages.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Transactional email:** If approved outbound notifications use email. An SMTP sender does not itself import an inbox.
- **conditional · Data sync & business intelligence:** If an external mailbox/helpdesk must supply inbound state. The supported read/sync adapter and its permissions must be specified.
- **conditional · WhatsApp customer messaging:** Only when WhatsApp is a chosen conversation channel. Channel onboarding/templates and usage are additional to the inbox layout.
- **conditional · AI text & website chat assistant:** Only if website chat should escalate to the same queue. The chat component and the human queue need an agreed shared conversation state.

**Runtime boundary:** Node source-present; PHP source-present. Admin and staff access: Owner/editor/kitchen roles, scoped permissions and revocable sessions. Admin and staff access: Owner/editor/kitchen roles, scoped permissions and revocable sessions.

**Acceptance cases — defined, not claimed executed**

1. Only assigned staff can view the permitted conversation/project.
2. A handoff has one owner and stops conflicting automated actions.
3. A message is called unanswered only from a recorded inbound thread; missing mailbox coverage is explicit.
4. Unavailable routing leaves a visible staff task rather than silently losing the customer request.
5. Only a recorded incoming thread creates a reply warning; an unconnected mailbox cannot invent missed messages.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `human-handoff:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Recorded inbound event → Queue/owner → Human acknowledgement → Resolution/escalation to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `human-handoff:preview` | Frontend / design | planned; human-handoff:guide | Show Recorded inbound event → Queue/owner → Human acknowledgement → Resolution/escalation as one focused task, including: Only a recorded incoming thread creates a reply warning; an unconnected mailbox cannot invent missed messages. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `human-handoff:connections` | Backend / integrations | planned; human-handoff:guide | Implement the selected inbound adapter, queue assignment and bot stop/resume; internal help tickets are only a foundation. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `human-handoff:coverage` | Delivery / runtime owner | planned; human-handoff:guide | Confirm included foundations, remaining extensions and 4 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `human-handoff:acceptance` | QA / client acceptance owner | planned; human-handoff:preview, human-handoff:connections, human-handoff:coverage | Execute and retain expected/actual results. Critical case: Only a recorded incoming thread creates a reply warning; an unconnected mailbox cannot invent missed messages. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- `lib/project-operations.ts` · SHA-256 `59a4590a81e7e2820508abc92f32ff5e4b564972e36231510f2698da0d6be1db`
- `lib/gmail-outreach.ts` · SHA-256 `3d3e39abff7414cf7c112f953afcad881499089b101afdbaddcb1393155d4e38`
- node kit `src/lib/staff-access.ts` · SHA-256 `c8087b615556668db6a8ae68826d1f70b5995a25c3df2ba6debe06ddfbbf62ba`
- node kit `src/app/api/admin/staff/route.ts` · SHA-256 `273a740f8fe9709b91303466ee102fb49f30a6f7604af41740495dfe7a38afc9`
- php kit `almachaab-app/src/Auth.php` · SHA-256 `5f3b8523d69c0171120c7a06f190ddf5395ee78fcf009e840321feb7c590e210`
- php kit `almachaab-app/src/Staff.php` · SHA-256 `cbbf4c15e0323e69bce8a8ce43ac0067d1445db93c79119d2208d8f0aabb7898`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="ai-budgets"></a>

### AI, messaging & usage controls

ID: `ai-budgets` · Outside kit scope · Reference only; outside current general AI OS rollout.

**Intended result:** Keep AI requests and communications within approved limits.

**Standard unit:** One provider budget, per-tenant quotas, usage records and tested stop rules.

**Beyond the unit:** A universal billing platform, new provider adapters or predictive optimisation.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Approved allowance → Atomic reservation → Provider use → Reconcile/release.

**Data authority:** Monetary/unit ledger and provider receipt, rather than token estimates alone.

**Next concrete build:** Keep OS-wide expansion deferred; implement hard admission, reconciliation and exhaustion behavior by provider/project.

**Existing starting point**

- OS-wide AI usage routing and budgets are outside this review.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- The provider accounts, project/workspace identifiers and allowed usage units.
- Hard quotas, spend ceilings, reset periods and who may approve an increase.
- Usage evidence, stop/failure rules and the customer-visible billing boundaries.

**Current published implementation description**

1. Agree the bounded output: One provider budget, per-tenant quotas, usage records and tested stop rules. Workflow: Approved allowance → Atomic reservation → Provider use → Reconcile/release.
2. Establish the source of truth and required permissions: Monetary/unit ledger and provider receipt, rather than token estimates alone.
3. Keep OS-wide expansion deferred; implement hard admission, reconciliation and exhaustion behavior by provider/project.
4. Review the exact failure case in staging: Concurrent requests cannot overspend; a lost receipt cannot release an already spent reservation. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Approved allowance → Atomic reservation → Provider use → Reconcile/release to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Approved allowance → Atomic reservation → Provider use → Reconcile/release as one focused task, including: Concurrent requests cannot overspend; a lost receipt cannot release an already spent reservation.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Monetary/unit ledger and provider receipt, rather than token estimates alone. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Keep OS-wide expansion deferred; implement hard admission, reconciliation and exhaustion behavior by provider/project.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Outside kit scope.** OS-wide AI usage routing and budgets are outside this review.

**Work:** Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Concurrent requests cannot overspend; a lost receipt cannot release an already spent reservation.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Data sync & business intelligence:** If a new provider usage import is required. A budget view cannot enforce spend against a provider whose usage/events are not integrated.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Test per-client budgets, alerts, exhaustion behavior and usage reconciliation.
2. Concurrent requests cannot overspend; a lost receipt cannot release an already spent reservation.
3. Test eligible and ineligible recipients, duplicates/retries, suppression and provider failure.
4. Keep draft/approval states separate from real delivery receipts and preserve a human stop/handoff path.
5. Concurrent requests cannot overspend; a lost receipt cannot release an already spent reservation.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `ai-budgets:guide` | Product / delivery lead | reference-only; No earlier stage ticket | Use the workflow Approved allowance → Atomic reservation → Provider use → Reconcile/release to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `ai-budgets:preview` | Frontend / design | reference-only; ai-budgets:guide | Show Approved allowance → Atomic reservation → Provider use → Reconcile/release as one focused task, including: Concurrent requests cannot overspend; a lost receipt cannot release an already spent reservation. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `ai-budgets:connections` | Backend / integrations | reference-only; ai-budgets:guide | Keep OS-wide expansion deferred; implement hard admission, reconciliation and exhaustion behavior by provider/project. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `ai-budgets:coverage` | Delivery / runtime owner | reference-only; ai-budgets:guide | Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `ai-budgets:acceptance` | QA / client acceptance owner | reference-only; ai-budgets:preview, ai-budgets:connections, ai-budgets:coverage | Execute and retain expected/actual results. Critical case: Concurrent requests cannot overspend; a lost receipt cannot release an already spent reservation. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="product-catalog"></a>

### Product & service catalog

ID: `product-catalog` · Partly in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Maintain current offerings, variants, availability and reviewed prices.

**Standard unit:** One catalogue, up to 50 supplied items, eight categories and one clean CSV import.

**Beyond the unit:** Variants, large imports, customer-specific prices or multiple catalogues.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Approved item file → Validated import → Owner edits → Customer catalogue.

**Data authority:** Canonical item ID and server price/currency; availability is distinct from a stock ledger.

**Next concrete build:** Adapt a generic schema/import/editor and reconcile counts; agree variants or stock authority separately.

**Existing starting point**

- The restaurant source has categories, menu items, prices, images and an availability flag.
- Those records are a useful catalogue foundation, but a sold-out flag is not stock accounting or an ERP product model.

**Inputs and responsibilities**

- One clean CSV with up to 50 items and eight categories.
- Approved names, descriptions, prices/currency, one image per item and availability rules.
- Any variants, customer prices or external stock source that must be authoritative.

**Current published implementation description**

1. Agree one generic catalogue schema and prepare one clean CSV of up to 50 items/eight categories.
2. Map approved item/service names, descriptions, currency/prices and one primary image per item.
3. Configure owner editing, validation, availability and the customer presentation on the chosen runtime.
4. Reconcile imported items and test permissions, invalid prices, duplicates and export; specify variants or external price/stock authority separately.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Approved item file → Validated import → Owner edits → Customer catalogue to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Approved item file → Validated import → Owner edits → Customer catalogue as one focused task, including: Duplicate rows cannot duplicate products; invalid price/currency is rejected.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Canonical item ID and server price/currency; availability is distinct from a stock ledger. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Adapt a generic schema/import/editor and reconcile counts; agree variants or stock authority separately.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Partly in Broader kit.** Restaurant menu items and availability exist.

**Work:** Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Duplicate rows cannot duplicate products; invalid price/currency is rejected.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Inventory & purchasing:** If actual stock movements, purchasing or authoritative quantities are needed. Catalogue availability is not inventory.
- **conditional · Online store & ecommerce:** If items must be purchased online with a store checkout. The supported store preset already includes its standard catalogue unit.
- **conditional · Data sync & business intelligence:** If an ERP/POS/external catalogue supplies prices or products. Ongoing synchronization requires named sources, mappings and correction rules.

**Runtime boundary:** Node source-present; PHP source-present. Menu and availability: Categories, prices, stock flags, dietary review and CMS menu layout. Menu and availability: Categories, prices, stock flags, dietary review and CMS menu layout.

**Acceptance cases — defined, not claimed executed**

1. Imported item/category counts and sample prices/images match the approved file.
2. The server preserves authoritative price/currency and safe identifiers.
3. Staff can edit only their allowed catalogue and the customer sees the intended availability.
4. Inventory, variants and customer-specific prices are not claimed from a simple menu/availability flag.
5. Duplicate rows cannot duplicate products; invalid price/currency is rejected.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `product-catalog:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Approved item file → Validated import → Owner edits → Customer catalogue to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `product-catalog:preview` | Frontend / design | planned; product-catalog:guide | Show Approved item file → Validated import → Owner edits → Customer catalogue as one focused task, including: Duplicate rows cannot duplicate products; invalid price/currency is rejected. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `product-catalog:connections` | Backend / integrations | planned; product-catalog:guide | Adapt a generic schema/import/editor and reconcile counts; agree variants or stock authority separately. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `product-catalog:coverage` | Delivery / runtime owner | planned; product-catalog:guide | Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `product-catalog:acceptance` | QA / client acceptance owner | planned; product-catalog:preview, product-catalog:connections, product-catalog:coverage | Execute and retain expected/actual results. Critical case: Duplicate rows cannot duplicate products; invalid price/currency is rejected. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- node kit `src/lib/public-menu.ts` · SHA-256 `cb2093a512684c2d65494808765e21f91b863a3b3a16ae3525fda7c31446a5e7`
- node kit `src/app/api/admin/menu/route.ts` · SHA-256 `f966a51dc0c14fce190209f8a302856117a5d1c6b485c091a1bb0aee5da85857`
- php kit `almachaab-app/src/Menu.php` · SHA-256 `e54a4b3b306f772ee15446f5b05e94f8fef446eb66fe72ee47d3f6e835cddfa0`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="ecommerce"></a>

### Online store & ecommerce

ID: `ecommerce` · Partly in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Turn a browsable catalog into a tested ordering and fulfilment journey.

**Standard unit:** Supported store preset: up to 50 items, one payment provider and basic fulfilment status.

**Beyond the unit:** Complex shipping/tax, marketplaces, subscriptions or multi-warehouse commerce.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Server-priced cart → Hosted payment → Own order/status → Fulfilment/refund.

**Data authority:** Authoritative catalogue/price, verified payment and permitted fulfilment state.

**Next concrete build:** Complete a standard store preset, tax/shipping, gateway outcomes and customer/fulfilment views; reuse bundled catalogue/payment work.

**Existing starting point**

- Restaurant cart/request ordering and Node checkout-related components are reusable foundations.
- A generic store still needs product/fulfilment, tax/shipping configuration, returns and stock responsibility specified. PHP online payment parity is not supplied.

**Inputs and responsibilities**

- Up to 50 products, their approved prices and one supported payment provider.
- The fulfilment states, tax/shipping configuration and return/cancellation rules.
- Client-owned accounts, customer messages and the standard-store boundaries.

**Current published implementation description**

1. Choose the supported store preset for up to 50 products, one payment provider/currency and one basic fulfilment flow.
2. Configure the standard catalogue, server-authoritative checkout and customer order/status experience together.
3. Apply owner/accountant-approved tax/shipping and cancellation/return rules; name any stock source of truth.
4. Test purchase, failed/duplicate payment, fulfilment changes, cancellation/refund and own-order permissions before release.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Server-priced cart → Hosted payment → Own order/status → Fulfilment/refund to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Server-priced cart → Hosted payment → Own order/status → Fulfilment/refund as one focused task, including: Repeated payment events cannot duplicate fulfilment or accept a client-edited price.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Authoritative catalogue/price, verified payment and permitted fulfilment state. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Complete a standard store preset, tax/shipping, gateway outcomes and customer/fulfilment views; reuse bundled catalogue/payment work.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Partly in Broader kit.** Restaurant checkout is an existing foundation.

**Work:** Confirm included foundations, remaining extensions and 4 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Repeated payment events cannot duplicate fulfilment or accept a client-edited price.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **bundled · Product & service catalog:** The standard store preset includes its standard catalogue. Do not add a second catalogue configuration charge for the same 50-item output.
- **bundled · Checkout & payment integration:** The standard store preset includes one supported checkout provider. An additional gateway or different billing workflow is a separate unit.
- **conditional · Inventory & purchasing:** If stock reservation, multiple warehouses or stock reconciliation is required. Basic store fulfilment is not an inventory ledger.
- **conditional · Accounting system integration:** If transactions must reconcile into an accounting system. A store order/payment trail does not complete an external accounting adapter.

**Runtime boundary:** Node source-present; PHP adapter-required. Menu and availability: Categories, prices, stock flags, dietary review and CMS menu layout. Pickup orders and kitchen: Server-priced orders, status history, customer tracking and kitchen view. Online payments: Stripe checkout/webhook verification and PayPal create/capture helpers; provider setup and concurrency checks still required. Menu and availability: Categories, prices, stock flags, dietary review and CMS menu layout. Pickup orders and kitchen: Server-priced orders, status history, customer tracking and kitchen view. Online payments: Public payment config disables Stripe and PayPal; no checkout/webhook implementation in this PHP package.

**Acceptance cases — defined, not claimed executed**

1. A complete staged purchase creates one correct order/payment and customer status.
2. Repeated events and changed client-side prices cannot create incorrect totals or duplicate fulfilment.
3. The customer sees only their own orders; staff changes have a history.
4. The actual gateway/runtime and agreed shipping/tax/return boundaries are accepted; unsupported variants/stock work remains explicit.
5. Repeated payment events cannot duplicate fulfilment or accept a client-edited price.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `ecommerce:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Server-priced cart → Hosted payment → Own order/status → Fulfilment/refund to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `ecommerce:preview` | Frontend / design | planned; ecommerce:guide | Show Server-priced cart → Hosted payment → Own order/status → Fulfilment/refund as one focused task, including: Repeated payment events cannot duplicate fulfilment or accept a client-edited price. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `ecommerce:connections` | Backend / integrations | planned; ecommerce:guide | Complete a standard store preset, tax/shipping, gateway outcomes and customer/fulfilment views; reuse bundled catalogue/payment work. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `ecommerce:coverage` | Delivery / runtime owner | planned; ecommerce:guide | Confirm included foundations, remaining extensions and 4 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `ecommerce:acceptance` | QA / client acceptance owner | planned; ecommerce:preview, ecommerce:connections, ecommerce:coverage | Execute and retain expected/actual results. Critical case: Repeated payment events cannot duplicate fulfilment or accept a client-edited price. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- node kit `src/lib/public-menu.ts` · SHA-256 `cb2093a512684c2d65494808765e21f91b863a3b3a16ae3525fda7c31446a5e7`
- node kit `src/app/api/admin/menu/route.ts` · SHA-256 `f966a51dc0c14fce190209f8a302856117a5d1c6b485c091a1bb0aee5da85857`
- node kit `src/app/api/orders/route.ts` · SHA-256 `951ba983aefd694f4722824909e1dfa3e10bbbc7f4c355396466dae151cd5002`
- node kit `src/lib/orders.ts` · SHA-256 `8e7d9aead8e3d301b98db4b8c8603a3dc6046e885fe307cb72b98601aa783aa9`
- node kit `src/lib/order-transaction.ts` · SHA-256 `b567d24b1dd7d87a85cb1f40c31d11eaea39898ffc0891601b6a2214fa9ece42`
- node kit `src/lib/payments.ts` · SHA-256 `0e24541bc3920c5406a1e67d1749a367dbe56ba50339f156cd2b196ff0c7e84e`
- node kit `src/lib/checkout.ts` · SHA-256 `dbb9c82f1a68931836cf4921c0fc6272dcd4a85aea9ecfab246870f9d946558f`
- php kit `almachaab-app/src/Menu.php` · SHA-256 `e54a4b3b306f772ee15446f5b05e94f8fef446eb66fe72ee47d3f6e835cddfa0`
- php kit `almachaab-app/src/Orders.php` · SHA-256 `2ad8c783422d6e4fbbd86646aa9a54bad6ce045f180ff3d6ce875fd46e756aa7`
- php kit `almachaab-app/src/Api/OrdersApi.php` · SHA-256 `d7f99a389babf8600b7e376104ac1d395b75de8ff91104e78ab971c639037954`
- php kit `almachaab-app/src/Api/PublicApi.php` · SHA-256 `2d3313d9855437f39c6209f34f237ed9aca1b84a3185d46f57aa9f1c423f70fb`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="point-of-sale"></a>

### Point of sale

ID: `point-of-sale` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Connect counter sales with the chosen product, payment and staff workflow.

**Standard unit:** Integrate one supported POS account/location, documented item and order mappings and reconciliation sample.

**Beyond the unit:** New fiscal POS, hardware, offline synchronisation, certification or custom payment terminals.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Counter sale → POS/tender event → Stock/finance mapping → Daily reconciliation.

**Data authority:** Vendor sale/tender IDs, agreed fiscal authority and actual device state.

**Next concrete build:** Survey vendor/API/devices; implement supported tender/refund/offline/fiscal mappings with the responsible specialist.

**Existing starting point**

- Kitchen orders are not a fiscal point-of-sale integration.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- The named supported POS vendor/account and one location.
- Item, tax, tender and order mappings approved by the business/POS specialist.
- Devices, sample sales/refunds and the reconciliation and offline responsibility.

**Current published implementation description**

1. Agree the bounded output: Integrate one supported POS account/location, documented item and order mappings and reconciliation sample. Workflow: Counter sale → POS/tender event → Stock/finance mapping → Daily reconciliation.
2. Establish the source of truth and required permissions: Vendor sale/tender IDs, agreed fiscal authority and actual device state.
3. Survey vendor/API/devices; implement supported tender/refund/offline/fiscal mappings with the responsible specialist.
4. Review the exact failure case in staging: Offline replay cannot create a second sale; till totals reconcile to the vendor sample. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Counter sale → POS/tender event → Stock/finance mapping → Daily reconciliation to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Counter sale → POS/tender event → Stock/finance mapping → Daily reconciliation as one focused task, including: Offline replay cannot create a second sale; till totals reconcile to the vendor sample.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Vendor sale/tender IDs, agreed fiscal authority and actual device state. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Survey vendor/API/devices; implement supported tender/refund/offline/fiscal mappings with the responsible specialist.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** Kitchen orders are not a fiscal point-of-sale integration.

**Work:** Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Offline replay cannot create a second sale; till totals reconcile to the vendor sample.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Product & service catalog:** If catalogue mappings need additional preparation. Reuse clean existing item data where compatible.
- **conditional · Inventory & purchasing:** If the POS must update authoritative stock. Fiscal sale records and stock movements have different reconciliation.
- **conditional · Accounting system integration:** If accountant-approved financial synchronization is required. A POS account connection is not a full accounting integration.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Pilot the real devices, offline behavior, tax settings and daily reconciliation.
2. Offline replay cannot create a second sale; till totals reconcile to the vendor sample.
3. Test a complete customer request and each permitted staff state change with authoritative prices/availability.
4. Check duplicate submissions, invalid input, cancellation/failure and own-record isolation.
5. Offline replay cannot create a second sale; till totals reconcile to the vendor sample.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `point-of-sale:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Counter sale → POS/tender event → Stock/finance mapping → Daily reconciliation to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `point-of-sale:preview` | Frontend / design | planned; point-of-sale:guide | Show Counter sale → POS/tender event → Stock/finance mapping → Daily reconciliation as one focused task, including: Offline replay cannot create a second sale; till totals reconcile to the vendor sample. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `point-of-sale:connections` | Backend / integrations | planned; point-of-sale:guide | Survey vendor/API/devices; implement supported tender/refund/offline/fiscal mappings with the responsible specialist. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `point-of-sale:coverage` | Delivery / runtime owner | planned; point-of-sale:guide | Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `point-of-sale:acceptance` | QA / client acceptance owner | planned; point-of-sale:preview, point-of-sale:connections, point-of-sale:coverage | Execute and retain expected/actual results. Critical case: Offline replay cannot create a second sale; till totals reconcile to the vendor sample. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="inventory"></a>

### Inventory & purchasing

ID: `inventory` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Track stock movement, reorder needs and receiving.

**Standard unit:** One warehouse, up to 500 SKUs, receipts/issues and one purchase-order flow in an existing module.

**Beyond the unit:** Lots/serials, landed cost, multiple warehouses or advanced stock forecasting.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Opening balance → Receipt/issue/return → Authorized adjustment → Reconciled count.

**Data authority:** Stock ledger, SKU/unit authority and dated physical count.

**Next concrete build:** Implement the warehouse/SKU ledger, purchasing, concurrent movements and return/count reconciliation.

**Existing starting point**

- A sold-out flag is not an inventory ledger.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- One warehouse, up to 500 SKUs and the opening stock/source of truth.
- Receipts, issues, counts, purchasing steps and adjustment permissions.
- Units/recipes if relevant, reconciliation samples and a cutover/rollback owner.

**Current published implementation description**

1. Agree the bounded output: One warehouse, up to 500 SKUs, receipts/issues and one purchase-order flow in an existing module. Workflow: Opening balance → Receipt/issue/return → Authorized adjustment → Reconciled count.
2. Establish the source of truth and required permissions: Stock ledger, SKU/unit authority and dated physical count.
3. Implement the warehouse/SKU ledger, purchasing, concurrent movements and return/count reconciliation.
4. Review the exact failure case in staging: Simultaneous issues cannot consume the same stock without an explicit negative-stock policy. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Opening balance → Receipt/issue/return → Authorized adjustment → Reconciled count to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Opening balance → Receipt/issue/return → Authorized adjustment → Reconciled count as one focused task, including: Simultaneous issues cannot consume the same stock without an explicit negative-stock policy.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Stock ledger, SKU/unit authority and dated physical count. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Implement the warehouse/SKU ledger, purchasing, concurrent movements and return/count reconciliation.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** A sold-out flag is not an inventory ledger.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Simultaneous issues cannot consume the same stock without an explicit negative-stock policy.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Product & service catalog:** If clean SKU/item records are not available. The same catalogue import should be scoped once.
- **conditional · Accounting system integration:** If purchasing/stock values must post into accounting. Financial mappings and reconciliation require an additional approved adapter.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Test returns, counts, simultaneous sales and reconciliation against the stock authority.
2. Simultaneous issues cannot consume the same stock without an explicit negative-stock policy.
3. Test a complete customer request and each permitted staff state change with authoritative prices/availability.
4. Check duplicate submissions, invalid input, cancellation/failure and own-record isolation.
5. Simultaneous issues cannot consume the same stock without an explicit negative-stock policy.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `inventory:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Opening balance → Receipt/issue/return → Authorized adjustment → Reconciled count to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `inventory:preview` | Frontend / design | planned; inventory:guide | Show Opening balance → Receipt/issue/return → Authorized adjustment → Reconciled count as one focused task, including: Simultaneous issues cannot consume the same stock without an explicit negative-stock policy. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `inventory:connections` | Backend / integrations | planned; inventory:guide | Implement the warehouse/SKU ledger, purchasing, concurrent movements and return/count reconciliation. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `inventory:coverage` | Delivery / runtime owner | planned; inventory:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `inventory:acceptance` | QA / client acceptance owner | planned; inventory:preview, inventory:connections, inventory:coverage | Execute and retain expected/actual results. Critical case: Simultaneous issues cannot consume the same stock without an explicit negative-stock policy. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="restaurant-menu"></a>

### Restaurant menu & dietary information

ID: `restaurant-menu` · In Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Keep menu prices, availability and owner-reviewed dietary details current.

**Standard unit:** Hospitality preset: up to 50 supplied dishes, eight categories and owner-maintained dietary fields.

**Beyond the unit:** Dietary verification, legal certification, new allergen logic or another catalogue.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Approved dish → Category/menu output → Phone selection → Current availability.

**Data authority:** Owner-reviewed menu, price and dietary facts.

**Next concrete build:** Configure real client data and verify category layers, authoritative prices and chosen runtime public output.

**Existing starting point**

- Menu categories, dishes, prices, stock flags and owner-reviewed dietary fields exist.
- The existing source must still be configured and accepted on the client’s chosen runtime.

**Inputs and responsibilities**

- Up to 50 supplied dishes, eight categories, prices and images.
- Owner-reviewed ingredients, allergen/dietary fields and availability choices.
- The devices and ordering/reservation journeys that will use the menu.

**Current published implementation description**

1. Agree the bounded output: Hospitality preset: up to 50 supplied dishes, eight categories and owner-maintained dietary fields. Workflow: Approved dish → Category/menu output → Phone selection → Current availability.
2. Establish the source of truth and required permissions: Owner-reviewed menu, price and dietary facts.
3. Configure real client data and verify category layers, authoritative prices and chosen runtime public output.
4. Review the exact failure case in staging: Changed price/availability reaches guests; category access works by keyboard/touch and dietary claims are reviewed. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Approved dish → Category/menu output → Phone selection → Current availability to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Isolated source task sample.** A isolated source task sample is available; complete task/error and live acceptance are separate.

**Work:** Show Approved dish → Category/menu output → Phone selection → Current availability as one focused task, including: Changed price/availability reaches guests; category access works by keyboard/touch and dietary claims are reviewed.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Owner-reviewed menu, price and dietary facts. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Configure real client data and verify category layers, authoritative prices and chosen runtime public output.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**In Broader kit.** Menu categories, dishes, prices, stock flags and owner-reviewed dietary fields exist.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Changed price/availability reaches guests; category access works by keyboard/touch and dietary claims are reviewed.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Pickup & fulfilment workflow:** If guests should place pickup requests. A readable menu alone does not create a staff order workflow.
- **conditional · Restaurant reservation requests:** If guests should send table requests with selected dishes. The reservation module supplies the request/confirmation path.

**Runtime boundary:** Node source-present; PHP source-present. Menu and availability: Categories, prices, stock flags, dietary review and CMS menu layout. Menu and availability: Categories, prices, stock flags, dietary review and CMS menu layout.

**Acceptance cases — defined, not claimed executed**

1. Review allergens and dietary claims; verify changes in the public menu.
2. Changed price/availability reaches guests; category access works by keyboard/touch and dietary claims are reviewed.
3. Test a complete customer request and each permitted staff state change with authoritative prices/availability.
4. Check duplicate submissions, invalid input, cancellation/failure and own-record isolation.
5. Changed price/availability reaches guests; category access works by keyboard/touch and dietary claims are reviewed.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `restaurant-menu:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Approved dish → Category/menu output → Phone selection → Current availability to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `restaurant-menu:preview` | Frontend / design | planned; restaurant-menu:guide | Show Approved dish → Category/menu output → Phone selection → Current availability as one focused task, including: Changed price/availability reaches guests; category access works by keyboard/touch and dietary claims are reviewed. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `restaurant-menu:connections` | Backend / integrations | planned; restaurant-menu:guide | Configure real client data and verify category layers, authoritative prices and chosen runtime public output. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `restaurant-menu:coverage` | Delivery / runtime owner | planned; restaurant-menu:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `restaurant-menu:acceptance` | QA / client acceptance owner | planned; restaurant-menu:preview, restaurant-menu:connections, restaurant-menu:coverage | Execute and retain expected/actual results. Critical case: Changed price/availability reaches guests; category access works by keyboard/touch and dietary claims are reviewed. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- node kit `src/lib/public-menu.ts` · SHA-256 `cb2093a512684c2d65494808765e21f91b863a3b3a16ae3525fda7c31446a5e7`
- node kit `src/app/api/admin/menu/route.ts` · SHA-256 `f966a51dc0c14fce190209f8a302856117a5d1c6b485c091a1bb0aee5da85857`
- php kit `almachaab-app/src/Menu.php` · SHA-256 `e54a4b3b306f772ee15446f5b05e94f8fef446eb66fe72ee47d3f6e835cddfa0`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="pickup-delivery"></a>

### Pickup & fulfilment workflow

ID: `pickup-delivery` · Partly in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Route customer pickup orders to staff with visible progress.

**Standard unit:** One staff queue, one workflow of up to five states and one customer status view.

**Beyond the unit:** Dispatch optimisation, couriers, multiple branches or new workflow states outside the preset.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Menu selection → Durable pickup request → Staff state → Own tracking/notification.

**Data authority:** Saved items/totals and permissioned staff transitions; courier delivery is separate.

**Next concrete build:** Finish staff queue/status/notification acceptance and add courier/dispatch only if explicitly scoped.

**Existing starting point**

- The kit has pickup requests, kitchen/order views and customer tracking foundations.
- A reservation may include selected dishes. This still does not supply a courier dispatch/route-planning integration.

**Inputs and responsibilities**

- One pickup/request workflow, up to five states and staff responsibility.
- Opening hours, pickup slots, lead times, customer status messages and cancellation rules.
- Whether “delivery” actually requires a courier, delivery zones or dispatch beyond pickup.

**Current published implementation description**

1. Agree one request-to-completion flow of up to five states, pickup slots and the responsible staff queue.
2. Configure menu selections, server-checked totals, capacity/availability notices and the customer status view.
3. Connect the chosen transactional notification route and record real status/delivery receipts.
4. Test duplicate requests, sold-out items, state permissions and failed notifications. Add a named courier/dispatch adapter only if actual delivery is required.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Menu selection → Durable pickup request → Staff state → Own tracking/notification to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Isolated source task sample.** A isolated source task sample is available; complete task/error and live acceptance are separate.

**Work:** Show Menu selection → Durable pickup request → Staff state → Own tracking/notification as one focused task, including: Notification failure retains the order; retry creates no duplicate and foreign tracking is denied.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Saved items/totals and permissioned staff transitions; courier delivery is separate. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Finish staff queue/status/notification acceptance and add courier/dispatch only if explicitly scoped.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Partly in Broader kit.** Pickup ordering, kitchen views and customer tracking exist.

**Work:** Confirm included foundations, remaining extensions and 4 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Notification failure retains the order; retry creates no duplicate and foreign tracking is denied.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Restaurant menu & dietary information:** If a menu is needed and is not already supplied by the hospitality/Core preset. The same existing menu foundation is not charged twice.
- **conditional · Transactional email:** If email notifications are part of the accepted workflow. Configure and verify the chosen sender; browser push is not proof of email delivery.
- **conditional · Field jobs, dispatch & estimates:** Only if manual courier/field assignment belongs in the business process. A dispatch board or provider adapter is additional to pickup; automatic routing remains separate.
- **conditional · Checkout & payment integration:** Only when online payment is requested. Pay-later pickup can run without a card gateway.

**Runtime boundary:** Node source-present; PHP source-present. Pickup orders and kitchen: Server-priced orders, status history, customer tracking and kitchen view. Transactional email: Configurable SMTP and editable event templates. Pickup orders and kitchen: Server-priced orders, status history, customer tracking and kitchen view. Transactional email: Configurable SMTP and editable event templates.

**Acceptance cases — defined, not claimed executed**

1. A customer request reaches the staff queue once with its original dishes/quantities and authoritative totals.
2. Permitted staff can confirm/prepare/complete or cancel and the customer sees the correct own-request state.
3. Missing email/push does not lose the order, and a failed notification is not called delivered.
4. Courier, zone and route behavior is accepted separately before using “delivery” to promise it.
5. Notification failure retains the order; retry creates no duplicate and foreign tracking is denied.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `pickup-delivery:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Menu selection → Durable pickup request → Staff state → Own tracking/notification to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `pickup-delivery:preview` | Frontend / design | planned; pickup-delivery:guide | Show Menu selection → Durable pickup request → Staff state → Own tracking/notification as one focused task, including: Notification failure retains the order; retry creates no duplicate and foreign tracking is denied. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `pickup-delivery:connections` | Backend / integrations | planned; pickup-delivery:guide | Finish staff queue/status/notification acceptance and add courier/dispatch only if explicitly scoped. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `pickup-delivery:coverage` | Delivery / runtime owner | planned; pickup-delivery:guide | Confirm included foundations, remaining extensions and 4 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `pickup-delivery:acceptance` | QA / client acceptance owner | planned; pickup-delivery:preview, pickup-delivery:connections, pickup-delivery:coverage | Execute and retain expected/actual results. Critical case: Notification failure retains the order; retry creates no duplicate and foreign tracking is denied. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- node kit `src/app/api/orders/route.ts` · SHA-256 `951ba983aefd694f4722824909e1dfa3e10bbbc7f4c355396466dae151cd5002`
- node kit `src/lib/orders.ts` · SHA-256 `8e7d9aead8e3d301b98db4b8c8603a3dc6046e885fe307cb72b98601aa783aa9`
- node kit `src/lib/order-transaction.ts` · SHA-256 `b567d24b1dd7d87a85cb1f40c31d11eaea39898ffc0891601b6a2214fa9ece42`
- node kit `src/lib/mail.ts` · SHA-256 `bc9ea8202755191a549512bb553d8bdda6a7860775cc2651b0c451994d37ec7a`
- node kit `src/lib/client-outbox.ts` · SHA-256 `b712d1733b0910d28a63e9085c47cf85cbd0bce8b727178125d38ce80109789e`
- php kit `almachaab-app/src/Orders.php` · SHA-256 `2ad8c783422d6e4fbbd86646aa9a54bad6ce045f180ff3d6ce875fd46e756aa7`
- php kit `almachaab-app/src/Api/OrdersApi.php` · SHA-256 `d7f99a389babf8600b7e376104ac1d395b75de8ff91104e78ab971c639037954`
- php kit `almachaab-app/src/Mail.php` · SHA-256 `a547ce70079a35ed6398680e1ebf3d5bde6bca6f1282f0b6c7c27e57e3c10d0c`
- php kit `almachaab-app/src/Outbox.php` · SHA-256 `320e8b313ad91eb7d5cd65baf708ab3426abec9c6adc229a99b5f7ffe1807168`
- php kit `almachaab-app/src/Smtp.php` · SHA-256 `f1aa882ce33ea221faa3636d1cf1d8ba186fe6d9a935b95391e1b267dd22551d`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="table-reservations"></a>

### Restaurant reservation requests

ID: `table-reservations` · In Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Capture table requests and let staff check capacity before confirming.

**Standard unit:** One reservation-request form with staff accept/decline and notification.

**Beyond the unit:** Guaranteed live availability, table allocation, deposits or double-booking prevention.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Guest/table details → Optional dishes → Durable request → Staff accept/decline.

**Data authority:** Saved request and human capacity decision; no automatic table allocation is asserted.

**Next concrete build:** Configure opening/party rules, capacity review and real notification acceptance on the selected runtime.

**Existing starting point**

- Table requests with menu selections share the order lifecycle.
- The existing source must still be configured and accepted on the client’s chosen runtime.

**Inputs and responsibilities**

- The request fields, opening times and staff confirmation process.
- Guest-count rules, optional selected dishes and acceptance/decline messages.
- Whether live capacity, deposits or automatic table allocation are requested as extra scope.

**Current published implementation description**

1. Agree the bounded output: One reservation-request form with staff accept/decline and notification. Workflow: Guest/table details → Optional dishes → Durable request → Staff accept/decline.
2. Establish the source of truth and required permissions: Saved request and human capacity decision; no automatic table allocation is asserted.
3. Configure opening/party rules, capacity review and real notification acceptance on the selected runtime.
4. Review the exact failure case in staging: A repeated request creates one record; decline cannot appear as confirmation or allocate a table. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Guest/table details → Optional dishes → Durable request → Staff accept/decline to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Isolated source task sample.** A isolated source task sample is available; complete task/error and live acceptance are separate.

**Work:** Show Guest/table details → Optional dishes → Durable request → Staff accept/decline as one focused task, including: A repeated request creates one record; decline cannot appear as confirmation or allocate a table.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Saved request and human capacity decision; no automatic table allocation is asserted. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Configure opening/party rules, capacity review and real notification acceptance on the selected runtime.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**In Broader kit.** Table requests with menu selections share the order lifecycle.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: A repeated request creates one record; decline cannot appear as confirmation or allocate a table.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Restaurant menu & dietary information:** Only when guests should choose dishes alongside their table request. A table-only form can run without a menu selection flow.
- **conditional · Transactional email:** If email accept/decline/status notifications are required. Verify the sender and failure state, not only the form.

**Runtime boundary:** Node source-present; PHP source-present. Restaurant reservations: Reservation requests share the order lifecycle. This is not a general appointment or capacity engine. Restaurant reservations: Reservation requests share the order lifecycle. This is not a general appointment or capacity engine.

**Acceptance cases — defined, not claimed executed**

1. Test duplicate requests, capacity review and customer confirmation.
2. A repeated request creates one record; decline cannot appear as confirmation or allocate a table.
3. Test a complete customer request and each permitted staff state change with authoritative prices/availability.
4. Check duplicate submissions, invalid input, cancellation/failure and own-record isolation.
5. A repeated request creates one record; decline cannot appear as confirmation or allocate a table.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `table-reservations:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Guest/table details → Optional dishes → Durable request → Staff accept/decline to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `table-reservations:preview` | Frontend / design | planned; table-reservations:guide | Show Guest/table details → Optional dishes → Durable request → Staff accept/decline as one focused task, including: A repeated request creates one record; decline cannot appear as confirmation or allocate a table. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `table-reservations:connections` | Backend / integrations | planned; table-reservations:guide | Configure opening/party rules, capacity review and real notification acceptance on the selected runtime. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `table-reservations:coverage` | Delivery / runtime owner | planned; table-reservations:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `table-reservations:acceptance` | QA / client acceptance owner | planned; table-reservations:preview, table-reservations:connections, table-reservations:coverage | Execute and retain expected/actual results. Critical case: A repeated request creates one record; decline cannot appear as confirmation or allocate a table. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- node kit `src/app/api/orders/route.ts` · SHA-256 `951ba983aefd694f4722824909e1dfa3e10bbbc7f4c355396466dae151cd5002`
- node kit `src/lib/order-access.ts` · SHA-256 `46738a4dd79a20299ffa1b08337728b29cc5e27b52bd19070e077c607e926ead`
- php kit `almachaab-app/src/Orders.php` · SHA-256 `2ad8c783422d6e4fbbd86646aa9a54bad6ce045f180ff3d6ce875fd46e756aa7`
- php kit `almachaab-app/src/Api/OrdersApi.php` · SHA-256 `d7f99a389babf8600b7e376104ac1d395b75de8ff91104e78ab971c639037954`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="appointments"></a>

### Appointments & calendar booking

ID: `appointments` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Let customers request or reserve a supported service time.

**Standard unit:** One supported availability/calendar connector for up to three staff calendars.

**Beyond the unit:** New scheduling engine, complex resources, two-way conflict repair or multi-location rules.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Service/time → Calendar availability → Confirmed booking → Change/cancellation.

**Data authority:** Selected calendar/resource authority and a declared time zone.

**Next concrete build:** Implement a supported calendar adapter, resource conflict handling and correction/reminder rules.

**Existing starting point**

- Restaurant requests do not implement a general appointment calendar.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- The chosen supported calendar and up to three staff calendars.
- Services, durations, availability, time zones and cancellation rules.
- Resource/conflict rules, reminders and the owner of calendar corrections.

**Current published implementation description**

1. Agree the bounded output: One supported availability/calendar connector for up to three staff calendars. Workflow: Service/time → Calendar availability → Confirmed booking → Change/cancellation.
2. Establish the source of truth and required permissions: Selected calendar/resource authority and a declared time zone.
3. Implement a supported calendar adapter, resource conflict handling and correction/reminder rules.
4. Review the exact failure case in staging: Two customers cannot confirm one exclusive slot; daylight-saving changes preserve intended local time. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Service/time → Calendar availability → Confirmed booking → Change/cancellation to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Service/time → Calendar availability → Confirmed booking → Change/cancellation as one focused task, including: Two customers cannot confirm one exclusive slot; daylight-saving changes preserve intended local time.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Selected calendar/resource authority and a declared time zone. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Implement a supported calendar adapter, resource conflict handling and correction/reminder rules.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** Restaurant requests do not implement a general appointment calendar.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Two customers cannot confirm one exclusive slot; daylight-saving changes preserve intended local time.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Transactional email:** If email confirmations/reminders are selected. Calendar state and delivered notifications are checked separately.
- **conditional · Checkout & payment integration:** Only for online booking deposits/payments. A supported availability calendar does not automatically include a gateway.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Test resource availability, time zones, double booking, cancellation and staff changes.
2. Two customers cannot confirm one exclusive slot; daylight-saving changes preserve intended local time.
3. Test a complete customer request and each permitted staff state change with authoritative prices/availability.
4. Check duplicate submissions, invalid input, cancellation/failure and own-record isolation.
5. Two customers cannot confirm one exclusive slot; daylight-saving changes preserve intended local time.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `appointments:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Service/time → Calendar availability → Confirmed booking → Change/cancellation to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `appointments:preview` | Frontend / design | planned; appointments:guide | Show Service/time → Calendar availability → Confirmed booking → Change/cancellation as one focused task, including: Two customers cannot confirm one exclusive slot; daylight-saving changes preserve intended local time. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `appointments:connections` | Backend / integrations | planned; appointments:guide | Implement a supported calendar adapter, resource conflict handling and correction/reminder rules. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `appointments:coverage` | Delivery / runtime owner | planned; appointments:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `appointments:acceptance` | QA / client acceptance owner | planned; appointments:preview, appointments:connections, appointments:coverage | Execute and retain expected/actual results. Critical case: Two customers cannot confirm one exclusive slot; daylight-saving changes preserve intended local time. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="classes"></a>

### Classes, calendar & personal training

ID: `classes` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Coordinate classes, instructors, spaces and eligible participants.

**Standard unit:** One class timetable, up to ten class types, capacity and standard booking/cancellation rules.

**Beyond the unit:** Complex memberships, coach compensation, multiple venues or custom mobile features.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Timetable → Eligibility/capacity → Booking/waitlist → Cancellation/released place.

**Data authority:** Class instance, capacity and eligibility authority, distinct from a general appointment.

**Next concrete build:** Build recurring class instances, capacity/waitlists and selected entitlement/payment dependencies.

**Existing starting point**

- Classes and personal training are not restaurant kit features.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- Up to ten class types, timetable, capacities and booking/cancellation rules.
- Instructors, locations and any prerequisites or membership eligibility.
- The approved waitlist/refund policy and communication requirements.

**Current published implementation description**

1. Agree the bounded output: One class timetable, up to ten class types, capacity and standard booking/cancellation rules. Workflow: Timetable → Eligibility/capacity → Booking/waitlist → Cancellation/released place.
2. Establish the source of truth and required permissions: Class instance, capacity and eligibility authority, distinct from a general appointment.
3. Build recurring class instances, capacity/waitlists and selected entitlement/payment dependencies.
4. Review the exact failure case in staging: The final place cannot be oversold; cancellation promotes/releases according to policy. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Timetable → Eligibility/capacity → Booking/waitlist → Cancellation/released place to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Timetable → Eligibility/capacity → Booking/waitlist → Cancellation/released place as one focused task, including: The final place cannot be oversold; cancellation promotes/releases according to policy.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Class instance, capacity and eligibility authority, distinct from a general appointment. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Build recurring class instances, capacity/waitlists and selected entitlement/payment dependencies.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** Classes and personal training are not restaurant kit features.

**Work:** Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: The final place cannot be oversold; cancellation promotes/releases according to policy.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Member management & recurring billing:** If participation depends on a recurring membership. Standard class capacity alone is not subscription entitlement.
- **conditional · Checkout & payment integration:** Only if classes require online payment. An existing compatible billing flow can be reused.
- **required · Appointments & calendar booking:** If the selected workflow has no compatible existing foundation for this dependency. Already included work or an approved existing system can satisfy this prerequisite.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Test capacity, waitlists, recurring schedules, cancellations and membership eligibility.
2. The final place cannot be oversold; cancellation promotes/releases according to policy.
3. Test a complete customer request and each permitted staff state change with authoritative prices/availability.
4. Check duplicate submissions, invalid input, cancellation/failure and own-record isolation.
5. The final place cannot be oversold; cancellation promotes/releases according to policy.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `classes:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Timetable → Eligibility/capacity → Booking/waitlist → Cancellation/released place to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `classes:preview` | Frontend / design | planned; classes:guide | Show Timetable → Eligibility/capacity → Booking/waitlist → Cancellation/released place as one focused task, including: The final place cannot be oversold; cancellation promotes/releases according to policy. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `classes:connections` | Backend / integrations | planned; classes:guide | Build recurring class instances, capacity/waitlists and selected entitlement/payment dependencies. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `classes:coverage` | Delivery / runtime owner | planned; classes:guide | Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `classes:acceptance` | QA / client acceptance owner | planned; classes:preview, classes:connections, classes:coverage | Execute and retain expected/actual results. Critical case: The final place cannot be oversold; cancellation promotes/releases according to policy. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="field-service"></a>

### Field jobs, dispatch & estimates

ID: `field-service` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Move a service request from estimate to appointment and completion.

**Standard unit:** Existing job board, one estimate-to-job flow and manual assignment for up to ten field staff.

**Beyond the unit:** Fleet telematics, automated route planning, offline driver app or transport compliance.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Request/estimate → Manual assignment → Job progress → Completion evidence.

**Data authority:** Approved job/estimate revision, assigned worker and dated proof of completion.

**Next concrete build:** Evidence or build the promised job-board preset, worker permissions and proof of completion; scope offline/location separately.

**Existing starting point**

- Field dispatch is not in the restaurant kit.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- One estimate-to-job flow and up to ten field staff.
- Job fields, manual assignment, addresses and proof-of-completion requirements.
- Customer messages, dispatch ownership and any offline/location requirements.

**Current published implementation description**

1. Agree the bounded output: Existing job board, one estimate-to-job flow and manual assignment for up to ten field staff. Workflow: Request/estimate → Manual assignment → Job progress → Completion evidence.
2. Establish the source of truth and required permissions: Approved job/estimate revision, assigned worker and dated proof of completion.
3. Evidence or build the promised job-board preset, worker permissions and proof of completion; scope offline/location separately.
4. Review the exact failure case in staging: An unassigned worker cannot read/close a job; changed estimates need approval. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Request/estimate → Manual assignment → Job progress → Completion evidence to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Request/estimate → Manual assignment → Job progress → Completion evidence as one focused task, including: An unassigned worker cannot read/close a job; changed estimates need approval.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Approved job/estimate revision, assigned worker and dated proof of completion. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Evidence or build the promised job-board preset, worker permissions and proof of completion; scope offline/location separately.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** Field dispatch is not in the restaurant kit.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. First evidence the assumed preset or quote its implementation.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: An unassigned worker cannot read/close a job; changed estimates need approval.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Quotes, proposals & approval:** If a separate proposal/approval template is required beyond the agreed estimate. Avoid charging the same estimate/acceptance output twice.
- **conditional · Data sync & business intelligence:** If field state must reach an external dispatch/accounting provider. Offline apps and route optimization are separate projects.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Preset not evidenced:** confirm a working compatible board/flow/app shell or quote its implementation before activation.

**Acceptance cases — defined, not claimed executed**

1. Verify dispatch permissions, offline needs, job status and customer handoff.
2. An unassigned worker cannot read/close a job; changed estimates need approval.
3. Test a complete customer request and each permitted staff state change with authoritative prices/availability.
4. Check duplicate submissions, invalid input, cancellation/failure and own-record isolation.
5. An unassigned worker cannot read/close a job; changed estimates need approval.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `field-service:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Request/estimate → Manual assignment → Job progress → Completion evidence to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `field-service:preview` | Frontend / design | planned; field-service:guide | Show Request/estimate → Manual assignment → Job progress → Completion evidence as one focused task, including: An unassigned worker cannot read/close a job; changed estimates need approval. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `field-service:connections` | Backend / integrations | planned; field-service:guide | Evidence or build the promised job-board preset, worker permissions and proof of completion; scope offline/location separately. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `field-service:coverage` | Delivery / runtime owner | planned; field-service:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. First evidence the assumed preset or quote its implementation. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `field-service:acceptance` | QA / client acceptance owner | planned; field-service:preview, field-service:connections, field-service:coverage | Execute and retain expected/actual results. Critical case: An unassigned worker cannot read/close a job; changed estimates need approval. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`, `tests/pairs/preset-qualification/behavior.test.mjs`, `tests/pairs/preset-qualification/boundaries.test.mjs`.

<a id="memberships"></a>

### Member management & recurring billing

ID: `memberships` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Organize plans, renewals, freezes and access entitlements.

**Standard unit:** One membership plan family, one supported billing provider and standard failed-payment states.

**Beyond the unit:** Custom proration, multi-country tax, complex entitlements or additional billing providers.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Member plan → Provider billing → Renewal/failure event → Entitlement update.

**Data authority:** Authoritative subscription/payment state and explicit entitlement rules.

**Next concrete build:** Build provider lifecycle, cancellation/failure and entitlement reconciliation with the one included billing connection.

**Existing starting point**

- Loyalty points are not recurring membership billing.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- One plan family, prices, term, entitlement rules and a supported billing provider.
- Renewal, cancellation, failed-payment and customer-notification policies.
- Test members, staff permissions and any check-in or access-control requirement.

**Current published implementation description**

1. Agree the bounded output: One membership plan family, one supported billing provider and standard failed-payment states. Workflow: Member plan → Provider billing → Renewal/failure event → Entitlement update.
2. Establish the source of truth and required permissions: Authoritative subscription/payment state and explicit entitlement rules.
3. Build provider lifecycle, cancellation/failure and entitlement reconciliation with the one included billing connection.
4. Review the exact failure case in staging: A late renewal cannot restore a later-cancelled entitlement; duplicate events do not award access twice. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Member plan → Provider billing → Renewal/failure event → Entitlement update to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Member plan → Provider billing → Renewal/failure event → Entitlement update as one focused task, including: A late renewal cannot restore a later-cancelled entitlement; duplicate events do not award access twice.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Authoritative subscription/payment state and explicit entitlement rules. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Build provider lifecycle, cancellation/failure and entitlement reconciliation with the one included billing connection.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** Loyalty points are not recurring membership billing.

**Work:** Confirm included foundations, remaining extensions and 4 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: A late renewal cannot restore a later-cancelled entitlement; duplicate events do not award access twice.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **bundled · Checkout & payment integration:** One supported recurring-billing payment connection belongs inside the membership billing unit. Do not add the same payment connection twice.
- **conditional · Front-desk check-in:** If front-desk attendance/eligibility checking is required. Subscription billing does not create a check-in screen.
- **conditional · Door & physical access control:** Only for a named physical access-control integration. Browser entitlements do not operate a door controller by themselves.
- **required · Customer accounts & portal:** If the selected workflow has no compatible existing foundation for this dependency. Already included work or an approved existing system can satisfy this prerequisite.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Test failed renewals, cancellation, proration and access changes against confirmed billing.
2. A late renewal cannot restore a later-cancelled entitlement; duplicate events do not award access twice.
3. Test eligible/ineligible, expired and revoked access using the agreed membership/reward state.
4. Test duplicate/reversal, staff override and unavailable-provider behavior before activation.
5. A late renewal cannot restore a later-cancelled entitlement; duplicate events do not award access twice.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `memberships:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Member plan → Provider billing → Renewal/failure event → Entitlement update to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `memberships:preview` | Frontend / design | planned; memberships:guide | Show Member plan → Provider billing → Renewal/failure event → Entitlement update as one focused task, including: A late renewal cannot restore a later-cancelled entitlement; duplicate events do not award access twice. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `memberships:connections` | Backend / integrations | planned; memberships:guide | Build provider lifecycle, cancellation/failure and entitlement reconciliation with the one included billing connection. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `memberships:coverage` | Delivery / runtime owner | planned; memberships:guide | Confirm included foundations, remaining extensions and 4 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `memberships:acceptance` | QA / client acceptance owner | planned; memberships:preview, memberships:connections, memberships:coverage | Execute and retain expected/actual results. Critical case: A late renewal cannot restore a later-cancelled entitlement; duplicate events do not award access twice. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="check-in"></a>

### Front-desk check-in

ID: `check-in` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Show staff whether an arriving member or guest is eligible.

**Standard unit:** One location and an existing browser/QR check-in flow with an audit event.

**Beyond the unit:** Physical gates, facial biometrics, offline hardware or additional locations.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Scan/lookup → Entitlement check → Dated entry event → Restricted override.

**Data authority:** Membership eligibility and actor-dated entry/override evidence.

**Next concrete build:** Evidence or build the browser/QR preset, accepted entitlement lookup, duplicate handling and override history.

**Existing starting point**

- Front-desk membership check-in is not in the kit.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- One location and the existing browser/QR entry flow.
- Eligibility source, staff override rules and the event history to retain.
- Supported scanner/devices and what staff do when a lookup is unavailable.

**Current published implementation description**

1. Agree the bounded output: One location and an existing browser/QR check-in flow with an audit event. Workflow: Scan/lookup → Entitlement check → Dated entry event → Restricted override.
2. Establish the source of truth and required permissions: Membership eligibility and actor-dated entry/override evidence.
3. Evidence or build the browser/QR preset, accepted entitlement lookup, duplicate handling and override history.
4. Review the exact failure case in staging: An expired member is denied unless a permitted worker records an override; outage leaves a visible fallback. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Scan/lookup → Entitlement check → Dated entry event → Restricted override to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Scan/lookup → Entitlement check → Dated entry event → Restricted override as one focused task, including: An expired member is denied unless a permitted worker records an override; outage leaves a visible fallback.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Membership eligibility and actor-dated entry/override evidence. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Evidence or build the browser/QR preset, accepted entitlement lookup, duplicate handling and override history.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** Front-desk membership check-in is not in the kit.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. First evidence the assumed preset or quote its implementation.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: An expired member is denied unless a permitted worker records an override; outage leaves a visible fallback.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **required · Member management & recurring billing:** If no compatible entitlement source exists. The source of valid/expired membership must be agreed; an existing system may supply it.
- **conditional · Door & physical access control:** Only if check-in should operate physical gates/doors. A browser/QR check is not a hardware safety integration.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Preset not evidenced:** confirm a working compatible board/flow/app shell or quote its implementation before activation.

**Acceptance cases — defined, not claimed executed**

1. Test expired plans, duplicate scans, staff overrides and manual fallback.
2. An expired member is denied unless a permitted worker records an override; outage leaves a visible fallback.
3. Test eligible/ineligible, expired and revoked access using the agreed membership/reward state.
4. Test duplicate/reversal, staff override and unavailable-provider behavior before activation.
5. An expired member is denied unless a permitted worker records an override; outage leaves a visible fallback.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `check-in:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Scan/lookup → Entitlement check → Dated entry event → Restricted override to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `check-in:preview` | Frontend / design | planned; check-in:guide | Show Scan/lookup → Entitlement check → Dated entry event → Restricted override as one focused task, including: An expired member is denied unless a permitted worker records an override; outage leaves a visible fallback. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `check-in:connections` | Backend / integrations | planned; check-in:guide | Evidence or build the browser/QR preset, accepted entitlement lookup, duplicate handling and override history. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `check-in:coverage` | Delivery / runtime owner | planned; check-in:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. First evidence the assumed preset or quote its implementation. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `check-in:acceptance` | QA / client acceptance owner | planned; check-in:preview, check-in:connections, check-in:coverage | Execute and retain expected/actual results. Critical case: An expired member is denied unless a permitted worker records an override; outage leaves a visible fallback. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`, `tests/pairs/preset-qualification/behavior.test.mjs`, `tests/pairs/preset-qualification/boundaries.test.mjs`.

<a id="door-access"></a>

### Door & physical access control

ID: `door-access` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Link approved entitlements to compatible access hardware.

**Standard unit:** One supported access-control vendor, one site and entitlement sync after vendor review.

**Beyond the unit:** Hardware, safety certification, building works or a new physical security controller.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Entitlement → Controller sync → Device decision → Emergency/offline review.

**Data authority:** Vendor controller and site emergency policy; a browser view does not prove a physical opening.

**Next concrete build:** Survey compatible hardware and implement vendor sync/revocation with supervised safety acceptance.

**Existing starting point**

- Physical access-control hardware is not integrated.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- The supported vendor/controller, one site and named hardware specialist.
- Member entitlement source and exactly which doors/times are controlled.
- Emergency/offline behavior, vendor authorization and supervised acceptance arrangements.

**Current published implementation description**

1. Agree the bounded output: One supported access-control vendor, one site and entitlement sync after vendor review. Workflow: Entitlement → Controller sync → Device decision → Emergency/offline review.
2. Establish the source of truth and required permissions: Vendor controller and site emergency policy; a browser view does not prove a physical opening.
3. Survey compatible hardware and implement vendor sync/revocation with supervised safety acceptance.
4. Review the exact failure case in staging: Revocation reaches the right controller; emergency/offline behavior passes supervised site testing. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Entitlement → Controller sync → Device decision → Emergency/offline review to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Entitlement → Controller sync → Device decision → Emergency/offline review as one focused task, including: Revocation reaches the right controller; emergency/offline behavior passes supervised site testing.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Vendor controller and site emergency policy; a browser view does not prove a physical opening. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Survey compatible hardware and implement vendor sync/revocation with supervised safety acceptance.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** Physical access-control hardware is not integrated.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Revocation reaches the right controller; emergency/offline behavior passes supervised site testing.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **required · Member management & recurring billing:** If a new membership/entitlement source is required. Use a compatible existing authority where possible.
- **conditional · Front-desk check-in:** If a staffed front-desk fallback is part of the site. The fallback and emergency/offline procedure need their own acceptance.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Use a device/vendor survey and supervised pilot; test emergency and offline behavior.
2. Revocation reaches the right controller; emergency/offline behavior passes supervised site testing.
3. Test eligible/ineligible, expired and revoked access using the agreed membership/reward state.
4. Test duplicate/reversal, staff override and unavailable-provider behavior before activation.
5. Revocation reaches the right controller; emergency/offline behavior passes supervised site testing.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `door-access:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Entitlement → Controller sync → Device decision → Emergency/offline review to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `door-access:preview` | Frontend / design | planned; door-access:guide | Show Entitlement → Controller sync → Device decision → Emergency/offline review as one focused task, including: Revocation reaches the right controller; emergency/offline behavior passes supervised site testing. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `door-access:connections` | Backend / integrations | planned; door-access:guide | Survey compatible hardware and implement vendor sync/revocation with supervised safety acceptance. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `door-access:coverage` | Delivery / runtime owner | planned; door-access:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `door-access:acceptance` | QA / client acceptance owner | planned; door-access:preview, door-access:connections, door-access:coverage | Execute and retain expected/actual results. Critical case: Revocation reaches the right controller; emergency/offline behavior passes supervised site testing. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="member-mobile"></a>

### Member mobile app: iOS & Android

ID: `member-mobile` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Offer an agreed mobile experience for accounts, bookings and notifications.

**Standard unit:** Existing cross-platform app shell, one brand, up to six standard screens and one backend.

**Beyond the unit:** Custom native product, new backend, offline-first behaviour or app-store acceptance guarantees.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Sign-in → Own member/booking views → Notification/recovery → Store release.

**Data authority:** Backend identity/entitlements and client-owned store accounts.

**Next concrete build:** Select/evidence a real app shell or quote its build; implement scoped backend access, both-platform testing and release.

**Existing starting point**

- A responsive website and browser push are not native iOS/Android apps.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- The supported cross-platform shell, one brand, up to six screens and one backend.
- Client-owned store accounts, privacy text, assets and device support.
- Push/offline requirements, test devices and the release/support owner.

**Current published implementation description**

1. Agree the bounded output: Existing cross-platform app shell, one brand, up to six standard screens and one backend. Workflow: Sign-in → Own member/booking views → Notification/recovery → Store release.
2. Establish the source of truth and required permissions: Backend identity/entitlements and client-owned store accounts.
3. Select/evidence a real app shell or quote its build; implement scoped backend access, both-platform testing and release.
4. Review the exact failure case in staging: A revoked session cannot read cached private views; recovery/push choices work on the supported devices. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Sign-in → Own member/booking views → Notification/recovery → Store release to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Sign-in → Own member/booking views → Notification/recovery → Store release as one focused task, including: A revoked session cannot read cached private views; recovery/push choices work on the supported devices.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Backend identity/entitlements and client-owned store accounts. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Select/evidence a real app shell or quote its build; implement scoped backend access, both-platform testing and release.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** A responsive website and browser push are not native iOS/Android apps.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. First evidence the assumed preset or quote its implementation.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: A revoked session cannot read cached private views; recovery/push choices work on the supported devices.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **required · Customer accounts & portal:** If the supported backend lacks the required own-account/request view. The app shell requires one compatible backend; a new backend is not hidden in the app price.
- **conditional · Member management & recurring billing:** Only if subscription entitlements are a required app feature. Existing permitted membership data can be reused.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Preset not evidenced:** confirm a working compatible board/flow/app shell or quote its implementation before activation.

**Acceptance cases — defined, not claimed executed**

1. Test both platforms, app-store requirements, updates, recovery and push permissions.
2. A revoked session cannot read cached private views; recovery/push choices work on the supported devices.
3. Test eligible/ineligible, expired and revoked access using the agreed membership/reward state.
4. Test duplicate/reversal, staff override and unavailable-provider behavior before activation.
5. A revoked session cannot read cached private views; recovery/push choices work on the supported devices.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `member-mobile:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Sign-in → Own member/booking views → Notification/recovery → Store release to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `member-mobile:preview` | Frontend / design | planned; member-mobile:guide | Show Sign-in → Own member/booking views → Notification/recovery → Store release as one focused task, including: A revoked session cannot read cached private views; recovery/push choices work on the supported devices. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `member-mobile:connections` | Backend / integrations | planned; member-mobile:guide | Select/evidence a real app shell or quote its build; implement scoped backend access, both-platform testing and release. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `member-mobile:coverage` | Delivery / runtime owner | planned; member-mobile:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. First evidence the assumed preset or quote its implementation. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `member-mobile:acceptance` | QA / client acceptance owner | planned; member-mobile:preview, member-mobile:connections, member-mobile:coverage | Execute and retain expected/actual results. Critical case: A revoked session cannot read cached private views; recovery/push choices work on the supported devices. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`, `tests/pairs/preset-qualification/behavior.test.mjs`, `tests/pairs/preset-qualification/boundaries.test.mjs`.

<a id="loyalty"></a>

### Loyalty, rewards & referrals

ID: `loyalty` · In Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Recognize eligible repeat customers using sustainable reward rules.

**Standard unit:** One existing earn rule, one redemption rule and a recorded adjustment history.

**Beyond the unit:** Multiple reward tiers, cash-equivalent balances, complex referrals or fraud operations.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Eligible completed action → One award → Eligible redemption → Reversal/expiry.

**Data authority:** Accepted business event and reward ledger; pilot activation needs approval.

**Next concrete build:** Configure sustainable rules and restricted adjustments; accept disabled, award, redemption and reversal cases before activation.

**Existing starting point**

- Points, stamps and rewards exist as a gated pilot, disabled by default.
- The existing source must still be configured and accepted on the client’s chosen runtime.

**Inputs and responsibilities**

- One earning rule, one redemption rule, expiry and adjustment policy.
- Which actions create or reverse rewards, plus staff authorization.
- A small approved pilot, test customers and clear pause/rollback criteria.

**Current published implementation description**

1. Agree the bounded output: One existing earn rule, one redemption rule and a recorded adjustment history. Workflow: Eligible completed action → One award → Eligible redemption → Reversal/expiry.
2. Establish the source of truth and required permissions: Accepted business event and reward ledger; pilot activation needs approval.
3. Configure sustainable rules and restricted adjustments; accept disabled, award, redemption and reversal cases before activation.
4. Review the exact failure case in staging: The same order awards once; cancellation reverses the permitted reward without duplicate history. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Eligible completed action → One award → Eligible redemption → Reversal/expiry to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Isolated source task sample.** A isolated source task sample is available; complete task/error and live acceptance are separate.

**Work:** Show Eligible completed action → One award → Eligible redemption → Reversal/expiry as one focused task, including: The same order awards once; cancellation reverses the permitted reward without duplicate history.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Accepted business event and reward ledger; pilot activation needs approval. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Configure sustainable rules and restricted adjustments; accept disabled, award, redemption and reversal cases before activation.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**In Broader kit.** Points, stamps and rewards exist as a gated pilot, disabled by default.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: The same order awards once; cancellation reverses the permitted reward without duplicate history.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Customer accounts & portal:** If customers need a new sign-in/reward view beyond the supported foundation. A basic own-account view may already be supplied by Core.
- **conditional · Segmentation & retention workflows:** Only for additional automated segments/campaign rules. The same earn/redemption rule is not charged again.

**Runtime boundary:** Node source-present; PHP source-present. Loyalty and rewards: Points/stamps, reward redemption and order-linked award deduplication; pilot configuration required. Loyalty and rewards: Points/stamps, reward redemption and order-linked award deduplication; pilot configuration required.

**Acceptance cases — defined, not claimed executed**

1. Test eligibility, reversals, expiry and agreed reward costs.
2. The same order awards once; cancellation reverses the permitted reward without duplicate history.
3. Test eligible/ineligible, expired and revoked access using the agreed membership/reward state.
4. Test duplicate/reversal, staff override and unavailable-provider behavior before activation.
5. The same order awards once; cancellation reverses the permitted reward without duplicate history.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `loyalty:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Eligible completed action → One award → Eligible redemption → Reversal/expiry to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `loyalty:preview` | Frontend / design | planned; loyalty:guide | Show Eligible completed action → One award → Eligible redemption → Reversal/expiry as one focused task, including: The same order awards once; cancellation reverses the permitted reward without duplicate history. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `loyalty:connections` | Backend / integrations | planned; loyalty:guide | Configure sustainable rules and restricted adjustments; accept disabled, award, redemption and reversal cases before activation. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `loyalty:coverage` | Delivery / runtime owner | planned; loyalty:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `loyalty:acceptance` | QA / client acceptance owner | planned; loyalty:preview, loyalty:connections, loyalty:coverage | Execute and retain expected/actual results. Critical case: The same order awards once; cancellation reverses the permitted reward without duplicate history. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- node kit `src/lib/loyalty.ts` · SHA-256 `42eea451af9d45914d6262a2f6302e287855903ae0274b1e6e340a7e31ef4024`
- php kit `almachaab-app/src/Loyalty.php` · SHA-256 `59c433cca5da174d72f1d449ac37817f999f476c2ca9105d3f87a7c5d549eb83`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="staff-planning"></a>

### Staff scheduling & time tracking

ID: `staff-planning` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Give teams a clear shift schedule and reviewed time record.

**Standard unit:** One team of up to 20 staff: shifts, recorded hours, one approval and CSV export.

**Beyond the unit:** Legal wage calculations, biometric attendance, complex union rules or multiple payroll jurisdictions.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Scheduled shift → Recorded hours → Authorized approval → Payroll export.

**Data authority:** Dated time records, correction history and approved export period.

**Next concrete build:** Build timetable/time records, permissions, corrections and the agreed payroll export.

**Existing starting point**

- Staff roles do not implement shift scheduling or time tracking.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- One team of up to 20 staff, shifts and the time-recording method.
- Approver, corrections, breaks/time zones and payroll-export fields.
- Visibility permissions, retention and representative shift/time exceptions.

**Current published implementation description**

1. Agree the bounded output: One team of up to 20 staff: shifts, recorded hours, one approval and CSV export. Workflow: Scheduled shift → Recorded hours → Authorized approval → Payroll export.
2. Establish the source of truth and required permissions: Dated time records, correction history and approved export period.
3. Build timetable/time records, permissions, corrections and the agreed payroll export.
4. Review the exact failure case in staging: Workers cannot self-approve protected time; corrections retain a revised approval trail. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Scheduled shift → Recorded hours → Authorized approval → Payroll export to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Scheduled shift → Recorded hours → Authorized approval → Payroll export as one focused task, including: Workers cannot self-approve protected time; corrections retain a revised approval trail.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Dated time records, correction history and approved export period. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Build timetable/time records, permissions, corrections and the agreed payroll export.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** Staff roles do not implement shift scheduling or time tracking.

**Work:** Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Workers cannot self-approve protected time; corrections retain a revised approval trail.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Payroll integration & staff finance:** If approved hours must be exported/imported with a payroll provider. Recording time is not gross-to-net payroll calculation.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Test permissions, time zones, changes, approvals and payroll export.
2. Workers cannot self-approve protected time; corrections retain a revised approval trail.
3. Test staff/approver visibility, protected documents and records belonging to other employees/businesses.
4. Reconcile the agreed export/import or approval sample and verify correction/offboarding behavior.
5. Workers cannot self-approve protected time; corrections retain a revised approval trail.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `staff-planning:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Scheduled shift → Recorded hours → Authorized approval → Payroll export to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `staff-planning:preview` | Frontend / design | planned; staff-planning:guide | Show Scheduled shift → Recorded hours → Authorized approval → Payroll export as one focused task, including: Workers cannot self-approve protected time; corrections retain a revised approval trail. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `staff-planning:connections` | Backend / integrations | planned; staff-planning:guide | Build timetable/time records, permissions, corrections and the agreed payroll export. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `staff-planning:coverage` | Delivery / runtime owner | planned; staff-planning:guide | Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `staff-planning:acceptance` | QA / client acceptance owner | planned; staff-planning:preview, staff-planning:connections, staff-planning:coverage | Execute and retain expected/actual results. Critical case: Workers cannot self-approve protected time; corrections retain a revised approval trail. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="staff-onboarding"></a>

### Staff onboarding & HR records

ID: `staff-onboarding` · Partly in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Organize onboarding tasks and role-appropriate staff records.

**Standard unit:** One onboarding checklist, up to five document types and role-restricted staff records.

**Beyond the unit:** Full HRIS, sensitive case management, large migration or automatic employment-law decisions.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Staff record → Assigned checklist → Restricted documents → Offboarding.

**Data authority:** Authorized employee record, document rights and dated acknowledgements.

**Next concrete build:** Build HR/checklist fields, document access/retention and offboarding beyond staff login roles.

**Existing starting point**

- Staff accounts, basic roles and internal help tools exist as source foundations.
- The kit does not contain a complete HR case/document/onboarding system.

**Inputs and responsibilities**

- The onboarding checklist, up to five document types and responsible people.
- The staff roles, access/retention rules and join/leave events.
- A clean staff list, permission test accounts and the offboarding process.

**Current published implementation description**

1. Define one onboarding checklist, up to five document types and the responsible person for each step.
2. Implement the staff record fields, role-restricted document access and acknowledgement/status history.
3. Configure join/change/leave tasks, expiry/retention and the agreed staff notifications.
4. Test that staff can see only permitted records, required steps can be audited and offboarding removes access without losing required history.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Staff record → Assigned checklist → Restricted documents → Offboarding to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Staff record → Assigned checklist → Restricted documents → Offboarding as one focused task, including: A colleague cannot read restricted documents; leaving revokes intended access and preserves only agreed history.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Authorized employee record, document rights and dated acknowledgements. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Build HR/checklist fields, document access/retention and offboarding beyond staff login roles.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Partly in Broader kit.** Staff accounts, roles and internal help tools exist.

**Work:** Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: A colleague cannot read restricted documents; leaving revokes intended access and preserves only agreed history.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Permissions & security hardening:** If custom roles or additional hardening beyond baseline are required. Basic secure access is part of delivering this workflow, not a fee to remove an unsafe default.
- **conditional · Staff scheduling & time tracking:** If shifts and recorded working hours are also required. Onboarding tasks do not provide scheduling/time tracking.
- **conditional · Payroll integration & staff finance:** If approved timesheet/payslip provider integration is required. An HR document store is not a payroll engine.

**Runtime boundary:** Node source-present; PHP source-present. Admin and staff access: Owner/editor/kitchen roles, scoped permissions and revocable sessions. Admin and staff access: Owner/editor/kitchen roles, scoped permissions and revocable sessions.

**Acceptance cases — defined, not claimed executed**

1. A new staff member follows the agreed checklist with dated actions and ownership.
2. Another employee cannot read restricted documents or approve their own protected step.
3. Role changes/offboarding revoke the intended access and preserve the audit trail.
4. This is not described as full HRIS, payroll calculation or automated employment-law decision making.
5. A colleague cannot read restricted documents; leaving revokes intended access and preserves only agreed history.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `staff-onboarding:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Staff record → Assigned checklist → Restricted documents → Offboarding to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `staff-onboarding:preview` | Frontend / design | planned; staff-onboarding:guide | Show Staff record → Assigned checklist → Restricted documents → Offboarding as one focused task, including: A colleague cannot read restricted documents; leaving revokes intended access and preserves only agreed history. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `staff-onboarding:connections` | Backend / integrations | planned; staff-onboarding:guide | Build HR/checklist fields, document access/retention and offboarding beyond staff login roles. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `staff-onboarding:coverage` | Delivery / runtime owner | planned; staff-onboarding:guide | Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `staff-onboarding:acceptance` | QA / client acceptance owner | planned; staff-onboarding:preview, staff-onboarding:connections, staff-onboarding:coverage | Execute and retain expected/actual results. Critical case: A colleague cannot read restricted documents; leaving revokes intended access and preserves only agreed history. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- node kit `src/lib/staff-access.ts` · SHA-256 `c8087b615556668db6a8ae68826d1f70b5995a25c3df2ba6debe06ddfbbf62ba`
- node kit `src/app/api/admin/staff/route.ts` · SHA-256 `273a740f8fe9709b91303466ee102fb49f30a6f7604af41740495dfe7a38afc9`
- php kit `almachaab-app/src/Auth.php` · SHA-256 `5f3b8523d69c0171120c7a06f190ddf5395ee78fcf009e840321feb7c590e210`
- php kit `almachaab-app/src/Staff.php` · SHA-256 `cbbf4c15e0323e69bce8a8ce43ac0067d1445db93c79119d2208d8f0aabb7898`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="payroll"></a>

### Payroll integration & staff finance

ID: `payroll` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Transfer approved time and pay inputs into a qualified payroll process.

**Standard unit:** One payroll provider/jurisdiction: approved timesheet export and payslip import/access checks.

**Beyond the unit:** Gross-to-net calculation, tax filing, legal payroll responsibility or multiple countries.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Approved time → Payroll provider/reviewer → Reconciled period → Own payslip.

**Data authority:** Qualified payroll authority and approved period; no invented gross-to-net calculation.

**Next concrete build:** Choose a supported jurisdiction/provider and implement the reviewed time export, payslip import and corrections.

**Existing starting point**

- There is no payroll integration in the restaurant kit.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- One payroll provider/jurisdiction and qualified payroll ownership.
- Approved timesheet export and payslip import schemas, periods and identifiers.
- Restricted test data, correction/reconciliation cases and staff document access rules.

**Current published implementation description**

1. Agree the bounded output: One payroll provider/jurisdiction: approved timesheet export and payslip import/access checks. Workflow: Approved time → Payroll provider/reviewer → Reconciled period → Own payslip.
2. Establish the source of truth and required permissions: Qualified payroll authority and approved period; no invented gross-to-net calculation.
3. Choose a supported jurisdiction/provider and implement the reviewed time export, payslip import and corrections.
4. Review the exact failure case in staging: Wrong-period/duplicate imports are held; another employee cannot read the payslip. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Approved time → Payroll provider/reviewer → Reconciled period → Own payslip to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Approved time → Payroll provider/reviewer → Reconciled period → Own payslip as one focused task, including: Wrong-period/duplicate imports are held; another employee cannot read the payslip.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Qualified payroll authority and approved period; no invented gross-to-net calculation. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Choose a supported jurisdiction/provider and implement the reviewed time export, payslip import and corrections.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** There is no payroll integration in the restaurant kit.

**Work:** Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Wrong-period/duplicate imports are held; another employee cannot read the payslip.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **required · Staff scheduling & time tracking:** If approved timesheets do not already exist. The provider integration needs an authorized source, which can be an existing compatible system.
- **conditional · Staff onboarding & HR records:** If restricted staff document/onboarding work is also needed. Payslip access does not imply a complete HR system.
- **required · Accounting system integration:** If the selected workflow has no compatible existing foundation for this dependency. Already included work or an approved existing system can satisfy this prerequisite.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. A qualified local reviewer verifies calculations, filings, permissions and reconciliation.
2. Wrong-period/duplicate imports are held; another employee cannot read the payslip.
3. Test staff/approver visibility, protected documents and records belonging to other employees/businesses.
4. Reconcile the agreed export/import or approval sample and verify correction/offboarding behavior.
5. Wrong-period/duplicate imports are held; another employee cannot read the payslip.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `payroll:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Approved time → Payroll provider/reviewer → Reconciled period → Own payslip to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `payroll:preview` | Frontend / design | planned; payroll:guide | Show Approved time → Payroll provider/reviewer → Reconciled period → Own payslip as one focused task, including: Wrong-period/duplicate imports are held; another employee cannot read the payslip. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `payroll:connections` | Backend / integrations | planned; payroll:guide | Choose a supported jurisdiction/provider and implement the reviewed time export, payslip import and corrections. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `payroll:coverage` | Delivery / runtime owner | planned; payroll:guide | Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `payroll:acceptance` | QA / client acceptance owner | planned; payroll:preview, payroll:connections, payroll:coverage | Execute and retain expected/actual results. Critical case: Wrong-period/duplicate imports are held; another employee cannot read the payslip. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="accounting"></a>

### Accounting system integration

ID: `accounting` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Keep agreed sales, payments and finance records reconciled with accounting.

**Standard unit:** One accounting provider and legal entity, agreed account mappings and a sample reconciliation.

**Beyond the unit:** A new general ledger, statutory reporting, historical repair or multi-entity consolidation.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Approved event → Account/tax mapping → Provider document → Reconciliation/correction.

**Data authority:** Accountant-approved entity/account/tax codes and provider identifiers.

**Next concrete build:** Implement one supported entity/provider adapter, duplicate/correction mapping and a reconciled sample.

**Existing starting point**

- There is no accounting-system sync in the restaurant kit.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- One accounting provider and legal entity with accountant-approved mappings.
- Accounts, tax codes, invoice/payment/correction triggers and direction of sync.
- A sample reconciliation, access permissions and rollback/failure responsibilities.

**Current published implementation description**

1. Agree the bounded output: One accounting provider and legal entity, agreed account mappings and a sample reconciliation. Workflow: Approved event → Account/tax mapping → Provider document → Reconciliation/correction.
2. Establish the source of truth and required permissions: Accountant-approved entity/account/tax codes and provider identifiers.
3. Implement one supported entity/provider adapter, duplicate/correction mapping and a reconciled sample.
4. Review the exact failure case in staging: Replayed sales cannot post twice; correction preserves the approved document relationship. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Approved event → Account/tax mapping → Provider document → Reconciliation/correction to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Approved event → Account/tax mapping → Provider document → Reconciliation/correction as one focused task, including: Replayed sales cannot post twice; correction preserves the approved document relationship.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Accountant-approved entity/account/tax codes and provider identifiers. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Implement one supported entity/provider adapter, duplicate/correction mapping and a reconciled sample.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** There is no accounting-system sync in the restaurant kit.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Replayed sales cannot post twice; correction preserves the approved document relationship.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Invoicing & payment reminders:** If a new invoice-provider workflow is also required. Use the existing authoritative invoicing source when compatible.
- **conditional · Data migration & system handover:** If historical or additional tables need a scoped clean import. A sample connector reconciliation is not historical data repair.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Accountant approves mapping and tax treatment; verify duplicate and correction handling.
2. Replayed sales cannot post twice; correction preserves the approved document relationship.
3. Test staff/approver visibility, protected documents and records belonging to other employees/businesses.
4. Reconcile the agreed export/import or approval sample and verify correction/offboarding behavior.
5. Replayed sales cannot post twice; correction preserves the approved document relationship.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `accounting:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Approved event → Account/tax mapping → Provider document → Reconciliation/correction to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `accounting:preview` | Frontend / design | planned; accounting:guide | Show Approved event → Account/tax mapping → Provider document → Reconciliation/correction as one focused task, including: Replayed sales cannot post twice; correction preserves the approved document relationship. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `accounting:connections` | Backend / integrations | planned; accounting:guide | Implement one supported entity/provider adapter, duplicate/correction mapping and a reconciled sample. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `accounting:coverage` | Delivery / runtime owner | planned; accounting:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `accounting:acceptance` | QA / client acceptance owner | planned; accounting:preview, accounting:connections, accounting:coverage | Execute and retain expected/actual results. Critical case: Replayed sales cannot post twice; correction preserves the approved document relationship. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="expenses"></a>

### Expenses & purchasing approvals

ID: `expenses` · Not in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Route purchases and receipts through an agreed approval process.

**Standard unit:** One expense/purchase request flow, two approval levels and an export.

**Beyond the unit:** Bank execution, complex procurement, audit opinion or multiple entities.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Request/receipt → Threshold routing → Two-level decision → Approved export.

**Data authority:** Original request/receipt, authorized thresholds and actor-dated decisions.

**Next concrete build:** Build receipt access, decision thresholds and the selected accounting/export handoff.

**Existing starting point**

- Expense and purchase approvals are not in the kit.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- One request flow, two approval levels and the purchase/expense fields.
- Thresholds, permitted receipts/documents and an export destination.
- Who may approve, amend or reject their own/other people’s requests.

**Current published implementation description**

1. Agree the bounded output: One expense/purchase request flow, two approval levels and an export. Workflow: Request/receipt → Threshold routing → Two-level decision → Approved export.
2. Establish the source of truth and required permissions: Original request/receipt, authorized thresholds and actor-dated decisions.
3. Build receipt access, decision thresholds and the selected accounting/export handoff.
4. Review the exact failure case in staging: A requester cannot self-approve protected expense; repeated approval cannot export twice. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Request/receipt → Threshold routing → Two-level decision → Approved export to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Request/receipt → Threshold routing → Two-level decision → Approved export as one focused task, including: A requester cannot self-approve protected expense; repeated approval cannot export twice.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Original request/receipt, authorized thresholds and actor-dated decisions. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Build receipt access, decision thresholds and the selected accounting/export handoff.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Not in Broader kit.** Expense and purchase approvals are not in the kit.

**Work:** Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: A requester cannot self-approve protected expense; repeated approval cannot export twice.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Accounting system integration:** If approved expenses must synchronize to accounting. The standard request/approval export can run without bank execution.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Verify approval thresholds, receipt access, duplicate detection and accounting handoff.
2. A requester cannot self-approve protected expense; repeated approval cannot export twice.
3. Test staff/approver visibility, protected documents and records belonging to other employees/businesses.
4. Reconcile the agreed export/import or approval sample and verify correction/offboarding behavior.
5. A requester cannot self-approve protected expense; repeated approval cannot export twice.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `expenses:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Request/receipt → Threshold routing → Two-level decision → Approved export to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `expenses:preview` | Frontend / design | planned; expenses:guide | Show Request/receipt → Threshold routing → Two-level decision → Approved export as one focused task, including: A requester cannot self-approve protected expense; repeated approval cannot export twice. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `expenses:connections` | Backend / integrations | planned; expenses:guide | Build receipt access, decision thresholds and the selected accounting/export handoff. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `expenses:coverage` | Delivery / runtime owner | planned; expenses:guide | Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `expenses:acceptance` | QA / client acceptance owner | planned; expenses:preview, expenses:connections, expenses:coverage | Execute and retain expected/actual results. Critical case: A requester cannot self-approve protected expense; repeated approval cannot export twice. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="migration"></a>

### Data migration & system handover

ID: `migration` · Delivery service · Completion requires the selected scope and evidence.

**Intended result:** Move agreed customer, product and history records with a reversible cutover.

**Standard unit:** One clean source, two tables, up to 5000 rows, mapping, dry run and reconciled import.

**Beyond the unit:** Deduplication research, damaged data, scanned-document extraction or downtime-critical cutover.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Authorized export → Mapping/dry run → Reconciled import → Cutover/rollback.

**Data authority:** Source identifiers, approved mapping, reconciliation totals and recoverable backup.

**Next concrete build:** Specify concrete delivery steps, dry-run reconciliation and restore proof for the bounded two-table unit.

**Existing starting point**

- Data mapping, migration and handover need a scoped delivery process.
- The deliverable is performed for the agreed business; source tools alone do not complete this service.

**Inputs and responsibilities**

- One clean source, two tables and up to 5,000 rows for the configuration unit.
- Field mapping, identifiers, data rights and reconciliation totals.
- Dry-run data, backup/cutover window and a rollback owner.

**Current published implementation description**

1. Agree the bounded output: One clean source, two tables, up to 5000 rows, mapping, dry run and reconciled import. Workflow: Authorized export → Mapping/dry run → Reconciled import → Cutover/rollback.
2. Establish the source of truth and required permissions: Source identifiers, approved mapping, reconciliation totals and recoverable backup.
3. Specify concrete delivery steps, dry-run reconciliation and restore proof for the bounded two-table unit.
4. Review the exact failure case in staging: Failed import leaves the prior system recoverable; mismatched counts/samples remain explicit exceptions. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Authorized export → Mapping/dry run → Reconciled import → Cutover/rollback to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Authorized export → Mapping/dry run → Reconciled import → Cutover/rollback as one focused task, including: Failed import leaves the prior system recoverable; mismatched counts/samples remain explicit exceptions.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Source identifiers, approved mapping, reconciliation totals and recoverable backup. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Specify concrete delivery steps, dry-run reconciliation and restore proof for the bounded two-table unit.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Delivery service.** Data mapping, migration and handover need a scoped delivery process.

**Work:** Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Failed import leaves the prior system recoverable; mismatched counts/samples remain explicit exceptions.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Data sync & business intelligence:** Only when ongoing refresh is required after cutover. A reconciled one-time import is not continuous synchronization.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Dry-run export/import, reconcile counts and sampled records, and prove restore.
2. Failed import leaves the prior system recoverable; mismatched counts/samples remain explicit exceptions.
3. Test source identifiers, mapping, duplicate/retry, failure visibility and the approved direction.
4. Retain source periods/units, explicit unknown values and a manual stop/reconciliation route.
5. Failed import leaves the prior system recoverable; mismatched counts/samples remain explicit exceptions.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `migration:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Authorized export → Mapping/dry run → Reconciled import → Cutover/rollback to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `migration:preview` | Frontend / design | planned; migration:guide | Show Authorized export → Mapping/dry run → Reconciled import → Cutover/rollback as one focused task, including: Failed import leaves the prior system recoverable; mismatched counts/samples remain explicit exceptions. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `migration:connections` | Backend / integrations | planned; migration:guide | Specify concrete delivery steps, dry-run reconciliation and restore proof for the bounded two-table unit. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `migration:coverage` | Delivery / runtime owner | planned; migration:guide | Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `migration:acceptance` | QA / client acceptance owner | planned; migration:preview, migration:connections, migration:coverage | Execute and retain expected/actual results. Critical case: Failed import leaves the prior system recoverable; mismatched counts/samples remain explicit exceptions. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="workflow-automation"></a>

### Cross-system workflow automation

ID: `workflow-automation` · Outside kit scope · Reference only; outside current general AI OS rollout.

**Intended result:** Connect approved events and actions across business tools.

**Standard unit:** One supported system pair and two event actions with retry, duplicate protection and failure logging.

**Beyond the unit:** Unsupported connectors, complex bidirectional sync or unlimited workflow operation.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Authenticated trigger → Approved mapping → Deduplicated action → Receipt/failure owner.

**Data authority:** Source event and exact permitted destination action with durable operation keys.

**Next concrete build:** Keep general orchestration deferred; accept a supported adapter pair, authorization and recovery before execution.

**Existing starting point**

- General cross-system automation is outside this kit review.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- One supported system pair and two event actions.
- Trigger/payload mapping, exact permissions and approval/exception paths.
- Duplicate keys, retry/cost limits and the failure/reconciliation owner.

**Current published implementation description**

1. Agree the bounded output: One supported system pair and two event actions with retry, duplicate protection and failure logging. Workflow: Authenticated trigger → Approved mapping → Deduplicated action → Receipt/failure owner.
2. Establish the source of truth and required permissions: Source event and exact permitted destination action with durable operation keys.
3. Keep general orchestration deferred; accept a supported adapter pair, authorization and recovery before execution.
4. Review the exact failure case in staging: Repeated triggers execute once; ambiguous external results wait for reconciliation instead of blind retry. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Authenticated trigger → Approved mapping → Deduplicated action → Receipt/failure owner to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Authenticated trigger → Approved mapping → Deduplicated action → Receipt/failure owner as one focused task, including: Repeated triggers execute once; ambiguous external results wait for reconciliation instead of blind retry.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Source event and exact permitted destination action with durable operation keys. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Keep general orchestration deferred; accept a supported adapter pair, authorization and recovery before execution.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Outside kit scope.** General cross-system automation is outside this kit review.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Repeated triggers execute once; ambiguous external results wait for reconciliation instead of blind retry.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Data sync & business intelligence:** Only for a separately required reporting/source synchronization output. Two actions and a data warehouse are different scopes.
- **conditional · Support inbox & human handoff:** If exceptions require a new staff queue. The failure owner may use an existing accepted queue instead.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Authenticate callbacks, deduplicate events, cap retries and handle partial failures.
2. Repeated triggers execute once; ambiguous external results wait for reconciliation instead of blind retry.
3. Test source identifiers, mapping, duplicate/retry, failure visibility and the approved direction.
4. Retain source periods/units, explicit unknown values and a manual stop/reconciliation route.
5. Repeated triggers execute once; ambiguous external results wait for reconciliation instead of blind retry.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `workflow-automation:guide` | Product / delivery lead | reference-only; No earlier stage ticket | Use the workflow Authenticated trigger → Approved mapping → Deduplicated action → Receipt/failure owner to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `workflow-automation:preview` | Frontend / design | reference-only; workflow-automation:guide | Show Authenticated trigger → Approved mapping → Deduplicated action → Receipt/failure owner as one focused task, including: Repeated triggers execute once; ambiguous external results wait for reconciliation instead of blind retry. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `workflow-automation:connections` | Backend / integrations | reference-only; workflow-automation:guide | Keep general orchestration deferred; accept a supported adapter pair, authorization and recovery before execution. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `workflow-automation:coverage` | Delivery / runtime owner | reference-only; workflow-automation:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `workflow-automation:acceptance` | QA / client acceptance owner | reference-only; workflow-automation:preview, workflow-automation:connections, workflow-automation:coverage | Execute and retain expected/actual results. Critical case: Repeated triggers execute once; ambiguous external results wait for reconciliation instead of blind retry. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/webhook-delivery.ts` · SHA-256 `7584b0fa2df055635d028fb35130d10d865a46eb870310589a7e730477c1cce7`
- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="analytics"></a>

### Attribution & reporting dashboard

ID: `analytics` · Partly in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Show dated enquiry and conversion evidence alongside known measurement gaps.

**Standard unit:** One standard dashboard, up to five metrics and three agreed conversion events.

**Beyond the unit:** Causal attribution, cross-device identity, data warehouse design or bespoke analytics.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Authorized property/export → Dated metric/event → Dashboard → Reviewed comparison.

**Data authority:** Correct business/property, units and period; missing data remains unknown.

**Next concrete build:** Build the five-metric report, refresh mappings, consent/events and source/property isolation.

**Existing starting point**

- The kit has website measurement/configuration foundations.
- Business OS has separate owner-data connectors/evidence records; a client reporting dashboard and trusted event configuration still need setup and acceptance.

**Inputs and responsibilities**

- The correct owner-authorized GA4/GSC properties or dated exports.
- Up to five dashboard metrics and three agreed conversion events.
- Consent choices, periods, currency/time zone and how genuine enquiries are identified.

**Current published implementation description**

1. Confirm the correct owner-authorized properties or dated exports and up to three conversion events.
2. Define up to five metrics with units, time period, currency/time zone and consent-dependent behavior.
3. Configure the agreed standard dashboard and import/refresh mappings, keeping missing observations unknown.
4. Test event duplication, property/business isolation and comparison periods; hand over what each metric does and does not establish.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Authorized property/export → Dated metric/event → Dashboard → Reviewed comparison to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Configuration walkthrough.** A configuration walkthrough is available; complete task/error and live acceptance are separate.

**Work:** Show Authorized property/export → Dated metric/event → Dashboard → Reviewed comparison as one focused task, including: Duplicate events do not count twice; foreign-property data is denied and missing periods stay unknown.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Correct business/property, units and period; missing data remains unknown. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Build the five-metric report, refresh mappings, consent/events and source/property isolation.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Partly in Broader kit.** Website measurement configuration is a foundation.

**Work:** Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Duplicate events do not count twice; foreign-property data is denied and missing periods stay unknown.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Website design & rebuild:** If event instrumentation needs site changes not covered by a compatible foundation. Use the existing approved site where possible.
- **conditional · Data sync & business intelligence:** If multiple external sources need an ongoing refresh beyond the standard dashboard. A reporting view alone does not create an arbitrary data warehouse.
- **conditional · Consent, preferences & retention:** If tracking preferences/retention need additional implementation. Use the owner-approved configuration before collecting consent-dependent data.

**Runtime boundary:** Node source-present; PHP source-present. Business configuration: Site identity, opening hours, currency, tax and external ordering links. Business configuration: Site identity, opening hours, currency, tax and external ordering links.

**Acceptance cases — defined, not claimed executed**

1. Data belongs to the confirmed business/property and the displayed observation period is explicit.
2. The agreed events fire once and reconcile with the source sample.
3. Missing data is unknown; impressions are not global demand and correlation is not causal attribution.
4. The owner can trace each dashboard value to its permitted source and refresh date.
5. Duplicate events do not count twice; foreign-property data is denied and missing periods stay unknown.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `analytics:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Authorized property/export → Dated metric/event → Dashboard → Reviewed comparison to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `analytics:preview` | Frontend / design | planned; analytics:guide | Show Authorized property/export → Dated metric/event → Dashboard → Reviewed comparison as one focused task, including: Duplicate events do not count twice; foreign-property data is denied and missing periods stay unknown. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `analytics:connections` | Backend / integrations | planned; analytics:guide | Build the five-metric report, refresh mappings, consent/events and source/property isolation. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `analytics:coverage` | Delivery / runtime owner | planned; analytics:guide | Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `analytics:acceptance` | QA / client acceptance owner | planned; analytics:preview, analytics:connections, analytics:coverage | Execute and retain expected/actual results. Critical case: Duplicate events do not count twice; foreign-property data is denied and missing periods stay unknown. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/google-analytics-connections.ts` · SHA-256 `0d0ec455c02b6ba8be54b729012163241512233b8f98a24702547f6244ab8446`
- `lib/google-search-console-connections.ts` · SHA-256 `e1304c7fb2ea662bc763536d0df5c4826c59450b521c156321b9ae822416783b`
- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- node kit `src/lib/settings.ts` · SHA-256 `f25a8927a758d3f076a003dce21c875e1a1df9e1ee9155601cb9ac41b4988e28`
- node kit `src/lib/business-content.ts` · SHA-256 `a0a9f89fe5fd42e82a4b422749a75e62609c737bd0ae3770a2f11d4b8ce482b0`
- php kit `almachaab-app/src/Settings.php` · SHA-256 `0db9e444f4975b34a25a2522e7a9b1375081af23a02ddb2961567b15c11ae1ad`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="customer-retention"></a>

### Segmentation & retention workflows

ID: `customer-retention` · Partly in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Review eligible customer groups and approve useful follow-ups.

**Standard unit:** Three additional deterministic segments/retention rules on already available data.

**Beyond the unit:** New messaging channels, source cleanup or workflows already charged under another module.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Recorded condition → Eligible segment → Approved follow-up/reward → Suppression/outcome.

**Data authority:** Recorded condition and current permission/reward authority; no invented commercial uplift.

**Next concrete build:** Build three additional rules and accepted channel/reward bindings with suppression, reversal and durable outcomes.

**Existing starting point**

- Gated loyalty and opt-in push/customer segmentation foundations exist.
- The restaurant marketing email path remains blocked pending eligibility/unsubscribe work; the agency’s contact log is not an automated customer campaign.

**Inputs and responsibilities**

- Three deterministic segment/retention rules using data already available.
- Eligibility, timing, reward/message content and pause conditions.
- Suppression/unsubscribe evidence, chosen channels and outcome measurements.

**Current published implementation description**

1. Define three additional deterministic segment/retention rules on data already available.
2. Specify eligibility, timing, message/reward, pause conditions and the intended human approval.
3. Connect only the selected accepted channels and enforce consent, suppression, duplicate/retry and cost limits.
4. Test qualifying/nonqualifying customers, opt-out and reversal/cancellation cases; report actual delivery and available outcomes without inventing uplift.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Recorded condition → Eligible segment → Approved follow-up/reward → Suppression/outcome to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Related foundation sample.** The frame shows a related customer/dormant-customer foundation, not the full promised workflow.

**Work:** Show Recorded condition → Eligible segment → Approved follow-up/reward → Suppression/outcome as one focused task, including: Opt-out/cancellation prevents follow-up; replay cannot send or award twice.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Recorded condition and current permission/reward authority; no invented commercial uplift. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Build three additional rules and accepted channel/reward bindings with suppression, reversal and durable outcomes.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Partly in Broader kit.** Gated loyalty and opt-in push follow-up exist.

**Work:** Confirm included foundations, remaining extensions and 5 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Opt-out/cancellation prevents follow-up; replay cannot send or award twice.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Email campaigns & automation:** If email journeys are chosen and no accepted sending adapter exists. Reuse the same approved journey; do not charge the identical automation twice.
- **required · Consent, preferences & retention:** Required where eligibility, unsubscribe or suppression is incomplete. The rule must fail closed for an ineligible recipient.
- **conditional · Loyalty, rewards & referrals:** If the rules award/reverse points, stamps or rewards. The optional loyalty pilot needs accepted business rules before activation.
- **conditional · SMS campaigns & reminders:** Only if SMS is a selected channel. Destination, template, opt-out and provider charges require separate acceptance.
- **required · Unified CRM & sales pipeline:** If the selected workflow has no compatible existing foundation for this dependency. Already included work or an approved existing system can satisfy this prerequisite.

**Runtime boundary:** Node limited; PHP limited. Dormant-customer follow-up: Loyalty pilot gate; push workflow exists. Marketing email is off until the owner switches it on: consent checked at send time, one-click unsubscribe, suppression list, dry run and approval. Not yet tried against a real mail provider. Loyalty and rewards: Points/stamps, reward redemption and order-linked award deduplication; pilot configuration required. Browser push: Owner/customer subscriptions and VAPID delivery. Dormant-customer follow-up: Same loyalty/push restriction; marketing email works as in Node, off until the owner switches it on. Loyalty and rewards: Points/stamps, reward redemption and order-linked award deduplication; pilot configuration required. Browser push: Owner/customer subscriptions and VAPID delivery.

**Acceptance cases — defined, not claimed executed**

1. Each customer enters the intended rule from a recorded event/data condition.
2. Opt-out, suppression and cancellations prevent inappropriate follow-up or reward.
3. Retries do not send/award twice, and an owner can pause the rule.
4. Segment logic, source dates and genuine delivery/outcome receipts remain inspectable.
5. Opt-out/cancellation prevents follow-up; replay cannot send or award twice.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `customer-retention:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Recorded condition → Eligible segment → Approved follow-up/reward → Suppression/outcome to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `customer-retention:preview` | Frontend / design | planned; customer-retention:guide | Show Recorded condition → Eligible segment → Approved follow-up/reward → Suppression/outcome as one focused task, including: Opt-out/cancellation prevents follow-up; replay cannot send or award twice. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `customer-retention:connections` | Backend / integrations | planned; customer-retention:guide | Build three additional rules and accepted channel/reward bindings with suppression, reversal and durable outcomes. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `customer-retention:coverage` | Delivery / runtime owner | planned; customer-retention:guide | Confirm included foundations, remaining extensions and 5 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `customer-retention:acceptance` | QA / client acceptance owner | planned; customer-retention:preview, customer-retention:connections, customer-retention:coverage | Execute and retain expected/actual results. Critical case: Opt-out/cancellation prevents follow-up; replay cannot send or award twice. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- node kit `src/lib/push.ts` · SHA-256 `5d1ae697fe3557569475f4298da9adc8f43f8cbdf45ffc98bb41c3bc227b6355`
- node kit `src/lib/client-outbox.ts` · SHA-256 `b712d1733b0910d28a63e9085c47cf85cbd0bce8b727178125d38ce80109789e`
- node kit `src/lib/loyalty.ts` · SHA-256 `42eea451af9d45914d6262a2f6302e287855903ae0274b1e6e340a7e31ef4024`
- node kit `src/lib/crm.ts` · SHA-256 `996bc4fdf33cd640408b08d9b6f546a51d55adfdde0f5c18a0eb25e7c46f36b2`
- node kit `src/lib/customers.ts` · SHA-256 `31fb18bd06d440c2da5a73ef955c6c98c5f8eeac7c7e6e497756d18aa5dc27bb`
- node kit `src/app/api/admin/crm/winback/route.ts` · SHA-256 `05d2b9937bef52cb6c0176d22f0f8eaee2d5f18db891b357d8675f283df97fd7`
- php kit `almachaab-app/src/Push.php` · SHA-256 `34b1f15bd847c60be50b4551406bf9c8e448b7ccdd9c40ab0f566c929c59cec1`
- php kit `almachaab-app/src/Outbox.php` · SHA-256 `320e8b313ad91eb7d5cd65baf708ab3426abec9c6adc229a99b5f7ffe1807168`
- php kit `almachaab-app/src/Loyalty.php` · SHA-256 `59c433cca5da174d72f1d449ac37817f999f476c2ca9105d3f87a7c5d549eb83`
- php kit `almachaab-app/src/Customers.php` · SHA-256 `ce80ef8a8f3b8f00ac4a05b2b2b9e9efc1c505b0227bc4959f1aaa64fb11aa73`
- php kit `almachaab-app/src/Loyalty.php` · SHA-256 `59c433cca5da174d72f1d449ac37817f999f476c2ca9105d3f87a7c5d549eb83`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="data-sync"></a>

### Data sync & business intelligence

ID: `data-sync` · Outside kit scope · Reference only; outside current general AI OS rollout.

**Intended result:** Keep selected systems and dashboards aligned with a declared data authority.

**Standard unit:** Two existing sources, scheduled one-way sync and one standard report model.

**Beyond the unit:** Streaming platform, arbitrary two-way replication or a custom enterprise data warehouse.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Authoritative rows → Incremental mapping → Destination projection → Reconciliation.

**Data authority:** Field authority, stable IDs, correction/deletion rules and refresh cursor.

**Next concrete build:** Keep general sync deferred; accept a supported bounded one-way pair with correction/deletion propagation.

**Existing starting point**

- General system synchronization is outside this restaurant kit review.
- This is a separately reviewed implementation. No live installation or provider acceptance is implied by its catalogue entry.

**Inputs and responsibilities**

- Two supported sources, their authoritative fields and permitted purpose.
- A scheduled one-way mapping and standard reporting model.
- Refresh limits, duplicate identifiers, correction/deletion behavior and a failure owner.

**Current published implementation description**

1. Agree the bounded output: Two existing sources, scheduled one-way sync and one standard report model. Workflow: Authoritative rows → Incremental mapping → Destination projection → Reconciliation.
2. Establish the source of truth and required permissions: Field authority, stable IDs, correction/deletion rules and refresh cursor.
3. Keep general sync deferred; accept a supported bounded one-way pair with correction/deletion propagation.
4. Review the exact failure case in staging: Replay is idempotent; an old refresh cannot restore an upstream-deleted record. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Authoritative rows → Incremental mapping → Destination projection → Reconciliation to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Authoritative rows → Incremental mapping → Destination projection → Reconciliation as one focused task, including: Replay is idempotent; an old refresh cannot restore an upstream-deleted record.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Field authority, stable IDs, correction/deletion rules and refresh cursor. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Keep general sync deferred; accept a supported bounded one-way pair with correction/deletion propagation.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Outside kit scope.** General system synchronization is outside this restaurant kit review.

**Work:** Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Replay is idempotent; an old refresh cannot restore an upstream-deleted record.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Attribution & reporting dashboard:** If a new reporting dashboard is needed in addition to the agreed standard report model. Do not bill the same standard report twice.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Test conflict rules, deletions, replay, permissions and reconciliation.
2. Replay is idempotent; an old refresh cannot restore an upstream-deleted record.
3. Test source identifiers, mapping, duplicate/retry, failure visibility and the approved direction.
4. Retain source periods/units, explicit unknown values and a manual stop/reconciliation route.
5. Replay is idempotent; an old refresh cannot restore an upstream-deleted record.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `data-sync:guide` | Product / delivery lead | reference-only; No earlier stage ticket | Use the workflow Authoritative rows → Incremental mapping → Destination projection → Reconciliation to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `data-sync:preview` | Frontend / design | reference-only; data-sync:guide | Show Authoritative rows → Incremental mapping → Destination projection → Reconciliation as one focused task, including: Replay is idempotent; an old refresh cannot restore an upstream-deleted record. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `data-sync:connections` | Backend / integrations | reference-only; data-sync:guide | Keep general sync deferred; accept a supported bounded one-way pair with correction/deletion propagation. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `data-sync:coverage` | Delivery / runtime owner | reference-only; data-sync:guide | Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `data-sync:acceptance` | QA / client acceptance owner | reference-only; data-sync:preview, data-sync:connections, data-sync:coverage | Execute and retain expected/actual results. Critical case: Replay is idempotent; an old refresh cannot restore an upstream-deleted record. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="hosting"></a>

### Hosting, domains & deployment

ID: `hosting` · Delivery service · Completion requires the selected scope and evidence.

**Intended result:** Operate the selected runtime on a compatible host with a repeatable release process.

**Standard unit:** Managed basic hosting within an agreed resource allowance, daily backup with seven-day retention and health alerts.

**Beyond the unit:** Domain purchase/renewal, heavy resources, content changes or high-availability infrastructure.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Client-owned host/domain → Staged release → Health check → Monitor/rollback.

**Data authority:** Selected build/version and actual domain, storage and health evidence.

**Next concrete build:** Agree allowances, basic backup/alerts and verify domain, durable storage, scheduler and rollback on the intended host.

**Existing starting point**

- Hosting and deployment are services with runtime-specific requirements.
- The deliverable is performed for the agreed business; source tools alone do not complete this service.

**Inputs and responsibilities**

- Supported runtime, client-owned domain/account and expected resource usage.
- DNS/deployment access, release window and monitoring contact.
- The agreed hosting allowance, backup responsibility and renewal/overage policy.

**Current published implementation description**

1. Agree the bounded output: Managed basic hosting within an agreed resource allowance, daily backup with seven-day retention and health alerts. Workflow: Client-owned host/domain → Staged release → Health check → Monitor/rollback.
2. Establish the source of truth and required permissions: Selected build/version and actual domain, storage and health evidence.
3. Agree allowances, basic backup/alerts and verify domain, durable storage, scheduler and rollback on the intended host.
4. Review the exact failure case in staging: Failed health check blocks promotion; rollback preserves database/uploads/key. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Client-owned host/domain → Staged release → Health check → Monitor/rollback to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Client-owned host/domain → Staged release → Health check → Monitor/rollback as one focused task, including: Failed health check blocks promotion; rollback preserves database/uploads/key.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Selected build/version and actual domain, storage and health evidence. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Agree allowances, basic backup/alerts and verify domain, durable storage, scheduler and rollback on the intended host.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Delivery service.** Hosting and deployment are services with runtime-specific requirements.

**Work:** Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Failed health check blocks promotion; rollback preserves database/uploads/key.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Backups, restore & recovery:** Only for enhanced retention and scheduled recovery beyond the basic hosting allowance. An initial recoverable handover backup remains baseline delivery.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Verify domains, HTTPS, environment isolation, health checks and rollback.
2. Failed health check blocks promotion; rollback preserves database/uploads/key.
3. Record the named operator, service window, limits and actual evidence of the agreed check/exercise.
4. Test permissions, failure/escalation and recovery appropriate to the selected service; record open gaps.
5. Failed health check blocks promotion; rollback preserves database/uploads/key.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `hosting:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Client-owned host/domain → Staged release → Health check → Monitor/rollback to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `hosting:preview` | Frontend / design | planned; hosting:guide | Show Client-owned host/domain → Staged release → Health check → Monitor/rollback as one focused task, including: Failed health check blocks promotion; rollback preserves database/uploads/key. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `hosting:connections` | Backend / integrations | planned; hosting:guide | Agree allowances, basic backup/alerts and verify domain, durable storage, scheduler and rollback on the intended host. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `hosting:coverage` | Delivery / runtime owner | planned; hosting:guide | Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `hosting:acceptance` | QA / client acceptance owner | planned; hosting:preview, hosting:connections, hosting:coverage | Execute and retain expected/actual results. Critical case: Failed health check blocks promotion; rollback preserves database/uploads/key. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- `lib/client-project-builder.ts` · SHA-256 `65059611dd003091148a7eff00d1be047550fb4b57d270a0b96407ab566d0cf9`
- `lib/client-runtime-packages.ts` · SHA-256 `75954654616f74d7bc7c31fb8295e92029ec621da089a6added820e236d2ff97`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="backups"></a>

### Backups, restore & recovery

ID: `backups` · Delivery service · Completion requires the selected scope and evidence.

**Intended result:** Retain recoverable copies of agreed application data and configuration.

**Standard unit:** Enhanced backup policy: 30-day retention and one scheduled restore exercise per quarter.

**Beyond the unit:** Large storage, long-term archive, stronger recovery objectives or repeated client-caused restores.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Consistent snapshot → Protected retention → Isolated restore → Reconciled recovery.

**Data authority:** Actual backup bytes, key ownership and measured restore result.

**Next concrete build:** Configure enhanced retention/storage and perform a safe restore exercise with evidence and exceptions.

**Existing starting point**

- A backup configuration and successful restore drill must be agreed and verified.
- The deliverable is performed for the agreed business; source tools alone do not complete this service.

**Inputs and responsibilities**

- The database/files, storage location and agreed retention.
- Recovery objectives, encryption/access ownership and restore schedule.
- A safe restore target and named person who signs off the recovery exercise.

**Current published implementation description**

1. Agree the bounded output: Enhanced backup policy: 30-day retention and one scheduled restore exercise per quarter. Workflow: Consistent snapshot → Protected retention → Isolated restore → Reconciled recovery.
2. Establish the source of truth and required permissions: Actual backup bytes, key ownership and measured restore result.
3. Configure enhanced retention/storage and perform a safe restore exercise with evidence and exceptions.
4. Review the exact failure case in staging: A backup-success flag alone cannot pass recovery; sampled records/files must restore with the right key. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Consistent snapshot → Protected retention → Isolated restore → Reconciled recovery to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Consistent snapshot → Protected retention → Isolated restore → Reconciled recovery as one focused task, including: A backup-success flag alone cannot pass recovery; sampled records/files must restore with the right key.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Actual backup bytes, key ownership and measured restore result. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Configure enhanced retention/storage and perform a safe restore exercise with evidence and exceptions.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Delivery service.** A backup configuration and successful restore drill must be agreed and verified.

**Work:** Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: A backup-success flag alone cannot pass recovery; sampled records/files must restore with the right key.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Hosting, domains & deployment:** If a supported safe storage/restore target is not available. Client-owned compatible hosting can satisfy this prerequisite.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Complete a restore drill and document retention, encryption and recovery targets.
2. A backup-success flag alone cannot pass recovery; sampled records/files must restore with the right key.
3. Record the named operator, service window, limits and actual evidence of the agreed check/exercise.
4. Test permissions, failure/escalation and recovery appropriate to the selected service; record open gaps.
5. A backup-success flag alone cannot pass recovery; sampled records/files must restore with the right key.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `backups:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Consistent snapshot → Protected retention → Isolated restore → Reconciled recovery to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `backups:preview` | Frontend / design | planned; backups:guide | Show Consistent snapshot → Protected retention → Isolated restore → Reconciled recovery as one focused task, including: A backup-success flag alone cannot pass recovery; sampled records/files must restore with the right key. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `backups:connections` | Backend / integrations | planned; backups:guide | Configure enhanced retention/storage and perform a safe restore exercise with evidence and exceptions. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `backups:coverage` | Delivery / runtime owner | planned; backups:guide | Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `backups:acceptance` | QA / client acceptance owner | planned; backups:preview, backups:connections, backups:coverage | Execute and retain expected/actual results. Critical case: A backup-success flag alone cannot pass recovery; sampled records/files must restore with the right key. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="access-security"></a>

### Permissions & security hardening

ID: `access-security` · Partly in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Restrict access by role and improve the agreed security controls.

**Standard unit:** Review/remediate up to three roles, secrets configuration and one security checklist.

**Beyond the unit:** Penetration testing, certification, SSO or new authorisation architecture; baseline security is already included.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Role/action matrix → Server permission → Revocation/recovery → Evidence/gaps.

**Data authority:** Server membership/business/record authority and secure secret storage.

**Next concrete build:** Review/remediate the scoped roles on the intended client/host; baseline security is not withheld or double-billed.

**Existing starting point**

- Roles, sessions, customer ownership checks and encrypted settings are source foundations.
- Source controls do not establish a configured, client-specific hardening review or independent penetration test.

**Inputs and responsibilities**

- The current users, up to three roles and their necessary permissions.
- Authentication/session/secret configuration and sensitive data boundaries.
- Representative forbidden actions, recovery access and an owner who approves changes.

**Current published implementation description**

1. Document up to three roles and the required record/actions matrix for the chosen deployment.
2. Review authentication, sessions, secret placement and the actual account/business boundaries.
3. Remediate the agreed gaps, verify denied actions server-side and document recovery/offboarding.
4. Record the checks and remaining risks with an access owner. New SSO/authorization architecture or penetration testing needs its own scope.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Role/action matrix → Server permission → Revocation/recovery → Evidence/gaps to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Role/action matrix → Server permission → Revocation/recovery → Evidence/gaps as one focused task, including: An old grant/session or guessed ID cannot retain access after revocation.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Server membership/business/record authority and secure secret storage. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Review/remediate the scoped roles on the intended client/host; baseline security is not withheld or double-billed.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Partly in Broader kit.** Roles, sessions and encrypted settings are source foundations.

**Work:** Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: An old grant/session or guessed ID cannot retain access after revocation.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Customer accounts & portal:** If a new customer sign-in/recovery lifecycle is required. Hardening an existing account system is different from creating one.
- **conditional · Staff onboarding & HR records:** If staff join/leave/checklist/document workflows are required. Access rules alone do not deliver the HR workflow.
- **conditional · Backups, restore & recovery:** If enhanced ongoing recovery exercises are required after the initial handover. The initial recoverable backup remains part of delivering working software.

**Runtime boundary:** Node source-present; PHP source-present. Admin and staff access: Owner/editor/kitchen roles, scoped permissions and revocable sessions. Customer accounts: Password accounts, customer sessions and own-order history. Admin and staff access: Owner/editor/kitchen roles, scoped permissions and revocable sessions. Customer accounts: Password accounts, customer sessions and own-order history.

**Acceptance cases — defined, not claimed executed**

1. A viewer cannot mutate or approve; an assigned operator cannot read another business/project.
2. Revoked/expired grants stop working and cannot bypass the underlying business scope.
3. Secrets are absent from public responses/client bundles and privileged provider actions retain their own approval.
4. Recovery and emergency ownership are demonstrated for the intended host; secure baseline delivery is never withheld to sell this add-on.
5. An old grant/session or guessed ID cannot retain access after revocation.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `access-security:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Role/action matrix → Server permission → Revocation/recovery → Evidence/gaps to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `access-security:preview` | Frontend / design | planned; access-security:guide | Show Role/action matrix → Server permission → Revocation/recovery → Evidence/gaps as one focused task, including: An old grant/session or guessed ID cannot retain access after revocation. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `access-security:connections` | Backend / integrations | planned; access-security:guide | Review/remediate the scoped roles on the intended client/host; baseline security is not withheld or double-billed. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `access-security:coverage` | Delivery / runtime owner | planned; access-security:guide | Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `access-security:acceptance` | QA / client acceptance owner | planned; access-security:preview, access-security:connections, access-security:coverage | Execute and retain expected/actual results. Critical case: An old grant/session or guessed ID cannot retain access after revocation. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- `lib/access.ts` · SHA-256 `4e82ef19d2ee2b61aaa7870b10918018266be4ebe033f53c3777596eff89ddac`
- `lib/request-auth-policy.ts` · SHA-256 `47b6a59e22dbe6ceef96479ac7cf955afab570ed4074c09f437eb2c97cfa0260`
- `lib/project-operations.ts` · SHA-256 `59a4590a81e7e2820508abc92f32ff5e4b564972e36231510f2698da0d6be1db`
- node kit `src/lib/staff-access.ts` · SHA-256 `c8087b615556668db6a8ae68826d1f70b5995a25c3df2ba6debe06ddfbbf62ba`
- node kit `src/app/api/admin/staff/route.ts` · SHA-256 `273a740f8fe9709b91303466ee102fb49f30a6f7604af41740495dfe7a38afc9`
- node kit `src/lib/userauth.ts` · SHA-256 `6bba15c2e953b3a96cfc3220183bde63ef98ebf5f42e36a28c25d472954b3538`
- node kit `src/lib/order-access.ts` · SHA-256 `46738a4dd79a20299ffa1b08337728b29cc5e27b52bd19070e077c607e926ead`
- php kit `almachaab-app/src/Auth.php` · SHA-256 `5f3b8523d69c0171120c7a06f190ddf5395ee78fcf009e840321feb7c590e210`
- php kit `almachaab-app/src/Staff.php` · SHA-256 `cbbf4c15e0323e69bce8a8ce43ac0067d1445db93c79119d2208d8f0aabb7898`
- php kit `almachaab-app/src/UserAuth.php` · SHA-256 `407c9d96466a213f84e66a2944e97148d90461d155b92638cf1912206b090d32`
- php kit `almachaab-app/src/Api/CustomerApi.php` · SHA-256 `44872c9cf7b55e24ee6aabdb65b8cbd362d8939fb1cfc376a2936b05568f26f5`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="payment-security"></a>

### Payment security & reconciliation

ID: `payment-security` · Partly in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Keep payment credentials out of the app and verify payment state transitions.

**Standard unit:** One existing payment flow: duplicate/refund checks, provider-event audit and one settlement sample.

**Beyond the unit:** PCI certification, legal compliance guarantee, chargeback staffing or a new ledger.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Provider event → Payment/order state → Refund/dispute audit → Settlement sample.

**Data authority:** Verified provider identifiers and reconciled settlement, separating provider/application duties.

**Next concrete build:** Complete bounded event/refund/reconciliation review and remediation; this is not PCI certification.

**Existing starting point**

- The Node payment foundation includes gateway checks and payment-state handling.
- PHP gateway parity and actual merchant reconciliation are not established by those source files.

**Inputs and responsibilities**

- The existing payment flow/provider, transaction IDs and event history.
- Duplicate, refund and settlement samples plus the finance/reconciliation owner.
- Provider responsibilities, exception handling and the independently reviewed scope.

**Current published implementation description**

1. Select one existing payment flow and document provider vs. application responsibilities.
2. Review duplicate/webhook, cancellation, refund and provider-event audit behavior using controlled cases.
3. Reconcile a real authorized settlement sample with the named finance owner and record exceptions.
4. Deliver the bounded review/remediation evidence and remaining provider/operational work; do not label it PCI certification or legal assurance.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Provider event → Payment/order state → Refund/dispute audit → Settlement sample to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Provider event → Payment/order state → Refund/dispute audit → Settlement sample as one focused task, including: An old event cannot undo a later refund/cancellation; settlement exceptions remain unresolved until checked.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Verified provider identifiers and reconciled settlement, separating provider/application duties. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Complete bounded event/refund/reconciliation review and remediation; this is not PCI certification.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Partly in Broader kit.** Node gateway checks exist; PHP parity and operational reconciliation remain open.

**Work:** Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: An old event cannot undo a later refund/cancellation; settlement exceptions remain unresolved until checked.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **required · Checkout & payment integration:** Required if there is no compatible existing payment flow to review. One supported payment integration must exist; baseline duplicate/webhook checks belong to it.
- **conditional · Accounting system integration:** If settlement must reconcile into an accounting platform. A payment review does not itself install an accountant-approved external mapping.
- **conditional · Invoicing & payment reminders:** If invoice/status and reminder reconciliation is also requested. Gateway transaction records and statutory invoices are different outputs.

**Runtime boundary:** Node source-present; PHP adapter-required. Online payments: Stripe checkout/webhook verification and PayPal create/capture helpers; provider setup and concurrency checks still required. Online payments: Public payment config disables Stripe and PayPal; no checkout/webhook implementation in this PHP package.

**Acceptance cases — defined, not claimed executed**

1. Repeated/late events cannot create duplicate payment or fulfilment.
2. Refund/cancellation records agree with the provider and the application state.
3. The agreed settlement sample reconciles or has explicit unresolved exceptions.
4. No card data, live charge or provider activation occurs merely by selecting this service.
5. An old event cannot undo a later refund/cancellation; settlement exceptions remain unresolved until checked.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `payment-security:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Provider event → Payment/order state → Refund/dispute audit → Settlement sample to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `payment-security:preview` | Frontend / design | planned; payment-security:guide | Show Provider event → Payment/order state → Refund/dispute audit → Settlement sample as one focused task, including: An old event cannot undo a later refund/cancellation; settlement exceptions remain unresolved until checked. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `payment-security:connections` | Backend / integrations | planned; payment-security:guide | Complete bounded event/refund/reconciliation review and remediation; this is not PCI certification. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `payment-security:coverage` | Delivery / runtime owner | planned; payment-security:guide | Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `payment-security:acceptance` | QA / client acceptance owner | planned; payment-security:preview, payment-security:connections, payment-security:coverage | Execute and retain expected/actual results. Critical case: An old event cannot undo a later refund/cancellation; settlement exceptions remain unresolved until checked. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- node kit `src/lib/payments.ts` · SHA-256 `0e24541bc3920c5406a1e67d1749a367dbe56ba50339f156cd2b196ff0c7e84e`
- node kit `src/lib/checkout.ts` · SHA-256 `dbb9c82f1a68931836cf4921c0fc6272dcd4a85aea9ecfab246870f9d946558f`
- php kit `almachaab-app/src/Api/PublicApi.php` · SHA-256 `2d3313d9855437f39c6209f34f237ed9aca1b84a3185d46f57aa9f1c423f70fb`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="consent"></a>

### Consent, preferences & retention

ID: `consent` · Partly in Broader kit · Completion requires the selected scope and evidence.

**Intended result:** Record communication preferences and apply agreed retention and deletion rules.

**Standard unit:** Configure one approved retention schedule and preference flow plus a deletion/export exercise.

**Beyond the unit:** Legal drafting, legal-basis decisions or a complete multi-country compliance programme.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Purpose/preference → Eligibility/suppression → Authorized export/deletion → Propagation receipt.

**Data authority:** Recorded purpose/preference and authorized identity; missing evidence is not permission.

**Next concrete build:** Implement the approved retention and provider propagation with identity checks and explicit failed stores.

**Existing starting point**

- The kit has order preferences and cookie-control foundations.
- That is not a complete marketing eligibility, unsubscribe, retention and deletion/export process.

**Inputs and responsibilities**

- The owner-approved purposes, preference text and retention schedule.
- Current customer/staff records, consent evidence and suppression/deletion rules.
- Who authorizes exports/deletion, identity checks and the required provider propagation.

**Current published implementation description**

1. Record one owner-approved purpose/retention schedule and the preference fields that implement it.
2. Implement the agreed choice, unsubscribe and suppression propagation across the selected channels.
3. Configure role/identity checks for export, correction and deletion; keep an appropriate audit reference without restoring removed data.
4. Exercise export/deletion and delivery-suppression cases with test records. Legal drafting and legal-basis decisions remain with the qualified owner/adviser.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Purpose/preference → Eligibility/suppression → Authorized export/deletion → Propagation receipt to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Purpose/preference → Eligibility/suppression → Authorized export/deletion → Propagation receipt as one focused task, including: Withdrawal blocks every configured retry; unauthorized export/deletion reveals no foreign records.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Recorded purpose/preference and authorized identity; missing evidence is not permission. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Implement the approved retention and provider propagation with identity checks and explicit failed stores.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Partly in Broader kit.** Order preferences and cookie controls exist.

**Work:** Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Withdrawal blocks every configured retry; unauthorized export/deletion reveals no foreign records.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Email campaigns & automation:** If a campaign provider must consume the preference/suppression state. Preference controls and an active sending journey must be tested together.
- **conditional · SMS campaigns & reminders:** Only if SMS preferences and opt-out are part of the scope. Country/provider support must be confirmed.
- **conditional · Data sync & business intelligence:** If choices/deletion must propagate into an additional external system. The named system needs an accepted mapping, retry and failure owner.

**Runtime boundary:** Node limited; PHP limited. Customer accounts: Password accounts, customer sessions and own-order history. Dormant-customer follow-up: Loyalty pilot gate; push workflow exists. Marketing email is off until the owner switches it on: consent checked at send time, one-click unsubscribe, suppression list, dry run and approval. Not yet tried against a real mail provider. Customer accounts: Password accounts, customer sessions and own-order history. Dormant-customer follow-up: Same loyalty/push restriction; marketing email works as in Node, off until the owner switches it on.

**Acceptance cases — defined, not claimed executed**

1. A saved preference affects each configured send/processing path and its retry behavior.
2. An unauthorized person cannot export/delete another customer’s records.
3. The deletion/export exercise covers the agreed stores/providers and reports failures explicitly.
4. Missing consent evidence is not silently treated as permission and no global compliance guarantee is claimed.
5. Withdrawal blocks every configured retry; unauthorized export/deletion reveals no foreign records.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `consent:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Purpose/preference → Eligibility/suppression → Authorized export/deletion → Propagation receipt to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `consent:preview` | Frontend / design | planned; consent:guide | Show Purpose/preference → Eligibility/suppression → Authorized export/deletion → Propagation receipt as one focused task, including: Withdrawal blocks every configured retry; unauthorized export/deletion reveals no foreign records. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `consent:connections` | Backend / integrations | planned; consent:guide | Implement the approved retention and provider propagation with identity checks and explicit failed stores. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `consent:coverage` | Delivery / runtime owner | planned; consent:guide | Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `consent:acceptance` | QA / client acceptance owner | planned; consent:preview, consent:connections, consent:coverage | Execute and retain expected/actual results. Critical case: Withdrawal blocks every configured retry; unauthorized export/deletion reveals no foreign records. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`
- node kit `src/lib/userauth.ts` · SHA-256 `6bba15c2e953b3a96cfc3220183bde63ef98ebf5f42e36a28c25d472954b3538`
- node kit `src/lib/order-access.ts` · SHA-256 `46738a4dd79a20299ffa1b08337728b29cc5e27b52bd19070e077c607e926ead`
- node kit `src/lib/crm.ts` · SHA-256 `996bc4fdf33cd640408b08d9b6f546a51d55adfdde0f5c18a0eb25e7c46f36b2`
- node kit `src/lib/customers.ts` · SHA-256 `31fb18bd06d440c2da5a73ef955c6c98c5f8eeac7c7e6e497756d18aa5dc27bb`
- node kit `src/app/api/admin/crm/winback/route.ts` · SHA-256 `05d2b9937bef52cb6c0176d22f0f8eaee2d5f18db891b357d8675f283df97fd7`
- php kit `almachaab-app/src/UserAuth.php` · SHA-256 `407c9d96466a213f84e66a2944e97148d90461d155b92638cf1912206b090d32`
- php kit `almachaab-app/src/Api/CustomerApi.php` · SHA-256 `44872c9cf7b55e24ee6aabdb65b8cbd362d8939fb1cfc376a2936b05568f26f5`
- php kit `almachaab-app/src/Customers.php` · SHA-256 `ce80ef8a8f3b8f00ac4a05b2b2b9e9efc1c505b0227bc4959f1aaa64fb11aa73`
- php kit `almachaab-app/src/Loyalty.php` · SHA-256 `59c433cca5da174d72f1d449ac37817f999f476c2ca9105d3f87a7c5d549eb83`

Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="monitoring"></a>

### Monitoring, maintenance & performance

ID: `monitoring` · Delivery service · Completion requires the selected scope and evidence.

**Intended result:** Watch agreed availability, errors and dated performance measurements.

**Standard unit:** Managed care including CARE01/02, updates and up to 45 minutes total human attention per month.

**Beyond the unit:** 24/7 cover, guaranteed resolution times, major feature work or uncapped change requests.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Health observation → Alert → Named response → Update/recovery review.

**Data authority:** Observed timestamps, actual alert delivery and agreed service window/allowance.

**Next concrete build:** Configure the care unit, actual health/error alerts, escalation, updates and recovery within the agreed attention allowance.

**Existing starting point**

- Monitoring, update checks and incident response are scoped operational services.
- The deliverable is performed for the agreed business; source tools alone do not complete this service.

**Inputs and responsibilities**

- The delivered systems, health checks and supported runtime.
- Agreed service window, escalation contact, resource limits and update policy.
- Backup/restore coverage and how the 45 minutes of monthly human attention are allocated.

**Current published implementation description**

1. Agree the bounded output: Managed care including CARE01/02, updates and up to 45 minutes total human attention per month. Workflow: Health observation → Alert → Named response → Update/recovery review.
2. Establish the source of truth and required permissions: Observed timestamps, actual alert delivery and agreed service window/allowance.
3. Configure the care unit, actual health/error alerts, escalation, updates and recovery within the agreed attention allowance.
4. Review the exact failure case in staging: A broken alert route remains visible; incident resolution needs a dated recovery observation. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Health observation → Alert → Named response → Update/recovery review to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Health observation → Alert → Named response → Update/recovery review as one focused task, including: A broken alert route remains visible; incident resolution needs a dated recovery observation.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Observed timestamps, actual alert delivery and agreed service window/allowance. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Configure the care unit, actual health/error alerts, escalation, updates and recovery within the agreed attention allowance.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Delivery service.** Monitoring, update checks and incident response are scoped operational services.

**Work:** Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: A broken alert route remains visible; incident resolution needs a dated recovery observation.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **bundled · Hosting, domains & deployment:** Managed care includes the agreed basic hosting allowance. Do not bill the same basic hosting service again.
- **bundled · Backups, restore & recovery:** Managed care includes the agreed enhanced backup/recovery unit. New retention/storage or stronger recovery objectives still need a quote.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Verify alerts, incident ownership, update testing and recovery procedures.
2. A broken alert route remains visible; incident resolution needs a dated recovery observation.
3. Record the named operator, service window, limits and actual evidence of the agreed check/exercise.
4. Test permissions, failure/escalation and recovery appropriate to the selected service; record open gaps.
5. A broken alert route remains visible; incident resolution needs a dated recovery observation.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `monitoring:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Health observation → Alert → Named response → Update/recovery review to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `monitoring:preview` | Frontend / design | planned; monitoring:guide | Show Health observation → Alert → Named response → Update/recovery review as one focused task, including: A broken alert route remains visible; incident resolution needs a dated recovery observation. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `monitoring:connections` | Backend / integrations | planned; monitoring:guide | Configure the care unit, actual health/error alerts, escalation, updates and recovery within the agreed attention allowance. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `monitoring:coverage` | Delivery / runtime owner | planned; monitoring:guide | Confirm included foundations, remaining extensions and 2 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `monitoring:acceptance` | QA / client acceptance owner | planned; monitoring:preview, monitoring:connections, monitoring:coverage | Execute and retain expected/actual results. Critical case: A broken alert route remains visible; incident resolution needs a dated recovery observation. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="training"></a>

### Staff training & rollout

ID: `training` · Delivery service · Completion requires the selected scope and evidence.

**Intended result:** Help staff complete the actual daily tasks in the agreed system.

**Standard unit:** One remote session of up to 60 minutes, recording/guide and one owner handover.

**Beyond the unit:** Repeat sessions, on-site visits, multiple departments or continuing staff training.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Role/task guide → Staff walkthrough → Questions/corrections → Handover receipt.

**Data authority:** Delivered version, attendee/task evidence and account/recovery handover.

**Next concrete build:** Prepare the finite guide/session, deliver up to 60 minutes and record questions and account/recovery handover.

**Existing starting point**

- Role-based training and handover are delivered services.
- The deliverable is performed for the agreed business; source tools alone do not complete this service.

**Inputs and responsibilities**

- One owner/team handover session of up to 60 minutes.
- The delivered roles/workflows, attendee questions and access to the supported environment.
- The guide/recording format and the person who receives accounts and recovery instructions.

**Current published implementation description**

1. Agree the bounded output: One remote session of up to 60 minutes, recording/guide and one owner handover. Workflow: Role/task guide → Staff walkthrough → Questions/corrections → Handover receipt.
2. Establish the source of truth and required permissions: Delivered version, attendee/task evidence and account/recovery handover.
3. Prepare the finite guide/session, deliver up to 60 minutes and record questions and account/recovery handover.
4. Review the exact failure case in staging: A trainee completes the real daily task in their own role; unresolved blockers stay open. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Role/task guide → Staff walkthrough → Questions/corrections → Handover receipt to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Role/task guide → Staff walkthrough → Questions/corrections → Handover receipt as one focused task, including: A trainee completes the real daily task in their own role; unresolved blockers stay open.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Delivered version, attendee/task evidence and account/recovery handover. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Prepare the finite guide/session, deliver up to 60 minutes and record questions and account/recovery handover.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Delivery service.** Role-based training and handover are delivered services.

**Work:** Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: A trainee completes the real daily task in their own role; unresolved blockers stay open.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **conditional · Dedicated engineering & support:** Only for continuing work beyond the agreed handover session/support window. The initial training and defect/support entitlement are not removed to sell a subscription.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Complete role-based walkthroughs, record acceptance and provide operating guides.
2. A trainee completes the real daily task in their own role; unresolved blockers stay open.
3. Record the named operator, service window, limits and actual evidence of the agreed check/exercise.
4. Test permissions, failure/escalation and recovery appropriate to the selected service; record open gaps.
5. A trainee completes the real daily task in their own role; unresolved blockers stay open.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `training:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Role/task guide → Staff walkthrough → Questions/corrections → Handover receipt to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `training:preview` | Frontend / design | planned; training:guide | Show Role/task guide → Staff walkthrough → Questions/corrections → Handover receipt as one focused task, including: A trainee completes the real daily task in their own role; unresolved blockers stay open. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `training:connections` | Backend / integrations | planned; training:guide | Prepare the finite guide/session, deliver up to 60 minutes and record questions and account/recovery handover. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `training:coverage` | Delivery / runtime owner | planned; training:guide | Confirm included foundations, remaining extensions and 1 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `training:acceptance` | QA / client acceptance owner | planned; training:preview, training:connections, training:coverage | Execute and retain expected/actual results. Critical case: A trainee completes the real daily task in their own role; unresolved blockers stay open. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

<a id="engineering-support"></a>

### Dedicated engineering & support

ID: `engineering-support` · Delivery service · Completion requires the selected scope and evidence.

**Intended result:** Provide an agreed maintenance and improvement process after launch.

**Standard unit:** CARE06 plus up to four reserved engineering hours per month; pre-approved tasks and no rollover.

**Beyond the unit:** A dedicated employee, unlimited support, 24/7 cover or uncapped development.. Proposed standard configuration/delivery unit; final scope is confirmed before work. Accepted combined Core scope remains authoritative.

**Target workflow:** Prioritized request → Scope/allowance approval → Recorded work → Review/handover.

**Data authority:** Approved task, consumed time and support window; new scope requires review.

**Next concrete build:** Define task intake, response/priority rules and time records, including agreed care without duplicate charging.

**Existing starting point**

- Support hours, maintenance scope and escalation are agreed services.
- The deliverable is performed for the agreed business; source tools alone do not complete this service.

**Inputs and responsibilities**

- The delivered system and a pre-approved task list.
- The support window, monthly four-hour allowance and priority owner.
- How calls/task handling are counted and how extra work is approved before charging.

**Current published implementation description**

1. Agree the bounded output: CARE06 plus up to four reserved engineering hours per month; pre-approved tasks and no rollover. Workflow: Prioritized request → Scope/allowance approval → Recorded work → Review/handover.
2. Establish the source of truth and required permissions: Approved task, consumed time and support window; new scope requires review.
3. Define task intake, response/priority rules and time records, including agreed care without duplicate charging.
4. Review the exact failure case in staging: Over-allowance work waits for approval; unresolved defects are not silently sold as enhancements. Record the result and hand over the agreed procedure.

#### Selection guide

**Specific scope documented; client detail open.** 3 inputs and a finite unit are documented. Existing foundation and work steps are individually described.

**Work:** Use the workflow Prioritized request → Scope/allowance approval → Recorded work → Review/handover to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract.

**Done when:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope.

#### Preview module

**Text implementation walkthrough.** The current preview is an interactive text stepper; there is no exact task screen.

**Work:** Show Prioritized request → Scope/allowance approval → Recorded work → Review/handover as one focused task, including: Over-allowance work waits for approval; unresolved defects are not silently sold as enhancements.

**Done when:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation.

#### What connects

**Target workflow specified; adapter open.** Approved task, consumed time and support window; new scope requires review. The existing input/build/output explanation does not establish executable adapter completeness.

**Work:** Define task intake, response/priority rules and time records, including agreed care without duplicate charging.

**Done when:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner.

#### Kit coverage

**Delivery service.** Support hours, maintenance scope and escalation are agreed services.

**Work:** Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime.

**Done when:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging.

#### How we verify

**Checks specified; executed module proof open.** 4 existing acceptance statements are present. Shared regressions are not a full current module/runtime/provider result.

**Work:** Execute and retain expected/actual results. Critical case: Over-allowance work waits for approval; unresolved defects are not silently sold as enhancements.

**Done when:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately.

**Connected services / prerequisites**

- **bundled · Monitoring, maintenance & performance:** The reserved engineering plan includes the agreed managed-care unit. Do not stack another managed-care line for the same period.
- **bundled · Hosting, domains & deployment:** Basic hosting within the agreed allowance is already inside managed care. Additional resources/provider accounts are separately disclosed.
- **bundled · Backups, restore & recovery:** The agreed enhanced recovery unit is already inside managed care. The same backup service is not charged twice.

**Runtime boundary:** Node not-applicable; PHP not-applicable. 

**Acceptance cases — defined, not claimed executed**

1. Agree staffed hours, priorities, response targets, exclusions and escalation.
2. Over-allowance work waits for approval; unresolved defects are not silently sold as enhancements.
3. Record the named operator, service window, limits and actual evidence of the agreed check/exercise.
4. Test permissions, failure/escalation and recovery appropriate to the selected service; record open gaps.
5. Over-allowance work waits for approval; unresolved defects are not silently sold as enhancements.

**Required proof:** Approved scope and document/configuration version; Selected business/client, runtime/provider and tested build/hash; Check ID, expected/actual result, actor and observation date; Source/provider receipt where applicable; failures, uncertainty and recovery owner; Separate client acceptance and recheck conditions.

**Five implementation tickets**

| Ticket | Owner | State / prerequisites | Work / exit gate |
| --- | --- | --- | --- |
| `engineering-support:guide` | Product / delivery lead | planned; No earlier stage ticket | Use the workflow Prioritized request → Scope/allowance approval → Recorded work → Review/handover to specify fit/non-fit cases, fields/screens, responsibility, limits and change triggers in one shared contract. **Done:** The approved bounded contract is consistent in welcome, dossier, quote and exports without rewriting historical scope. |
| `engineering-support:preview` | Frontend / design | planned; engineering-support:guide | Show Prioritized request → Scope/allowance approval → Recorded work → Review/handover as one focused task, including: Over-allowance work waits for approval; unresolved defects are not silently sold as enhancements. **Done:** The selected module’s promised task/error states are demonstrated with planned/sample/live labels and no suite navigation. |
| `engineering-support:connections` | Backend / integrations | planned; engineering-support:guide | Define task intake, response/priority rules and time records, including agreed care without duplicate charging. **Done:** Actual systems have typed mappings, provider/scopes, source authority, events, duplicate/retry/uncertainty rules, costs and a failure owner. |
| `engineering-support:coverage` | Delivery / runtime owner | planned; engineering-support:guide | Confirm included foundations, remaining extensions and 3 required/conditional/bundled relationships on the selected runtime. **Done:** Scope names included work, extensions, accepted prerequisites, runtime gaps and recoverable handover, with no double charging. |
| `engineering-support:acceptance` | QA / client acceptance owner | planned; engineering-support:preview, engineering-support:connections, engineering-support:coverage | Execute and retain expected/actual results. Critical case: Over-allowance work waits for approval; unresolved defects are not silently sold as enhancements. **Done:** Every agreed check has a dated result, scope/build/runtime, actor, source/provider proof and failed-case disposition; client acceptance is recorded separately. |

**Source entry points**

- `lib/solution-catalog.ts` · SHA-256 `4640c0a49046e4fd74c68322eb49324b98768166140ccb9bab8a6d9df6c609e9`
- `lib/module-delivery-scopes.ts` · SHA-256 `96610e3b9851c43e03072bdc521cf9fdd0c4d779853cd58d86a0491dc02b63a0`
- `lib/alma-kit-capabilities.ts` · SHA-256 `38dcfecb76f8e7ca317ebd955c1081a62f17baa3a367879afa65a627229cb201`
- `lib/module-presentation.ts` · SHA-256 `5843f508a4d1b7f41a827bc406fb0bc4e95275c007ec1b00b288dd36d0e53bd8`
- `lib/module-review-blueprints.ts` · SHA-256 `2d91144d0563532db7dc2cb7cc251b76fc6f13df4408491d9a8e08cc848a8900`
- `lib/module-contract.ts` · SHA-256 `4ed147591977a0a61615aa6759129a8090a7fdea0b70bfa5c2dc3c35059fe12b`
- `lib/module-delivery-evidence.ts` · SHA-256 `285a77d7f54987957d0bef8e3dcf25f37fd6bc8f38eded72600a73e1daba8846`


Shared regression references (not a full-module coverage claim): `tests/module-audit.test.mjs`, `tests/module-refactor.test.mjs`, `tests/welcome-presentation.test.mjs`, `tests/module-presentation.test.mjs`, `tests/client-backbone.test.mjs`, `tests/pairs/module-overview/behavior.test.mjs`, `tests/pairs/module-overview/boundaries.test.mjs`.

## Shared bounded module contract and target adapter design

The finite scope, workflow, authority, dependencies and checks are projected by `lib/module-contract.ts` into new welcome/admin/client-plan/export snapshots. Typed adapter drafts and project check records are implemented separately. The complete executable protocol below remains an implementation target for each actual adapter. Retain existing stable IDs and immutable accepted snapshots.

| Field group | Required detail | Used by |
| --- | --- | --- |
| Identity/version | Stable module ID, category and immutable contract version | Every surface and saved plan |
| Fit and commercial unit | Appropriate use, non-fit cases, finite output/count, limits and quote-again triggers | Selection guide and quote |
| People and input/output | Named actor roles, typed fields, ownership, source dates, purpose and retention | Guide, admin and adapter |
| Workflow | Business states, permitted transitions, triggers and stable operation/event keys | Preview and runtime |
| Dependency relationships | Required, conditional and bundled outputs; compatible existing-system substitution | Connections, coverage and price overlap |
| Adapter contract | Supported provider/API version, allowed endpoints/scopes, field authority and credential reference | What connects and backend |
| Runtime boundary | Independently evidenced Node, PHP, host or external-provider support | Coverage and release |
| Effect/recovery | Approval, deduplication, retry bounds, unknown outcomes, reconciliation and rollback owner | Runtime and support |
| Costs | Quote-specific amount/currency, provider usage limits and finite recurring allowance | Estimate, approval and admission |
| Presentation | Exact task/example type, synthetic fixture, source reference and visible missing behavior | Preview module |
| Verification | Check ID, expected/actual result, negative/failure cases, scope/build/runtime and actor/date | How we verify |
| Evidence/lifecycle | Provider/source receipts, unresolved exceptions, client acceptance and recheck triggers | Admin, client status and care |

## Adding or extending a module

1. Define the bounded outcome, client inputs, owner and change triggers; confirm a working supported preset before treating a new feature as configuration.
2. Choose a stable ID/category and define the single versioned contract above. Add its kit/service relationship and separate Node/PHP limits.
3. Add the five explanation assessments, a truthful exact-task preview and a critical failure case. A generic stepper stays labelled as a walkthrough.
4. Implement only the selected supported adapter with business/record permissions, explicit approval, costs and duplicate/uncertainty/recovery behavior. Store credential references, not secrets in plans.
5. Test the actual task and denied/failure paths; attach dated expected/actual evidence for the selected build/runtime/provider. Do not promote a planned checklist to passed.
6. Review the quote and dependency/bundled overlap, preserve accepted historical snapshots and record client acceptance/handover separately.

## Audit boundaries and reproducibility

Regenerate with `node scripts/audit-module-journey.mjs`. The JSON ledger retains every structured stage/ticket and source hash. The generator reads pinned client archive entries without executing client code. Source indexing is bounded, not exhaustive security analysis. Test execution, intended-host scheduling, live delivery, native devices, restore and client approval need separate dated receipts. The separate 112 OS planning scenarios remain not-run.
