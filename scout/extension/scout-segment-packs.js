/* RC35 — Segment Packs: declarative implementation contracts for the 20 named delivery segments.
   No executable predicate is stored as a string; applicability is a key resolved from APPLICABILITY.
   Legal-text segments (privacy, terms, cookie consent) never emit legal copy — they emit structure + fact requests. */
(() => {
  'use strict';
  const G = 'https://developers.google.com/search/docs/essentials/technical';
  const SD = 'https://developers.google.com/search/docs/appearance/structured-data/sd-policies';
  const SP = 'https://developers.google.com/search/docs/essentials/spam-policies';
  const CRUX = 'https://support.google.com/webmasters/answer/9205520?hl=en';
  const WCAG = 'https://www.w3.org/WAI/WCAG22/quickref/';

  /* Applicability predicates. Keys only — resolved at compile time, never eval'd. */
  /* Applicability is deliberately tri-state: true = in scope, false = measured and not in scope,
     null = the evidence needed to decide applicability was not collected. The compiler must preserve
     null as UNVERIFIED rather than collapsing it into NOT_APPLICABLE. */
  const APPLICABILITY = {
    always: () => true,
    hasPages: o => Array.isArray(o?.pages) ? o.pages.length > 0 : null,
    trackingDetected: o => {
      const tracking = o?.site?.tracking?.detected;
      const analytics = o?.site?.analytics?.detected;
      if (tracking === true || analytics === true) return true;
      if (tracking === false || analytics === false) return false;
      return null;
    },
    commerceOrLeadImplied: o => {
      const pagesKnown = Array.isArray(o?.pages);
      const phonesKnown = Array.isArray(o?.entity?.phonesObserved);
      if (!pagesKnown && !phonesKnown) return null;
      return (pagesKnown && o.pages.some(p => p.role === 'service' || p.role === 'commercial' || p.primaryCta === true)) ||
        (phonesKnown && o.entity.phonesObserved.length > 0);
    },
    questionEvidenceExists: o => {
      const paaKnown = Array.isArray(o?.searchIntelligence?.peopleAlsoAsk);
      const clustersKnown = Array.isArray(o?.keywordEngine?.clusters);
      if (!paaKnown && !clustersKnown) return null;
      const paa = paaKnown ? o.searchIntelligence.peopleAlsoAsk.filter(x => String(x?.text || x?.query || '').trim()) : [];
      const clusterQuestions = clustersKnown ? o.keywordEngine.clusters.flatMap(c =>
        Array.isArray(c?.modifierClasses) && c.modifierClasses.includes('question') && Array.isArray(c?.queries)
          ? c.queries.filter(q => String(q?.query || '').trim()) : []) : [];
      return paa.length + clusterQuestions.length > 0;
    },
    formsPresent: o => {
      if (!Array.isArray(o?.pages)) return null;
      let measured = false;
      for (const p of o.pages) {
        if (Array.isArray(p?.forms)) { measured = true; if (p.forms.length > 0) return true; }
        if (Number.isFinite(Number(p?.formCount))) { measured = true; if (Number(p.formCount) > 0) return true; }
        if (typeof p?.hasForms === 'boolean') { measured = true; if (p.hasForms) return true; }
        /* formsAccessible is only emitted when at least one form was inspected. false still proves a form exists. */
        if (typeof p?.formsAccessible === 'boolean') { measured = true; return true; }
      }
      return measured ? false : null;
    },
    imagesPresent: o => {
      if (!Array.isArray(o?.pages)) return null;
      let measured = false;
      for (const p of o.pages) {
        if (p?.images && Number.isFinite(Number(p.images.total))) {
          measured = true;
          if (Number(p.images.total) > 0) return true;
        }
      }
      return measured ? false : null;
    },
    multiPage: o => Array.isArray(o?.pages) ? o.pages.length > 1 : null
  };

  /* Each pack: which registry checks decide its state, which observation fields must exist to decide it at all,
     what "done" means, the ordered implementation frame, machine-checkable acceptance, and hard guardrails. */
  const PACKS = [
    {
      id: 'SEG-ROBOTS', name: 'robots.txt', layer: 'crawl', order: 1, applicability: 'always',
      checkIds: ['CRAWL-01', 'CRAWL-02', 'CRAWL-03', 'TECH-14'],
      requiredObservationFields: ['site.robots.status', 'site.robots.httpStatus', 'site.robots.disallowedImportantPaths', 'site.robots.sitemapReferences'],
      factRequirements: [],
      doneDefinition: [
        'GET /robots.txt returns HTTP 200 with content-type text/plain.',
        'No Disallow rule matches a public commercial, service, contact, or legal path.',
        'No Disallow rule blocks CSS/JS/image subresources needed to render the page.',
        'The file names the canonical absolute sitemap URL with a Sitemap: directive.'
      ],
      steps: [
        'Locate how the framework serves robots.txt (static file in the public/web root, or a generated route) and use the mechanism that already exists in the repo rather than adding a second source of truth.',
        'Write explicit directives. Start from User-agent: * and allow everything public; add Disallow only for paths that must never be crawled (admin, cart internals, search result URLs, staging previews).',
        'Remove any global Disallow: / left over from a staging configuration.',
        'Add a Sitemap: directive using the actual absolute sitemap URL produced by SEG-SITEMAP. If that deployed URL is not yet known, keep it unresolved and request/measure it rather than guessing a conventional path.',
        'Confirm rendering resources are not excluded: {{BLOCKED_RESOURCE_SUMMARY}}.'
      ],
      acceptance: [
        { id: 'A1', statement: 'robots.txt responds 200 as text/plain.', verify: { method: 'recrawl-field', field: 'site.robots.httpStatus', expect: '200' } },
        { id: 'A2', statement: 'No important public path is disallowed.', verify: { method: 'recrawl-field', field: 'site.robots.disallowedImportantPaths', expect: 'empty array' } },
        { id: 'A3', statement: 'A Sitemap: directive is present and absolute.', verify: { method: 'recrawl-field', field: 'site.robots.sitemapReferences', expect: 'length >= 1' } }
      ],
      guardrails: ['Never use robots.txt to try to deindex a URL. Blocking a URL prevents Google from seeing a noindex directive on it.'],
      references: [G]
    },
    {
      id: 'SEG-SITEMAP', name: 'sitemap.xml', layer: 'crawl', order: 2, applicability: 'always',
      checkIds: ['CRAWL-04', 'CRAWL-05', 'CRAWL-06', 'CRAWL-07', 'CRAWL-08'],
      requiredObservationFields: ['site.sitemap.status', 'site.sitemap.urlCount', 'site.sitemap.urlsNotIndexable', 'site.sitemap.urlsRedirecting', 'site.sitemap.urlsMissingFromCrawl'],
      factRequirements: [],
      doneDefinition: [
        'The sitemap is generated from the real route table, not hand-maintained.',
        'It contains only canonical, indexable, HTTP 200 URLs.',
        'lastmod values, where emitted, come from real content modification timestamps.',
        'Observed indexable pages are all present in it.'
      ],
      steps: [
        'Generate the sitemap from the framework route source (static route list, CMS content query, or build-time file walk). Delete any committed static sitemap that duplicates it.',
        'Filter the route set: exclude noindex routes, redirecting routes, parameterised duplicates, and non-200 routes.',
        'Emit <loc> as absolute canonical URLs identical to each page\'s self-referencing canonical.',
        'Emit <lastmod> only when a truthful timestamp exists; omit the element rather than writing build time.',
        'Reconcile against the observed page set. Currently missing from the sitemap: {{SITEMAP_MISSING_COUNT}} observed indexable URL(s); non-indexable entries: {{SITEMAP_NONINDEXABLE_COUNT}}; redirecting entries: {{SITEMAP_REDIRECTING_COUNT}}.',
        'Reference the sitemap from robots.txt (see SEG-ROBOTS) and submit it in Search Console once available.'
      ],
      acceptance: [
        { id: 'A1', statement: 'Sitemap reachable and non-empty.', verify: { method: 'recrawl-field', field: 'site.sitemap.urlCount', expect: '> 0' } },
        { id: 'A2', statement: 'No non-indexable URLs in the sitemap.', verify: { method: 'recrawl-field', field: 'site.sitemap.urlsNotIndexable', expect: '0' } },
        { id: 'A3', statement: 'No redirecting URLs in the sitemap.', verify: { method: 'recrawl-field', field: 'site.sitemap.urlsRedirecting', expect: '0' } },
        { id: 'A4', statement: 'Observed indexable pages are covered.', verify: { method: 'recrawl-field', field: 'site.sitemap.urlsMissingFromCrawl', expect: '0' } }
      ],
      guardrails: ['Do not pad the sitemap with URLs that do not exist yet. Add a URL only after the page is live and returns 200.'],
      references: [G]
    },
    {
      id: 'SEG-CANONICAL', name: 'Canonical URLs', layer: 'crawl', order: 3, applicability: 'hasPages',
      checkIds: ['CRAWL-09', 'CRAWL-10', 'CRAWL-11', 'CRAWL-12', 'CRAWL-18', 'CRAWL-23', 'CRAWL-29'],
      requiredObservationFields: ['pages', 'finalUrl'],
      factRequirements: [],
      doneDefinition: [
        'Every indexable page emits exactly one canonical link.',
        'The canonical is absolute, https, on the preferred host, and self-referencing unless the page is a deliberate duplicate.',
        'The canonical equals the URL that survives redirects.',
        'No page combines a canonical with a conflicting noindex directive.'
      ],
      steps: [
        'Find the layout/head component that renders metadata and add a single canonical emitter that receives the resolved absolute URL. Remove per-page hardcoded canonicals.',
        'Build the canonical from the configured site origin ({{SITE_ORIGIN}}) plus the normalised path: force lowercase host, drop tracking parameters, decide once whether trailing slashes are present, and keep that decision consistent with the redirect rules.',
        'For paginated or filtered variants, self-canonicalise page 2+ or exclude them from indexing — never canonicalise them to page 1 unless the content is genuinely equivalent.',
        'Resolve conflicts: currently {{CANONICAL_DEFECT_SUMMARY}}.',
        'Confirm host and protocol redirects agree with the canonical so the canonical is never itself a redirect.'
      ],
      acceptance: [
        { id: 'A1', statement: 'Home page canonical is self-referencing and absolute.', verify: { method: 'recrawl-field', field: 'pages.0.canonicalSelfReferencing', expect: 'true' } },
        { id: 'A2', statement: 'Every indexable page exposes a canonical.', verify: { method: 'recrawl-field', field: 'pages[].canonical', expect: 'non-empty for all indexable pages' } },
        { id: 'A3', statement: 'No duplicate title groups remain from duplicate URLs.', verify: { method: 'recrawl-field', field: 'graph.duplicateTitleGroups', expect: 'empty array' } }
      ],
      guardrails: ['A canonical is a hint, not a command. Do not claim in the report that canonicalisation guarantees which URL Google selects; that is only observable through Search Console URL Inspection.'],
      references: [G]
    },
    {
      id: 'SEG-404', name: 'Custom 404', layer: 'crawl', order: 4, applicability: 'always',
      checkIds: ['CRAWL-30', 'CRAWL-31'],
      requiredObservationFields: ['site.notFound.status', 'site.notFound.custom', 'site.notFound.soft404Suspected'],
      factRequirements: [],
      doneDefinition: [
        'An unknown URL returns HTTP status 404 (or 410 for permanently removed content).',
        'The response body is a branded, useful page — not a blank framework trace.',
        'The page is not indexable and is not redirected to the home page.'
      ],
      steps: [
        'Implement the framework\'s not-found handler so it sets the real status code. Many SPA hosts serve index.html with 200 for unknown paths — fix the host rewrite rules, not just the component.',
        'Content: state plainly that the page does not exist, then offer the primary navigation, the main service entry points, a search affordance if one exists, and the contact route ({{CONTACT_ROUTE}}).',
        'Add meta robots noindex to the 404 template and keep it out of the sitemap.',
        'Do not redirect unknown URLs to the home page — that produces a soft 404. Redirect only where a specific old URL maps to a specific new one.',
        'Current observation: probe {{NOT_FOUND_PROBE}} returned status {{NOT_FOUND_STATUS}}, soft-404 suspected: {{SOFT_404}}.'
      ],
      acceptance: [
        { id: 'A1', statement: 'Unknown URL returns 404 or 410.', verify: { method: 'recrawl-field', field: 'site.notFound.status', expect: '404 or 410' } },
        { id: 'A2', statement: 'No soft-404 pattern detected.', verify: { method: 'recrawl-field', field: 'site.notFound.soft404Suspected', expect: 'false' } }
      ],
      guardrails: [],
      references: [G]
    },
    {
      id: 'SEG-META-TITLE', name: 'Meta titles', layer: 'onpage', order: 5, applicability: 'hasPages',
      checkIds: ['ONPAGE-01', 'ONPAGE-02', 'ONPAGE-03', 'ONPAGE-04', 'CRAWL-23'],
      requiredObservationFields: ['pages'],
      factRequirements: [{ label: 'Brand name as it should appear in titles', requiredFor: 'title suffix', blockIfMissing: false }],
      doneDefinition: [
        'Every indexable page has exactly one non-empty <title>.',
        'Titles are unique across the site.',
        'Each title leads with the page\'s primary observed intent term, then the differentiator, then the brand.',
        'Titles stay concise and descriptive for typical search-result displays; truncation or rewriting by a search engine is not treated as controllable.'
      ],
      steps: [
        'Add a single title composer in the metadata layer: template `{primary intent} {qualifier} | {brand}`. Never emit the raw framework default.',
        'Populate the primary intent term from the page\'s assigned cluster head term. Observed clusters for this site: {{CLUSTER_HEADTERMS}}.',
        'Keep the visible H1 and the title semantically consistent — same subject, different phrasing is fine, contradictory subjects are not.',
        'Deduplicate: {{DUPLICATE_TITLE_SUMMARY}}.',
        'Use 15–65 characters as an internal editorial band, not a display guarantee; do not keyword-stuff to fill the band.'
      ],
      acceptance: [
        { id: 'A1', statement: 'All indexable pages have a title.', verify: { method: 'recrawl-field', field: 'pages[].title', expect: 'non-empty for all indexable pages' } },
        { id: 'A2', statement: 'No duplicate titles.', verify: { method: 'recrawl-field', field: 'graph.duplicateTitleGroups', expect: 'empty array' } },
        { id: 'A3', statement: 'Titles are inside the internal editorial length band.', verify: { method: 'recrawl-field', field: 'pages[].titleLength', expect: '15..65' } }
      ],
      guardrails: ['Do not stuff city or service names repeatedly. Google may rewrite titles; the report must not promise the written title will be displayed.'],
      references: [G]
    },
    {
      id: 'SEG-META-DESC', name: 'Meta descriptions', layer: 'onpage', order: 6, applicability: 'hasPages',
      checkIds: ['ONPAGE-05', 'ONPAGE-06', 'ONPAGE-07'],
      requiredObservationFields: ['pages'],
      factRequirements: [],
      doneDefinition: [
        'Every commercial, service, and contact page has a unique meta description.',
        'Each description names the service, the served area, and the next action.',
        'Descriptions sit in a 70–160 character band.'
      ],
      steps: [
        'Add the description to the same metadata layer as the title so both are server-rendered.',
        'Write one description per page from the page\'s own content: what is offered, for whom, where ({{LOCATION_TERMS}}), and the action ({{PRIMARY_ACTION}}).',
        'Never reuse one description across pages; duplicates observed: {{DUPLICATE_META_SUMMARY}}.',
        'Do not template-generate descriptions across dozens of near-identical location pages — that is the doorway pattern this program prohibits.',
        'Pages currently missing a description: {{MISSING_META_URLS}}.'
      ],
      acceptance: [
        { id: 'A1', statement: 'Commercial pages have descriptions.', verify: { method: 'recrawl-field', field: 'pages[].metaDescription', expect: 'non-empty on service/commercial/contact pages' } },
        { id: 'A2', statement: 'Descriptions are unique.', verify: { method: 'recrawl-field', field: 'graph.duplicateMetaDescriptionGroups', expect: 'empty array' } },
        { id: 'A3', statement: 'Descriptions are in band.', verify: { method: 'recrawl-field', field: 'pages[].metaDescriptionLength', expect: '70..160' } }
      ],
      guardrails: ['Meta description is not a ranking factor claim. Frame the benefit as click-through clarity, not ranking.'],
      references: [G]
    },
    {
      id: 'SEG-SOCIAL-SHARE', name: 'Social share', layer: 'onpage', order: 7, applicability: 'hasPages',
      checkIds: ['ONPAGE-25', 'SD-13'],
      requiredObservationFields: ['pages'],
      factRequirements: [{ label: 'Approved share image (1200×630, no text crop risk)', requiredFor: 'og:image', blockIfMissing: true }],
      doneDefinition: [
        'Every shareable page emits og:title, og:description, og:image, og:url, og:type, and twitter:card.',
        'og:url equals the page canonical.',
        'The share image is a real crawlable asset at 1200×630 or larger, not blocked by robots.txt.'
      ],
      steps: [
        'Extend the metadata layer to emit Open Graph and Twitter tags from the same title/description/canonical values so they can never drift.',
        'Set og:image to an absolute URL. Add width and height meta tags. Confirm the asset path is not disallowed in robots.txt.',
        'Use the supplied approved image; if none is supplied, stop and request it rather than screenshotting the site.',
        'Current gaps: {{OG_GAP_SUMMARY}}.',
        'Re-fetch the page as an unauthenticated client and confirm the tags are in the server HTML, not injected after hydration.'
      ],
      acceptance: [
        { id: 'A1', statement: 'Open Graph title, description and image present.', verify: { method: 'recrawl-field', field: 'pages[].openGraph', expect: 'title && description && image true' } },
        { id: 'A2', statement: 'Share image is crawlable.', verify: { method: 'recrawl-field', field: 'pages[].schemaImagesCrawlable', expect: 'not false' } }
      ],
      guardrails: ['Do not fabricate a share image containing claims, awards, or ratings the business has not evidenced.'],
      references: [G, SD]
    },
    {
      id: 'SEG-FAVICON', name: 'Favicon', layer: 'technical', order: 8, applicability: 'always',
      checkIds: ['TECH-24'],
      requiredObservationFields: ['site.favicon'],
      factRequirements: [{ label: 'Brand mark source file (SVG or ≥512px PNG)', requiredFor: 'icon set', blockIfMissing: true }],
      doneDefinition: [
        'A favicon is reachable and referenced from the document head.',
        'An SVG or 512px PNG icon plus an apple-touch-icon are present.',
        'The icon file is not blocked by robots.txt and returns 200.'
      ],
      steps: [
        'Generate the icon set from the supplied brand mark: favicon.ico (or SVG), 180×180 apple-touch-icon, 192 and 512px PNGs for the manifest.',
        'Reference them in the head with rel="icon", rel="apple-touch-icon", and the manifest link if one exists.',
        'Serve them from a path that robots.txt permits and that returns 200 for an anonymous request.',
        'Current observation: favicon found = {{FAVICON_FOUND}} at {{FAVICON_URL}}.'
      ],
      acceptance: [{ id: 'A1', statement: 'Favicon reachable.', verify: { method: 'recrawl-field', field: 'site.favicon.found', expect: 'true' } }],
      guardrails: ['Do not design a new logo. Request the brand mark if it is not in the repository.'],
      references: [G]
    },
    {
      id: 'SEG-ALT-TEXT', name: 'Alt text', layer: 'accessibility', order: 9, applicability: 'imagesPresent',
      checkIds: ['ONPAGE-12', 'ONPAGE-13'],
      requiredObservationFields: ['pages'],
      factRequirements: [],
      doneDefinition: [
        'Every informative image has alt text describing what the image conveys in context.',
        'Every decorative image has alt="" so screen readers skip it.',
        'No alt text is a filename, a keyword list, or a duplicate of the adjacent heading.'
      ],
      steps: [
        'Enumerate images per template rather than per file so the fix survives new content: {{MISSING_ALT_SUMMARY}}.',
        'For each informative image, write alt from the purpose it serves on that page — the work being performed, the object, the condition shown. If the image is a photo whose subject cannot be determined from the repository, list it as a fact request rather than guessing.',
        'Set alt="" (empty, present) on background, spacer, and icon-beside-text images. Do not omit the attribute.',
        'Where an image is the only content of a link, the alt must describe the link destination.',
        'Add a CMS-level required-alt validation so the defect cannot silently return.'
      ],
      acceptance: [
        { id: 'A1', statement: 'No informative image lacks alt.', verify: { method: 'recrawl-field', field: 'pages[].images.missingAlt', expect: '0' } },
        { id: 'A2', statement: 'Decorative images use empty alt.', verify: { method: 'recrawl-field', field: 'pages[].images.decorativeMissingEmptyAlt', expect: '0' } }
      ],
      guardrails: ['Never write alt text that describes something you cannot verify from the repository or the page. Guessing the content of a photograph is fabrication.'],
      references: [WCAG]
    },
    {
      id: 'SEG-CTA', name: 'Clear CTA', layer: 'conversion', order: 10, applicability: 'commerceOrLeadImplied',
      checkIds: ['ONPAGE-14', 'LOCAL-04', 'MEAS-02'],
      requiredObservationFields: ['pages'],
      factRequirements: [
        { label: 'Primary conversion action (call, form, booking, quote)', requiredFor: 'CTA target', blockIfMissing: true },
        { label: 'Phone number to publish', requiredFor: 'tel: link', blockIfMissing: false }
      ],
      doneDefinition: [
        'Every service and commercial page has one unambiguous primary action above the fold and repeated at the end of the content.',
        'The action is a real link or button to a working destination: tel:, a form, or a booking route.',
        'The phone number is a tel: link on mobile.',
        'The action fires a named analytics event.'
      ],
      steps: [
        'Decide one primary action per page type with the owner. Secondary actions must be visually subordinate.',
        'Implement it as a semantic <a> or <button> with descriptive text ("Call {{PHONE_OBSERVED}} for emergency service"), never "Click here".',
        'Place it in the first viewport and again after the service explanation. Keep it reachable by keyboard with a visible focus state.',
        'Wire the phone number as <a href="tel:…"> on every page where it is displayed. Pages missing this: {{TEL_GAP_SUMMARY}}.',
        'Emit an analytics event per action (see SEG-ANALYTICS) so the conversion path is measurable rather than assumed.',
        'Pages currently without a detected primary CTA: {{CTA_GAP_SUMMARY}}.'
      ],
      acceptance: [
        { id: 'A1', statement: 'Commercial pages expose a primary CTA.', verify: { method: 'recrawl-field', field: 'pages[].primaryCta', expect: 'true on service/commercial pages' } },
        { id: 'A2', statement: 'Phone is click-to-call.', verify: { method: 'recrawl-field', field: 'pages[].telLink', expect: 'true where a phone is shown' } }
      ],
      guardrails: ['Do not invent response-time, availability, or pricing promises in CTA copy. Use only owner-confirmed facts.'],
      references: [G]
    },
    {
      id: 'SEG-FAQ', name: 'FAQ', layer: 'content', order: 11, applicability: 'questionEvidenceExists',
      checkIds: ['ONPAGE-24', 'CONT-05', 'SD-08'],
      requiredObservationFields: ['pages'],
      factRequirements: [{ label: 'Owner-confirmed answers to each published question', requiredFor: 'FAQ answers', blockIfMissing: true }],
      doneDefinition: [
        'FAQ blocks exist only where real, observed questions were collected and real answers can be given.',
        'Every question and answer is visible to a normal reader of the page, without interaction that hides it from the DOM.',
        'FAQPage structured data is added only on pages where that visible Q/A pair exists.',
        'No FAQ block duplicates the same questions across many pages.'
      ],
      steps: [
        'Take only the observed question evidence for this site: {{QUESTION_EVIDENCE}}. Do not invent additional questions to fill the block.',
        'For each question, request the answer from the owner if it is not already stated somewhere on the site. An FAQ answer is a business fact.',
        'Render the Q/A in server-rendered HTML. An accordion is acceptable if the answer text is in the DOM and readable when expanded.',
        'Only after the visible Q/A ships, add FAQPage JSON-LD whose questions and answers match the visible text verbatim.',
        'Place each question on the single page whose intent it matches; do not repeat the same FAQ site-wide.'
      ],
      acceptance: [
        { id: 'A1', statement: 'FAQ content exists where question evidence exists.', verify: { method: 'recrawl-field', field: 'pages[].hasVisibleFaq', expect: 'true on the assigned page' } },
        { id: 'A2', statement: 'No FAQPage markup without visible FAQ.', verify: { method: 'recrawl-field', field: 'pages[].hasVisibleFaq', expect: 'true wherever schemaTypes includes FAQPage' } }
      ],
      guardrails: [
        'FAQPage markup on content that is not visible is a structured-data policy violation and can trigger a manual action.',
        'Rich result display is never guaranteed, so the report must not promise FAQ rich results.'
      ],
      references: [SD, SP]
    },
    {
      id: 'SEG-PRIVACY', name: 'Privacy policy', layer: 'legal', order: 12, applicability: 'always',
      checkIds: ['ONPAGE-22'],
      requiredObservationFields: ['pages'],
      factRequirements: [
        { label: 'Legal entity name and registered address', requiredFor: 'controller identity', blockIfMissing: true },
        { label: 'Contact address for data subject requests', requiredFor: 'rights section', blockIfMissing: true },
        { label: 'List of processors actually in use (analytics, hosting, forms, chat, ads)', requiredFor: 'recipients section', blockIfMissing: true },
        { label: 'Retention periods per data category', requiredFor: 'retention section', blockIfMissing: true },
        { label: 'Confirmation of who reviewed the text (owner or counsel)', requiredFor: 'publication approval', blockIfMissing: true }
      ],
      doneDefinition: [
        'A privacy page exists at a stable URL and is linked from every page footer.',
        'The page is indexable and returns 200.',
        'Its content is supplied or approved by the business — the implementation only builds the page, the route, the link, and the section scaffold.'
      ],
      steps: [
        'Create the route and template with a semantic heading structure and a last-updated date field driven by content metadata.',
        'Build the section scaffold as empty, clearly-labelled placeholders: controller identity, what data is collected, purposes and legal bases, processors and recipients, transfers, retention, data-subject rights and how to exercise them, cookies (link to SEG-COOKIE-CONSENT), complaints authority, contact, last updated.',
        'Insert only text supplied by the owner or their counsel. Where a section has no supplied text, leave a visible TODO in the working branch and report it as a blocker — do not ship placeholder legal prose to production.',
        'Link the page from the global footer and from every form that collects personal data.',
        'Ensure the page is not noindexed and appears in the sitemap.'
      ],
      acceptance: [
        { id: 'A1', statement: 'Privacy page exists, is linked and indexable.', verify: { method: 'recrawl-url', field: 'pages[role=privacy]', expect: 'httpStatus==200 && indexable && internalLinksIn>=1' } }
      ],
      guardrails: [
        'Never generate, paraphrase, or copy legal text. The engine ships structure and fact requests only.',
        'Never assert GDPR or CCPA compliance. Compliance is a legal determination made by the business, not an audit output.'
      ],
      references: [G]
    },
    {
      id: 'SEG-TERMS', name: 'Terms page', layer: 'legal', order: 13, applicability: 'commerceOrLeadImplied',
      checkIds: ['ONPAGE-23'],
      requiredObservationFields: ['pages', 'entity'],
      factRequirements: [
        { label: 'Legal entity, registration number, VAT status', requiredFor: 'party identification', blockIfMissing: true },
        { label: 'Service scope, pricing basis, call-out and cancellation terms', requiredFor: 'service terms', blockIfMissing: true },
        { label: 'Warranty, liability and complaint handling positions', requiredFor: 'liability sections', blockIfMissing: true },
        { label: 'Governing law and dispute forum', requiredFor: 'jurisdiction', blockIfMissing: true },
        { label: 'Confirmation of who approved the text', requiredFor: 'publication approval', blockIfMissing: true }
      ],
      doneDefinition: [
        'A terms or legal page exists at a stable URL, linked from the footer, indexable, HTTP 200.',
        'Content is owner or counsel supplied.',
        'Any page that takes a booking or payment links to it at the point of commitment.'
      ],
      steps: [
        'Create the route and template with the same metadata treatment as other pages.',
        'Scaffold sections: parties and entity details, scope of services, quotes and pricing basis, scheduling and cancellation, payment terms, warranty, limitation of liability, complaints, governing law, changes to terms, effective date.',
        'Insert only supplied text. Report every empty section as a blocker.',
        'Link from the footer and from any booking, quote, or payment step.'
      ],
      acceptance: [
        { id: 'A1', statement: 'Terms page exists, is linked and indexable.', verify: { method: 'recrawl-url', field: 'pages[role=terms]', expect: 'httpStatus==200 && indexable && internalLinksIn>=1' } }
      ],
      guardrails: ['Never draft or adapt contractual language. Structure and fact requests only.'],
      references: [G]
    },
    {
      id: 'SEG-COOKIE-CONSENT', name: 'Cookie consent', layer: 'legal', order: 14, applicability: 'trackingDetected',
      checkIds: ['TECH-25', 'MEAS-01'],
      requiredObservationFields: ['site.cookieConsent', 'site.analytics'],
      factRequirements: [
        { label: 'Full inventory of cookies and trackers actually set, with purpose and duration', requiredFor: 'consent categories', blockIfMissing: true },
        { label: 'Chosen consent platform or in-house implementation decision', requiredFor: 'implementation route', blockIfMissing: true }
      ],
      doneDefinition: [
        'No non-essential cookie or tracker executes before an affirmative consent signal.',
        'Reject is as easy to choose as accept, and the choice is revocable from a persistent control.',
        'Consent state gates the analytics and marketing tags, not merely a banner appearance.',
        'The cookie inventory on the page matches what the site actually sets.'
      ],
      steps: [
        'Inventory what the site currently loads. Observed analytics vendors: {{ANALYTICS_VENDORS}}. Consent tooling detected: {{CONSENT_DETECTED}}.',
        'Move every non-essential tag behind a consent gate. With a tag manager, use consent-mode style triggers; without one, load the script only after the consent event resolves.',
        'Implement the banner with equal-weight accept and reject controls, per-category granularity for analytics and marketing, and no pre-ticked non-essential categories.',
        'Persist the choice, expose a "cookie settings" control in the footer, and honour withdrawal by removing the tags on the next load.',
        'Publish the cookie table (name, provider, purpose, duration) generated from the real inventory, and link the privacy page.',
        'Verify with a clean browser profile that no analytics request fires before consent.'
      ],
      acceptance: [
        { id: 'A1', statement: 'Consent mechanism present where tracking exists.', verify: { method: 'recrawl-field', field: 'site.cookieConsent.detected', expect: 'true when site.analytics.detected is true' } },
        { id: 'A2', statement: 'No tracker fires pre-consent.', verify: { method: 'manual-network-trace', field: 'network requests before consent', expect: 'no analytics/marketing endpoints' } }
      ],
      guardrails: [
        'Never state that the implementation makes the site GDPR or ePrivacy compliant.',
        'Never write the legal descriptions of processing purposes — request them.'
      ],
      references: [G]
    },
    {
      id: 'SEG-ANALYTICS', name: 'Analytics', layer: 'measurement', order: 15, applicability: 'always',
      checkIds: ['MEAS-01', 'MEAS-02'],
      requiredObservationFields: ['site.analytics'],
      factRequirements: [
        { label: 'Analytics property and measurement ID to use', requiredFor: 'installation', blockIfMissing: true },
        { label: 'Which actions count as conversions', requiredFor: 'event design', blockIfMissing: true }
      ],
      doneDefinition: [
        'One analytics implementation is installed site-wide and verified firing on a real page view.',
        'Named events exist for each conversion action, with consistent parameters.',
        'The install respects the consent gate from SEG-COOKIE-CONSENT.',
        'Search Console is verified for the property so query-side data becomes measurable instead of estimated.'
      ],
      steps: [
        'Install the supplied measurement ID once, server-rendered in the document head or via the existing tag manager. Remove duplicate or legacy snippets.',
        'Define events for the conversion actions the owner named: form submit, tel: click, booking start, booking complete. Use one stable naming convention.',
        'Gate loading on consent. Confirm no hit fires before consent and that hits do fire after.',
        'Verify with realtime reporting or the network panel, and record the verification result in the return contract.',
        'Verify the domain in Search Console and, if the operator wants query-level truth, connect the Search Console API — until then impressions, clicks, CTR and position remain NOT_MEASURED in every report.',
        'Current observation: analytics detected = {{ANALYTICS_DETECTED}}, vendors = {{ANALYTICS_VENDORS}}.'
      ],
      acceptance: [
        { id: 'A1', statement: 'Analytics detected on re-crawl.', verify: { method: 'recrawl-field', field: 'site.analytics.detected', expect: 'true' } },
        { id: 'A2', statement: 'Conversion events fire.', verify: { method: 'manual-event-trace', field: 'analytics events', expect: 'one event per named conversion action' } }
      ],
      guardrails: [
        'A crawler can only observe that a tag is present. Whether data is arriving is provider-verified; report it as NOT_MEASURED until a provider confirms.',
        'Never install tracking that the consent design has not accounted for.'
      ],
      references: ['https://developers.google.com/webmaster-tools/limits']
    },
    {
      id: 'SEG-MOBILE', name: 'Mobile version', layer: 'technical', order: 16, applicability: 'hasPages',
      checkIds: ['TECH-20', 'TECH-21', 'TECH-22', 'LOCAL-04'],
      requiredObservationFields: ['pages'],
      factRequirements: [],
      doneDefinition: [
        'Every page declares a responsive viewport meta tag.',
        'No horizontal overflow at a 360px viewport.',
        'Body text is legible without zoom and tap targets are comfortably separated.',
        'The mobile layout exposes the same content and the same primary action as desktop.'
      ],
      steps: [
        'Add <meta name="viewport" content="width=device-width, initial-scale=1"> to the shared document head. Pages currently missing it: {{VIEWPORT_GAP_SUMMARY}}.',
        'Audit at 360×640: find elements with fixed pixel widths, wide tables, unwrapped code or long unbroken strings, and absolutely positioned decorations. Replace fixed widths with fluid constraints.',
        'Set a minimum body size around 16px, ensure line lengths stay readable, and give interactive controls adequate hit area and spacing.',
        'Keep parity: never hide service content, contact details, or the CTA on small screens.',
        'Confirm the phone number is a tel: link and reachable in the first viewport on mobile.'
      ],
      acceptance: [
        { id: 'A1', statement: 'Viewport meta present on all pages.', verify: { method: 'recrawl-field', field: 'pages[].mobileViewport', expect: 'true' } },
        { id: 'A2', statement: 'No horizontal overflow at 360px.', verify: { method: 'recrawl-field', field: 'pages[].mobileOverflow', expect: 'false' } },
        { id: 'A3', statement: 'Mobile text is legible.', verify: { method: 'recrawl-field', field: 'pages[].mobileReadable', expect: 'true' } }
      ],
      guardrails: ['Mobile-friendliness is a usability property. Do not claim a ranking gain from it.'],
      references: [G]
    },
    {
      id: 'SEG-ACCESSIBILITY', name: 'Accessibility', layer: 'accessibility', order: 17, applicability: 'hasPages',
      checkIds: ['ONPAGE-09', 'ONPAGE-11', 'ONPAGE-16', 'ONPAGE-26', 'ONPAGE-27', 'ONPAGE-28', 'ONPAGE-12'],
      requiredObservationFields: ['pages'],
      factRequirements: [],
      doneDefinition: [
        'Each page has one H1 and a heading order with no skipped levels.',
        'Landmarks (header, nav, main, footer) are present and unique where required.',
        'html lang is declared and matches the content language.',
        'Text and interactive controls meet contrast minimums; focus is always visible; the page is operable by keyboard alone.',
        'Form fields have programmatically associated labels and errors are announced.'
      ],
      steps: [
        'Fix document structure first: one H1 per page, sequential headings, and semantic <main>/<nav>/<header>/<footer> wrappers. Current gaps: {{LANDMARK_GAP_SUMMARY}}.',
        'Declare html lang="{{HTML_LANG}}" (correct it if the observed value is wrong or missing) and mark inline foreign-language passages.',
        'Restore a visible focus indicator wherever an outline reset removed it, and confirm tab order follows the visual order.',
        'Raise contrast to at least 4.5:1 for body text and 3:1 for large text and UI boundaries; verify with a contrast tool rather than by eye.',
        'Give every input a <label for>, mark required fields programmatically, and connect error messages with aria-describedby plus a polite live region.',
        'Add a skip-to-content link, ensure images follow SEG-ALT-TEXT, and run an automated pass (axe or Lighthouse) plus one manual keyboard-only run.'
      ],
      acceptance: [
        { id: 'A1', statement: 'Heading order coherent.', verify: { method: 'recrawl-field', field: 'pages[].headingOrderValid', expect: 'true' } },
        { id: 'A2', statement: 'Landmarks present.', verify: { method: 'recrawl-field', field: 'pages[].landmarks', expect: 'main && nav && header && footer' } },
        { id: 'A3', statement: 'Contrast sample passes.', verify: { method: 'recrawl-field', field: 'pages[].contrastSamplePass', expect: 'true' } },
        { id: 'A4', statement: 'Focus visible.', verify: { method: 'recrawl-field', field: 'pages[].focusVisible', expect: 'true' } },
        { id: 'A5', statement: 'html lang declared.', verify: { method: 'recrawl-field', field: 'pages[].htmlLang', expect: 'non-empty' } }
      ],
      guardrails: [
        'Automated checks cover a minority of accessibility criteria. Report the automated result as CALCULATED and state plainly that full conformance requires manual assessment.',
        'Never claim WCAG conformance based on a crawl.'
      ],
      references: [WCAG]
    },
    {
      id: 'SEG-TEST-FORMS', name: 'Test forms', layer: 'quality', order: 18, applicability: 'formsPresent',
      checkIds: ['ONPAGE-16', 'MEAS-02', 'ONPAGE-14'],
      requiredObservationFields: ['pages'],
      factRequirements: [
        { label: 'Destination inbox or CRM for submissions', requiredFor: 'delivery test', blockIfMissing: true },
        { label: 'Permission to send a real test submission', requiredFor: 'end-to-end test', blockIfMissing: true }
      ],
      doneDefinition: [
        'Every form submits successfully, and the submission verifiably arrives at its destination.',
        'Validation blocks bad input with an accessible, specific message and preserves entered data.',
        'A success state is shown, and a failure state is shown when delivery fails — never a silent success.',
        'Spam protection is present without breaking keyboard or assistive-technology use.',
        'Submission emits the conversion event from SEG-ANALYTICS.'
      ],
      steps: [
        'Enumerate every form and its handler. Confirm the endpoint, the method, and where the payload lands.',
        'Run the happy path with valid data. Confirm arrival in the destination inbox or CRM, not just an HTTP 200.',
        'Run negative cases: empty required fields, malformed email, oversized input, unicode and Lithuanian diacritics, double submit, and a network failure. The UI must communicate each outcome and never lose typed data.',
        'Confirm errors are announced to assistive technology and that focus moves to the first invalid field.',
        'Verify spam protection does not require a mouse and does not silently drop legitimate submissions.',
        'Confirm the analytics conversion event fires exactly once per successful submission.',
        'Record every test case with its observed result in the return contract.'
      ],
      acceptance: [
        { id: 'A1', statement: 'Forms are accessible and validated.', verify: { method: 'recrawl-field', field: 'pages[].formsAccessible', expect: 'true' } },
        { id: 'A2', statement: 'End-to-end delivery confirmed.', verify: { method: 'manual-submission-test', field: 'destination inbox/CRM', expect: 'test submission received and logged' } }
      ],
      guardrails: ['Do not send test submissions to a live customer-facing inbox or CRM pipeline without explicit permission.'],
      references: [WCAG]
    },
    {
      id: 'SEG-BROKEN-LINKS', name: 'Check broken links', layer: 'quality', order: 19, applicability: 'multiPage',
      checkIds: ['CRAWL-19', 'CRAWL-12', 'TECH-15'],
      requiredObservationFields: ['graph.brokenInternalLinks', 'pages'],
      factRequirements: [],
      doneDefinition: [
        'No internal link, canonical, sitemap entry, or navigation item points to a non-200 URL.',
        'No page requires a subresource that fails to load.',
        'Removed content is handled by a 301 to the true equivalent or an honest 404/410 — never a blanket redirect to the home page.'
      ],
      steps: [
        'Take the observed broken set: {{BROKEN_LINK_SUMMARY}}. Resolve each individually; there is no bulk fix.',
        'For each broken target decide: the content moved (301 to the specific new URL), the content is gone (410 or 404 and remove the inbound links), or the link was mistyped (fix the href).',
        'Fix broken subresources — scripts, stylesheets, images, fonts — because a failed render resource changes what a crawler sees.',
        'Collapse redirect chains to a single hop, and update internal links to point at the final URL rather than relying on the redirect.',
        'Add a link check to CI or the release checklist so regressions are caught before release.'
      ],
      acceptance: [
        { id: 'A1', statement: 'No broken internal links.', verify: { method: 'recrawl-field', field: 'graph.brokenInternalLinks', expect: 'empty array' } },
        { id: 'A2', statement: 'No broken subresources.', verify: { method: 'recrawl-field', field: 'pages[].brokenResources', expect: 'empty array' } }
      ],
      guardrails: ['Never mass-redirect unknown URLs to the home page to make a link report look clean; that creates soft 404s.'],
      references: [G]
    },
    {
      id: 'SEG-PERFORMANCE', name: 'Optimize performance', layer: 'technical', order: 20, applicability: 'always',
      checkIds: ['TECH-07', 'TECH-08', 'TECH-16', 'TECH-17', 'TECH-18', 'TECH-19', 'TECH-12'],
      requiredObservationFields: ['site.responseTiming.homeElapsedMs', 'site.responseTiming.medianElapsedMs', 'site.assetCaching', 'site.compression', 'pages'],
      factRequirements: [],
      doneDefinition: [
        'Text responses are compressed and static assets carry long-lived cache headers with content hashing.',
        'Images are appropriately sized, modern-format, lazy-loaded below the fold, and declare width and height.',
        'The largest contentful element on the main templates is server-rendered, not hydration-dependent.',
        'Server response time for the home and median page is inside the audit thresholds.',
        'Field data is treated as the source of truth once available; lab data is a diagnostic only.'
      ],
      steps: [
        'Enable br or gzip for HTML, CSS, JS and JSON at the server or CDN edge. Observed compression: {{COMPRESSION}}.',
        'Set immutable long-max-age caching on hashed static assets and a short cache with revalidation on HTML. Observed asset caching: {{ASSET_CACHING}}.',
        'Fix images first — they are usually the largest payload: correct intrinsic sizes, AVIF/WebP with fallback, responsive srcset, loading="lazy" below the fold, and explicit width/height to stop layout shift. Observed image defects: {{IMAGE_DEFECT_SUMMARY}}.',
        'Reduce render blocking: inline only critical CSS, defer non-critical JS, preconnect to required third-party origins, and drop unused third-party scripts entirely.',
        'Make the hero content server-rendered so the largest contentful paint does not wait on client JavaScript. Pages currently client-dependent: {{RENDER_DEPENDENCY_SUMMARY}}.',
        'Observed timings: home {{HOME_MS}}ms, median {{MEDIAN_MS}}ms. Re-measure after each change and keep the measurements.',
        'Connect PageSpeed/CrUX to replace lab guesses with field data. Until then LCP, CLS and INP for real users are NOT_MEASURED.'
      ],
      acceptance: [
        { id: 'A1', statement: 'Compression enabled.', verify: { method: 'recrawl-field', field: 'site.compression', expect: 'true' } },
        { id: 'A2', statement: 'Static caching headers present.', verify: { method: 'recrawl-field', field: 'site.assetCaching', expect: 'true' } },
        { id: 'A3', statement: 'Home response inside threshold.', verify: { method: 'recrawl-field', field: 'site.responseTiming.homeElapsedMs', expect: '< 800' } },
        { id: 'A4', statement: 'Images declare dimensions.', verify: { method: 'recrawl-field', field: 'pages[].images.missingDimensions', expect: '0' } },
        { id: 'A5', statement: 'Field Core Web Vitals reviewed.', verify: { method: 'provider-field', field: 'provider.pagespeed.crux', expect: 'LCP <= 2.5s, CLS <= 0.1, INP within threshold — or NOT_MEASURED' } }
      ],
      guardrails: [
        'CrUX field data covers indexed, sufficiently-trafficked URLs only and is sampled; a missing dataset is NOT_MEASURED, not a pass.',
        'A single-fetch timing from one audit environment is not a Core Web Vitals measurement. Label it as an audit-environment observation.'
      ],
      references: [CRUX, G]
    }
  ];

  const byId = Object.freeze(Object.fromEntries(PACKS.map(p => [p.id, Object.freeze(p)])));
  const allCheckIds = Object.freeze([...new Set(PACKS.flatMap(p => p.checkIds))]);

  globalThis.ScoutSegmentPacksV3500 = Object.freeze({
    version: 'rc35-segment-packs-v1',
    packs: Object.freeze(PACKS.map(p => Object.freeze(p))),
    byId,
    allCheckIds,
    applicability: Object.freeze(APPLICABILITY)
  });
})();
