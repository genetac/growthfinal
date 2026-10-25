import { NextResponse } from 'next/server';
import { principalEmailFromRequest, ownerFromRequest } from '@/lib/runtime';
import { assertRequestPermission, workspaceAccessFromRequest } from '@/lib/access';
import { createResearchRequest, captureResearchCandidates, confirmResearchIdentity, confirmResearchCandidate, rejectResearchIdentity, setResearchDiscoveryState, researchSnapshot, processResearchJob, selectResearchCandidate, editResearchObservation, cancelResearchDiscovery, retryResearchJob, refreshPublicResearch, refreshMapsResearch, discoverResearchRequest } from '@/lib/research-requests';

async function access(request: Request, permission: 'read' | 'operate' | 'approve') {
  const owner = await ownerFromRequest(request, permission);
  const scope = await workspaceAccessFromRequest(request);
  // Until request-level delegation exists, do not expose workspace-wide candidate
  // observations to a member restricted to particular existing businesses.
  if (scope.businessIds !== null) throw Error('Research request access requires workspace-wide permission. Existing assigned dossiers remain available.');
  return owner;
}
export async function GET(request: Request) {
  try {
    const owner = await access(request, 'read');
    return NextResponse.json({ requests: await researchSnapshot(owner, new URL(request.url).searchParams.get('requestId') || undefined) });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'Research state unavailable.' }, { status: 400 }); }
}
export async function POST(request: Request) {
  try {
    const input = await request.json() as { operation: string; id?: string; requestId?: string; businessId?: string; revision?: number; candidates?: Record<string, unknown>[]; state?: string; detail?: string; [key: string]: unknown };
    const owner = await access(request, ['confirm', 'confirm-candidate', 'reject', 'change-identity','refresh-public','refresh-maps'].includes(input.operation) ? 'approve' : 'operate');
    const actor = principalEmailFromRequest(request), id = String(input.requestId || '');
    let result;
    if (input.operation === 'create') result = await createResearchRequest(owner, actor, input);
    else if (input.operation === 'discover') {
      if (input.sourceMode !== undefined && !['search', 'current-view'].includes(String(input.sourceMode))) throw Error('Unknown discovery source mode.');
      if (input.sourceMode === 'current-view' && (await workspaceAccessFromRequest(request)).role !== 'owner') throw Error('Reading the live Maps view requires the local workspace owner.');
      result = await discoverResearchRequest(owner, actor, id, Number(input.revision), input.retry === true, input.sourceMode === 'current-view' ? 'current-view' : 'search');
    }
    else if (input.operation === 'capture') result = await captureResearchCandidates(owner, actor, id, Array.isArray(input.candidates) ? input.candidates : [], input.revision);
    else if (input.operation === 'state') result = await setResearchDiscoveryState(owner, actor, id, String(input.state), String(input.detail || ''), input.revision);
    else if (input.operation === 'cancel-discovery') result = await cancelResearchDiscovery(owner, actor, id);
    else if (input.operation === 'select') result = await selectResearchCandidate(owner, actor, id, String(input.businessId || ''));
    else if (input.operation === 'edit') result = await editResearchObservation(owner, actor, id, String(input.businessId || ''), Number(input.revision), input.patch as Record<string, unknown> || {});
    else if (input.operation === 'confirm-candidate') {
      await assertRequestPermission(request, 'approve', String(input.businessId || ''));
      result = await confirmResearchCandidate(owner, actor, id, String(input.businessId || ''), Number(input.revision));
    } else if (input.operation === 'confirm') {
      await assertRequestPermission(request, 'approve', String(input.businessId || ''));
      result = await confirmResearchIdentity(owner, actor, id, String(input.businessId || ''), Number(input.revision));
    } else if (input.operation === 'reject' || input.operation === 'change-identity') result = await rejectResearchIdentity(owner, actor, id, input.businessId);
    else if (input.operation === 'run') result = await processResearchJob(owner, id);
    else if (input.operation === 'retry') result = await retryResearchJob(owner, actor, id);
    else if (input.operation === 'refresh-maps') {await assertRequestPermission(request,'approve');result=await refreshMapsResearch(owner,actor,id,Number(input.revision));}
    else if (input.operation === 'refresh-public') { await assertRequestPermission(request,'approve'); result = await refreshPublicResearch(owner, actor, id, Number(input.revision)); }
    else if (input.operation === 'discover-website') {
      const current = (await researchSnapshot(owner, id))[0];
      if (current.query.mode !== 'website') throw Error('Website discovery requires a website search request.');
      result = await discoverResearchRequest(owner, actor, id, current.revision, input.retry === true);
    } else throw Error('Unknown research operation.');
    return NextResponse.json({ request: result });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'Research operation failed.' }, { status: 400 }); }
}
