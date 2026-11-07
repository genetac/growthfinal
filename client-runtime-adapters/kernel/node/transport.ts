import { lookup } from 'node:dns/promises';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';

type Address = { address: string; family: number };
type Policy = { allowedHosts?: readonly string[]; allowLoopback?: boolean };
type Options = Policy & {
 method?: string;
 headers?: Record<string, string>;
 body?: string;
 signal?: AbortSignal;
 timeoutMs?: number;
};

export class DestinationDenied extends Error {}

const MAX_BYTES = 2 * 1024 * 1024;
const loopback = new Set(['127.0.0.1', '::1']);
const blocked = new BlockList();
for (const [address, bits] of [
 ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
 ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
 ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
 ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) blocked.addSubnet(address, bits, 'ipv4');
for (const [address, bits] of [
 ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20],
] as const) blocked.addSubnet(address, bits, 'ipv6');
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');

export function publicAddress(address: string): boolean {
 if (address.includes('%')) return false;
 const family = isIP(address);
 if (family === 4) return !blocked.check(address, 'ipv4');
 return family === 6 && globalV6.check(address, 'ipv6') && !blocked.check(address, 'ipv6');
}

const hostnameOf = (url: URL) => url.hostname.replace(/^\[|\]$/g, '');

export function outboundUrl(raw: string, policy: Policy = {}): URL {
 let url: URL;
 try { url = new URL(raw); }
 catch { throw new DestinationDenied('Invalid provider address.'); }
 const host = hostnameOf(url);
 const local = policy.allowLoopback && (host === 'localhost' || loopback.has(host));
 const authority = raw.match(/^https?:\/\/([^/?#]+)/i)?.[1];
 if (/[^\x21-\x7e]|\\|#/.test(raw) || !authority || /[@%]/.test(authority) ||
   url.username || url.password || url.port === '0' ||
   (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
   (policy.allowedHosts && !policy.allowedHosts.includes(host))) {
  throw new DestinationDenied('Provider destination is not allowed.');
 }
 return url;
}

export function selectAddress(addresses: readonly Address[], local = false): Address {
 if (!addresses.length) throw Error('Provider name could not be resolved.');
 if (addresses.some(({ address, family }) =>
  isIP(address) !== family || !(local ? loopback.has(address) : publicAddress(address)))) {
  throw new DestinationDenied('Provider destination resolves to a forbidden address.');
 }
 return addresses[0]!;
}

function resolveHost(host: string, signal: AbortSignal): Promise<Address[]> {
 signal.throwIfAborted();
 return new Promise((resolve, reject) => {
  const abort = () => reject(signal.reason);
  signal.addEventListener('abort', abort, { once: true });
  lookup(host, { all: true }).then(resolve, reject).finally(() => {
   signal.removeEventListener('abort', abort);
  });
 });
}

/** Resolve once, connect to that address with the original TLS hostname, and never follow a redirect. */
export async function safeFetch(raw: string, options: Options = {}) {
 const url = outboundUrl(raw, options);
 const host = hostnameOf(url);
 const local = Boolean(options.allowLoopback && (host === 'localhost' || loopback.has(host)));
 const deadline = AbortSignal.timeout(options.timeoutMs ?? 20_000);
 const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
 const method = options.method ?? 'GET';
 const headers = { ...options.headers };
 for (const [name, value] of Object.entries(headers)) {
  if (!/^[A-Za-z0-9-]+$/.test(name) || /[\r\n]/.test(value) ||
    /^(host|content-length|transfer-encoding|connection)$/i.test(name)) throw Error('Invalid provider header.');
 }
 const body = options.body === undefined ? undefined : Buffer.from(options.body);
 if (body && body.length > MAX_BYTES) throw Error('Provider request is too large.');
 if (body) headers['Content-Length'] = String(body.length);
 const family = isIP(host);
 const addresses = family ? [{ address: host, family }] : local && host === 'localhost'
  ? [{ address: '127.0.0.1', family: 4 }] : await resolveHost(host, signal);
 const pinned = selectAddress(addresses, local);
 signal.throwIfAborted();

 return new Promise<{ status: number; ok: boolean; json(): Promise<unknown> }>((resolve, reject) => {
  const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
  const req = send(url, {
   method, headers, signal, agent: false, rejectUnauthorized: true, minVersion: 'TLSv1.2',
   lookup: (_host, options, callback) => options.all
    ? callback(null, [pinned]) : callback(null, pinned.address, pinned.family),
  }, res => {
   const status = res.statusCode ?? 0;
   if (status >= 300 && status < 400) {
    res.destroy();
    resolve({ status, ok: false, json: async () => null });
    return;
   }
   const chunks: Buffer[] = [];
   let bytes = 0;
   res.on('error', error => reject(signal.aborted ? signal.reason : error));
   res.on('data', (chunk: Buffer) => {
    bytes += chunk.length;
    if (bytes > MAX_BYTES) req.destroy(new Error('Provider response is too large.'));
    else chunks.push(chunk);
   });
   res.on('end', () => resolve({
    status, ok: status >= 200 && status < 300,
    json: async () => JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown,
   }));
  });
  req.on('error', error => reject(signal.aborted ? signal.reason : error));
  req.end(body);
 });
}
