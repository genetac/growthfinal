import { resolveWorkspaceIntegrationValues } from '@/lib/integration-settings';
import { ensureWorkspaceIdentity } from '@/lib/product-data';
import { NextResponse } from 'next/server';
import { ownerFromRequest } from '@/lib/runtime';
import { workspaceAccessFromRequest } from '@/lib/access';
import { standaloneDiscoveryStatus } from '@/lib/standalone-discovery';
export async function GET(request: Request) {
  try {
    const owner=await ownerFromRequest(request);
    if ((await workspaceAccessFromRequest(request)).businessIds !== null) throw Error('Research source status requires workspace-wide permission.');
    return NextResponse.json(await standaloneDiscoveryStatus(new URL(request.url).searchParams.get('live') === '1',await resolveWorkspaceIntegrationValues((await ensureWorkspaceIdentity(owner)).id)), { headers: { 'Cache-Control': 'no-store' } });
  }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'Discovery status unavailable.' }, { status: 400 }); }
}
