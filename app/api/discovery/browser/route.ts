import { NextResponse } from 'next/server';
import { ownerFromRequest } from '@/lib/runtime';
import { workspaceAccessFromRequest } from '@/lib/access';
import { collectorWorkspaceRequest } from '@/lib/collector-workspace';

async function access(request: Request) {
  await ownerFromRequest(request, 'operate');
  const scope = await workspaceAccessFromRequest(request);
  if (scope.role !== 'owner' || scope.businessIds !== null) throw Error('The live Maps browser is available only to the local workspace owner.');
}
const headers = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' };
export async function GET(request: Request) {
  try { await access(request); return NextResponse.json(await collectorWorkspaceRequest('frame'), { headers }); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'Maps view unavailable.' }, { status: 400, headers }); }
}
export async function POST(request: Request) {
  try {
    // JSON + a custom header prevent cross-origin forms from controlling the
    // local owner's browser. No CORS permission is granted by this endpoint.
    if (request.headers.get('x-growth-os-browser') !== 'workspace' || !request.headers.get('content-type')?.startsWith('application/json') || (request.headers.get('origin') && request.headers.get('origin') !== new URL(request.url).origin) || request.headers.get('sec-fetch-site') === 'cross-site') throw Error('Maps controls require a same-origin workspace request.');
    await access(request);
    const body = await request.text();
    if (body.length > 4096) throw Error('Maps input is too large.');
    const input = JSON.parse(body) as Record<string, unknown>;
    if (!input || typeof input.frameId !== 'string' || !['click','scroll','key','text'].includes(String(input.action))) throw Error('Invalid Maps interaction.');
    const { frameId, action, x, y, deltaY, key, text } = input;
    return NextResponse.json(await collectorWorkspaceRequest('input', { frameId, action, x, y, deltaY, key, text }), { headers });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'Maps interaction failed.' }, { status: 400, headers }); }
}
