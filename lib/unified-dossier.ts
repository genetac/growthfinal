import {researchProgress,researchJobState} from './research-progress';
import {compileKeywordPageMap} from './keyword-page-map';
import {engineOperationalState} from './engine-operational-state';
import {researchSourcePolicy} from './research-source-policy';
import {engineCapabilities} from './engine-capabilities';
import { researchMarket,scopedLocalQuery,localKeywordSeeds } from './local-search-scope';
import { desc, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { strategyCompilerRuns, growthOpportunities, growthActions } from '@/db/schema';
import { loadCanonicalBusinessEngineSnapshot } from './canonical-business-engine';
import { buildCanonicalDossierProjection } from './canonical-dossier-projection';
import { buildDossierPresentation } from './dossier-presentation';
import { compileUnifiedGrowthBlueprint } from './unified-growth-blueprint';
import { listAnalysisArtifacts } from './versioned-analysis-artifacts';
import { researchSnapshot, researchAreaObservations } from './research-requests';
import { classifyBusinessLink, researchWebsite } from './business-link-classification';
import type { Business, WorkspaceSnapshot } from './types';
import { compileZeroBudgetGrowthPlan } from './zero-budget-growth';
import { compileSeoGeoMasterPlan } from './seo-geo-master-plan';
import { researchPipelineLayers } from './research-pipeline';
import { compileGuidedGrowthSetup } from './guided-growth-setup';
import {loadClientPresentationSelection} from './client-presentation-storage';
import {clientServiceCatalog} from './client-service-catalog';

// One read model, using the existing evidence resolver, compiler and artifact
// freshness rules. Reading a dossier never starts collection or paid AI work.
export async function loadUnifiedDossier(owner: string, workspace: WorkspaceSnapshot, business: Business) {
  if (business.workspaceId !== workspace.workspace.id) throw Error('Business belongs to another workspace.');
  const db = getDb();
  const [engine, run, requests, areaObservations] = await Promise.all([
    loadCanonicalBusinessEngineSnapshot({ workspace, business }),
    db.query.strategyCompilerRuns.findFirst({ where: eq(strategyCompilerRuns.businessId, business.id), orderBy: [desc(strategyCompilerRuns.updatedAt)] }),
    researchSnapshot(owner, undefined, business.id),
    researchAreaObservations(owner, business.id),
  ]);
  const [opportunities, actions, artifacts] = await Promise.all([
    run ? db.select().from(growthOpportunities).where(eq(growthOpportunities.compilerRunId, run.id)) : Promise.resolve([]),
    run ? db.select().from(growthActions).where(eq(growthActions.compilerRunId, run.id)) : Promise.resolve([]),
    listAnalysisArtifacts({ workspaceId: workspace.workspace.id, businessId: business.id, currentEvidenceHash: engine.evidence.evidenceHash, currentCompilerRunId: run?.id || '', limit: 100 }),
  ]);
  const parseList = (value: string) => { try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed.map(String) : []; } catch { return []; } };
  const usableClaimIds = new Set(engine.evidence.usableClaims.map(claim => claim.id));
  const missingCompilerClaims = run ? parseList(run.evidenceClaimIdsJson).filter(id => !usableClaimIds.has(id)) : [];
  const boundRun = missingCompilerClaims.length ? null : run;
  const boundActions = boundRun ? actions : [];
  const compilerBinding = { status: !run ? 'not-compiled' : missingCompilerClaims.length ? 'requires-refresh' : 'references-current-evidence', runId: run?.id || '', missingCompilerClaims, boundary: 'Referenced claims must still be usable. This check does not certify implementation or provider availability.' };
  const canonicalProjection = buildCanonicalDossierProjection(business, { snapshot: engine.evidence, compilerRun: boundRun || null, opportunities: boundRun ? opportunities : [], actions: boundActions });
  const scoped = <T extends { businessId: string }>(rows: T[]) => rows.filter(row => row.businessId === business.id);
  const presentation = buildDossierPresentation(business, {
    scans: scoped(workspace.scans).sort((a,b) => b.createdAt.localeCompare(a.createdAt)),
    findings: scoped(workspace.findings), tasks: scoped(workspace.tasks),
    strategies: scoped(workspace.strategies).sort((a,b) => b.createdAt.localeCompare(a.createdAt)),
    websites: scoped(workspace.websites), content: scoped(workspace.content), authority: scoped(workspace.authority), metrics: scoped(workspace.metrics), canonicalProjection,
  });
  const confirmedRequest=requests.find(row=>row.identity_state==='confirmed');
  const confirmedObservation=confirmedRequest?.candidates.find(row=>row.id===business.id)?.observation;
  const capturedLinks=Array.isArray(confirmedObservation?.websiteLinks)?confirmedObservation.websiteLinks:[];
  const observedLinks = [business.website, presentation.identity.website, presentation.identity.mapsWebsite, presentation.identity.suggestedWebsite,...capturedLinks.map((row:unknown)=>row&&typeof row==='object'&&'url' in row?row.url:'')].map(url => classifyBusinessLink(url)).filter(link => link !== null);
  presentation.identity.website = researchWebsite(presentation.identity.website);
  presentation.identity.mapsWebsite = researchWebsite(presentation.identity.mapsWebsite);
  presentation.identity.suggestedWebsite = researchWebsite(presentation.identity.suggestedWebsite);
  const researchTarget=researchMarket(business,requests.find(row=>row.identity_state==='confirmed')?.query||{});
  const planningCategory=[business.category,presentation.identity.category,confirmedObservation?.category,confirmedRequest?.query.category].find(value=>typeof value==='string'&&value.trim()&&!/^(business|local business|unknown|maps discovery)$/i.test(value.trim()))||'';
  const planningBusiness={...business,category:String(planningCategory),city:researchTarget.city,country:researchTarget.country};
  const localQueries=researchTarget.city?[...new Set([`${business.category} ${researchTarget.city}`,`best ${business.category} ${researchTarget.city}`,...localKeywordSeeds(planningBusiness)].filter(Boolean).map(query=>scopedLocalQuery(query,researchTarget)))]:[];
  const blueprint = compileUnifiedGrowthBlueprint({
    business:planningBusiness, dossier: presentation, authorityTargets: scoped(workspace.authorityTargets),
    evidenceClaims: engine.evidence.usableClaims.map(claim => ({ claimId: claim.id, field: claim.field, value: claim.valueText || claim.valueJson, provider: claim.provider, sourceUrl: claim.sourceUrl, observedAt: claim.observedAt, confidence: claim.confidence, provenance: claim.provenance, qualityState: claim.qualityState })),
    canonicalTwin: engine.digitalTwin,
    canonicalActions: boundActions.map(action => ({ ...action, evidenceClaimIds: parseList(action.evidenceClaimIdsJson), dependencies: parseList(action.dependenciesJson) })),
    canonicalActionContext: boundRun ? { compilerRunId: boundRun.id, nextBestActionId: boundRun.nextBestActionId } : undefined,
  });
  const research = requests.filter(request => request.selected_business_id === business.id && request.identity_state === 'confirmed').map(request => ({ id: request.id, revision: request.revision, confirmedAt: request.confirmed_at, jobs: request.jobs.filter(job => job.revision === request.revision), events: request.events }));
  const planningEvidence = engine.evidence.usableClaims.map(claim => ({ claimId: claim.id, field: claim.field, value: claim.valueText || claim.valueJson, provider: claim.provider, sourceUrl: claim.sourceUrl, observedAt: claim.observedAt, confidence: claim.confidence }));
  const latestAI = artifacts.find(row => row.artifactType === 'zero-budget-ai' && row.freshness === 'current' && row.runStatus === 'completed')?.output.enrichment as import('./types').ZeroBudgetAIEnrichment | undefined;
  const zeroBudgetPlan = compileZeroBudgetGrowthPlan({ business:planningBusiness, blueprint, evidence: planningEvidence, providerConnections: workspace.providerConnections.filter(row => !row.businessId || row.businessId === business.id), aiRouter: workspace.aiRouter, primaryAI:workspace.aiProviderConnection,integrations:workspace.integrations, latestAI: latestAI || null, generatedAt: engine.generatedAt });
  const accessReadiness: import('./types').MobileOperatorAccessItem[] = [{ key: 'website', label: 'Website access', status: 'unknown', detail: 'Public inspection does not establish deployment permission.' }, ...([{ key: 'search-console', label: 'Search Console', provider: 'search-console' }, { key: 'ga4', label: 'Analytics', provider: 'ga4' }, { key: 'gbp', label: 'Business Profile', provider: 'business-profile' }] as const).map(item => ({ key: item.key, label: item.label, status: workspace.providerConnections.some(row => row.businessId === business.id && row.providerId === item.provider && row.status === 'connected') ? 'connected' as const : 'not-configured' as const, detail: 'Owner-authorized first-party measurement is optional for public research.', href: '/app/advanced?view=controls&businessId=' + encodeURIComponent(business.id) }))];
  const masterPlan = compileSeoGeoMasterPlan({ business:planningBusiness, evidenceHash: engine.evidence.evidenceHash, compilerRunId: boundRun?.id || '', nextBestActionId: boundRun?.nextBestActionId || '', evidence: planningEvidence, blueprint, zeroBudget: zeroBudgetPlan, accessReadiness, generatedAt: engine.generatedAt });
  const currentJob = research[0]?.jobs[0];
  const researchStatus = researchJobState(currentJob);
  const operationState = await engineOperationalState(workspace.workspace.id,business.id,presentation.metadata.scanId);
  const persistedProgress = researchProgress({confirmed:research.length>0,requestId:research[0]?.id,job:currentJob,scanId:presentation.metadata.scanId,projections:operationState.pendingProjections});
  const permissions={canOperate:workspace.access.canOperate,canApprove:workspace.access.canApprove};
  const progress={...persistedProgress,canContinue:persistedProgress.canContinue&&permissions.canOperate,canAdvanceProjection:persistedProgress.canAdvanceProjection&&permissions.canOperate,canRetry:persistedProgress.canRetry&&permissions.canOperate,canRepair:persistedProgress.canRepair&&permissions.canApprove,canRescan:persistedProgress.canRescan&&permissions.canApprove};
  const pipeline = researchPipelineLayers({ confirmed: research.length > 0, evidence: planningEvidence, pages: presentation.pages.length, areaListings: areaObservations.reduce((sum, area) => sum + area.listings.length, 0), keywordIdeas: zeroBudgetPlan.keywords.length, providerDatasetIds: presentation.providerEvidence?.measuredDatasetIds || [], compilerReady: Boolean(boundRun), aiDraftReady: Boolean(latestAI) || artifacts.some(row => row.artifactType === 'final-ai-review' && row.freshness === 'current' && row.runStatus === 'completed'), missingCompilerClaims, jobStatus: researchStatus });
  const guidedSetup = compileGuidedGrowthSetup({ surface: 'workspace', researchRequestId: research[0]?.id, business, blueprint, dossier: presentation, providerConnections: workspace.providerConnections.filter(row => !row.businessId || row.businessId === business.id), connectionChecks: workspace.connectionChecks.filter(row => !row.businessId || row.businessId === business.id), providerMeasurements: workspace.providerMeasurements.filter(row => row.businessId === business.id), aiRouter: workspace.aiRouter, compiledAt: engine.generatedAt });
  return { schemaVersion: 1 as const, businessId: business.id, generatedAt: engine.generatedAt,
    clientIntegrationSelection:await loadClientPresentationSelection(workspace.workspace.id,business.id),
    clientServices:await clientServiceCatalog(workspace.workspace.id),
    planningCategory:planningBusiness.category,
    evidenceHash: engine.evidence.evidenceHash, compilerRunId: run?.id || '',
    presentation, blueprint, researchTarget, localQueries, connections:workspace.providerConnections.filter(row=>row.businessId===business.id).map(row=>({providerId:row.providerId,status:row.status})), primaryAI:workspace.aiProviderConnection ? {status:workspace.aiProviderConnection.status,provider:workspace.aiProviderConnection.providerLabel} : null, research, researchStatus, artifacts, observedLinks, compilerBinding, areaObservations, zeroBudgetPlan, masterPlan, pipeline, guidedSetup, analysisEvidence: planningEvidence,
    keywordPageMap:compileKeywordPageMap(zeroBudgetPlan.keywords.map(row=>row.keyword),planningBusiness),
    operationState,progress,permissions,
    trace:{businessId:business.id,requests:research.map(row=>({requestId:row.id,revision:row.revision,jobs:row.jobs})),artifacts:artifacts.map(row=>({id:row.id,artifactType:row.artifactType,evidenceHash:row.evidenceHash,compilerRunId:row.compilerRunId})),releases:workspace.managedSiteReleases.filter(row=>row.businessId===business.id).map(row=>({releaseId:row.id,revisionId:row.websiteRevisionId,status:row.status})),verification:engine.verification,outcomes:engine.outcomes},
    capabilities:engineCapabilities, sourcePolicies:[...new Set(engine.evidence.selectedClaims.map(row=>row.provider))].map(provider=>({provider,...researchSourcePolicy(provider,engine.evidence.selectedClaims.find(row=>row.provider===provider)?.provenance||'')})),
    sourceReadiness: engine.sourceReadiness, conflicts: engine.conflicts, freshness: engine.freshness,
    evidence: engine.evidence.selectedClaims.map(claim => ({ id: claim.id, field: claim.field, value: claim.valueText || claim.valueJson, provider: claim.provider, sourceUrl: claim.sourceUrl, observedAt: claim.observedAt, confidence: claim.confidence, provenance: claim.provenance, qualityState: claim.qualityState })),
    execution: { state: engine.implementationState, verification: engine.verification, outcomes: engine.outcomes },
    boundary: engine.boundary,
  };
}
export type UnifiedDossier = Awaited<ReturnType<typeof loadUnifiedDossier>>;
