import { getWorkspaceSnapshot } from './product-data';
import { loadUnifiedDossier } from './unified-dossier';
import { persistAnalysisArtifact } from './versioned-analysis-artifacts';
import { SEO_GEO_MASTER_PLAN_BOUNDARY, SEO_GEO_MASTER_PLAN_VERSION } from './seo-geo-master-plan';
import { ZERO_BUDGET_BOUNDARY, ZERO_BUDGET_GROWTH_VERSION } from './zero-budget-growth';

export async function persistResearchPlanning(owner: string, businessId: string) {
  const workspace = await getWorkspaceSnapshot(owner);
  const business = workspace.businesses.find(row => row.id === businessId);
  if (!business || business.status === 'pending-approval') throw Error('Confirm this business before compiling its research plans.');
  const dossier = await loadUnifiedDossier(owner, workspace, business);
  if (!dossier.research.length || !dossier.masterPlan.compilerRunId) throw Error('A confirmed identity and evidence-based compiler run are required before saving plans.');
  const common = { workspaceId: workspace.workspace.id, businessId, evidenceHash: dossier.evidenceHash, compilerRunId: dossier.masterPlan.compilerRunId, nextBestActionId: dossier.masterPlan.nextBestActionId, providerId: 'growth-os-deterministic', sourceRef: 'growth-os/research-pipeline', createdBy: 'research-worker', validation: { deterministic: true, proposalOnly: true, syntheticMetricsForbidden: true, executionAuthority: 'none' } };
  const master = await persistAnalysisArtifact({ ...common, artifactType: 'seo-geo-master-plan', model: SEO_GEO_MASTER_PLAN_VERSION, output: dossier.masterPlan as unknown as Record<string, unknown>, boundary: SEO_GEO_MASTER_PLAN_BOUNDARY });
  const keywords = await persistAnalysisArtifact({ ...common, artifactType: 'keyword-intent', model: ZERO_BUDGET_GROWTH_VERSION, output: { keywords: dossier.zeroBudgetPlan.keywords, authorityResearch: dossier.zeroBudgetPlan.authorityResearch, connectionRoadmap: dossier.zeroBudgetPlan.connectionRoadmap }, boundary: ZERO_BUDGET_BOUNDARY });
  return { masterPlanArtifactId: master, keywordPlanArtifactId: keywords, keywordIdeas: dossier.zeroBudgetPlan.keywords.length, authorityResearchPaths: dossier.zeroBudgetPlan.authorityResearch.length };
}
