/** Public-only egress: validate every DNS answer, then pin the connection to it.
 * Never use a preflight DNS check followed by an unpinned fetch. */
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import http from 'node:http';
import https from 'node:https';
import { createGunzip, createInflate, createBrotliDecompress } from 'node:zlib';
const blocked = new BlockList();
for (const [ip, mask] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3]]) blocked.addSubnet(ip,mask,'ipv4');
for (const [ip,mask] of [['2001::',23],['2001:db8::',32],['2002::',16],['3fff::',20]]) blocked.addSubnet(ip,mask,'ipv6');
const globalV6 = new BlockList(); globalV6.addSubnet('2000::',3,'ipv6');
export function publicAddress(address) {
  const version = isIP(address);
  return version === 4 ? !blocked.check(address,'ipv4') : version === 6 && globalV6.check(address,'ipv6') && !blocked.check(address,'ipv6');
}
export function publicTarget(raw) {
  const url = new URL(raw), host = url.hostname.replace(/^\[|\]$/g,'').toLowerCase();
  if (!['http:','https:'].includes(url.protocol) || url.username || url.password || url.port && !['80','443'].includes(url.port)
    || isIP(host) || !host.includes('.') || /(?:^|\.)(localhost|local|internal|invalid|test|onion)$/.test(host)) throw Error('Only public websites on standard web ports can be collected.');
  url.hash=''; return url;
}
export async function resolvePublicTarget(raw, resolver = lookup) {
  const url = publicTarget(raw);
  const answers = await resolver(url.hostname, { all:true, verbatim:true });
  if (!answers.length || answers.some(answer => !publicAddress(answer.address))) throw Error('Website DNS is not exclusively public.');
  return {url,address:answers[0].address,family:answers[0].family};
}
// Node's family autoselection requests an array. Always return only the already
// validated, pinned address, in the shape the calling socket requested.
export function pinnedLookup(address,family) {
  return (_host,options,callback)=>options?.all
    ? callback(null,[{address,family}]) : callback(null,address,family);
}
export function boundedPublicBody(response,maxBytes) {
  return new Promise((resolve,reject)=>{
    const encoding=String(response.headers['content-encoding']||'identity').trim().toLowerCase();
    const decode=encoding==='gzip'?createGunzip():encoding==='deflate'?createInflate():encoding==='br'?createBrotliDecompress():null;
    const fail=error=>{response.destroy();decode?.destroy();reject(error);};
    if(!['identity','','gzip','deflate','br'].includes(encoding))return fail(Error('Website uses an unsupported content encoding.'));
    if(Number(response.headers['content-length']||0)>maxBytes)return fail(Error('Website response exceeds the collection limit.'));
    let received=0,expanded=0;const chunks=[];
    response.on('error',fail);
    response.on('aborted',()=>fail(Error('Website response was interrupted.')));
    response.on('data',chunk=>{received+=chunk.length;if(received>maxBytes)fail(Error('Website response exceeds the collection limit.'));});
    const body=decode?response.pipe(decode):response;
    if(decode)decode.on('error',fail);
    body.on('data',chunk=>{expanded+=chunk.length;if(expanded>maxBytes)fail(Error('Website response exceeds the collection limit.'));else chunks.push(chunk);});
    body.on('end',()=>resolve(Buffer.concat(chunks)));
  });
}
export function publicCollectionFailure(error) {
  const text=String(error?.message||''),code=String(error?.code||'');
  if(/exclusively public|Only public websites|Invalid URL/.test(text))return {code:'PUBLIC_TARGET_REFUSED',error:'This address does not resolve exclusively to a permitted public website.'};
  if(/limit/.test(text))return {code:'PAGE_TOO_LARGE',error:'The website response exceeds the bounded collection limit. Use a source ZIP.'};
  if(/busy/.test(text))return {code:'COLLECTOR_BUSY',error:'The collector is busy. Retry shortly.'};
  if(/TIMEDOUT|ABORT|TIMEOUT/.test(code)||/timed out|aborted/i.test(text))return {code:'WEBSITE_TIMEOUT',error:'The website did not respond before the collection deadline. Retry or use a source ZIP.'};
  if(/ENOTFOUND|EAI_AGAIN/.test(code))return {code:'WEBSITE_DNS',error:'The website hostname could not be resolved. Check the address and this computer’s DNS connection.'};
  if(/CERT|TLS|SSL/.test(code))return {code:'WEBSITE_TLS',error:'The website TLS certificate could not be verified. Check its HTTPS configuration.'};
  return {code:'WEBSITE_UNAVAILABLE',error:'The website connection could not be completed. Check the address and network, then retry or use a source ZIP.'};
}
export function createPublicFetcher({maxBytes=1_500_000,timeoutMs=12_000,maxConcurrent=4}={}) {
  let active=0;
  return async raw => {
    if(active>=maxConcurrent)throw Error('Public collection is busy. Retry shortly.');
    active++;
    try {
      const deadline=AbortSignal.timeout(timeoutMs);
      const target=await Promise.race([resolvePublicTarget(raw),new Promise((_,reject)=>deadline.addEventListener('abort',()=>reject(Error('Website DNS timed out.')),{once:true}))]);
      deadline.throwIfAborted();
      return await new Promise((resolve,reject)=>{
        const {url,address,family}=target;
        const request=(url.protocol==='https:'?https:http).request(url,{
          method:'GET',agent:false,signal:deadline,
          lookup:pinnedLookup(address,family),
          servername:url.hostname,
          headers:{Accept:'text/html,application/xhtml+xml,application/xml,text/plain;q=0.9,*/*;q=0.1','Accept-Encoding':'gzip, deflate, br','User-Agent':'GrowthOS-Public-Website-Collector/2.0'},
        }, response=>{
          boundedPublicBody(response,maxBytes).then(body=>resolve({status:response.statusCode,headers:{'content-type':String(response.headers['content-type']||'application/octet-stream'),...(response.headers.location?{location:response.headers.location}:{})},bodyBase64:body.toString('base64')}),reject);
        });
        request.on('error',reject);request.end();
      });
    } finally {active--;}
  };
}
