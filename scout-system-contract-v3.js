/* Scout System Contract runtime — schemaVersion 3. Classic script for MV3 importScripts. */
(() => {
  'use strict';
  const SCHEMA_VERSION = 3;
  const TRUTH_CLASSES = Object.freeze(['OBSERVED','CALCULATED','HYPOTHESIS','NOT_MEASURED']);
  const RECOMMENDATION_CONTRACT = Object.freeze({law:'L20',maxVisibleActions:5,requiresCanonicalGrowthAction:true,requiresObservedEvidenceRef:true});
  const RESCAN_CONTRACT = Object.freeze({version:'rc27-v1',modes:['full','delta'],defaultCadence:'weekly',automaticExternalWrites:false,requiresLockedIdentity:true,historyIsAppendOnly:true});
  const CERTIFICATION_CONTRACT = Object.freeze({law:'L23',version:'rc29-v1',failureClasses:['blocked','layout','network','tab-closed','extension-context','bug'],maxFailureRecords:100,extractorCanaryRequired:true,realAndroidCertification:'manual-required'});
  const AGENCY_CONTRACT = Object.freeze({law:'L19',version:'rc30-v1',operatorScopes:['self','agency'],concurrentGoogleTabs:1,interJobCooldownSec:120,maxActiveJobs:25,maxDailyGoogleQueries:100,rawEvidenceSharing:false,derivedDeliverablesShareable:true});
  const STAGES = Object.freeze([
    'identity.lock','seed.lock','google.research','maps.peers','competitors.classify','competitor.audit',
    'intelligence.keywords','intelligence.gaps','authority.research','benchmark','growth.plan','dossier.render','ai.review'
  ]);
  const COMPETITOR_CLASSES = Object.freeze(['DIRECT','ADJACENT','PEER','NOT_RELEVANT']);
  const RESEARCH_LIMITS = Object.freeze({
    maxGoogleQueriesPerSession: 12,
    maxGoogleOrganicRowsPerQuery: 5,
    maxCompetitorDeepAudits: 5,
    maxCompetitorPagesPerAudit: 5,
    maxSitemapUrlsPerCompetitor: 50,
    maxAuthorityQueries: 8,
    maxRetriesPerItem: 2,
    maxEvidenceLogEntries: 2500,
    maxScanRuns: 26,
    maxStageHeartbeatAgeMs: 120000,
    interQueryDelayMinMs: 8000,
    interQueryDelayMaxMs: 25000,
    alarmWakeFloorMs: 30000
  });
  const STAGE_TRANSITIONS = Object.freeze({
    'identity.lock':['seed.lock'],
    'seed.lock':['google.research'],
    'google.research':['maps.peers'],
    'maps.peers':['competitors.classify'],
    'competitors.classify':['competitor.audit'],
    'competitor.audit':['intelligence.keywords'],
    'intelligence.keywords':['intelligence.gaps'],
    'intelligence.gaps':['authority.research'],
    'authority.research':['benchmark'],
    'benchmark':['growth.plan'],
    'growth.plan':['dossier.render'],
    'dossier.render':['ai.review','identity.lock'],
    'ai.review':['identity.lock']
  });
  const ATTRIBUTE_CATEGORY_RE = /(?:wheelchair|accessible|accessibility|dine[- ]?in|takeaway|takeout|delivery|curbside|outdoor seating|reservations?|wifi|wi-fi|restroom|toilet|parking|pet[- ]?friendly|family[- ]?friendly|good for|accepts|credit cards?|debit cards?|mobile payments?|breakfast|lunch|dinner|brunch|dessert|alcohol|beer|wine|amenities|service options)/iu;
  const text = (v) => String(v ?? '').replace(/\s+/g,' ').trim();
  const unique = (values=[]) => [...new Set((Array.isArray(values)?values:[]).filter(Boolean))];
  const normalizeCompetitorClass = (value='') => {
    const raw=text(value).toUpperCase().replace(/[\s-]+/g,'_');
    if(raw==='DIRECT_COMPETITOR'||raw==='ORGANIC_DIRECT_COMPETITOR'||raw==='DIRECT') return 'DIRECT';
    if(raw==='ADJACENT_COMPETITOR'||raw==='ADJACENT') return 'ADJACENT';
    if(raw==='NOT_RELEVANT'||raw==='IRRELEVANT') return 'NOT_RELEVANT';
    return 'PEER';
  };
  const classifyFailure = (error={}, context={}) => {
    const message=text(error?.message||error||context?.message).toLowerCase();
    const code=text(error?.code||context?.code).toLowerCase();
    const reason=text(context?.reason||context?.type).toLowerCase();
    let failureClass='bug';
    if(/consent|captcha|unusual traffic|human verification|operator-action|required/.test(`${message} ${code} ${reason}`)) failureClass='blocked';
    else if(/layout|extractor|selector|suspect|unexpected serp/.test(`${message} ${code} ${reason}`)) failureClass='layout';
    else if(/network|fetch|offline|timed? out|timeout|dns|connection|net::/.test(`${message} ${code} ${reason}`)) failureClass='network';
    else if(/tab.*closed|no tab with id|tabs?.*removed|target closed/.test(`${message} ${code} ${reason}`)) failureClass='tab-closed';
    else if(/extension context invalidated|context has been invalidated|reload required/.test(`${message} ${code} ${reason}`)) failureClass='extension-context';
    return {version:CERTIFICATION_CONTRACT.version,failureClass,stage:text(context?.stage),surface:text(context?.surface),itemId:text(context?.itemId),message:text(error?.message||error||context?.message).slice(0,500),code:text(error?.code||context?.code).slice(0,120),at:Number(context?.at||Date.now()),recoverable:failureClass!=='bug'};
  };
  const assessExtractorCanary = (input={}) => {
    const rows=Array.isArray(input?.rows)?input.rows:[];
    const signals=input?.signals||{};
    const blocked=Boolean(input?.blocked||signals?.blocked);
    if(blocked) return {version:CERTIFICATION_CONTRACT.version,status:'blocked',truthSafe:false,reason:text(input?.blockReason||signals?.blockReason)||'operator-action-required'};
    if(rows.length>0) return {version:CERTIFICATION_CONTRACT.version,status:'pass',truthSafe:true,reason:'organic-rows-captured',rowCount:rows.length};
    if(Boolean(signals?.explicitNoResults)) return {version:CERTIFICATION_CONTRACT.version,status:'empty-legit',truthSafe:true,reason:'explicit-no-results',rowCount:0};
    const rich=Number(signals?.bodyTextLength||0)>=300 || Number(signals?.h3Count||0)>=2 || Number(signals?.anchorCount||0)>=10 || Number(signals?.candidateHeadingCount||0)>=1;
    const searchSurface=Boolean(signals?.googleSearchSurface);
    if(searchSurface && rich) return {version:CERTIFICATION_CONTRACT.version,status:'suspect-layout',truthSafe:false,reason:'google-search-page-has-content-but-organic-extractor-returned-zero',rowCount:0,signals:{bodyTextLength:Number(signals?.bodyTextLength||0),h3Count:Number(signals?.h3Count||0),anchorCount:Number(signals?.anchorCount||0),candidateHeadingCount:Number(signals?.candidateHeadingCount||0)}};
    return {version:CERTIFICATION_CONTRACT.version,status:'empty-uncertain',truthSafe:false,reason:'zero-organic-rows-without-explicit-no-results',rowCount:0};
  };
  const appendCertificationFailure = (job={}, failure={}) => {
    const record=failure?.failureClass?failure:classifyFailure(failure,{});
    const prior=Array.isArray(job?.certification?.failures)?job.certification.failures:[];
    const cap=Number(job?.certification?.maxFailureRecords||CERTIFICATION_CONTRACT.maxFailureRecords);
    return mergeJob(job,{certification:{...(job.certification||{}),version:CERTIFICATION_CONTRACT.version,lastFailure:record,failures:[...prior,record].slice(-cap)}});
  };
  const stageIndex = (stage='') => STAGES.indexOf(stage);
  const isTransitionAllowed = (from='', to='', {rescan=false}={}) => {
    if(!from || !to || from===to) return true;
    if(rescan && to==='identity.lock') return true;
    return (STAGE_TRANSITIONS[from]||[]).includes(to);
  };
  const nextStage = (stage='') => {
    const index=stageIndex(stage);
    return index>=0 && index<STAGES.length-1 ? STAGES[index+1] : null;
  };
  const mergeJob = (job={}, patch={}) => {
    const base={...blankJob(job?.businessId||patch?.businessId||''),...(job||{})};
    const next={...base,...(patch||{}),schemaVersion:SCHEMA_VERSION,updatedAt:Date.now()};
    next.target={...(base.target||{}),...(patch.target||{})};
    next.target.identity={...(base.target?.identity||{}),...(patch.target?.identity||{})};
    next.target.mapsProfile={...(base.target?.mapsProfile||{}),...(patch.target?.mapsProfile||{})};
    next.target.registry={...(base.target?.registry||{}),...(patch.target?.registry||{})};
    if(Object.prototype.hasOwnProperty.call(patch.target||{},'scanSnapshot')) next.target.scanSnapshot=patch.target?.scanSnapshot ?? base.target?.scanSnapshot ?? null;
    else next.target.scanSnapshot=base.target?.scanSnapshot ?? null;
    if(Object.prototype.hasOwnProperty.call(patch||{},'researchSeed')) next.researchSeed=preserveLockedSeed(base.researchSeed,patch.researchSeed);
    else next.researchSeed=base.researchSeed;
    next.completedStages=unique([...(base.completedStages||[]),...(patch.completedStages||[])]);
    next.failedStages=unique([...(base.failedStages||[]),...(patch.failedStages||[])]);
    next.retryCounts={...(base.retryCounts||{}),...(patch.retryCounts||{})};
    next.dossierState={...(base.dossierState||{}),...(patch.dossierState||{})};
    next.searchIntelligence={...(base.searchIntelligence||{}),...(patch.searchIntelligence||{})};
    next.scheduler={...(base.scheduler||{}),...(patch.scheduler||{})};
    next.scheduler.workerTabs={...(base.scheduler?.workerTabs||{}),...(patch.scheduler?.workerTabs||{})};
    next.scheduler.google={...(base.scheduler?.google||{}),...(patch.scheduler?.google||{})};
    next.scheduler.rescan={...(base.scheduler?.rescan||{}),...(patch.scheduler?.rescan||{})};
    next.scanHistory=Array.isArray(patch?.scanHistory)?[...patch.scanHistory]:[...(base.scanHistory||[])];
    const scanCap=Number(next.limits?.maxScanRuns||RESEARCH_LIMITS.maxScanRuns);
    if(next.scanHistory.length>scanCap) next.scanHistory=next.scanHistory.slice(-scanCap);
    if(Object.prototype.hasOwnProperty.call(patch||{},'activeScan')) next.activeScan=patch.activeScan; else next.activeScan=base.activeScan||null;
    next.deltaState={...(base.deltaState||{}),...(patch.deltaState||{})};
    next.certification={...(base.certification||{}),...(patch.certification||{})};
    if(Array.isArray(patch?.certification?.failures)) next.certification.failures=[...patch.certification.failures].slice(-Number(next.certification.maxFailureRecords||CERTIFICATION_CONTRACT.maxFailureRecords));
    next.autonomy={...(base.autonomy||{}),...(patch.autonomy||{})};
    next.limits={...(base.limits||{}),...(patch.limits||{})};
    if(Object.prototype.hasOwnProperty.call(patch||{},'pause')) next.pause=patch.pause;
    else next.pause=base.pause||null;
    next.evidenceLog=Array.isArray(patch?.evidenceLog)?[...patch.evidenceLog]:[...(base.evidenceLog||[])];
    if(next.evidenceLog.length>Number(next.limits?.maxEvidenceLogEntries||RESEARCH_LIMITS.maxEvidenceLogEntries)) {
      next.evidenceLog=next.evidenceLog.slice(0,Number(next.limits?.maxEvidenceLogEntries||RESEARCH_LIMITS.maxEvidenceLogEntries));
      next.dossierState={...(next.dossierState||{}),evidenceLogAtCapacity:true};
    }
    return next;
  };
  const markStageRunning = (job={}, stage='', cursor=null) => {
    if(job?.stage && !isTransitionAllowed(job.stage,stage)) throw new Error(`Illegal Scout stage transition: ${job.stage} -> ${stage}`);
    return mergeJob(job,{status:'running',stage,cursor});
  };
  const markStageComplete = (job={}, stage='', patch={}) => {
    const desired=patch?.nextStage||nextStage(stage)||stage;
    if(!isTransitionAllowed(stage,desired)) throw new Error(`Illegal Scout stage transition: ${stage} -> ${desired}`);
    const next=mergeJob(job,{...(patch||{}),status:patch?.status||'running',stage:desired,completedStages:[stage]});
    next.failedStages=(next.failedStages||[]).filter((x)=>x!==stage); return next;
  };
  const markStageFailed = (job={}, stage='', error='', retryCount=0, advance=true) => mergeJob(job,{status:advance?'running':'partial',stage:advance?(nextStage(stage)||stage):stage,failedStages:[stage],retryCounts:{[stage]:Number(retryCount||0)},lastError:text(error)});

  const evidenceId = (businessId='', record={}) => `ev_${stableHash([text(businessId),text(record.queryId),Number(record.capturedAt||0),text(record.url),text(record.position),text(record.kind||record.evidenceSource)].join('|'))}`;
  const appendEvidence = (job={}, record={}) => {
    const capturedAt=Number(record?.capturedAt||Date.now());
    const normalized={...record,capturedAt,truthClass:TRUTH_CLASSES.includes(record?.truthClass)?record.truthClass:'OBSERVED'};
    if(!normalized.scanId && job?.activeScan?.scanId) normalized.scanId=job.activeScan.scanId;
    normalized.id=text(record?.id)||evidenceId(job?.businessId||'',normalized);
    const existing=new Set((job?.evidenceLog||[]).map((r)=>text(r?.id)));
    if(existing.has(normalized.id)) return mergeJob(job,{});
    const cap=Number(job?.limits?.maxEvidenceLogEntries||RESEARCH_LIMITS.maxEvidenceLogEntries);
    if((job?.evidenceLog||[]).length>=cap) return mergeJob(job,{dossierState:{...(job.dossierState||{}),evidenceLogAtCapacity:true}});
    return mergeJob(job,{evidenceLog:[...(job?.evidenceLog||[]),normalized]});
  };
  const pauseJob = (job={}, reason='operator-action-required', details={}) => mergeJob(job,{
    status:'paused',
    pause:{reason:text(reason),requiresUserAction:true,at:Date.now(),details:{...(details||{})}},
    scheduler:{...(job.scheduler||{}),nextEligibleAt:null,pendingAction:null}
  });
  const resumeJob = (job={}) => mergeJob(job,{status:'running',pause:null});

  const assertReadOnlyAutonomy = (job={}, action='research') => {
    if(job?.autonomy?.externalWritesAllowed!==false) throw new Error('Scout research contract requires read-only autonomy.');
    const external=/publish|send|outreach|reply|edit-profile|update-profile|deploy|post|write-external/i.test(text(action));
    if(external) throw new Error(`External action requires explicit human approval: ${text(action)}`);
    return true;
  };

  const recommendationEvidenceGate = (recommendation={}, observedEvidenceRefs=[]) => {
    const refs=unique(recommendation?.evidenceRefs||recommendation?.evidenceClaimIds||[]).map(text).filter(Boolean);
    const observed=new Set(unique(observedEvidenceRefs).map(text).filter(Boolean));
    const canonical=Boolean(text(recommendation?.canonicalGrowthActionId||recommendation?.actionId));
    const matched=refs.filter((ref)=>observed.has(ref));
    return {ok:canonical&&matched.length>0,canonical,evidenceRefs:refs,observedEvidenceRefs:matched,law:'L20'};
  };

  // L21 — historical delta truth boundary. Movement is CALCULATED only from
  // two immutable, dated scan summaries. A single snapshot can establish a
  // baseline, never velocity, rank movement, recovery, or regression.
  const finiteNumber = (value) => Number.isFinite(Number(value)) ? Number(value) : null;
  const daysBetween = (older, newer) => {
    const a=Number(older||0), b=Number(newer||0);
    return a>0 && b>a ? (b-a)/86400000 : null;
  };
  const monthlyVelocity = (before, after, days) => {
    const a=finiteNumber(before), b=finiteNumber(after), d=finiteNumber(days);
    if(a===null || b===null || d===null || d<=0) return null;
    return Number((((b-a)/d)*30).toFixed(2));
  };
  const positionMovement = (before, after) => {
    const a=finiteNumber(before), b=finiteNumber(after);
    if(a===null && b===null) return {type:'unchanged-unranked',change:null};
    if(a===null && b!==null) return {type:'gained',change:null};
    if(a!==null && b===null) return {type:'lost',change:null};
    const change=a-b; // positive means a move toward position #1
    return {type:change>0?'improved':change<0?'declined':'unchanged',change};
  };
  const keyed = (rows=[], keys=['id']) => {
    const map=new Map();
    for(const row of Array.isArray(rows)?rows:[]) {
      const key=keys.map(k=>text(row?.[k])).find(Boolean);
      if(key) map.set(key,row);
    }
    return map;
  };
  const compileScanDelta = (previous={}, current={}) => {
    const previousScanId=text(previous?.scanId), currentScanId=text(current?.scanId);
    const previousAt=Number(previous?.completedAt||previous?.capturedAt||0), currentAt=Number(current?.completedAt||current?.capturedAt||0);
    if(!previousScanId || !currentScanId || !previousAt || !currentAt || currentAt<=previousAt) {
      return {version:RESCAN_CONTRACT.version,status:'NOT_MEASURED',truthClass:'NOT_MEASURED',baselineScanId:previousScanId||null,currentScanId:currentScanId||null,compiledAt:Date.now(),keywordMovement:[],reviewMovement:null,peerMovement:[],competitorChanges:[],targetChanges:[],verificationSignals:[],summary:null,reason:'two-dated-scan-snapshots-required'};
    }
    const elapsedDays=daysBetween(previousAt,currentAt);
    const prevKeywords=keyed(previous?.keywords,['queryId','query']);
    const currKeywords=keyed(current?.keywords,['queryId','query']);
    const keywordKeys=unique([...prevKeywords.keys(),...currKeywords.keys()]);
    const keywordMovement=keywordKeys.map((key)=>{
      const before=prevKeywords.get(key)||{}, after=currKeywords.get(key)||{};
      const movement=positionMovement(before?.position,after?.position);
      return {queryId:text(after?.queryId||before?.queryId||key),query:text(after?.query||before?.query),previousPosition:finiteNumber(before?.position),currentPosition:finiteNumber(after?.position),type:movement.type,change:movement.change,previousUrl:text(before?.url)||null,currentUrl:text(after?.url)||null,truthClass:'CALCULATED'};
    });
    const previousReviewCount=finiteNumber(previous?.target?.reviewCount), currentReviewCount=finiteNumber(current?.target?.reviewCount);
    const previousRating=finiteNumber(previous?.target?.rating), currentRating=finiteNumber(current?.target?.rating);
    const reviewMovement=(previousReviewCount!==null || currentReviewCount!==null || previousRating!==null || currentRating!==null) ? {
      previousCount:previousReviewCount,currentCount:currentReviewCount,countDelta:previousReviewCount!==null&&currentReviewCount!==null?currentReviewCount-previousReviewCount:null,
      previousRating,currentRating,ratingDelta:previousRating!==null&&currentRating!==null?Number((currentRating-previousRating).toFixed(2)):null,
      elapsedDays,reviewsPer30Days:monthlyVelocity(previousReviewCount,currentReviewCount,elapsedDays),truthClass:'CALCULATED'
    } : null;
    const prevPeers=keyed(previous?.peers,['id','mapsUrl','name']), currPeers=keyed(current?.peers,['id','mapsUrl','name']);
    const peerKeys=unique([...prevPeers.keys(),...currPeers.keys()]);
    const peerMovement=peerKeys.map((key)=>{
      const before=prevPeers.get(key)||{}, after=currPeers.get(key)||{};
      const a=finiteNumber(before?.reviewCount), b=finiteNumber(after?.reviewCount);
      const ra=finiteNumber(before?.rating), rb=finiteNumber(after?.rating);
      return {id:text(after?.id||before?.id||key),name:text(after?.name||before?.name),previousReviewCount:a,currentReviewCount:b,reviewDelta:a!==null&&b!==null?b-a:null,reviewsPer30Days:monthlyVelocity(a,b,elapsedDays),previousRating:ra,currentRating:rb,ratingDelta:ra!==null&&rb!==null?Number((rb-ra).toFixed(2)):null,truthClass:'CALCULATED'};
    });
    const prevCompetitors=keyed(previous?.competitors,['id','domain','mapsUrl','name']), currCompetitors=keyed(current?.competitors,['id','domain','mapsUrl','name']);
    const competitorKeys=unique([...prevCompetitors.keys(),...currCompetitors.keys()]);
    const competitorChanges=competitorKeys.map((key)=>{
      const before=prevCompetitors.get(key), after=currCompetitors.get(key);
      if(!before) return {id:text(after?.id||key),name:text(after?.name),type:'added',truthClass:'CALCULATED'};
      if(!after) return {id:text(before?.id||key),name:text(before?.name),type:'removed',truthClass:'CALCULATED'};
      const beforeCount=finiteNumber(before?.reviewCount), afterCount=finiteNumber(after?.reviewCount);
      const changedFields=[];
      if(text(before?.websiteFingerprint)!==text(after?.websiteFingerprint) && (before?.websiteFingerprint||after?.websiteFingerprint)) changedFields.push('website');
      if(beforeCount!==afterCount) changedFields.push('reviews');
      if(finiteNumber(before?.rating)!==finiteNumber(after?.rating)) changedFields.push('rating');
      if(text(before?.class)!==text(after?.class)) changedFields.push('classification');
      return {id:text(after?.id||before?.id||key),name:text(after?.name||before?.name),type:changedFields.length?'changed':'unchanged',changedFields,previousReviewCount:beforeCount,currentReviewCount:afterCount,reviewsPer30Days:monthlyVelocity(beforeCount,afterCount,elapsedDays),truthClass:'CALCULATED'};
    }).filter((row)=>row.type!=='unchanged');
    const targetChanges=[];
    const beforeWebsite=text(previous?.target?.website), afterWebsite=text(current?.target?.website);
    if(beforeWebsite!==afterWebsite) targetChanges.push({field:'website',before:beforeWebsite||null,after:afterWebsite||null,truthClass:'CALCULATED'});
    const beforeFingerprint=text(previous?.target?.websiteFingerprint), afterFingerprint=text(current?.target?.websiteFingerprint);
    if((beforeFingerprint||afterFingerprint) && beforeFingerprint!==afterFingerprint) targetChanges.push({field:'websiteFingerprint',before:beforeFingerprint||null,after:afterFingerprint||null,truthClass:'CALCULATED'});
    const counts={improved:0,declined:0,gained:0,lost:0,unchanged:0};
    for(const row of keywordMovement) if(Object.prototype.hasOwnProperty.call(counts,row.type)) counts[row.type]+=1;
    return {
      version:RESCAN_CONTRACT.version,status:'CALCULATED',truthClass:'CALCULATED',baselineScanId:previousScanId,currentScanId,compiledAt:Date.now(),elapsedDays,
      keywordMovement,reviewMovement,peerMovement,competitorChanges,targetChanges,verificationSignals:[],
      summary:{...counts,reviewDelta:reviewMovement?.countDelta??null,reviewsPer30Days:reviewMovement?.reviewsPer30Days??null,competitorChanges:competitorChanges.length,targetChanges:targetChanges.length}
    };
  };
  const reviewVelocityAllowed = (job={}, velocity=null) => {
    if(!velocity) return true;
    if(velocity.status==='NOT_MEASURED' && velocity.truthClass==='NOT_MEASURED') return true;
    const baseline=text(job?.deltaState?.baselineScanId), current=text(job?.deltaState?.currentScanId);
    return velocity.status==='CALCULATED' && velocity.truthClass==='CALCULATED' && job?.deltaState?.status==='CALCULATED' && Boolean(baseline) && Boolean(current)
      && text(velocity?.baselineScanId)===baseline && text(velocity?.currentScanId)===current
      && Number.isFinite(Number(velocity?.elapsedDays)) && Number(velocity.elapsedDays)>0 && Number.isFinite(Number(velocity?.reviewsPer30Days));
  };

  const domain = (url) => { try { return new URL(url).hostname.replace(/^www\./i,'').toLowerCase(); } catch { return ''; } };
  const stableHash = (value='') => { let h=2166136261; for(const ch of String(value)){ h ^= ch.charCodeAt(0); h = Math.imul(h,16777619); } return (h>>>0).toString(36); };
  const queryId = (query='') => `q_${stableHash(text(query).toLowerCase())}`;
  const classifyUrl = (url='') => {
    const h=domain(url);
    if(!h) return 'other';
    if(/(?:^|\.)(?:wolt\.|bolt\.|tripadvisor\.|booking\.|ubereats\.|doordash\.)/i.test(h)) return 'aggregator-platform';
    if(/(?:^|\.)(?:facebook\.|instagram\.|tiktok\.|linkedin\.|youtube\.)/i.test(h)) return 'social';
    if(/(?:directory|catalog|katalog|rekvizitai|geltoni|imones)/i.test(h)) return 'directory';
    return 'direct-business-or-editorial';
  };
  const safeCategory = (v='') => {
    const c=text(v);
    return !c || ATTRIBUTE_CATEGORY_RE.test(c) ? '' : c;
  };
  const normalizeSeed = (seed={}) => ({
    category:safeCategory(seed.category) || 'CATEGORY_UNKNOWN',
    city:text(seed.city), country:text(seed.country), language:text(seed.language)||'lt',
    categorySource:text(seed.categorySource||seed.source), citySource:text(seed.citySource)||'google-maps-address',
    locked:Boolean(seed.locked)
  });
  const preserveLockedSeed = (prior, proposed) => {
    const p=normalizeSeed(prior||{}), n=normalizeSeed(proposed||{});
    if(!p.locked) return n;
    const core=['category','city','country','language'];
    const changed=core.some(k=>text(p[k]).toLowerCase()!==text(n[k]).toLowerCase());
    if(changed) return {...p, locked:true, lockViolation:{attempted:n,at:Date.now()}};
    return {...p,...n,locked:true};
  };
  // rc.30 — scoped-operator contract. This is a scope/scheduler layer over
  // independent schema-v3 business jobs, never a second evidence universe.
  const blankOperatorAccount = (scope='self') => ({
    schemaVersion:4,version:AGENCY_CONTRACT.version,operatorScope:AGENCY_CONTRACT.operatorScopes.includes(scope)?scope:'self',
    activeBusinessId:null,businesses:[],queue:[],globalGoogleLease:null,lastGoogleJobReleasedAt:null,lastGoogleJobBusinessId:null,
    globalLimits:{maxActiveJobs:AGENCY_CONTRACT.maxActiveJobs,maxDailyGoogleQueries:AGENCY_CONTRACT.maxDailyGoogleQueries,concurrentGoogleTabs:AGENCY_CONTRACT.concurrentGoogleTabs,interJobCooldownSec:AGENCY_CONTRACT.interJobCooldownSec},
    queuePolicy:{concurrentGoogleTabs:AGENCY_CONTRACT.concurrentGoogleTabs,interJobCooldownSec:AGENCY_CONTRACT.interJobCooldownSec},
    dataSharing:{rawEvidenceSharing:false,derivedDeliverablesShareable:true},updatedAt:Date.now()
  });
  const normalizeOperatorAccount = (account={}) => {
    const base=blankOperatorAccount(account?.operatorScope);
    const businesses=(Array.isArray(account?.businesses)?account.businesses:[]).slice(0,AGENCY_CONTRACT.maxActiveJobs).map((row)=>({
      businessId:text(row?.businessId),displayName:text(row?.displayName),status:['active','paused','archived'].includes(text(row?.status))?text(row.status):'active',
      scanMode:['full','delta'].includes(text(row?.scanMode))?text(row.scanMode):'full',schedule:{cadence:text(row?.schedule?.cadence)||'weekly',dayOfWeek:Number.isFinite(Number(row?.schedule?.dayOfWeek))?Number(row.schedule.dayOfWeek):1,nextRunAt:Number(row?.schedule?.nextRunAt||0)||null},
      dataSharing:{dossierDelivery:row?.dataSharing?.dossierDelivery!==false,rawEvidenceSharing:false},retention:{months:Math.max(1,Math.min(24,Number(row?.retention?.months||12)))},registeredAt:Number(row?.registeredAt||Date.now()),updatedAt:Number(row?.updatedAt||Date.now())
    })).filter((row)=>row.businessId);
    const ids=new Set(businesses.map((row)=>row.businessId));
    const queue=(Array.isArray(account?.queue)?account.queue:[]).map((row)=>({businessId:text(row?.businessId),status:['queued','running','paused'].includes(text(row?.status))?text(row.status):'queued',queuedAt:Number(row?.queuedAt||Date.now()),updatedAt:Number(row?.updatedAt||Date.now())})).filter((row)=>ids.has(row.businessId)).slice(0,AGENCY_CONTRACT.maxActiveJobs);
    const active=ids.has(text(account?.activeBusinessId))?text(account.activeBusinessId):(businesses[0]?.businessId||null);
    const lease=account?.globalGoogleLease&&ids.has(text(account.globalGoogleLease.businessId))?{businessId:text(account.globalGoogleLease.businessId),acquiredAt:Number(account.globalGoogleLease.acquiredAt||Date.now()),reservedQueries:Math.max(0,Number(account.globalGoogleLease.reservedQueries||0)),status:'active'}:null;
    return {...base,...account,schemaVersion:4,version:AGENCY_CONTRACT.version,operatorScope:AGENCY_CONTRACT.operatorScopes.includes(text(account?.operatorScope))?text(account.operatorScope):'self',activeBusinessId:active,businesses,queue,globalGoogleLease:lease,
      globalLimits:{...base.globalLimits,...(account?.globalLimits||{}),maxActiveJobs:AGENCY_CONTRACT.maxActiveJobs,maxDailyGoogleQueries:AGENCY_CONTRACT.maxDailyGoogleQueries,concurrentGoogleTabs:1,interJobCooldownSec:AGENCY_CONTRACT.interJobCooldownSec},
      queuePolicy:{concurrentGoogleTabs:1,interJobCooldownSec:AGENCY_CONTRACT.interJobCooldownSec},dataSharing:{rawEvidenceSharing:false,derivedDeliverablesShareable:true},updatedAt:Number(account?.updatedAt||Date.now())};
  };
  const registerOperatorBusiness = (account={}, input={}) => {
    const next=normalizeOperatorAccount(account); const businessId=text(input?.businessId); if(!businessId) throw new Error('Agency businessId is required.');
    const found=next.businesses.find((row)=>row.businessId===businessId);
    const row={businessId,displayName:text(input?.displayName||found?.displayName||businessId),status:['active','paused','archived'].includes(text(input?.status))?text(input.status):text(found?.status)||'active',scanMode:['full','delta'].includes(text(input?.scanMode))?text(input.scanMode):text(found?.scanMode)||'full',schedule:{...(found?.schedule||{}),...(input?.schedule||{})},dataSharing:{dossierDelivery:input?.dataSharing?.dossierDelivery??found?.dataSharing?.dossierDelivery??true,rawEvidenceSharing:false},retention:{months:Number(input?.retention?.months||found?.retention?.months||12)},registeredAt:Number(found?.registeredAt||Date.now()),updatedAt:Date.now()};
    const businesses=[...next.businesses.filter((item)=>item.businessId!==businessId),row];
    if(businesses.filter((item)=>item.status!=='archived').length>AGENCY_CONTRACT.maxActiveJobs) throw new Error('Agency active-business cap exceeded.');
    return normalizeOperatorAccount({...next,businesses,activeBusinessId:next.activeBusinessId||businessId,updatedAt:Date.now()});
  };
  const selectOperatorBusiness = (account={}, businessId='') => {
    const next=normalizeOperatorAccount(account); const id=text(businessId);
    if(!next.businesses.some((row)=>row.businessId===id&&row.status!=='archived')) throw new Error('Business is not registered in this operator scope.');
    if(next.globalGoogleLease && next.globalGoogleLease.businessId!==id) throw new Error('Another business currently owns the single Google worker lease.');
    return normalizeOperatorAccount({...next,activeBusinessId:id,updatedAt:Date.now()});
  };
  const queueOperatorBusiness = (account={}, businessId='') => {
    const next=normalizeOperatorAccount(account); const id=text(businessId);
    if(!next.businesses.some((row)=>row.businessId===id&&row.status==='active')) throw new Error('Only an active registered business can enter the Scout agency queue.');
    const queue=[...next.queue.filter((row)=>row.businessId!==id),{businessId:id,status:'queued',queuedAt:Date.now(),updatedAt:Date.now()}];
    return normalizeOperatorAccount({...next,queue,updatedAt:Date.now()});
  };
  const acquireGoogleLease = (account={}, businessId='', plannedQueries=1, dailyUsed=0, at=Date.now()) => {
    const next=normalizeOperatorAccount(account); const id=text(businessId); const planned=Math.max(1,Number(plannedQueries||1));
    if(next.operatorScope!=='agency') return {account:next,ok:true,reservedQueries:planned};
    if(!next.businesses.some((row)=>row.businessId===id&&row.status==='active')) throw new Error('Agency Google research requires an active registered business.');
    if(next.globalGoogleLease && next.globalGoogleLease.businessId!==id) throw new Error('Another business owns the single global Google worker.');
    if(next.lastGoogleJobReleasedAt && next.lastGoogleJobBusinessId && next.lastGoogleJobBusinessId!==id && at-Number(next.lastGoogleJobReleasedAt)<AGENCY_CONTRACT.interJobCooldownSec*1000) throw new Error('Agency inter-business Google cooldown is still active.');
    if(Number(dailyUsed||0)+planned>AGENCY_CONTRACT.maxDailyGoogleQueries) throw new Error('Agency daily Google query ceiling would be exceeded.');
    return {ok:true,reservedQueries:planned,account:normalizeOperatorAccount({...next,activeBusinessId:id,globalGoogleLease:{businessId:id,acquiredAt:at,reservedQueries:planned,status:'active'},queue:next.queue.map((row)=>row.businessId===id?{...row,status:'running',updatedAt:at}:row),updatedAt:at})};
  };
  const releaseGoogleLease = (account={}, businessId='', status='completed', at=Date.now()) => {
    const next=normalizeOperatorAccount(account); const id=text(businessId);
    if(next.operatorScope!=='agency') return next;
    if(next.globalGoogleLease && next.globalGoogleLease.businessId!==id) return next;
    return normalizeOperatorAccount({...next,globalGoogleLease:null,lastGoogleJobReleasedAt:at,lastGoogleJobBusinessId:id,queue:next.queue.filter((row)=>row.businessId!==id || status==='paused').map((row)=>row.businessId===id?{...row,status:'paused',updatedAt:at}:row),updatedAt:at});
  };
  const assertEvidenceScope = (jobsByBusiness={}, businessId='', refs=[]) => {
    const id=text(businessId); const job=jobsByBusiness?.[id]; if(!job) return {ok:false,errors:['business job missing']};
    const allowed=new Set((job?.evidenceLog||[]).map((row)=>text(row?.id)).filter(Boolean)); const missing=unique(refs).map(text).filter((ref)=>ref&&!allowed.has(ref));
    return {ok:missing.length===0,errors:missing.map((ref)=>`cross-business or missing evidence ref: ${ref}`)};
  };
  const validateOperatorAccount = (account={}, jobsByBusiness={}) => {
    const a=normalizeOperatorAccount(account), errors=[];
    if(a.schemaVersion!==4) errors.push('operatorAccountV1 schemaVersion must be 4');
    if(a.dataSharing?.rawEvidenceSharing!==false) errors.push('raw evidence sharing must remain false');
    if(Number(a.queuePolicy?.concurrentGoogleTabs)!==1) errors.push('agency Google concurrency must remain one');
    if(a.businesses.filter((row)=>row.status!=='archived').length>AGENCY_CONTRACT.maxActiveJobs) errors.push('agency active-business cap exceeded');
    for(const row of a.businesses){ const job=jobsByBusiness?.[row.businessId]; if(job && text(job.businessId)!==row.businessId) errors.push(`business job scope mismatch: ${row.businessId}`); if(row.dataSharing?.rawEvidenceSharing!==false) errors.push(`raw evidence sharing enabled: ${row.businessId}`); }
    return {ok:errors.length===0,errors};
  };

  const blankJob = (businessId='') => ({
    businessId:text(businessId), runId:null, status:'idle', stage:'identity.lock', schemaVersion:SCHEMA_VERSION,
    target:{identity:{},mapsProfile:{},registry:{},scanSnapshot:null}, researchSeed:normalizeSeed({}),
    keywordQueries:[], keywordCursor:0, googleResults:{}, searchIntelligence:{version:'SI-v1',byQuery:{},suggestions:[],peopleAlsoAsk:[],relatedSearches:[],serpComposition:{},commercialDensity:{},businessFamily:null,assetMap:[],compiledAt:null}, mapsPeers:[], peerCursor:0,
    competitors:[], competitorCursor:0, keywordIntelligence:[], contentGaps:[], contentBriefs:[],
    authorityCandidates:[], benchmark:{}, siteAudit:null, growthIntelligence:null, implementationPrompt:null, marketLanguage:{target:[],competitors:[],capturedAt:null,truthClass:'NOT_MEASURED'}, growthPlan:{}, dossierState:{}, completedStages:[], failedStages:[], retryCounts:{},
    evidenceLog:[], scanHistory:[], activeScan:null, deltaState:{version:'rc27-v1',status:'NOT_MEASURED',baselineScanId:null,currentScanId:null,compiledAt:null,keywordMovement:[],reviewMovement:null,peerMovement:[],competitorChanges:[],targetChanges:[],verificationSignals:[],summary:null}, certification:{version:'rc29-v1',lastCanary:null,lastFailure:null,failures:[],maxFailureRecords:100}, pause:null,
    scheduler:{mode:'event-and-alarm',nextEligibleAt:null,pendingAction:null,workerTabs:{google:null,maps:null,competitor:null},google:{status:'idle',seedKey:null,currentQueryId:null,currentQuery:null,currentUrl:null,startedAt:null,lastNavigationAt:null,lastCapturedAt:null,lastError:null},rescan:{enabled:false,cadence:'weekly',dayOfWeek:1,nextRunAt:null,lastDueAt:null,due:false,autoStart:false}},
    autonomy:{mode:'research-only',externalWritesAllowed:false,humanApprovalRequiredForExternalWrites:true},
    limits:{...RESEARCH_LIMITS},
    startedAt:null, updatedAt:Date.now()
  });
  const leadIdentity = (row={}) => text(row._mapsKey||row.mapsUrl||row.businessId||row.name);
  const migrateLegacyState = (state={}) => {
    const prior=state.businessResearchJobV3 && state.businessResearchJobV3.schemaVersion===SCHEMA_VERSION ? state.businessResearchJobV3 : null;
    const old=state.businessResearchJobV1800||{};
    const businessId=text(prior?.businessId||old.leadId||state.autoPublicDiscoveryMapsKeyV1240||leadIdentity(state.queue?.[0]||{}));
    const job=mergeJob(blankJob(businessId),prior||{});
    job.businessId=businessId||job.businessId;
    job.status=text(prior?.status||old.status||job.status)||'idle';
    const stageMap={
      'identity':'identity.lock','seed':'seed.lock',
      'keyword-serp':'google.research','maps-peers':'maps.peers','competitor-qualification':'competitors.classify',
      'competitor-deep-audit':'competitor.audit','keyword-intelligence':'intelligence.keywords','authority-research':'authority.research',
      'dossier-ready':'dossier.render','evidence-partial':'dossier.render'
    };
    const legacyStage=stageMap[old.stage]||null, priorStage=prior?.stage||null;
    if(priorStage && stageIndex(priorStage)>=stageIndex('competitors.classify')) job.stage=priorStage;
    else if(priorStage && legacyStage) job.stage=stageIndex(legacyStage)>stageIndex(priorStage)?legacyStage:priorStage;
    else job.stage=priorStage||legacyStage||job.stage||'identity.lock';
    const target=(state.results||[]).find(r=>leadIdentity(r)===businessId) || state.queue?.[0]?.fallback || {};
    const priorTarget=prior?.target||job.target||{};
    const legacySnapshot=target && Object.keys(target).length ? target : null;
    const priorSnapshot=priorTarget?.scanSnapshot||null;
    const priorComplete=Boolean(priorSnapshot?.scanMeta || priorSnapshot?.firstAnalysis || priorSnapshot?.opportunityScore);
    const legacyComplete=Boolean(legacySnapshot?.scanMeta || legacySnapshot?.firstAnalysis || legacySnapshot?.opportunityScore);
    const scanSnapshot=legacyComplete && !priorComplete ? legacySnapshot : (priorSnapshot || legacySnapshot || null);
    job.target={
      identity:{
        businessId:text(priorTarget?.identity?.businessId||businessId),
        name:text(priorTarget?.identity?.name||target.name),
        mapsUrl:text(priorTarget?.identity?.mapsUrl||target.mapsUrl||target.url),
        category:text(priorTarget?.identity?.category||target.category),
        address:text(priorTarget?.identity?.address||target.address),
        country:text(priorTarget?.identity?.country||target.country),
        identityLocked:Boolean(priorTarget?.identity?.identityLocked||target.identityLocked),
        operatorApproved:Boolean(priorTarget?.identity?.operatorApproved||target.operatorApproved)
      },
      mapsProfile:{...(target.mapsEvidence||{}),...(priorTarget?.mapsProfile||{})},
      registry:{...(target.companyResearch||{}),...(priorTarget?.registry||{})},
      scanSnapshot
    };
    const seedLegacy=state.targetResearchSeedV1300||old.seed||{};
    const proposed=normalizeSeed({category:seedLegacy.category||target.category,city:seedLegacy.city,country:seedLegacy.country||target.country,language:seedLegacy.language||(/lithuania|lietuva/i.test(seedLegacy.country||target.country||'')?'lt':'en'),categorySource:seedLegacy.source||'google-maps',citySource:seedLegacy.citySource||'google-maps-address',locked:Boolean(seedLegacy.key||seedLegacy.locked||seedLegacy.category)});
    job.researchSeed=preserveLockedSeed(prior?.researchSeed,proposed);
    const vjob=state.visibleKeywordJobV1340||{};
    const bootstrap=state.targetKeywordBootstrapV1320||{};
    if(vjob?.runId!=null || old?.runId!=null || state?.runId!=null) job.runId=Number(prior?.runId??vjob?.runId??old?.runId??state?.runId??0)||null;
    const specs=Array.isArray(vjob.queries)?vjob.queries:[];
    const contexts=Array.isArray(bootstrap.contexts)?bootstrap.contexts:(Array.isArray(vjob.contexts)?vjob.contexts:[]);
    const byQuery=new Map(contexts.map(c=>[text(c.query).toLowerCase(),c]));
    const legacyKeywordQueries=specs.map((s,i)=>{
      const q=text(s.query||s.text), ctx=byQuery.get(q.toLowerCase());
      return {id:text(s.id)||queryId(q),text:q,tier:s.tier||null,intentGroup:s.intentGroup||s.intent||null,status:ctx?(ctx.outcome==='captured'?'complete':ctx.outcome||'partial'):(i<Number(vjob.index||0)?'complete':'pending'),attempts:Number(s.attempts||0)};
    });
    if(!Array.isArray(job.keywordQueries) || !job.keywordQueries.length) job.keywordQueries=legacyKeywordQueries.length?legacyKeywordQueries:contexts.map(c=>({id:queryId(c.query),text:text(c.query),tier:c.tier||null,intentGroup:c.intentGroup||c.intent||null,status:c.outcome==='captured'?'complete':c.outcome||'partial',attempts:Number(c.attempts||0)}));
    job.keywordCursor=Math.max(0,Number(job.keywordCursor||0),Number(vjob.index??bootstrap.cursor?.index??0));
    const activeSpec=specs[Math.min(Math.max(0,Number(vjob.index||job.keywordCursor||0)),Math.max(0,specs.length-1))]||{};
    const activeQuery=text(vjob.currentQuery||activeSpec.query||activeSpec.text||bootstrap?.cursor?.query);
    const activeQueryId=activeQuery?queryId(activeQuery):null;
    const legacyGoogleStatus=text(vjob.status)||((job.completedStages||[]).includes('google.research')?'complete':job.stage==='google.research'?'running':'idle');
    job.scheduler={...(job.scheduler||{}),nextEligibleAt:Number(vjob.nextEligibleAt||job.scheduler?.nextEligibleAt||0)||null,pendingAction:legacyGoogleStatus==='waiting'?'google.next-query':job.scheduler?.pendingAction||null,workerTabs:{...(job.scheduler?.workerTabs||{}),google:Number(vjob.tabId||state.visibleGoogleResearchTabIdV1330||job.scheduler?.workerTabs?.google||0)||null},google:{...(job.scheduler?.google||{}),status:legacyGoogleStatus,seedKey:text(vjob.seedKey||bootstrap.seedKey)||null,currentQueryId:activeQueryId,currentQuery:activeQuery||null,currentUrl:text(vjob.currentUrl||state.visibleGoogleResearchUrlV1330)||null,startedAt:Number(vjob.startedAt||job.scheduler?.google?.startedAt||job.startedAt||0)||null,lastNavigationAt:Number(vjob.lastNavigationAt||state.visibleGoogleResearchUpdatedAtV1330||job.scheduler?.google?.lastNavigationAt||0)||null,lastCapturedAt:Number(vjob.lastCapturedAt||job.scheduler?.google?.lastCapturedAt||0)||null,lastError:text(vjob.lastError||job.scheduler?.google?.lastError)||null}};
    const googleResults={...(job.googleResults||{})};
    for(const ctx of contexts){
      const q=text(ctx.query); if(!q) continue; const id=text(ctx.queryId)||queryId(q); const capturedAt=Number(ctx.capturedAt||Date.now());
      googleResults[id]={capturedAt,serpFeatures:ctx.serpFeatures||{},rows:(ctx.results||[]).slice(0,5).map((r,i)=>({queryId:id,capturedAt,position:i+1,title:text(r.title),snippet:text(r.snippet),url:text(r.url),domain:text(r.domain)||domain(r.url),classification:r.classification||r.resultRole||classifyUrl(r.url),evidenceSource:'google-organic-browser'}))};
    }
    job.googleResults=googleResults;
    for(const [qid,result] of Object.entries(googleResults)) {
      for(const row of (result?.rows||[])) {
        job.evidenceLog=appendEvidence(job,{kind:'google-organic-row',queryId:qid,capturedAt:row.capturedAt||result.capturedAt,position:row.position,title:row.title,snippet:row.snippet,url:row.url,domain:row.domain,classification:row.classification,evidenceSource:row.evidenceSource||'google-organic-browser',truthClass:'OBSERVED'}).evidenceLog;
      }
    }
    const queueBusinessIds=new Set((state.queue||[]).map((entry)=>leadIdentity(entry?.fallback||entry)).filter(Boolean));
    const legacyPeers=(state.results||[]).filter(r=>{
      const id=leadIdentity(r);
      return businessId && id!==businessId && !r.scanError && queueBusinessIds.has(id);
    }).map(r=>({id:leadIdentity(r),name:r.name||null,category:r.category||null,address:r.address||null,mapsUrl:r.mapsUrl||null,website:r.mapsWebsite||r.suggestedWebsite||null,rating:r.rating??null,reviewCount:r.reviewCount??null,phone:r.phone||null,hours:r.hours||null,evidenceState:'OBSERVED',scanSnapshot:r}));
    const peerMap=new Map((Array.isArray(job.mapsPeers)?job.mapsPeers:[]).map((r)=>[text(r?.id||r?.mapsUrl||r?.name),r]));
    for(const peer of legacyPeers){
      const key=text(peer?.id||peer?.mapsUrl||peer?.name); if(!key) continue;
      const canonicalPeer=peerMap.get(key)||{};
      peerMap.set(key,{...peer,...canonicalPeer,scanSnapshot:canonicalPeer?.scanSnapshot||peer?.scanSnapshot||null});
    }
    job.mapsPeers=[...peerMap.values()];
    job.peerCursor=Math.max(Number(job.peerCursor||0),Number(state.index||0));
    const targetItem=(state.results||[]).find(r=>leadIdentity(r)===businessId)||{};
    const legacyCompetitors=(targetItem.competitorIntelligenceV1800||[]).map((c,i)=>({id:c.id||c.domain||c.mapsUrl||`competitor_${i}`,name:c.name||c.domain||null,mapsPeer:Boolean(c.mapsObserved),organicAppearances:Number(c.organicAppearances||0),queriesSeen:Array.isArray(c.queries)?c.queries:[],class:normalizeCompetitorClass(c.classification||c.class),qualificationScore:Number(c.score||c.qualificationScore||0),website:c.website||c.url||null,domain:c.domain||null,websiteAudit:c.publicPageSignals||c.websiteAudit||null}));
    if(!Array.isArray(job.competitors) || !job.competitors.length) job.competitors=legacyCompetitors;
    if(!Array.isArray(job.keywordIntelligence) || !job.keywordIntelligence.length) job.keywordIntelligence=targetItem.zeroBudgetIntelligenceV1250?.keywordHypotheses||[];
    if(!Array.isArray(job.contentGaps) || !job.contentGaps.length) job.contentGaps=targetItem.zeroBudgetIntelligenceV1250?.contentGaps||[];
    if(!Array.isArray(job.authorityCandidates) || !job.authorityCandidates.length) job.authorityCandidates=targetItem.publicDiscoveryV2?.authorityCandidates||[];
    if(!job.benchmark || !Object.keys(job.benchmark).length) job.benchmark=targetItem.zeroBudgetIntelligenceV1250?.peerBenchmark||{};
    job.completedStages=[...new Set([...(job.completedStages||[]),...((old.completedStages||[]).map(s=>stageMap[s]||s)),...(job.target?.identity?.businessId?['identity.lock']:[]),...(job.researchSeed?.locked?['seed.lock']:[])])].filter(s=>STAGES.includes(s));
    job.failedStages=[...(job.failedStages||[])]; job.retryCounts={...(state.retryCounts||{}),...(job.retryCounts||{})};
    job.startedAt=job.startedAt||vjob.startedAt||old.startedAt||state.startedAt||null;
    if(legacyGoogleStatus==='paused' && !job.pause) job.pause={reason:text(vjob.pauseReason)||'operator-action-required',requiresUserAction:true,at:Number(vjob.pausedAt||Date.now()),details:{stage:'google.research',query:activeQuery||null}};
    job.updatedAt=Date.now();
    return job;
  };
  const validatePatch = (job={}, patch={}) => {
    const errors=[];
    const prospective=mergeJob(job,patch);
    if(patch?.stage && !STAGES.includes(patch.stage)) errors.push(`unknown stage: ${patch.stage}`);
    if(patch?.stage && job?.stage && !isTransitionAllowed(job.stage,patch.stage,{rescan:Boolean(patch?.rescan)})) errors.push(`illegal stage transition: ${job.stage} -> ${patch.stage}`);
    if(patch?.researchSeed && job?.researchSeed?.locked) {
      const preserved=preserveLockedSeed(job.researchSeed,patch.researchSeed);
      if(preserved?.lockViolation) errors.push('locked researchSeed mutation rejected');
    }
    if(Array.isArray(patch?.keywordQueries) && patch.keywordQueries.length>Number(job?.limits?.maxGoogleQueriesPerSession||RESEARCH_LIMITS.maxGoogleQueriesPerSession)) errors.push('keyword query plan exceeds session cap');
    if(Array.isArray(patch?.competitors) && patch.competitors.filter((c)=>c?.websiteAudit).length>Number(job?.limits?.maxCompetitorDeepAudits||RESEARCH_LIMITS.maxCompetitorDeepAudits)) errors.push('competitor audit cap exceeded');
    for(const competitor of Array.isArray(patch?.competitors)?patch.competitors:[]) {
      if((competitor?.websiteAudit?.pages||[]).length>Number(job?.limits?.maxCompetitorPagesPerAudit||RESEARCH_LIMITS.maxCompetitorPagesPerAudit)) errors.push(`competitor page audit cap exceeded: ${text(competitor?.id)}`);
      if((competitor?.websiteAudit?.preflight?.sitemapInventory?.urls||[]).length>Number(job?.limits?.maxSitemapUrlsPerCompetitor||RESEARCH_LIMITS.maxSitemapUrlsPerCompetitor)) errors.push(`competitor sitemap inventory cap exceeded: ${text(competitor?.id)}`);
      if((competitor?.reviewSignals?.visibleSnippets||[]).length>5) errors.push(`competitor visible review snippet cap exceeded: ${text(competitor?.id)}`);
      if(!reviewVelocityAllowed(prospective,competitor?.reviewSignals?.velocity)) errors.push(`review velocity requires two dated scan observations: ${text(competitor?.id)}`);
    }
    return {ok:errors.length===0,errors};
  };
  const validate = (job={}) => {
    const errors=[];
    if(job.schemaVersion!==SCHEMA_VERSION) errors.push('schemaVersion must be 3');
    if(!job.businessId) errors.push('businessId missing');
    if(job.researchSeed?.locked && (!job.researchSeed.category || job.researchSeed.category==='CATEGORY_UNKNOWN' || !job.researchSeed.city)) errors.push('locked seed requires observed category and city');
    if(!STAGES.includes(job.stage)) errors.push(`unknown stage: ${job.stage}`);
    if(job.autonomy?.externalWritesAllowed!==false) errors.push('Scout research autonomy must remain read-only');
    if(job.scheduler?.workerTabs && Object.keys(job.scheduler.workerTabs).some((surface)=>surface==='google' && Array.isArray(job.scheduler.workerTabs[surface]))) errors.push('Google worker ownership must be a single tab id, never an array');
    if(job.stage==='google.research' && job.scheduler?.google?.currentQueryId && job.scheduler?.google?.currentQuery && queryId(job.scheduler.google.currentQuery)!==job.scheduler.google.currentQueryId) errors.push('scheduler.google currentQueryId does not match currentQuery');
    if((job.keywordQueries||[]).length>Number(job?.limits?.maxGoogleQueriesPerSession||RESEARCH_LIMITS.maxGoogleQueriesPerSession)) errors.push('keyword query plan exceeds session cap');
    for(const [qid,result] of Object.entries(job.googleResults||{})) {
      if((result?.rows||[]).length>Number(job?.limits?.maxGoogleOrganicRowsPerQuery||RESEARCH_LIMITS.maxGoogleOrganicRowsPerQuery)) errors.push(`too many organic rows for ${qid}`);
      for(const row of result?.rows||[]) {
        for(const key of ['queryId','capturedAt','url','domain','classification','evidenceSource']) if(!row?.[key]) errors.push(`SERP row ${qid} missing ${key}`);
      }
    }
    if((job.scanHistory||[]).length>Number(job?.limits?.maxScanRuns||RESEARCH_LIMITS.maxScanRuns)) errors.push('scan history cap exceeded');
    if(job.activeScan && !text(job.activeScan.scanId)) errors.push('activeScan requires scanId');
    if(job.deltaState?.status && !['NOT_MEASURED','CALCULATED'].includes(job.deltaState.status)) errors.push('deltaState status must be NOT_MEASURED or CALCULATED');
    if((job.certification?.failures||[]).length>Number(job.certification?.maxFailureRecords||CERTIFICATION_CONTRACT.maxFailureRecords)) errors.push('certification failure log cap exceeded');
    for(const failure of job.certification?.failures||[]) if(!CERTIFICATION_CONTRACT.failureClasses.includes(text(failure?.failureClass))) errors.push(`unknown certification failure class: ${text(failure?.failureClass)}`);
    if((job.competitors||[]).filter((c)=>c?.websiteAudit).length>Number(job?.limits?.maxCompetitorDeepAudits||RESEARCH_LIMITS.maxCompetitorDeepAudits)) errors.push('competitor audit cap exceeded');
    for(const competitor of job.competitors||[]) {
      if((competitor?.websiteAudit?.pages||[]).length>Number(job?.limits?.maxCompetitorPagesPerAudit||RESEARCH_LIMITS.maxCompetitorPagesPerAudit)) errors.push(`competitor page audit cap exceeded: ${text(competitor?.id)}`);
      if((competitor?.websiteAudit?.preflight?.sitemapInventory?.urls||[]).length>Number(job?.limits?.maxSitemapUrlsPerCompetitor||RESEARCH_LIMITS.maxSitemapUrlsPerCompetitor)) errors.push(`competitor sitemap inventory cap exceeded: ${text(competitor?.id)}`);
      if((competitor?.reviewSignals?.visibleSnippets||[]).length>5) errors.push(`competitor visible review snippet cap exceeded: ${text(competitor?.id)}`);
      if(!reviewVelocityAllowed(job,competitor?.reviewSignals?.velocity)) errors.push(`review velocity requires two dated scan observations: ${text(competitor?.id)}`);
    }
    return {ok:errors.length===0,errors};
  };
  globalThis.ScoutSystemContractV3=Object.freeze({SCHEMA_VERSION,TRUTH_CLASSES,RECOMMENDATION_CONTRACT,RESCAN_CONTRACT,CERTIFICATION_CONTRACT,AGENCY_CONTRACT,STAGES,COMPETITOR_CLASSES,RESEARCH_LIMITS,STAGE_TRANSITIONS,classifyFailure,assessExtractorCanary,appendCertificationFailure,recommendationEvidenceGate,compileScanDelta,reviewVelocityAllowed,queryId,classifyUrl,safeCategory,normalizeSeed,preserveLockedSeed,blankOperatorAccount,normalizeOperatorAccount,registerOperatorBusiness,selectOperatorBusiness,queueOperatorBusiness,acquireGoogleLease,releaseGoogleLease,assertEvidenceScope,validateOperatorAccount,blankJob,mergeJob,appendEvidence,pauseJob,resumeJob,assertReadOnlyAutonomy,markStageRunning,markStageComplete,markStageFailed,normalizeCompetitorClass,stageIndex,nextStage,isTransitionAllowed,migrateLegacyState,validatePatch,validate});
})();
