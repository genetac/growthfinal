import { env } from 'cloudflare:workers';
import { runtimeValue } from './runtime';

/** All arbitrary website reads use a trusted public-egress adapter. Its transport
 * must validate DNS and pin each connection; the Worker cannot do that via fetch. */
export async function fetchPublicWebsite(url: string, signal?: AbortSignal): Promise<Response> {
  const binding = (env as unknown as {PUBLIC_WEB_FETCHER?: Fetcher}).PUBLIC_WEB_FETCHER;
  const endpoint = runtimeValue('GROWTH_OS_COLLECTOR_URL').replace(/\/$/,'');
  const token = runtimeValue('GROWTH_OS_COLLECTOR_TOKEN');
  const body = JSON.stringify({url});
  const deadline = AbortSignal.timeout(14_000);
  const request = {method:'POST',redirect:'manual' as const,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body,signal:signal?AbortSignal.any([signal,deadline]):deadline};
  if (!binding && (!endpoint || !token)) throw Error('Start the Growth OS collector or configure a public-egress service to inspect websites. Maps and paid Places access are not required for this step.');
  const response = binding ? await binding.fetch('https://public-egress.internal/v1/fetch',request) : await fetch(`${endpoint}/v1/fetch`,request);
  if (!response.ok) throw Error('Public website collection was blocked or unavailable. Check the collector status and retry.');
  const result = await response.json() as {status:number;headers:Record<string,string>;bodyBase64:string;error?:string};
  if (!Number.isInteger(result.status)||result.status<200||result.status>599||typeof result.bodyBase64!=='string'||result.bodyBase64.length>2_000_004) throw Error('Invalid or oversized public-egress response.');
  const bytes=Uint8Array.from(atob(result.bodyBase64),char=>char.charCodeAt(0));
  return new Response([204,205,304].includes(result.status)?null:bytes,{status:result.status,headers:result.headers});
}
