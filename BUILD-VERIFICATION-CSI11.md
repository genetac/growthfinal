# Growth OS Commercial — CSI-11 Build Verification

## Scope

CSI-11 implements the MVP lead-ranking, website-readiness, dossier-intelligence, website-remediation and application API contracts required before the simplified commercial UI.

## Source certification

```text
Targeted CSI-11 TypeScript: PASS
CSI-11 deterministic certification: PASS
Scout service-demand runtime certification: PASS
Unified platform suite: 24 / 24 PASS
New database migration required: NO
```

## Lead intelligence gates

```text
8 sellable service areas                            PASS
unknown website state remains unknown              PASS
legacy/default websiteScore=0 ignored as measure   PASS
legacy/default localScore=0 ignored as measure     PASS
legacy/default authorityScore=0 ignored as measure PASS
missing reviewCount remains NOT_MEASURED           PASS
research-ready lead ranking                         PASS
provisional/unmeasured lead ranking                 PASS
```

## Website readiness gates

```text
canonical website checklist                         20 / 20 PASS
NOT_MEASURED != FAIL                                PASS
unavailable != available status matching            PASS
mobile viewport != full responsive proof            PASS
form HTML != tested form                             PASS
privacy/terms/cookie human-review boundary           PASS
remediation MEASURE_FIRST boundary                   PASS
```

## Dossier/API gates

```text
service-demand map                                  PASS
8-row opportunity graph                             PASS
website remediation plan                            PASS
competitors included in first analysis              PASS
provider capability recommendations                 PASS
DeepSeek/router state exposure                      PASS
server-side section selector                        PASS
novel AI numeric token                              REJECTED
novel AI URL/email                                  REJECTED by validator
outcome guarantee language                          REJECTED by validator
```

## Existing precision capabilities confirmed in source

```text
Search Console          native existing
GA4                     native existing
Google Business Profile native existing
PageSpeed/Lighthouse    native existing · CSI-11 requests performance/accessibility/SEO categories
CrUX                    native existing · separate field LCP/INP/CLS evidence
DataForSEO              native existing
Ahrefs                  optional / not native
```

## Full dependency-installed application gate

The full gate remains:

```text
npm ci
npm run typecheck
npm run lint
npm run build
npm test
```

CSI-11 source/platform certification must not be represented as that complete dependency-installed production gate unless it runs successfully in an environment with package-install access.
