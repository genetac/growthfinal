import {exportableResearchEvidence} from '@/lib/research-source-policy';
import { NextResponse } from 'next/server';
import { assertRequestPermission } from '@/lib/access';
import { resumeScanDerivation, retryScanProjection, getWorkspaceSnapshot } from '@/lib/product-data';
import { ownerFromRequest, principalEmailFromRequest } from '@/lib/runtime';
import { loadUnifiedDossier } from '@/lib/unified-dossier';
import { runDossierAnalysis } from '@/lib/dossier-analysis';
import { aiRouteErrorResponse } from '@/lib/ai-route-response';
import { websiteResearchContext } from '@/lib/website-research-context';

export async function GET(request: Request) {
  try {
    const businessId = new URL(request.url).searchParams.get('businessId')?.trim();
    if (!businessId) return NextResponse.json({ error: 'businessId is required.' }, { status: 400 });
    const owner = await ownerFromRequest(request);
    await assertRequestPermission(request, 'read', businessId);
    const workspace = await getWorkspaceSnapshot(owner, request, businessId);
    const business = workspace.businesses.find(row => row.id === businessId);
    if (!business) return NextResponse.json({ error: 'Business was not found in this workspace.' }, { status: 404 });
    const download = new URL(request.url).searchParams.get('download') === '1';
    const dossier=await loadUnifiedDossier(owner, workspace, business);
    if(new URL(request.url).searchParams.get('purpose')==='website-proposal')return NextResponse.json(websiteResearchContext(dossier),{headers:{'Cache-Control':'private, no-store'}});
    const exported=exportableResearchEvidence(dossier.evidence);
    // A restricted dataset does not block exporting unrelated owner/public facts.
    // Derived plans stay in the authenticated dossier until the source agreement is reviewed.
    const payload=download&&exported.withheld.length?{schemaVersion:1,businessId:dossier.businessId,generatedAt:dossier.generatedAt,evidence:exported.evidence,withheld:exported.withheld,sourcePolicies:dossier.sourcePolicies,scope:'Attributable current facts for private review. Source-restricted or expired records and derived artifacts are withheld.'}:dossier;
    return NextResponse.json(payload, { headers: { 'Cache-Control': 'no-store', ...(download ? { 'Content-Disposition': 'attachment; filename="growth-os-unified-dossier.json"' } : {}) } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Dossier unavailable.' }, { status: 400 });
  }
}
export async function POST(request: Request) {
  try {
    const input = await request.json() as { businessId?: string; operation?: string; evidenceHash?: string; compilerRunId?: string; projectionId?: string };
    const permission=input.operation==='continue-projection'?'operate':'approve';
    const owner = await ownerFromRequest(request, permission), businessId = String(input.businessId || '');
    await assertRequestPermission(request, permission, businessId);
    const workspace = await getWorkspaceSnapshot(owner, request, businessId), business = workspace.businesses.find(row => row.id === businessId);
    if (!business) throw Error('Confirmed business was not found in this workspace.');
    if(['repair-projection','continue-projection'].includes(input.operation||'')) {
      const projectionId=String(input.projectionId||'');
      if(!projectionId.startsWith('scan-derived:')||projectionId.length>300)throw Error('Choose a saved projection from this dossier.');
      const scanId=projectionId.slice('scan-derived:'.length);
      if(input.operation==='continue-projection'){await resumeScanDerivation(owner,businessId,scanId);return NextResponse.json({status:'projection-checkpoint'},{headers:{'Cache-Control':'no-store'}});}
      return NextResponse.json(await retryScanProjection(owner,principalEmailFromRequest(request),businessId,scanId),{headers:{'Cache-Control':'no-store'}});
    }
    const dossier = await loadUnifiedDossier(owner, workspace, business);
    return NextResponse.json(await runDossierAnalysis({ workspaceId: workspace.workspace.id, business, dossier, operation: String(input.operation || ''), actor: principalEmailFromRequest(request), expectedEvidenceHash: String(input.evidenceHash || ''), expectedCompilerRunId: String(input.compilerRunId || '') }), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const route = aiRouteErrorResponse(error); if (route) return route;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Analysis failed.' }, { status: 400 });
  }
}
