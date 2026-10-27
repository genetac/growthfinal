/** Internal review reference. Return only after workspace-wide administrator authorization. */
export const almaReviewReference = {
  "version": "alma-kit-review-2026-10-26",
  "scope": "Alma Chaab restaurant kit; existing categories retained. AI OS automation, deployment orchestration, research and platform valuation are excluded.",
  "provenance": [
    {
      "name": "Pasted text(5).txt",
      "sha256": "f8ba251c548de7a599121c9e1387c62e76fe44634f43098f21839d938635ef45",
      "bytes": 25375
    },
    {
      "name": "Pasted text (2)(2).txt",
      "sha256": "024331307f64756f9e90f173b7a64aa006e488d00d21758be7ee79055a7c425a",
      "bytes": 24615
    }
  ],
  "sourceCounts": {
    "definition": "Physical lines in .ts/.tsx under the supplied Node src tree; .php under the supplied PHP application. Generated/public assets, CSS, tests and documentation are not included.",
    "node": {
      "files": 241,
      "physicalLines": 26993
    },
    "php": {
      "files": 38,
      "physicalLines": 5694
    }
  },
  "reviews": [
    {
      "name": "Grok",
      "assessment": "Useful restaurant kit grouping. Runtime parity and production maturity need qualification.",
      "pricingReference": "Standard €2,200–2,800; Full €3,100–3,900. Internal opinion; not a validated market benchmark.",
      "adoption": "Map the actual features and separate project fee from optional care. Exclude future automation cost/margin projections."
    },
    {
      "name": "Google Gemini",
      "assessment": "Useful feature-to-visual mapping; much of its scope describes a generic business OS rather than the supplied restaurant.",
      "pricingReference": "USD OS package suggestions are outside the Alma-only comparison.",
      "adoption": "Keep roles, notifications, content and order UI as reference; do not import multi-tenant, generic dispatch, job queue or cross-system sync claims."
    },
    {
      "name": "Lovable",
      "assessment": "Names useful real components, but overstates full PHP parity, unrestricted hosting and enterprise/franchise readiness.",
      "pricingReference": "Turnkey €2,400–3,800 and broader packages. Internal opinion; not a validated market benchmark.",
      "adoption": "Use the component mapping. Treat capacity, multi-location isolation and live performance as acceptance work, not established capability."
    },
    {
      "name": "Base44",
      "assessment": "Useful 13-part commercial reference, mapped onto the existing nine categories rather than replacing them.",
      "pricingReference": "Full platform €18,000–25,000; care €300–700/month. Unverified reference; existing proposals are not overwritten.",
      "adoption": "Retain clear module rows and restrained presentation. Do not enforce its floor, region multiplier, mandatory care or automatic provisioning flow."
    }
  ],
  "claims": [
    {
      "id": "ALMA-01",
      "reviewers": [
        "Grok",
        "Lovable"
      ],
      "claim": "Node and PHP are complete, identical runtime mirrors.",
      "verdict": "Qualified",
      "finding": "Shared foundations exist, but PHP disables Stripe/PayPal and social sign-in, uses polling instead of SSE and lacks automatic Places rating refresh. PHP search-visible HTML also needs rebuild acceptance.",
      "evidence": [
        "lib/client-backbone.ts",
        "client-kit:php/app/src/Api/PublicApi.php",
        "client-kit:src/lib/settings.ts"
      ]
    },
    {
      "id": "ALMA-02",
      "reviewers": [
        "Grok",
        "Lovable",
        "Base44"
      ],
      "claim": "CRM and automatic winback are complete.",
      "verdict": "Partial",
      "finding": "Customer profiles and a gated push follow-up path exist. The actual runWinBackCampaign guard requires the loyalty pilot and blocks marketing email until separate consent/unsubscribe implementation. Scheduling configuration and real delivery are separate.",
      "evidence": [
        "client-kit:src/lib/crm.ts",
        "client-kit:src/app/api/cron/winback/route.ts",
        "lib/client-backbone.ts"
      ]
    },
    {
      "id": "ALMA-03",
      "reviewers": [
        "Lovable",
        "Google Gemini"
      ],
      "claim": "The restaurant has generic dispatch, table capacity and enterprise multi-location operations.",
      "verdict": "Not established",
      "finding": "Restaurant requests, kitchen status and branch CRUD exist. They do not establish a courier dispatch adapter, automatic table-capacity engine, fiscal POS, generic inventory or tenant isolation.",
      "evidence": [
        "client-kit:src/lib/orders.ts",
        "client-kit:src/lib/locations.ts",
        "lib/client-backbone.ts"
      ]
    },
    {
      "id": "ALMA-04",
      "reviewers": [
        "Grok",
        "Lovable",
        "Base44"
      ],
      "claim": "The code includes a visual CMS, editor and document publication workflow.",
      "verdict": "Source supported",
      "finding": "The pinned frontend includes VisualSiteEditor, Puck, rich text, device frames, drafts and revision conflict controls. Host-specific preview, publication, roles and restore still need live acceptance.",
      "evidence": [
        "client-kit:src/components/admin/VisualSiteEditor.tsx",
        "client-kit:src/components/admin/use-cms-document.ts",
        "lib/client-backbone.ts"
      ]
    },
    {
      "id": "ALMA-05",
      "reviewers": [
        "Lovable",
        "Grok",
        "Base44"
      ],
      "claim": "The editing assistant is a general AI operations layer or depends on the old SDK.",
      "verdict": "Corrected",
      "finding": "The current restaurant AI source offers Anthropic, OpenAI and DeepSeek document proposals. The key is stored in the restaurant runtime and the person applies a validated draft. This optional editing tool stays in the Alma inventory; general AI OS automation is excluded.",
      "evidence": [
        "client-kit:src/lib/ai-edit.ts",
        "client-kit:src/lib/ai-server.ts",
        "lib/client-backbone.ts"
      ]
    },
    {
      "id": "ALMA-06",
      "reviewers": ["Lovable"],
      "claim": "The shared encrypted-settings vault is scrypt.",
      "verdict": "Corrected",
      "finding": "Node settings use AES-256-GCM in vault.ts; password hashing is a separate mechanism. Do not use password algorithm names as proof of vault parity or security certification.",
      "evidence": [
        "client-kit:src/lib/vault.ts"
      ]
    },
    {
      "id": "ALMA-07",
      "reviewers": [
        "Base44",
        "Lovable",
        "Grok"
      ],
      "claim": "File/line counts prove effort, replacement value, rarity or a mandatory minimum price.",
      "verdict": "Unverified opinion",
      "finding": "The reviews use different counting boundaries. The reproducible source counts are recorded separately. Lines of code do not establish engineering hours, IP value, uniqueness, buyer demand or commercial price floors.",
      "evidence": [
        "supplied Node/PHP archives",
        "uploaded review documents"
      ]
    },
    {
      "id": "ALMA-08",
      "reviewers": [
        "Base44"
      ],
      "claim": "The Launch package gets found and takes orders using public site, CMS and tracking only.",
      "verdict": "Dependency gap",
      "finding": "Its listed Launch modules omit ordering. Tracking depends on an order lifecycle; either include that backend explicitly or limit the advertised outcome. The supplied pricing helper also silently filters unknown module keys and treats empty selections inconsistently. It is reference material, not imported quote logic.",
      "evidence": [
        "review attachment:src/data/pricing.js",
        "review attachment:src/lib/quote.js"
      ]
    },
    {
      "id": "ALMA-09",
      "reviewers": [
        "Google Gemini",
        "Base44"
      ],
      "claim": "Generic jobs, two-way API sync and automated provisioning are already part of this scope.",
      "verdict": "Excluded",
      "finding": "Those are separate OS-layer proposals. The restaurant cron endpoint is a specific protected follow-up trigger, not a general job platform. No AI OS automation or subscription valuation is adopted.",
      "evidence": [
        "client-kit:src/app/api/cron/winback/route.ts",
        "uploaded review documents"
      ]
    },
    {
      "id": "ALMA-10",
      "reviewers": [
        "Base44",
        "Lovable"
      ],
      "claim": "Checkout, pay-later and kitchen tools establish broad commerce replacement.",
      "verdict": "Scope clarification",
      "finding": "The supplied pay-later choice is payment at the venue. Restaurant checkout/kitchen status does not prove credit underwriting, fiscal POS replacement or hardware compatibility.",
      "evidence": [
        "client-kit:src/components/site/Checkout.tsx",
        "lib/client-backbone.ts"
      ]
    },
    {
      "id": "ALMA-11",
      "reviewers": [
        "Base44"
      ],
      "claim": "The rate-card totals are independent evidence for market pricing.",
      "verdict": "Arithmetic only",
      "finding": "Its 13 stated module prices sum to €31,500–62,500, and its multipliers reproduce the supplied regional totals. Correct arithmetic does not verify the input prices, the €15,000 floor or a compulsory care subscription.",
      "evidence": [
        "review attachment:src/data/pricing.js"
      ]
    }
  ],
  "phases": [
    {
      "id": "A1",
      "title": "Accept the existing restaurant foundation",
      "work": [
        "Verify owner/editor/kitchen permissions, customer isolation and request handling on the selected runtime.",
        "Prove notification delivery, scheduled draining, backup/restore and host publication.",
        "Record the actual provider/merchant configuration and payment acceptance."
      ],
      "completion": "Dated client acceptance evidence; no source-only completion claim."
    },
    {
      "id": "A2",
      "title": "Separate and package existing kit features",
      "work": [
        "Give content CMS, tracking, kitchen display, web push, restaurant AI editing and runtime delivery distinct reviewed service definitions if they will be sold separately.",
        "Declare each module dependency, configuration, owner role, data authority and acceptance.",
        "Keep bundle overlap and saved quote history intact."
      ],
      "completion": "Reviewed catalog definitions and reproducible install/upgrade boundaries; pricing activation remains explicit."
    },
    {
      "id": "A3",
      "title": "Complete only the selected restaurant gaps",
      "work": [
        "Implement marketing eligibility, unsubscribe/suppression and reliable delivery before email campaigns.",
        "Scope automatic table-capacity checks or courier fulfilment only if required.",
        "Implement selected POS, inventory, accounting or other adapters as separate projects."
      ],
      "completion": "Each selected workflow passes negative, retry, recovery and reconciliation checks."
    },
    {
      "id": "A4",
      "title": "Qualify runtime parity and operations",
      "work": [
        "Implement PHP payment/social/rating adapters only where needed; retain honest polling support.",
        "Use a shared transport before multi-instance live order streaming.",
        "Recheck deployment, restore, updates and staff handover on the actual host."
      ],
      "completion": "Separate Node and PHP receipts, with explicit unsupported features and remaining gates."
    }
  ],
  "liveVerified": false,
  "pricingChanged": false,
  "aiOsAutomationIncluded": false
} as const;
export type AlmaReviewReference = typeof almaReviewReference;
