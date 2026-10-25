/* RC34 — declarative provider capability map. Credentials and writes stay outside the dossier. */
(() => {
  'use strict';
  const catalog={
    'google-search-console':{tier:'P0',cost:'free',auth:'oauth',converts:['impressions','clicks','ctr','averagePosition','existingQueries','indexCoverage','googleSelectedCanonical','manualActions','richResultsValidation','connection','searchAnalytics'],unlocksChecks:['CRAWL-32','CRAWL-33','SD-15','SD-16','SI-16','SI-17','MEAS-03','MEAS-04','MEAS-05'],explains:'Replaces estimated visibility numbers with first-party Google search evidence.'},
    dataforseo:{tier:'P0',cost:'usage',auth:'api-key',converts:['searchVolume','keywordDifficulty','serpCompetition','cpc','rankTracking'],unlocksChecks:['SI-14','SI-15','MEAS-06'],explains:'Measures demand and SERP competition instead of inferring them.'},
    ahrefs:{tier:'P1',cost:'subscription',auth:'api-key',converts:['referringDomains','backlinkGap','domainRating','linkableAssets'],unlocksChecks:['AUTH-08','AUTH-09','AUTH-10','AUTH-11','MEAS-09'],explains:'Adds referring-domain and backlink-gap evidence.'},
    semrush:{tier:'P1',cost:'subscription',auth:'api-key',converts:['competitorKeywordOverlap','contentGap','historicalVisibility','authorityScore'],unlocksChecks:['SI-18','AUTH-10'],explains:'Adds broader competitor keyword/content overlap.'},
    'google-business-profile':{tier:'P1',cost:'free',auth:'oauth',converts:['profileCompleteness','businessImpressions','callClicks','websiteClicks','directionRequests','performance'],unlocksChecks:['LOCAL-17','LOCAL-18','MEAS-08'],explains:'Adds first-party Business Profile completeness and performance.'},
    'pagespeed-crux':{tier:'P1',cost:'free',auth:'api-key-or-public',converts:['lcp','inp','cls','labOpportunities'],unlocksChecks:['TECH-09','TECH-10','TECH-11','TECH-12','MEAS-11'],explains:'Adds field Core Web Vitals and reproducible lab evidence.'},
    brightlocal:{tier:'P2',cost:'subscription',auth:'api-key',converts:['localRankTracking','citationConsistency'],unlocksChecks:['LOCAL-14','LOCAL-16','MEAS-07','MEAS-06'],explains:'Adds longitudinal local-pack/rank and citation evidence.'}
  };
  function recommendationsFor(fields=[]){return Object.entries(catalog).map(([provider,c])=>{const converts=c.converts.filter(x=>fields.includes(x));return converts.length?{provider,converts,priority:c.tier,reason:c.explains,unlocksChecks:c.unlocksChecks}:null}).filter(Boolean);}
  globalThis.ScoutProviderCatalogV3400=Object.freeze({catalog:Object.freeze(catalog),recommendationsFor});
})();
