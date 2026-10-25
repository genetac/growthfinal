/** Public-only egress: validate every DNS answer, then pin the connection to it.
 * Never use a preflight DNS check followed by an unpinned fetch. */
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import http from 'node:http';
import https from 'node:https';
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
          lookup:(_host,_options,callback)=>callback(null,address,family),
          servername:url.hostname,
          headers:{Accept:'text/html,application/xhtml+xml,application/xml,text/plain;q=0.9,*/*;q=0.1','Accept-Encoding':'identity','User-Agent':'GrowthOS-Public-Website-Collector/2.0'},
        }, response=>{
          const encoding=response.headers['content-encoding'];
          if(encoding && encoding!=='identity'){response.destroy();reject(Error('Encoded public responses require a bounded decoding adapter.'));return;}
          if(Number(response.headers['content-length']||0)>maxBytes){response.destroy();reject(Error('Website response exceeds the collection limit.'));return;}
          const chunks=[];let bytes=0;
          response.on('data',chunk=>{bytes+=chunk.length;if(bytes>maxBytes){response.destroy(Error('Website response exceeds the collection limit.'));}else chunks.push(chunk);});
          response.on('error',reject);
          response.on('end',()=>resolve({status:response.statusCode,headers:{'content-type':String(response.headers['content-type']||'application/octet-stream'),...(response.headers.location?{location:response.headers.location}:{})},bodyBase64:Buffer.concat(chunks).toString('base64')}));
        });
        request.on('error',reject);request.end();
      });
    } finally {active--;}
  };
}
