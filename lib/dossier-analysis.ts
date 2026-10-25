import { env } from 'cloudflare:workers';
import { ensureResearchRequestSchema } from './research-requests';
import { resolvePrimaryAIConnection } from './ai-provider-connections';
import { runZeroBudgetAIEnrichment } from './zero-budget-growth-ai';
import { runSeoGeoMasterReview } from './seo-geo-master-review-ai';
import type { UnifiedDossier } from './unified-dossier';
import type { Business } from './types';

export async function runDossierAnalysis(input: { workspaceId: string; business: Business; dossier: UnifiedDossier; operation: string; actor: string; expectedEvidenceHash: string; expectedCompilerRunId: string }) {
  const { dossier, business, operation } = input;
  if (!['ai-ideas', 'ai-review'].includes(operation)) throw Error('Choose keyword/content ideas or master-plan review.');
  if (business.status === 'pending-approval' || !dossier.research.length) throw Error('Explicit business confirmation is required before AI analysis.');
  if (dossier.compilerBinding.status !== 'references-current-evidence') throw Error('Complete public research and compile the current action plan before AI analysis.');
  if (['queued', 'running'].includes(dossier.researchStatus)) throw Error('Public research is still running. Wait for the saved dossier.');
  if (input.expectedEvidenceHash !== dossier.evidenceHash || input.expectedCompilerRunId !== dossier.compilerRunId) throw Error('The dossier changed. Refresh it before generating analysis.');
  const artifactType = operation === 'ai-ideas' ? 'zero-budget-ai' : 'final-ai-review';
  if (dossier.artifacts.some(row => row.artifactType === artifactType && row.freshness === 'current' && row.runStatus === 'completed')) return { status: 'cached' };
  if (!await resolvePrimaryAIConnection(input.workspaceId)) throw Error('Connect and verify a primary AI provider in AI Router. Google Places is not required.');
  await ensureResearchRequestSchema();
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([input.workspaceId, business.id, operation, dossier.evidenceHash, dossier.compilerRunId])));
  const id = 'analysis_' + Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  const token = crypto.randomUUID(), at = new Date().toISOString();
  const sql = (query: string, ...values: string[]) => env.DB.prepare(query).bind(...values);
  await sql("INSERT OR IGNORE INTO research_analysis_runs(id,workspace_id,business_id,operation,evidence_hash,compiler_run_id,status,updated_at) VALUES(?,?,?,?,?,?,'ready',?)", id, input.workspaceId, business.id, operation, dossier.evidenceHash, dossier.compilerRunId, at).run();
  await sql("UPDATE research_analysis_runs SET status='running',lease_token=?,lease_until=?,last_error='',updated_at=? WHERE id=? AND (status IN ('ready','failed') OR (status='running' AND lease_until<?))", token, new Date(Date.now()+240000).toISOString(), at, id, at).run();
  if (!await sql('SELECT id FROM research_analysis_runs WHERE id=? AND lease_token=?', id, token).first()) return { status: 'already-running-or-saved' };
  try {
    const planningBusiness={...business,city:dossier.researchTarget.city,country:dossier.researchTarget.country};
    if (operation === 'ai-ideas') await runZeroBudgetAIEnrichment({ workspaceId: input.workspaceId, business:planningBusiness, plan: dossier.zeroBudgetPlan, evidence: dossier.analysisEvidence, actor: input.actor, evidenceHash: dossier.evidenceHash, compilerRunId: dossier.compilerRunId, nextBestActionId: dossier.masterPlan.nextBestActionId });
    else await runSeoGeoMasterReview({ workspaceId: input.workspaceId, business:planningBusiness, masterPlan: dossier.masterPlan, canonicalEvidence: dossier.analysisEvidence, actor: input.actor });
    await sql("UPDATE research_analysis_runs SET status='completed',lease_token='',lease_until='',updated_at=? WHERE id=? AND lease_token=?", new Date().toISOString(), id, token).run();
    return { status: 'completed' };
  } catch (error) {
    await sql("UPDATE research_analysis_runs SET status='failed',lease_token='',lease_until='',last_error=?,updated_at=? WHERE id=? AND lease_token=?", (error instanceof Error ? error.message : 'AI analysis failed.').slice(0,500), new Date().toISOString(), id, token).run();
    throw error;
  }
}
