import { env } from 'cloudflare:workers';
import { runtimeValue } from './runtime';
import {PublicWebError} from './public-web-error';

/** All arbitrary website reads use a trusted public-egress adapter. Its transport
 * must validate DNS and pin each connection; the Worker cannot do that via fetch. */
export async function fetchPublicWebsite(url: string, signal?: AbortSignal): Promise<Response> {
  const binding = (env as unknown as {PUBLIC_WEB_FETCHER?: Fetcher}).PUBLIC_WEB_FETCHER;
  const endpoint = runtimeValue('GROWTH_OS_COLLECTOR_URL').replace(/\/$/,'');
  const token = runtimeValue('GROWTH_OS_COLLECTOR_TOKEN');
  const body = JSON.stringify({url});
  const deadline = AbortSignal.timeout(14_000);
  const request = {method:'POST',redirect:'manual' as const,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body,signal:signal?AbortSignal.any([signal,deadline]):deadline};
  if (!binding && (!endpoint || !token)) throw new PublicWebError('COLLECTOR_NOT_CONFIGURED');
  let response:Response;
  try{response=binding ? await binding.fetch('https://public-egress.internal/v1/fetch',request) : await fetch(`${endpoint}/v1/fetch`,request);}
  catch{throw new PublicWebError('COLLECTOR_UNREACHABLE');}
  if (!response.ok) {
    const payload=await response.json().catch(()=>({})) as {code?:string};
    throw new PublicWebError(response.status===401||response.status===403?'COLLECTOR_AUTH':response.status===404?'COLLECTOR_VERSION':payload.code||'WEBSITE_UNAVAILABLE');
  }
  const result = await response.json() as {status:number;headers:Record<string,string>;bodyBase64:string;error?:string};
  if (!Number.isInteger(result.status)||result.status<200||result.status>599||typeof result.bodyBase64!=='string'||result.bodyBase64.length>2_000_004) throw Error('Invalid or oversized public-egress response.');
  const bytes=Uint8Array.from(atob(result.bodyBase64),char=>char.charCodeAt(0));
  return new Response([204,205,304].includes(result.status)?null:bytes,{status:result.status,headers:result.headers});
}
