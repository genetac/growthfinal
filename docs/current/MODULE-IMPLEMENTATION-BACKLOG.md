# Module implementation backlog

**Updated 3 November 2026.** This is a working inventory of the 61 solution areas, based on the 27 October Broader kit audit and reconciled with the later engagement handover and the current draft CRM changes. The labels describe the kit/source evidence, not a current production audit: code in the repository or a generated kit does not establish that a feature is independently packaged, configured for a client, tested on its host, connected to a real provider, or accepted. The historical [audit](MODULE-AUDIT.md) and [build plan](MODULE-BUILD-PLAN.md) retain their original date and broader journey detail.

The objective is that a client selects the desired modules and receives a functioning backend for those selections. At present this is **not established for all modules**. Generated CRM-only Node source has customer contacts and a basic pipeline; PHP has the standalone directory but no pipeline yet. These use shared kit infrastructure, and source and controlled SQLite tests do not prove an actual deployment. Neither selection grants marketing consent or enables loyalty. External dependencies should be explicit, and an unbuilt module must not silently be represented as working.

The current draft repairs Node merged-contact privacy across complete contact families and makes the repaired sources part of generated CRM/loyalty packages. The equivalent PHP source still needs native execution; wider downstream data, provider propagation and backup retention remain separate privacy work. Package provenance and artifact hashes improve traceability but do not complete a module or establish a working host.

## Review framework and restored checkpoint

The original 61 cards are kept in the [historical runbook](MODULE-IMPLEMENTATION-RUNBOOK.md). The administration library presents ten distinct layers per area and can retain versioned project observations; these are outlines and recorded evidence, not proof of completion. Resolve each card's standalone behavior, data, authorization, actual Node and PHP adapters, website bindings, integrations, tests and operations for the selected client. This checkpoint contains controlled Node CRM, intake and new independent catalog slices. The earlier local appointment and catalog drafts were lost in a workspace restore; the catalog slice was rebuilt. The intake source was copied from the separate dirty checkout and verified using fixtures; the original checkout is preserved.

The runbook's independent modes conflict with current selector or acceptance assumptions for electronic signatures, invoices, payments, ecommerce, inventory, classes, memberships, check-in, access, mobile and point of sale. Review new scope without rewriting historic agreements. In particular, manual payment/invoicing/POS must not bypass the current fail-closed provider acceptance gate until mode-specific evidence checks and tests exist.

The project evidence view now distinguishes individual checks and provider operations; acceptance requires separate intended-runtime evidence and every operator-declared provider result. This does not establish that the declared list matches the active configuration, and it does not implement the missing business modules. A mode-aware dependency resolver, provider-to-selected-configuration binding, project-history pagination and actual runtime/host checks remain next. Business-scoped module evidence is filtered at the project API after identity changes; review the remaining unscoped project events and other surfaces separately.

## Partly present in the audited kit: 16

| Area | Existing foundation | Work remaining |
| --- | --- | --- |
| Local SEO and business profiles | Site metadata and business information | Provider-specific profile edits, citations and measured outcomes. |
| Reviews and reputation | Rating display | Eligible review requests, suppression, delivery and staff response queue. |
| Online forms and intake | Restaurant requests; independently selected Node source for forms, submission and staff inbox with controlled tests | Intended-host auth and edge abuse controls, full client build/browser, PHP parity, retention and real-host acceptance. Optional CRM handoff. |
| CRM and sales pipeline | Contacts in Node/PHP; basic Node pipeline in the draft | PHP pipeline, assignment and follow-up, external sync, intended-host verification. |
| Payments | Node checkout source | PHP payment/webhook adapters, merchant onboarding, refunds and settlement reconciliation. |
| Email campaigns and automation | Newsletter consent, unsubscribe, suppression, review and sending controls | Client provider test and acceptance; provider-specific bounce/complaint automation. Campaigns stay off until the owner enables them after a real test. |
| Support inbox and human handoff | Internal staff help tools | Customer inbox, assignment, escalation and channel connections. |
| Product and service catalog | Independent Node draft/publish, variants, prices, owner and public endpoints with controlled SQLite tests | Categories, images, import/export, availability, PHP adapter, retention, actual client build/browser/host and optional stock or price synchronization. |
| Online store and ecommerce | Restaurant checkout | General catalog, fulfilment, returns and stock reconciliation. |
| Pickup and delivery | Pickup workflow | Delivery/courier dispatch and a real provider integration if selected. |
| Staff onboarding | Staff accounts and roles | Onboarding tasks, appropriate employee records, retention and offboarding. |
| Analytics and attribution | Measurement settings and separate owner-data connectors | Consent-aware events, verified attribution and a useful client dashboard. |
| Segmentation and retention | Segmentation, gated loyalty, opt-in push and newsletter controls | Generic retention workflow, accepted delivery/retry and real provider checks. |
| Access and security | Roles, sessions and encrypted settings | Client-specific hardening, access review and security acceptance. |
| Payment security | Node payment checks | PHP parity, provider reconciliation, refunds and disputes acceptance. |
| Consent, preferences and retention | Consent, unsubscribe, suppression and privacy source | Client-specific notices and retention policies, channel coverage and host verification. |

## Not present in the audited Broader kit: 19

| Area | Work needed |
| --- | --- |
| Multilingual website | Language routes, reviewed translations, localized metadata and hreflang. |
| Electronic signatures | Document versions, signer access, evidence and signature-provider integration. |
| Invoicing | Invoice lifecycle, tax and numbering rules, accountant mapping and reminders. |
| SMS marketing | Provider, permission/opt-out, country coverage, receipts and spending limits. |
| WhatsApp business messaging | Onboarding, approved templates, permissions and staff handoff. |
| Customer web chat | Grounded answers, approved actions, privacy boundaries and human handoff. |
| Point of sale | Vendor adapter, actual devices, fiscal configuration and reconciliation. |
| Inventory and purchasing | Stock movements, receiving, counts, purchasing, returns and reconciliation. |
| Appointments | Availability, resources, time zones, cancellations and concurrency protection. |
| Classes and training | Recurrence, instructors, capacity, waitlists and cancellation. |
| Field service | Jobs, estimates, dispatch, technician assignment and completion. |
| Memberships and recurring billing | Plans, entitlements, renewals, failed payments and cancellations. |
| Front-desk check-in | Eligibility, scanning, overrides and manual fallback. |
| Door and physical access | Compatible hardware/vendor adapter, emergency and offline handling. |
| Native member mobile app | iOS/Android implementation, store releases and device acceptance. |
| Staff scheduling and time | Shift plans, time records, approvals and payroll export. |
| Payroll | Country-supported provider, qualified review and reconciliation. |
| Accounting integration | Accountant-approved mapping, duplicate/correction handling and sync. |
| Expenses and purchasing approval | Receipts, thresholds, approvals and accounting handoff. |

## Previously outside the kit review: 8

These are not a statement that no related code exists elsewhere. They need their own bounded implementation and acceptance before they can be offered as independently functioning modules.

| Area | Work needed |
| --- | --- |
| Advertising operations | Account/provider connection, approved budgets, campaigns and conversion evidence. |
| Quotes and proposals | Adapt the agency proposal source to each client, with versions and approval. |
| AI voice receptionist | Telephony, approved scripts, handoff, cost controls and real call testing. |
| Back-office AI | Defined data sources/actions, permissions, review and safe execution. |
| AI campaign builder | Campaign drafts, factual and consent review, approved execution boundaries. |
| AI and messaging budgets | Per-client usage limits, alerts and cost reconciliation. |
| Cross-system automation | Executable adapters, authentication, idempotency, retries and failure ownership. |
| Data sync and business intelligence | Field authority, conflict/deletion handling, replay and reconciliation. |

## Seven existing kit foundations still requiring acceptance

Website, visual editor, customer portal, transactional email, restaurant menu, table reservations and loyalty have source foundations. Each still needs the selected runtime/client configuration and acceptance. In particular, reservations use staff-reviewed capacity; transactional email needs real delivery testing; and loyalty remains a gated pilot requiring approved rules, runtime/provider checks and legal review before paid/public claims.

## Eleven service areas

Business/competitor research, keyword research, content and articles, citations, accessibility review, migration, hosting, backups/recovery, monitoring/maintenance, staff training and engineering support are delivery or operational services, not necessarily missing code modules. Some use source tools. Backup and restore checks have passed fixture drills, but an intended-host/offsite restore remains open. Each service needs an agreed scope and evidence of delivery.

## Practical next order

1. Finish the CRM foundation: PHP pipeline parity, assignment/follow-up and live-host/privacy checks. Keep the CRM-only selection independent of loyalty, orders and marketing.
2. General intake and appointment booking: a contact-to-request workflow, resource availability and double-booking protection, independently selectable with clearly declared shared foundations.
3. Complete the generic catalog (including PHP and the missing management fields), then inventory, ecommerce and payment adapters.
4. Quotes, invoices and accounting integrations, with explicit human/provider acceptance.
5. Memberships, classes and check-in; then staff scheduling, finance and specialist hardware/mobile integrations.
6. Messaging and automation channels only with their own permissions, consent, budget and provider tests. AI and advertising need separately approved operational boundaries.

This order is a recommendation, not a claim that later modules are implemented or approved. See [project context](PROJECT-CONTEXT.md), [CRM/loyalty handover](CRM-LOYALTY-HANDOVER.md) and [validation](VALIDATION.md) for current boundaries.
