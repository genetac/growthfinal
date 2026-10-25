import { runtimeValue } from './runtime';
import { collectorUrl, standaloneDiscoveryReadiness } from './standalone-discovery';
import { fetchWithoutRedirect } from './fetch-without-redirect';

export async function collectorWorkspaceRequest(operation: 'frame' | 'input', input?: Record<string, unknown>) {
  // A server-global collector is not a tenant-isolated hosted browser. Keep its
  // pixels and controls restricted to the local owner's dedicated profile.
  if (runtimeValue('GROWTH_OS_LOCAL') !== 'true' || standaloneDiscoveryReadiness().provider !== 'growth-os-browser') throw Error('The live Maps panel requires Growth OS launched locally with its browser collector.');
  const response = await fetchWithoutRedirect(new URL('/v1/browser/' + operation, collectorUrl().origin), {
    method: operation === 'frame' ? 'GET' : 'POST',
    headers: { authorization: 'Bearer ' + runtimeValue('GROWTH_OS_COLLECTOR_TOKEN'), ...(operation === 'input' ? { 'content-type': 'application/json' } : {}) },
    body: operation === 'input' ? JSON.stringify(input) : undefined,
    signal: AbortSignal.timeout(7000),
  }, 'Maps workspace');
  const body = await response.text();
  if (body.length > 2_000_000) throw Error('Maps view exceeded its frame size limit.');
  const result = JSON.parse(body) as Record<string, unknown>;
  if (!response.ok) throw Error(String(result.error || 'Maps view unavailable. Restart the local launcher.').slice(0, 500));
  if (operation === 'input') return { ok: result.ok === true };
  if (result.ready !== true) return { ready: false, detail: String(result.detail || 'Start a Maps search above.').slice(0, 500) };
  if (typeof result.image !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(result.image) || !['maps','consent','verification'].includes(String(result.kind)) || typeof result.frameId !== 'string' || result.frameId.length > 100 || !Number.isFinite(result.width) || !Number.isFinite(result.height) || Number(result.width) < 1 || Number(result.width) > 1920 || Number(result.height) < 1 || Number(result.height) > 1080) throw Error('The collector returned an invalid Maps frame.');
  return { ready: true, image: result.image, frameId: result.frameId, kind: result.kind, controllable: result.controllable === true, width: Number(result.width), height: Number(result.height), observedAt: String(result.observedAt || '') };
}
