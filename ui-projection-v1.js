(function installGrowthOsUiProjectionV1(global){
  'use strict';
  const STAGES = Object.freeze({
    'identity.lock':'Finding business',
    'seed.lock':'Confirming details',
    'google.research':'Studying the market',
    'maps.peers':'Studying the market',
    'competitors.classify':'Studying the market',
    'competitor.audit':'Studying the market',
    'intelligence.keywords':'Analysing visibility',
    'intelligence.gaps':'Analysing visibility',
    'authority.research':'Analysing visibility',
    'benchmark':'Preparing results',
    'growth.plan':'Preparing results',
    'dossier.render':'Preparing results',
    'ai.review':'Final review'
  });
  const PUBLIC_STAGES = Object.freeze(['Finding business','Confirming details','Studying the market','Analysing visibility','Preparing results','Final review']);
  const PUBLIC_STATES = Object.freeze(['Waiting','Researching','Needs confirmation','Complete','Blocked']);
  function text(v){return String(v==null?'':v).trim();}
  function publicStage(stage){
    const raw=text(stage); if(STAGES[raw]) return STAGES[raw];
    const s=raw.toLowerCase();
    if(/identity|candidate|maps match|find/.test(s)) return 'Finding business';
    if(/rekviz|legal|confirm|seed/.test(s)) return 'Confirming details';
    if(/competitor|peer|market|google|serp/.test(s)) return 'Studying the market';
    if(/keyword|authority|visibility|seo|content|performance|review/.test(s)) return 'Analysing visibility';
    if(/benchmark|plan|dossier|analysis|score/.test(s)) return 'Preparing results';
    if(/ai/.test(s)) return 'Final review';
    return 'Finding business';
  }
  function publicOperationalState(input={}){
    const status=text(input.status||input.job?.status).toLowerCase();
    const phase=text(input.phase||input.lookupStatus||input.job?.stage).toLowerCase();
    const completed=Array.isArray(input.job?.completedStages)?input.job.completedStages:[];
    if(input.needsConfirmation===true || /confirm|review-ready|awaiting-identity/.test(status+' '+phase)) return 'Needs confirmation';
    if(input.blocked===true || /blocked|captcha|consent|unusual-traffic|permission|fatal|unrecoverable/.test(status+' '+phase)) return 'Blocked';
    if(input.complete===true || completed.includes('dossier.render') || /complete|completed|dossier-ready/.test(status)) return 'Complete';
    if(/running|collecting|researching|retrying|processing|active/.test(status)) return 'Researching';
    return 'Waiting';
  }
  function evidenceBadge(input={}){
    if(input.aiDraft===true || /ai[-_ ]?draft/.test(text(input.kind||input.artifactType).toLowerCase())) return 'AI draft';
    const state=text(input.qualityState||input.state||input.evidenceState).toLowerCase();
    const provenance=text(input.provenance||input.sourceType).toLowerCase();
    if(/not[-_ ]?measured|missing|unavailable|unknown|stale/.test(state)) return 'Not measured';
    if(/measured|measurement/.test(state+' '+provenance)) return 'Measured';
    if(/calculated|derived|computed/.test(state+' '+provenance)) return 'Calculated';
    if(/observed|confirmed|reported|source|public|owner/.test(state+' '+provenance)) return 'Source confirmed';
    return 'Not measured';
  }
  function scorePresentation(input={}){
    const value=Number(input.value); const coverage=Number(input.coveragePercent??input.coverage);
    if(input.measured===false || input.value==null || !Number.isFinite(value)) return {label:'Not measured',value:null,partial:false,badge:'Not measured'};
    return {label:String(value),value,partial:Number.isFinite(coverage)&&coverage<100,badge:evidenceBadge(input)};
  }
  function scoutNextAction(input={}){
    const state=publicOperationalState(input);
    if(state==='Needs confirmation') return {id:'confirm-business',label:'Confirm business'};
    if(state==='Blocked') return {id:'resolve-blocker',label:'Resolve blocker'};
    if(state==='Researching'||(state==='Waiting'&&input.canResume)) return {id:'continue-research',label:'Continue research'};
    if(input.firstAnalysisReady&&!input.firstAnalysisReviewed) return {id:'review-first-analysis',label:'Review First Analysis'};
    if(input.aiEligible&&input.aiConfigured&&!input.aiComplete) return {id:'generate-ai-review',label:'Generate AI Review'};
    if(input.dossierReady||state==='Complete') return {id:'open-dossier',label:'Open dossier'};
    return {id:'find-business',label:'Find business'};
  }
  global.GrowthOsUiProjectionV1=Object.freeze({STAGES,PUBLIC_STAGES,PUBLIC_STATES,publicStage,publicOperationalState,evidenceBadge,scorePresentation,scoutNextAction});
})(globalThis);
