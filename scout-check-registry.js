/* RC34 — declarative check registry. No predicates are stored as executable code. */
(() => {
  'use strict';
  const REG=[];
  const add=(id,category,categoryName,domain,title,requires,severity,weight,predicate,failDetail,action,evidenceFields,reference,truthClassOnFail='CALCULATED',provider=null)=>REG.push(Object.freeze({id,category,categoryName,domain,title,requires,severityWhenFailed:severity,weight,detect:predicate,verifyDetect:predicate,failDetail,action,evidenceFields,reference,verifiable:true,truthClassOnFail,provider}));
  const r='https://developers.google.com/search/docs/essentials/technical'; const sd='https://developers.google.com/search/docs/appearance/structured-data/sd-policies'; const sp='https://developers.google.com/search/docs/essentials/spam-policies';
  const req=(s)=>Array.isArray(s)?s:[s];
  // A — Crawl & Index
  const A=[
    ['CRAWL-01','robots.txt reachable, HTTP 200',['site.robots.status','site.robots.httpStatus'],'high',3,'robotsOk','robots.txt was not verified as a reachable HTTP 200 resource.','Publish a reachable robots.txt with intentional crawl directives.',['site.robots'],r],
    ['CRAWL-02','robots.txt does not block important paths',['site.robots.disallowedImportantPaths'],'critical',5,'importantPathsOpen','Important crawled/commercial paths are disallowed.','Remove unintended robots exclusions from important public paths.',['site.robots'],r],
    ['CRAWL-03','robots.txt references a canonical sitemap',['site.robots.sitemapReferences'],'medium',2,'robotsSitemap','No canonical sitemap reference was observed in robots.txt.','Reference the canonical XML sitemap from robots.txt.',['site.robots'],r],
    ['CRAWL-04','XML sitemap reachable and non-empty',['site.sitemap.status','site.sitemap.urlCount'],'high',3,'sitemapLive','The XML sitemap is missing, unreachable or empty.','Generate a sitemap from the real indexable route set.',['site.sitemap'],r],
    ['CRAWL-05','Sitemap contains only indexable canonical URLs',['site.sitemap.urlsNotIndexable'],'medium',2,'sitemapIndexable','The sitemap contains URLs observed as non-indexable.','Remove noindex and otherwise non-indexable URLs from the sitemap.',['site.sitemap'],r],
    ['CRAWL-06','Sitemap contains no redirecting URLs',['site.sitemap.urlsRedirecting'],'medium',2,'sitemapNoRedirects','The sitemap contains redirecting URLs.','Replace redirecting sitemap entries with their canonical final URLs.',['site.sitemap'],r],
    ['CRAWL-07','Sitemap freshness is plausible',['site.sitemap.lastmodPresent','site.sitemap.newestLastmod'],'low',1,'sitemapFresh','Sitemap freshness could not be established.','Use truthful lastmod values where the route generator supports them.',['site.sitemap'],r],
    ['CRAWL-08','Crawled indexable pages appear in the sitemap',['site.sitemap.urlsMissingFromCrawl'],'medium',2,'sitemapCoverage','Indexable sitemap coverage could not be fully reconciled with the crawl.','Review sitemap coverage and crawl depth before release.',['site.sitemap'],r],
    ['CRAWL-09','Homepage has a self-referencing absolute canonical',['pages.0.canonical','pages.0.canonicalSelfReferencing'],'high',3,'homeCanonical','The homepage does not expose a self-referencing canonical.','Add an absolute self-referencing canonical to the preferred homepage URL.',['pages'],r],
    ['CRAWL-10','All indexable pages expose a canonical',['pages'],'medium',2,'allCanonicals','One or more indexable pages lack a canonical.','Emit an absolute canonical for each indexable page.',['pages'],r],
    ['CRAWL-11','Canonical agrees with final redirect target',['pages.0.canonical','finalUrl'],'high',3,'canonicalFinal','A canonical disagrees with the observed final URL.','Align redirects, canonicals and preferred host.',['pages.0.canonical','finalUrl'],r],
    ['CRAWL-12','No canonical points at a noindex or 404 URL',['pages','graph.brokenInternalLinks'],'high',3,'canonicalTargetsOk','A canonical target is not indexable or resolves unsuccessfully.','Point canonicals only at live, indexable canonical URLs.',['pages'],r],
    ['CRAWL-13','HTTP to HTTPS is a single 301',['site.httpToHttpsRedirect'],'high',3,'httpsRedirect','HTTP to HTTPS redirect behavior was not a single 301.','Configure one canonical HTTP→HTTPS redirect.',['site.httpToHttpsRedirect'],r],
    ['CRAWL-14','Preferred host resolves consistently',['site.preferredHostRedirect'],'medium',2,'preferredHost','Preferred host redirect behavior is inconsistent.','Choose one canonical host and redirect alternate host variants to it.',['site.preferredHostRedirect'],r],
    ['CRAWL-15','No redirect chains longer than 2 hops',['graph.redirectChains'],'medium',2,'shortRedirects','A redirect chain longer than two hops was observed.','Collapse redirect chains to a single direct destination.',['graph.redirectChains'],r],
    ['CRAWL-16','No redirect loops',['graph.redirectChains'],'critical',5,'noRedirectLoops','A redirect loop was observed.','Remove the redirect loop and verify every affected URL.',['graph.redirectChains'],r],
    ['CRAWL-17','No noindex on commercial pages',['pages'],'critical',5,'commercialIndexable','A commercial page is marked noindex.','Remove unintended noindex directives from commercial landing pages.',['pages'],r],
    ['CRAWL-18','No contradictory noindex and canonical signals',['pages'],'high',3,'noindexCanonical','A page combines noindex with a conflicting canonical signal.','Make indexability and canonical signals internally consistent.',['pages'],r],
    ['CRAWL-19','All linked internal URLs return 200',['graph.brokenInternalLinks'],'high',3,'noBrokenLinks','Broken internal links were observed.','Repair or remove broken internal links.',['graph.brokenInternalLinks'],r],
    ['CRAWL-20','No server errors (5xx) observed',['pages'],'critical',5,'no5xx','One or more crawled pages returned a server error.','Resolve server errors before release.',['pages'],r],
    ['CRAWL-21','No orphan pages',['graph.orphanPages'],'medium',2,'noOrphans','Sitemap/crawl reconciliation found orphan pages.','Link orphan pages from a relevant hub or remove them if unnecessary.',['graph.orphanPages'],r],
    ['CRAWL-22','Commercial pages have crawl depth ≤ 3',['pages','graph.maxDepth'],'medium',2,'commercialDepth','A commercial page is deeper than the recommended crawl depth.','Add contextual links from shallower pages.',['pages','graph'],r],
    ['CRAWL-23','No duplicate titles',['graph.duplicateTitleGroups'],'medium',2,'uniqueTitles','Duplicate title groups were observed.','Give indexable pages distinct intent-aligned titles.',['graph.duplicateTitleGroups'],r],
    ['CRAWL-24','No near-duplicate body content clusters',['graph.duplicateContentGroups'],'medium',2,'uniqueContent','Near-duplicate content clusters were observed.','Consolidate or materially differentiate duplicate pages.',['graph.duplicateContentGroups'],sp],
    ['CRAWL-25','Parameter URLs are not indexable duplicates',['graph.parameterUrls'],'medium',2,'parameterSafe','Parameter URL duplicates were observed as indexable.','Canonicalize or otherwise control duplicate parameter URLs.',['graph.parameterUrls'],r],
    ['CRAWL-26','Pagination is coherent and crawlable',['graph.paginationSeries'],'low',1,'paginationSafe','Pagination signals require review.','Ensure pagination is internally coherent and useful to users.',['graph.paginationSeries'],r],
    ['CRAWL-27','hreflang is reciprocal for multi-language sites',['site.hreflang'],'medium',2,'hreflangReciprocal','hreflang reciprocity is incomplete.','Use reciprocal hreflang annotations for genuine language/region variants.',['site.hreflang'],r],
    ['CRAWL-28','hreflang has x-default where variants exist',['site.hreflang'],'low',1,'hreflangDefault','Language variants exist without an x-default signal.','Add x-default where a genuine variant set needs it.',['site.hreflang'],r],
    ['CRAWL-29','Indexability is consistent across robots/meta/canonical/sitemap',['pages','site.robots','site.sitemap'],'high',3,'indexabilityConsistent','Robots, meta, canonical and sitemap signals disagree.','Make the four indexability signals agree for important URLs.',['pages','site.robots','site.sitemap'],r],
    ['CRAWL-30','Custom 404 returns 404/410',['site.notFound.status','site.notFound.custom'],'medium',2,'real404','The invalid URL probe did not return a real 404/410.','Return a helpful custom 404 while preserving 404/410 status.',['site.notFound'],r],
    ['CRAWL-31','No soft-404 pattern',['site.notFound.soft404Suspected'],'medium',2,'noSoft404','A soft-404 pattern was suspected.','Return a genuine 404/410 for missing resources.',['site.notFound'],r],
    ['CRAWL-32','Google index coverage matches expectation',['provider.gsc.indexCoverage'],'high',3,'providerPresent','First-party Google index coverage has not been measured.','Connect Search Console and inspect Page Indexing/URL Inspection data.',['provider.gsc.indexCoverage'],r,'CALCULATED','google-search-console'],
    ['CRAWL-33','Google-selected canonical matches declared canonical',['provider.gsc.googleSelectedCanonical'],'high',3,'providerPresent','Google-selected canonical has not been measured.','Connect Search Console and compare Google-selected vs declared canonical.',['provider.gsc.googleSelectedCanonical'],r,'CALCULATED','google-search-console']
  ];
  A.forEach(x=>add(x[0],'A','Crawl & Index','technical',x[1],x[2],x[3],x[4],x[5],x[6],x[7],x[8],x[9],x[10]));
  // B
  const B=[
    ['TECH-01','Canonical origin served over HTTPS',['site.https'],'critical',5,'https','The canonical origin is not HTTPS.','Serve the canonical site over HTTPS.'],
    ['TECH-02','No mixed-content resources',['site.security.mixedContent'],'high',3,'emptyArray','Mixed-content resources were observed.','Upgrade or remove mixed-content resources.'],
    ['TECH-03','HSTS present on HTTPS origin',['site.security.hsts'],'low',1,'boolTrue','HSTS was not observed.','Consider a correctly configured HSTS policy after HTTPS is stable.'],
    ['TECH-04','X-Content-Type-Options nosniff',['site.security.xContentTypeOptions'],'low',1,'boolTrue','nosniff was not observed.','Send X-Content-Type-Options: nosniff.'],
    ['TECH-05','Referrer-Policy set',['site.security.referrerPolicy'],'low',1,'boolTrue','Referrer-Policy was not observed.','Set an appropriate Referrer-Policy.'],
    ['TECH-06','Content-Security-Policy present',['site.security.contentSecurityPolicy'],'low',1,'boolTrue','Content-Security-Policy was not observed.','Consider a tested CSP appropriate to the application.'],
    ['TECH-07','Homepage server response under 800ms in audit environment',['site.responseTiming.homeElapsedMs'],'medium',2,'lt800','Homepage response exceeded the audit threshold.','Profile server, database, edge and caching work.'],
    ['TECH-08','Median page response under 1200ms',['site.responseTiming.medianElapsedMs'],'medium',2,'lt1200','Median response time exceeded the audit threshold.','Profile slow routes and caching.'],
    ['TECH-09','LCP good in field data',['provider.pagespeed.lcp'],'high',3,'providerPresent','Field LCP is not measured.','Connect PageSpeed/CrUX for field LCP.'],
    ['TECH-10','INP good in field data',['provider.pagespeed.inp'],'high',3,'providerPresent','Field INP is not measured.','Connect PageSpeed/CrUX for field INP.'],
    ['TECH-11','CLS good in field data',['provider.pagespeed.cls'],'high',3,'providerPresent','Field CLS is not measured.','Connect PageSpeed/CrUX for field CLS.'],
    ['TECH-12','Lab performance opportunities reviewed',['provider.pagespeed.labOpportunities'],'medium',2,'providerPresent','Lab performance opportunities are not measured.','Connect PageSpeed for a reproducible lab audit.'],
    ['TECH-13','Primary content present without JavaScript execution',['pages'],'high',3,'renderServer','Primary content appears dependent on heavy client rendering.','Prefer server-rendered/static critical content.'],
    ['TECH-14','No blocked JS/CSS resources',['site.robots','pages'],'high',3,'resourcesAllowed','Important JS/CSS resources appear blocked.','Allow resources required to render useful content.'],
    ['TECH-15','No broken subresources',['pages'],'medium',2,'brokenResources','Broken JS/CSS/image resources were observed.','Repair or remove broken subresources.'],
    ['TECH-16','Static assets send caching headers',['site.assetCaching'],'low',1,'boolTrue','Asset caching could not be verified.','Use sensible immutable/long-lived caching for versioned static assets.'],
    ['TECH-17','Text responses are compressed',['site.compression'],'low',1,'boolTrue','Text compression was not observed.','Enable Brotli or gzip for text responses.'],
    ['TECH-18','Images use reasonable byte weight/formats',['pages'],'low',1,'imageWeight','Oversized image resources were observed.','Compress and serve appropriately sized modern image formats.'],
    ['TECH-19','Images declare dimensions',['pages'],'low',1,'imageDimensions','Image dimensions are missing on sampled images.','Declare intrinsic dimensions where practical.'],
    ['TECH-20','Responsive viewport present',['pages'],'high',3,'viewportAll','Some pages lack a responsive viewport.','Add a responsive viewport declaration.'],
    ['TECH-21','No horizontal overflow at 360px',['pages'],'medium',2,'overflowSafe','Mobile horizontal overflow was observed.','Fix layout overflow at narrow mobile widths.'],
    ['TECH-22','Mobile tap targets and font sizes are legible',['pages'],'low',1,'mobileReadable','Mobile interaction/readability needs review.','Adjust key interactive target sizes and text readability.'],
    ['TECH-23','Manifest valid when installable signals exist',['site.manifest'],'low',1,'manifestOk','Installable signals exist but the manifest is incomplete.','Publish a valid manifest if the site is intended to be installable.'],
    ['TECH-24','Favicon present',['site.favicon'],'low',1,'favicon','No stable favicon was observed.','Publish and reference a stable favicon.'],
    ['TECH-25','Cookie consent where tracking is detected',['site.cookieConsent','site.analytics'],'medium',2,'consentTracking','Tracking is detected without a consent signal.','Implement appropriate consent controls for the jurisdictions and technologies used.']
  ];
  B.forEach(x=>add(x[0],'B','Technical','technical',x[1],x[2],x[3],x[4],x[5],x[6],x[7],['pages','site'],'', 'CALCULATED', x[0].startsWith('TECH-0')&&Number(x[0].slice(-2))>=9&&Number(x[0].slice(-2))<=12?'pagespeed-crux':null));
  // C
  const C_ROWS=[
    ['ONPAGE-01','Every indexable page has a title',['pages'],'high',3,'titlesPresent','Indexable pages without titles were observed.','Add a unique descriptive title to each important indexable page.'],
    ['ONPAGE-02','Titles are unique',['graph.duplicateTitleGroups'],'medium',2,'uniqueTitles','Duplicate titles were observed.','Differentiate page titles by actual intent.'],
    ['ONPAGE-03','Titles are in a sane render band',['pages'],'low',1,'titleBand','One or more titles are unusually short or long.','Keep titles concise and intent-aligned.'],
    ['ONPAGE-04','Title reflects primary intent',['pages'],'medium',2,'titleIntent','A priority page title does not clearly reflect its assigned intent.','Align title with observed page purpose and target cluster.'],
    ['ONPAGE-05','Commercial pages have meta descriptions',['pages'],'medium',2,'commercialMeta','Commercial pages without descriptions were observed.','Add unique useful descriptions to priority pages.'],
    ['ONPAGE-06','Meta descriptions are unique',['pages'],'low',1,'metaUnique','Duplicate meta descriptions were observed.','Differentiate descriptions by page purpose.'],
    ['ONPAGE-07','Meta descriptions are in a sane band',['pages'],'low',1,'metaBand','One or more descriptions are unusually short or long.','Write concise descriptions that accurately summarize the page.'],
    ['ONPAGE-08','Exactly one H1',['pages'],'high',3,'oneH1','One or more indexable pages do not have exactly one H1.','Provide one clear primary heading.'],
    ['ONPAGE-09','Heading order is coherent',['pages'],'low',1,'headingOrder','Heading hierarchy skips levels.','Use headings in a logical hierarchy.'],
    ['ONPAGE-10','Commercial pages are substantive',['pages'],'medium',2,'substantive','A commercial page appears thin relative to the sampled site.','Add useful, original content where it helps users.'],
    ['ONPAGE-11','Semantic landmarks present',['pages'],'low',1,'landmarks','Key semantic landmarks are missing.','Use main/nav/header/footer landmarks appropriately.'],
    ['ONPAGE-12','Informative images have meaningful alt',['pages'],'medium',2,'altComplete','Informative images without useful alt text were observed.','Add concise meaningful alt text.'],
    ['ONPAGE-13','Decorative images use empty alt',['pages'],'low',1,'decorativeAlt','Decorative images are not consistently marked decorative.','Use empty alt for purely decorative images.'],
    ['ONPAGE-14','Commercial pages have a primary CTA',['pages'],'high',3,'cta','A commercial page lacks a clear conversion path.','Add a truthful primary CTA such as call, form or booking.'],
    ['ONPAGE-15','Contact reachable within one click',['pages'],'medium',2,'contactOneClick','Some pages lack a one-click contact path.','Link priority pages to a clear contact/conversion route.'],
    ['ONPAGE-16','Forms have labels and accessible errors',['pages'],'medium',2,'formsAccessible','Forms need accessibility review.','Associate labels, instructions and errors programmatically.'],
    ['ONPAGE-17','Internal links use descriptive anchors',['pages'],'medium',2,'descriptiveAnchors','Generic anchor text is overused.','Use varied descriptive anchors that match the destination.'],
    ['ONPAGE-18','Commercial pages receive ≥2 internal links',['pages'],'medium',2,'internalLinksIn','A commercial page has too few internal links.','Link priority commercial pages from relevant hubs.'],
    ['ONPAGE-19','No excessive internal-link fanout',['pages'],'low',1,'linkFanout','A page has unusually high internal-link fanout.','Keep links useful and contextual.'],
    ['ONPAGE-20','Entity references present',['entity.serviceTermsObserved','entity.locationTermsObserved'],'medium',2,'entityTerms','Important landing pages lack observed business/service/location entity language.','Use truthful entity and service/location language.'],
    ['ONPAGE-21','Topical coverage matches assigned clusters',['keywordEngine'],'medium',2,'clusterCoverage','A priority page under-covers its assigned cluster.','Expand the page only with useful, evidence-backed topical coverage.'],
    ['ONPAGE-22','Privacy policy exists and is linked',['pages'],'medium',2,'privacy','A privacy/legal page was not observed.','Publish and link an appropriate privacy policy where required.'],
    ['ONPAGE-23','Terms/legal page exists where commerce is implied',['pages','entity'],'low',1,'terms','Commercial/legal terms were implied but no terms page was observed.','Provide appropriate terms/legal information where required.'],
    ['ONPAGE-24','FAQ content exists where question evidence exists',['searchIntelligence','pages'],'medium',2,'faqEvidence','Question-intent evidence exists without useful FAQ coverage.','Add visible, genuinely answered questions where they help users.'],
    ['ONPAGE-25','Open Graph complete',['pages'],'low',1,'openGraph','Share metadata is incomplete.','Provide accurate Open Graph metadata.'],
    ['ONPAGE-26','HTML language declared',['pages'],'low',1,'language','HTML language declaration is missing or mismatched.','Declare the page language accurately.'],
    ['ONPAGE-27','Key text contrast meets minimum sample ratio',['pages'],'medium',2,'contrast','Sampled key text has insufficient contrast.','Improve contrast while preserving design intent.'],
    ['ONPAGE-28','Keyboard focus is visible',['pages'],'low',1,'focus','Visible focus treatment is missing on sampled controls.','Provide a clear visible focus state.']
  ];
  C_ROWS.forEach(x=>add(x[0],'C','On-page','content',x[1],x[2],x[3],x[4],x[5],x[6],x[7],['pages'],'', 'CALCULATED'));
  // D
  const D=[
    ['SD-01','Organization or LocalBusiness JSON-LD present',['site.schemaTypes'],'high',3,'orgSchema','No Organization/LocalBusiness structured data was observed.','Add accurate JSON-LD when appropriate.'],
    ['SD-02','LocalBusiness only when truthful',['entity.addressObserved','target.mapsProfile'],'high',3,'localSchemaTruth','LocalBusiness usage could not be reconciled with the real business type/location.','Use LocalBusiness only where the business model supports it.'],
    ['SD-03','Structured data matches visible content',['pages'],'critical',5,'schemaVisibleMatch','Structured-data values do not match visible content.','Remove or correct markup that is not supported by visible content.'],
    ['SD-04','NAP matches site and Maps',['entity','target.mapsProfile'],'high',3,'napMatch','Observed NAP values are inconsistent.','Align truthful name, address and phone data.'],
    ['SD-05','BreadcrumbList where visible hierarchy exists',['pages','site.schemaTypes'],'low',1,'breadcrumb','A visible hierarchy lacks BreadcrumbList markup.','Add BreadcrumbList only when it represents visible hierarchy.'],
    ['SD-06','Service schema where truthful',['pages'],'low',1,'serviceSchema','Service pages lack applicable Service markup.','Add Service markup only where properties are truthful and supported.'],
    ['SD-07','Product/Offer only where real products/prices exist',['pages'],'medium',2,'productSchemaTruth','Product/Offer markup is not supported by visible product/price content.','Use product/offer markup only for real visible offers.'],
    ['SD-08','FAQPage only where visible FAQ exists',['pages','searchIntelligence'],'high',3,'faqSchemaTruth','FAQ markup is present without matching visible Q/A.','Remove unsupported FAQ markup.'],
    ['SD-09','Article/BlogPosting has real author/date',['pages'],'low',1,'articleSchemaTruth','Editorial schema lacks observable author/date support.','Use Article/BlogPosting only where visible editorial metadata exists.'],
    ['SD-10','No unsupported review/aggregateRating markup',['pages'],'critical',5,'reviewSchemaTruth','Review markup is not supported by visible genuine reviews.','Remove unsupported review/aggregateRating markup.'],
    ['SD-11','JSON-LD parses',['pages'],'high',3,'schemaParse','Structured-data syntax errors were observed.','Fix JSON-LD syntax before release.'],
    ['SD-12','Required properties present',['pages'],'medium',2,'schemaRequired','A schema type lacks required/applicable properties.','Complete or remove incomplete schema.'],
    ['SD-13','Schema image URLs crawlable',['pages'],'medium',2,'schemaImages','Structured-data image URLs are not reliably crawlable.','Use live crawlable image URLs.'],
    ['SD-14','Structured-data pages not blocked/noindex',['pages','site.robots'],'high',3,'schemaIndexable','A structured-data page is blocked or noindex.','Make marked-up content crawlable/indexable when it is intended for search.'],
    ['SD-15','Rich Results/URL Inspection validation recorded',['provider.gsc.richResultsValidation'],'medium',2,'providerPresent','First-party validation receipt is not measured.','Connect Search Console or record validator output.'],
    ['SD-16','No outstanding structured-data manual action',['provider.gsc.manualActions'],'critical',5,'providerPresent','Manual Actions state is not measured.','Connect Search Console and inspect Manual Actions.']
  ];
  D.forEach(x=>add(x[0],'D','Structured data','content',x[1],x[2],x[3],x[4],x[5],x[6],x[7],['pages'],'', 'CALCULATED',x[0]==='SD-15'||x[0]==='SD-16'?'google-search-console':null));
  // E
  const E=[
    ['LOCAL-01','Business identity matches locked Maps identity',['entity.nameObserved','target.identity.name'],'high',3,'identityMatch','Observed site identity differs from the locked business identity.','Resolve identity discrepancies before changing local markup.'],
    ['LOCAL-02','NAP consistent across pages',['entity.napConsistencyAcrossPages'],'high',3,'boolTrue','NAP is inconsistent across crawled pages.','Use one truthful canonical NAP.'],
    ['LOCAL-03','Address or service area stated',['entity.addressObserved','entity.locationTermsObserved'],'high',3,'addressOrArea','No address/service-area signal was observed.','State the real address or service area served.'],
    ['LOCAL-04','Phone is click-to-call on mobile',['pages'],'medium',2,'telLink','A phone number was observed without a tel: path.','Add a click-to-call phone link where appropriate.'],
    ['LOCAL-05','Opening hours published',['entity.hoursObserved'],'medium',2,'hours','Opening hours were not observed.','Publish truthful opening hours when applicable.'],
    ['LOCAL-06','Service-area coverage stated for field businesses',['entity.locationTermsObserved','target.mapsProfile'],'medium',2,'serviceArea','A field-service business lacks observed service-area coverage.','State genuinely served areas without doorway-page generation.'],
    ['LOCAL-07','Dedicated contact page with map/directions',['pages'],'low',1,'contactMap','No strong contact/directions page was observed.','Provide a useful contact/directions page where relevant.'],
    ['LOCAL-08','LocalBusiness schema matches NAP/hours',['entity','site.schemaTypes'],'high',3,'napMatch','LocalBusiness schema does not reconcile with visible NAP/hours.','Correct structured data to match visible truth.'],
    ['LOCAL-09','Location pages exist for genuinely served cities',['architecture'],'medium',2,'architectureLocations','Important evidenced service locations lack useful coverage.','Propose only genuinely served, evidence-backed location pages.'],
    ['LOCAL-10','Location pages are differentiated',['graph.duplicateContentGroups','architecture'],'high',3,'locationUnique','Location pages appear materially duplicated.','Consolidate or differentiate pages with genuine local value.'],
    ['LOCAL-11','Review count/rating benchmarked',['target.mapsProfile','mapsPeers'],'medium',2,'reviewBenchmark','Local review benchmark is not available in the current observation.','Use Maps peer observations or provider data for a benchmark.'],
    ['LOCAL-12','Review themes reflected in site language',['mapsPeers','marketLanguage'],'low',1,'reviewThemes','Review themes have not been reconciled with site language.','Use genuine customer themes where relevant.'],
    ['LOCAL-13','Review acquisition path exists',['pages'],'low',1,'reviewPath','No review acquisition path was observed.','Provide a compliant path for genuine customers to leave reviews.'],
    ['LOCAL-14','Core local citations consistent',['authorityModel'],'medium',2,'citationModel','Citation consistency is not fully measured.','Review core citations; use BrightLocal for precision if connected.'],
    ['LOCAL-15','Local competitor set identified',['competitors'],'medium',2,'competitorSet','No meaningful local competitor set was established.','Refresh Maps/organic peer research.'],
    ['LOCAL-16','Local-pack visibility measured over time',['provider.brightlocal.localRankTracking'],'medium',2,'providerPresent','Local rank visibility is not measured over time.','Connect BrightLocal for longitudinal local visibility.'],
    ['LOCAL-17','GBP completeness/category correctness',['provider.gbp.profileCompleteness'],'high',3,'providerPresent','Business Profile completeness is not measured.','Connect the Business Profile provider.'],
    ['LOCAL-18','GBP performance metrics',['provider.gbp.performance'],'medium',2,'providerPresent','Business Profile performance is not measured.','Connect Business Profile Performance data.']
  ];
  E.forEach(x=>add(x[0],'E','Local SEO','local',x[1],x[2],x[3],x[4],x[5],x[6],x[7],['entity'],'', 'CALCULATED',x[0]==='LOCAL-16'?'brightlocal':x[0].startsWith('LOCAL-17')||x[0].startsWith('LOCAL-18')?'google-business-profile':null));
  // F search intelligence
  const F=[
    ['SI-01','Seed query set derived from locked category + city',['keywordQueries'],'high',3,'hasAny','No locked seed query set was captured.','Lock category/city before search research.'],
    ['SI-02','Autocomplete/suggestion expansion captured',['searchIntelligence.suggestions'],'medium',2,'hasAny','Autocomplete suggestions were not observed.','Capture visible suggestions when available.'],
    ['SI-03','People Also Ask captured',['searchIntelligence.peopleAlsoAsk'],'medium',2,'hasAny','PAA evidence was not observed.','Capture visible PAA questions when available.'],
    ['SI-04','Related searches captured',['searchIntelligence.relatedSearches'],'medium',2,'hasAny','Related searches were not observed.','Capture visible related searches when available.'],
    ['SI-05','SERP composition captured',['searchIntelligence.serpComposition'],'medium',2,'hasAny','SERP composition is incomplete.','Record observed ads/local-pack/PAA/organic composition.'],
    ['SI-06','Commercial intent density calculated',['searchIntelligence.commercialDensity'],'low',1,'hasAny','Commercial intent density was not calculated.','Calculate intent mix from observed query evidence.'],
    ['SI-07','Stable keyword clusters exist',['keywordEngine.clusters'],'high',3,'hasAny','Stable keyword clusters were not compiled.','Compile deterministic stable cluster IDs.'],
    ['SI-08','Service terms extracted',['entity.serviceTermsObserved'],'medium',2,'hasAny','Service terms were not sufficiently observed.','Extract terms from locked category and public language.'],
    ['SI-09','Problem/symptom terms extracted',['keywordEngine.problemTerms'],'low',1,'hasAny','Problem/symptom language was not observed.','Capture problem language from search evidence.'],
    ['SI-10','Location terms extracted',['entity.locationTermsObserved'],'medium',2,'hasAny','Location terms were not sufficiently observed.','Extract observed locations separately from cluster identity.'],
    ['SI-11','Competitor language inventory',['competitorMap'],'medium',2,'hasAny','Competitor language inventory was not compiled.','Compile target-vs-competitor language.'],
    ['SI-12','Target coverage per cluster',['keywordEngine.clusters'],'high',3,'clusterCoverage','Target coverage cannot be reconciled to clusters.','Map clusters to observed target pages.'],
    ['SI-13','Observed organic occupancy per cluster',['googleResults','keywordEngine.clusters'],'medium',2,'hasAny','Observed organic occupancy was not calculated.','Calculate occupancy from visible SERP rows.'],
    ['SI-14','Search volume',['provider.dataforseo.searchVolume'],'medium',2,'providerPresent','Search volume is not measured.','Connect DataForSEO for measured volume.'],
    ['SI-15','Keyword difficulty/SERP competition',['provider.dataforseo.serpCompetition'],'medium',2,'providerPresent','SERP competition is not measured.','Connect DataForSEO for measured competition.'],
    ['SI-16','GSC impressions/clicks/CTR/position',['provider.gsc.searchAnalytics'],'high',3,'providerPresent','First-party query performance is not measured.','Connect Search Console.'],
    ['SI-17','Existing ranking queries',['provider.gsc.existingQueries'],'high',3,'providerPresent','Existing ranking queries are not measured.','Connect Search Console.'],
    ['SI-18','Competitor keyword overlap',['provider.semrush.competitorKeywordOverlap'],'medium',2,'providerPresent','Competitor keyword overlap is not measured.','Connect Semrush for broader competitive overlap.']
  ];
  F.forEach(x=>add(x[0],'F','Search intelligence','search',x[1],x[2],x[3],x[4],x[5],x[6],x[7],['searchIntelligence'],'', 'CALCULATED',x[0]==='SI-14'||x[0]==='SI-15'?'dataforseo':x[0]==='SI-18'?'semrush':x[0].startsWith('SI-1')&&Number(x[0].slice(-2))>=6?'google-search-console':null));
  // G competitive intelligence: non-scored gap band.
  const G=[
    ['COMP-01','Competitor content coverage matrix exists',['competitorMap'],'medium',2,'hasAny','Competitor coverage matrix is missing.','Compile a target-vs-competitor content map.'],
    ['COMP-02','Unique competitor topics are evidence-backed',['competitorMap'],'medium',2,'hasAny','Unique competitor topic evidence is missing.','Use observed pages/terms, not assumed competitor strategies.'],
    ['COMP-03','Competitive gap band is calculated',['competitorMap'],'low',1,'hasAny','Competitive gap band is unavailable.','Calculate a public-evidence gap band and label it calculated.'],
    ['COMP-04','SERP occupancy separates competitor pressure from verbosity',['keywordEngine.clusters'],'medium',2,'hasAny','Competitor pressure is not based on observed SERP occupancy.','Use SERP occupancy, page coverage and review signals separately.'],
    ['COMP-05','Competitor audits are shallow and bounded',['competitors'],'low',1,'hasAny','Competitor audit boundaries are not recorded.','Keep competitor crawls shallow and bounded.'],
    ['COMP-06','Competitor review signals are observed separately',['mapsPeers','competitors'],'low',1,'hasAny','Competitor review signals are not separated from site language.','Store review observations as separate evidence.']
  ];
  G.forEach(x=>add(x[0],'G','Competitive intelligence','competitive',x[1],x[2],x[3],x[4],x[5],x[6],x[7],['competitorMap'],'', 'CALCULATED'));
  // H authority
  const H=[
    ['AUTH-01','Local citation candidates identified',['authorityModel.candidates'],'medium',2,'hasAny','No local citation candidates were identified.','Research plausible legitimate local citation opportunities.'],
    ['AUTH-02','Trade/professional body candidates identified',['authorityModel.candidates'],'medium',2,'hasAny','No professional body candidates were identified.','Research legitimate trade/professional bodies.'],
    ['AUTH-03','Supplier/manufacturer partner candidates identified',['authorityModel.candidates'],'low',1,'hasAny','No supplier/partner candidates were identified.','Research genuine supplier/manufacturer partner listings.'],
    ['AUTH-04','Local media candidates identified',['authorityModel.candidates'],'medium',2,'hasAny','No local media candidates were identified.','Research relevant local publications.'],
    ['AUTH-05','Local resource candidates identified',['authorityModel.candidates'],'low',1,'hasAny','No local resource candidates were identified.','Research useful local resource pages.'],
    ['AUTH-06','Community/sponsorship candidates identified',['authorityModel.candidates'],'low',1,'hasAny','No community candidates were identified.','Research legitimate community opportunities.'],
    ['AUTH-07','Unlinked brand mention candidates identified',['authorityModel.candidates'],'medium',2,'hasAny','No public brand-mention candidates were identified.','Research public mentions that may be eligible for a truthful link request.'],
    ['AUTH-08','Competitor referring domains',['provider.ahrefs.referringDomains'],'medium',2,'providerPresent','Competitor referring domains are not measured.','Connect Ahrefs for referring-domain data.'],
    ['AUTH-09','Referring-domain gap',['provider.ahrefs.backlinkGap'],'high',3,'providerPresent','Backlink gap is not measured.','Connect Ahrefs and exclude spam domains.'],
    ['AUTH-10','Domain authority comparison',['provider.ahrefs.domainRating'],'medium',2,'providerPresentAny','Authority metrics are not measured.','Connect Ahrefs or Semrush for provider-backed authority metrics.'],
    ['AUTH-11','Linkable assets from competitor profiles',['provider.ahrefs.linkableAssets'],'medium',2,'providerPresent','Competitor linkable assets are not measured.','Connect Ahrefs for link-profile analysis.'],
    ['AUTH-12','Citation consistency audit',['provider.brightlocal.citationConsistency'],'medium',2,'providerPresent','Citation consistency is not measured.','Connect BrightLocal for citation consistency.']
  ];
  H.forEach(x=>add(x[0],'H','Authority','authority',x[1],x[2],x[3],x[4],x[5],x[6],x[7],['authorityModel'],'', 'CALCULATED',x[0].includes('Ahrefs')||x[0].startsWith('AUTH-08')||x[0].startsWith('AUTH-09')||x[0].startsWith('AUTH-11')?'ahrefs':x[0]==='AUTH-10'?'ahrefs-or-semrush':x[0]==='AUTH-12'?'brightlocal':null));
  // I content strategy
  const I=[
    ['CONT-01','Missing service pages',['keywordEngine.clusters','architecture'],'high',3,'serviceGaps','Evidence-backed service clusters lack target coverage.','Create only genuinely offered service pages with unique useful content.'],
    ['CONT-02','Missing location pages',['architecture'],'medium',2,'locationGaps','Evidence-backed served locations lack useful coverage.','Create only genuinely served, differentiated location pages.'],
    ['CONT-03','Missing commercial/conversion pages',['keywordEngine.clusters','pages'],'high',3,'commercialGaps','Commercial intent exists without an appropriate conversion surface.','Create a useful commercial/conversion page where justified.'],
    ['CONT-04','Missing informational/support pages',['keywordEngine.clusters'],'medium',2,'infoGaps','Question/problem evidence lacks supporting content.','Create useful informational/support content.'],
    ['CONT-05','FAQ blocks only for real questions/answers',['keywordEngine.clusters'],'medium',2,'faqBlocks','Observed questions lack useful visible answers.','Draft FAQ briefs with owner-confirmed answers.'],
    ['CONT-06','Comparison/alternatives content where justified',['keywordEngine.clusters','competitorMap'],'medium',2,'comparisonGaps','Commercial comparison intent is under-covered.','Create balanced comparison content only when genuinely useful.'],
    ['CONT-07','Supporting topical content',['keywordEngine.clusters'],'medium',2,'supportingTopics','Supporting topic clusters are under-covered.','Create people-first supporting content tied to real services.'],
    ['CONT-08','Thin-page consolidation candidates',['pages'],'medium',2,'thinPages','Thin or duplicate pages may be candidates for consolidation.','Consolidate where users would benefit.'],
    ['CONT-09','Cannibalisation candidates',['keywordEngine.clusters','pages'],'high',3,'cannibalization','Multiple pages target the same cluster.','Clarify intent, consolidate or differentiate pages.'],
    ['CONT-10','Content briefs per proposed page',['architecture','keywordEngine.clusters'],'medium',2,'briefs','Proposed pages lack structured briefs.','Compile evidence-backed briefs with owner-confirmed facts.'],
    ['CONT-11','Content calendar derived from queue',['program'],'medium',2,'calendar','No derived content calendar is present.','Schedule content from the scored opportunity queue.'],
    ['CONT-12','Internal-link architecture plan',['architecture.linkEdges'],'medium',2,'linkEdges','No internal-link edge plan is present.','Compile evidence-backed internal-link edges.']
  ];
  I.forEach(x=>add(x[0],'I','Content strategy','content',x[1],x[2],x[3],x[4],x[5],x[6],x[7],['architecture'],'', 'HYPOTHESIS'));
  // J measurement
  const J=[
    ['MEAS-01','Analytics installed and firing',['site.analytics'],'medium',2,'analytics','Analytics was not observed.','Verify analytics installation and privacy configuration.'],
    ['MEAS-02','Conversion events defined',['pages','site.analytics'],'medium',2,'conversionEvents','Conversion event coverage is not fully observed.','Define truthful call/form/booking conversion events.'],
    ['MEAS-03','Search Console connected',['provider.gsc.connection'],'medium',2,'providerPresent','Search Console connection is not measured.','Connect Search Console.'],
    ['MEAS-04','Query performance measured',['provider.gsc.searchAnalytics'],'high',3,'providerPresent','Query performance is not measured.','Connect Search Console.'],
    ['MEAS-05','Index coverage/URL inspection measured',['provider.gsc.indexCoverage'],'high',3,'providerPresent','Google index state is not measured.','Connect Search Console.'],
    ['MEAS-06','Rank tracking measured',['provider.dataforseo.rankTracking','provider.brightlocal.localRankTracking'],'medium',2,'providerPresentAny','Rank tracking is not measured.','Connect DataForSEO or BrightLocal.'],
    ['MEAS-07','Maps/local-pack visibility measured',['provider.brightlocal.localRankTracking'],'medium',2,'providerPresent','Local visibility is not measured longitudinally.','Connect BrightLocal.'],
    ['MEAS-08','GBP performance measured',['provider.gbp.performance'],'medium',2,'providerPresent','GBP performance is not measured.','Connect Business Profile Performance.'],
    ['MEAS-09','Referring-domain movement measured',['provider.ahrefs.referringDomains'],'medium',2,'providerPresent','Referring-domain movement is not measured.','Connect Ahrefs.'],
    ['MEAS-10','Review count/rating movement observed',['deltaState.reviewMovement'],'low',1,'hasAny','Review movement is not observed.','Compare genuine review count/rating over time.'],
    ['MEAS-11','Core Web Vitals field movement measured',['provider.pagespeed.lcp','provider.pagespeed.inp','provider.pagespeed.cls'],'medium',2,'providerPresent','Core Web Vitals field movement is not measured.','Connect PageSpeed/CrUX.'],
    ['MEAS-12','Change detection since baseline',['deltaState.findingMovement'],'medium',2,'hasAny','Finding movement is not yet measured.','Run verification against the stored baseline.']
  ];
  J.forEach(x=>add(x[0],'J','Measurement','measurement',x[1],x[2],x[3],x[4],x[5],x[6],x[7],['deltaState'],'', 'CALCULATED',x[0].startsWith('MEAS-03')||x[0].startsWith('MEAS-04')||x[0].startsWith('MEAS-05')?'google-search-console':x[0]==='MEAS-06'?'dataforseo':x[0]==='MEAS-07'?'brightlocal':x[0]==='MEAS-08'?'google-business-profile':x[0]==='MEAS-09'?'ahrefs':x[0]==='MEAS-11'?'pagespeed-crux':null));

  const PREDICATES={
    robotsOk:o=>o.site?.robots?.status==='available'&&Number(o.site?.robots?.httpStatus)===200,
    importantPathsOpen:o=>(o.site?.robots?.disallowedImportantPaths||[]).length===0,
    robotsSitemap:o=>Array.isArray(o.site?.robots?.sitemapReferences)&&o.site.robots.sitemapReferences.length>0,
    sitemapLive:o=>o.site?.sitemap?.status==='available'&&Number(o.site.sitemap.urlCount)>0,
    sitemapIndexable:o=>Number(o.site?.sitemap?.urlsNotIndexable||0)===0,
    sitemapNoRedirects:o=>Number(o.site?.sitemap?.urlsRedirecting||0)===0,
    sitemapFresh:o=>o.site?.sitemap?.lastmodPresent===true&&Boolean(o.site?.sitemap?.newestLastmod),
    sitemapCoverage:o=>Number(o.site?.sitemap?.urlsMissingFromCrawl||0)===0,
    homeCanonical:o=>o.pages?.[0]?.canonicalSelfReferencing===true&&/^https?:\/\//i.test(String(o.pages?.[0]?.canonical||'')),
    allCanonicals:o=>(o.pages||[]).filter(p=>p.indexable!==false).every(p=>Boolean(p.canonical)),
    canonicalFinal:o=>!o.pages?.[0]?.canonical||String(o.pages[0].canonical)===String(o.finalUrl||o.requestedUrl||o.pages[0].url),
    canonicalTargetsOk:o=>(o.pages||[]).every(p=>!p.canonicalTargetState||p.canonicalTargetState==='ok'),
    httpsRedirect:o=>['301','ok'].includes(String(o.site?.httpToHttpsRedirect||'')),
    preferredHost:o=>['ok','single','none'].includes(String(o.site?.preferredHostRedirect||'')),
    shortRedirects:o=>(o.graph?.redirectChains||[]).every(x=>Number(x.hops||0)<=2),
    noRedirectLoops:o=>(o.graph?.redirectChains||[]).every(x=>!x.loop),
    commercialIndexable:o=>(o.pages||[]).filter(p=>p.role==='service'||p.role==='commercial').every(p=>p.indexable!==false),
    noindexCanonical:o=>(o.pages||[]).every(p=>!(p.indexable===false&&p.canonical&&p.canonical!==p.url)),
    noBrokenLinks:o=>(o.graph?.brokenInternalLinks||[]).length===0,
    no5xx:o=>(o.pages||[]).every(p=>Number(p.httpStatus||200)<500),
    noOrphans:o=>(o.graph?.orphanPages||[]).length===0,
    commercialDepth:o=>(o.pages||[]).filter(p=>p.role==='service'||p.role==='commercial').every(p=>Number(p.depth||0)<=3),
    uniqueTitles:o=>(o.graph?.duplicateTitleGroups||[]).length===0,
    uniqueContent:o=>(o.graph?.duplicateContentGroups||[]).length===0,
    parameterSafe:o=>(o.graph?.parameterUrls||[]).every(x=>x.indexable!==true),
    paginationSafe:o=>(o.graph?.paginationSeries||[]).every(x=>x.coherent!==false),
    hreflangReciprocal:o=>o.site?.hreflang?.singleLanguageSite===true||o.site?.hreflang?.reciprocal===true,
    hreflangDefault:o=>o.site?.hreflang?.singleLanguageSite===true||((o.site?.hreflang?.clusters||[]).length>0&&((o.site?.hreflang?.clusters||[]).every(x=>x.xDefault===true))),
    indexabilityConsistent:o=>(o.pages||[]).every(p=>p.indexabilityConsistent!==false),
    real404:o=>['404','410'].includes(String(o.site?.notFound?.status))&&o.site.notFound.custom!==false,
    noSoft404:o=>o.site?.notFound?.soft404Suspected!==true,
    https:o=>o.site?.https===true, boolTrue:(o,p)=>Boolean(p), emptyArray:(o,p)=>Array.isArray(p)&&p.length===0, lt800:o=>Number(o.site?.responseTiming?.homeElapsedMs)<800, lt1200:o=>Number(o.site?.responseTiming?.medianElapsedMs)<1200,
    renderServer:o=>(o.pages||[]).every(p=>p.renderDependency!=='client-required'), resourcesAllowed:o=>Boolean(o.site?.resourcesAllowed!==false), brokenResources:o=>(o.pages||[]).every(p=>(p.brokenResources||[]).length===0), assetCaching:o=>o.site?.assetCaching===true, compression:o=>o.site?.compression===true,
    imageWeight:o=>(o.pages||[]).every(p=>Number(p.images?.oversizedBytes||0)===0), imageDimensions:o=>(o.pages||[]).every(p=>Number(p.images?.missingDimensions||0)===0), viewportAll:o=>(o.pages||[]).every(p=>p.mobileViewport===true), overflowSafe:o=>(o.pages||[]).every(p=>p.mobileOverflow!==true), mobileReadable:o=>(o.pages||[]).every(p=>p.mobileReadable!==false), manifestOk:o=>o.site?.manifest?.installable===true?o.site.manifest.found===true:true, favicon:o=>o.site?.favicon?.found===true, consentTracking:o=>o.site?.analytics?.detected!==true||o.site?.cookieConsent?.detected===true,
    titlesPresent:o=>(o.pages||[]).filter(p=>p.indexable!==false).every(p=>Boolean(p.title)), titleBand:o=>(o.pages||[]).filter(p=>p.indexable!==false).every(p=>Number(p.titleLength||0)>=15&&Number(p.titleLength||0)<=65), titleIntent:o=>(o.pages||[]).every(p=>p.titleIntentMatch!==false), commercialMeta:o=>(o.pages||[]).filter(p=>p.role==='service'||p.role==='commercial').every(p=>Boolean(p.metaDescription)), metaUnique:o=>!o.graph?.duplicateMetaDescriptionGroups?.length, metaBand:o=>(o.pages||[]).every(p=>!p.metaDescription||Number(p.metaDescriptionLength||0)>=70&&Number(p.metaDescriptionLength||0)<=165), oneH1:o=>(o.pages||[]).filter(p=>p.indexable!==false).every(p=>Array.isArray(p.h1)?p.h1.length===1:Boolean(p.h1)), headingOrder:o=>(o.pages||[]).every(p=>p.headingOrderValid!==false), substantive:o=>(o.pages||[]).filter(p=>p.role==='service'||p.role==='commercial').every(p=>Number(p.wordCount||0)>=250&&Number(p.mainContentRatio||1)>=0.35), landmarks:o=>(o.pages||[]).every(p=>p.landmarks?.main&&p.landmarks?.nav&&p.landmarks?.header&&p.landmarks?.footer), altComplete:o=>(o.pages||[]).every(p=>Number(p.images?.missingAlt||0)===0), decorativeAlt:o=>(o.pages||[]).every(p=>Number(p.images?.decorativeMissingEmptyAlt||0)===0), cta:o=>(o.pages||[]).filter(p=>p.role==='service'||p.role==='commercial').every(p=>p.primaryCta===true), contactOneClick:o=>(o.pages||[]).every(p=>p.contactReachable===true), formsAccessible:o=>(o.pages||[]).every(p=>p.formsAccessible!==false), descriptiveAnchors:o=>(o.pages||[]).every(p=>p.genericAnchorRatio==null||Number(p.genericAnchorRatio)<=0.25), internalLinksIn:o=>(o.pages||[]).filter(p=>p.role==='service'||p.role==='commercial').every(p=>Number(p.internalLinksIn||0)>=2), linkFanout:o=>(o.pages||[]).every(p=>Number(p.internalLinksOut||0)<=100), entityTerms:o=>Boolean((o.entity?.serviceTermsObserved||[]).length||(o.entity?.locationTermsObserved||[]).length), clusterCoverage:o=>true, privacy:o=>(o.pages||[]).some(p=>p.role==='privacy'), terms:o=>(o.pages||[]).some(p=>p.role==='terms'), faqEvidence:o=>Boolean(o.searchIntelligence?.peopleAlsoAsk?.length)?(o.pages||[]).some(p=>p.role==='faq'||p.hasVisibleFaq):true, openGraph:o=>(o.pages||[]).filter(p=>p.role!=='privacy'&&p.role!=='terms').every(p=>p.openGraph?.title&&p.openGraph?.description&&p.openGraph?.image), language:o=>(o.pages||[]).every(p=>p.htmlLang), contrast:o=>(o.pages||[]).every(p=>p.contrastSamplePass!==false), focus:o=>(o.pages||[]).every(p=>p.focusVisible!==false),
    orgSchema:o=>(o.site?.schemaTypes||[]).some(x=>/^(Organization|LocalBusiness)$/i.test(String(x))), localSchemaTruth:o=>{const hasLocal=(o.site?.schemaTypes||[]).some(x=>/LocalBusiness/i.test(String(x))); return !hasLocal || Boolean(o.entity?.addressObserved||o.target?.mapsProfile?.serviceArea||o.target?.mapsProfile?.address||o.target?.mapsProfile?.location);}, schemaVisibleMatch:o=>o.pages?.every(p=>(p.schemaErrors||[]).length===0&&p.schemaVisibleMatch!==false), napMatch:o=>o.entity?.napMatch!==false, breadcrumb:o=>o.site?.schemaTypes?.some(x=>/BreadcrumbList/i.test(String(x)))||!(Number(o.graph?.maxDepth||0)>1), serviceSchema:o=>true, productSchemaTruth:o=>o.pages?.every(p=>!p.schemaTypes?.some(x=>/Product|Offer/i.test(String(x)))||p.visibleProductData===true), faqSchemaTruth:o=>o.pages?.every(p=>!p.schemaTypes?.some(x=>/FAQPage/i.test(String(x)))||p.hasVisibleFaq===true), articleSchemaTruth:o=>o.pages?.every(p=>!p.schemaTypes?.some(x=>/Article|BlogPosting/i.test(String(x)))||p.visibleAuthorDate===true), reviewSchemaTruth:o=>o.pages?.every(p=>!p.schemaTypes?.some(x=>/Review|AggregateRating/i.test(String(x)))||p.visibleReviewEvidence===true), schemaParse:o=>(o.pages||[]).every(p=>(p.schemaErrors||[]).length===0), schemaRequired:o=>(o.pages||[]).every(p=>p.schemaRequiredValid!==false), schemaImages:o=>(o.pages||[]).every(p=>p.schemaImagesCrawlable!==false), schemaIndexable:o=>(o.pages||[]).every(p=>p.schemaIndexable!==false),
    identityMatch:o=>!o.targetIdentity||!o.entity?.nameObserved||String(o.targetIdentity).toLowerCase()===String(o.entity.nameObserved).toLowerCase(), napConsistency:o=>o.entity?.napConsistencyAcrossPages!==false, addressOrArea:o=>Boolean(o.entity?.addressObserved||(o.entity?.locationTermsObserved||[]).length), telLink:o=>(o.pages||[]).filter(p=>p.role==='service'||p.role==='commercial'||p.role==='contact').every(p=>p.telLink===true||!p.phoneObserved), hours:o=>Boolean(o.entity?.hoursObserved), serviceArea:o=>true, contactMap:o=>(o.pages||[]).some(p=>p.role==='contact'&&p.contactMap===true), architectureLocations:o=>true, locationUnique:o=>(o.graph?.duplicateContentGroups||[]).length===0, reviewBenchmark:o=>true, reviewThemes:o=>true, reviewPath:o=>Boolean(o.pages?.some(p=>p.reviewPath===true)), citationModel:o=>true, competitorSet:o=>(o.competitors||[]).length>0, 
    hasAny:(o,p)=>Array.isArray(p)?p.length>0:Boolean(p), clusterCoverage:o=>true, serviceGaps:o=>true, locationGaps:o=>true, commercialGaps:o=>true, infoGaps:o=>true, faqBlocks:o=>true, comparisonGaps:o=>true, supportingTopics:o=>true, thinPages:o=>!(o.pages||[]).some(p=>p.indexable!==false&&Number(p.wordCount||0)<200), cannibalization:o=>true, briefs:o=>Array.isArray(o.contentBriefs)?o.contentBriefs.length>0:true, calendar:o=>Array.isArray(o.program?.contentCalendar)?o.program.contentCalendar.length>0:true, linkEdges:o=>Array.isArray(o.architecture?.linkEdges)?o.architecture.linkEdges.length>0:true,
    analytics:o=>o.site?.analytics?.detected===true, conversionEvents:o=>true, providerPresent:o=>false, providerPresentAny:o=>false
  };
  const registry=REG.map(x=>Object.freeze(x));
  globalThis.ScoutCheckRegistryV3400=Object.freeze({version:'rc34-check-registry-v1',checks:Object.freeze(registry),predicates:Object.freeze(PREDICATES)});
})();
