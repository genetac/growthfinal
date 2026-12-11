/**
 * A local stand-in origin for the robots.txt pair (robots-fail-closed) and the runners
 * that point each runtime at it. No real website is contacted:
 *  - the stand-in answers by Host header and path on 127.0.0.1 and logs every request;
 *  - the Node side reads it through `standInFetch`, which keeps the public-egress
 *    contract of lib/public-web-fetch.ts (no redirect following, status, content type,
 *    location, the collector's 1.5 MB cap, a thrown error on transport failure);
 *  - the Python sidecar runs in tests/helpers/robots-sidecar-harness.py, whose injected
 *    resolver and connect factory dial the stand-in instead of the validated address.
 */
import { createServer, request } from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const harness = fileURLToPath(new URL('./robots-sidecar-harness.py', import.meta.url));
export const COLLECTOR_RESPONSE_CAP = 1_500_000;

/** routes: { 'host/path': {status, headers, body, delayMs} } ; unknown paths answer 404. */
export async function startStandIn(routes) {
  const log = [];
  const timers = new Set();
  const server = createServer((req, res) => {
    const host = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
    log.push({ host, path: req.url, userAgent: String(req.headers['user-agent'] || '') });
    const route = routes[`${host}${req.url}`] || { status: 404, headers: { 'content-type': 'text/plain' }, body: 'not found' };
    const send = () => {
      timers.delete(timer);
      if (res.destroyed || res.writableEnded) return;
      const body = Buffer.isBuffer(route.body) ? route.body : Buffer.from(String(route.body ?? ''), 'utf8');
      res.writeHead(route.status, { 'content-length': String(body.length), connection: 'close', ...(route.headers || {}) });
      res.end(body);
    };
    const timer = setTimeout(send, route.delayMs || 0);
    timers.add(timer);
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const closed = createServer();
  await new Promise(resolve => closed.listen(0, '127.0.0.1', resolve));
  const refusedPort = closed.address().port;
  await new Promise(resolve => closed.close(resolve));
  return {
    port: server.address().port,
    refusedPort,
    log,
    requests: host => log.filter(entry => entry.host === host).map(entry => entry.path),
    async close() {
      for (const timer of timers) clearTimeout(timer);
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    },
  };
}

/** A RobotsFetch / fetchPublicWebsite stand-in that reaches hosts through the stand-in. */
export function standInFetch(standIn, { refusedHosts = [], userAgent = 'GrowthOS-Public-Website-Collector/2.0' } = {}) {
  return (url, signal) => new Promise((resolve, reject) => {
    const target = new URL(url);
    const port = refusedHosts.includes(target.hostname) ? standIn.refusedPort : standIn.port;
    const req = request({
      host: '127.0.0.1', port, method: 'GET', path: `${target.pathname}${target.search}`, signal, agent: false,
      headers: { host: target.host, accept: 'text/plain,*/*;q=0.1', 'accept-encoding': 'identity', 'user-agent': userAgent },
    }, res => {
      const chunks = [];
      let bytes = 0;
      res.on('data', chunk => {
        bytes += chunk.length;
        if (bytes > COLLECTOR_RESPONSE_CAP) res.destroy(Error('Website response exceeds the collection limit.'));
        else chunks.push(chunk);
      });
      res.on('error', reject);
      res.on('end', () => resolve(new Response([204, 205, 304].includes(res.statusCode) ? null : Buffer.concat(chunks), {
        status: res.statusCode,
        headers: { 'content-type': String(res.headers['content-type'] || 'application/octet-stream'), ...(res.headers.location ? { location: res.headers.location } : {}) },
      })));
    });
    req.on('error', reject);
    req.end();
  });
}

/** The PUBLIC_WEB_FETCHER service binding answered like collector/server.mjs's /v1/fetch. */
export function standInCollectorBinding(standIn, options) {
  const fetchThrough = standInFetch(standIn, options);
  return {
    async fetch(_url, init) {
      const { url } = JSON.parse(init.body);
      try {
        const response = await fetchThrough(url, init.signal);
        const body = Buffer.from(await response.arrayBuffer());
        return Response.json({ status: response.status, headers: Object.fromEntries(response.headers), bodyBase64: body.toString('base64') });
      } catch (error) {
        return Response.json({ error: error instanceof Error ? error.message : 'Public collection failed.' }, { status: 502 });
      }
    },
  };
}

function spawnPython(command, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, ['-I', harness], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', code => resolve({ code, stdout, stderr }));
    child.stdin.end(JSON.stringify(input));
  });
}

/** Runs harness operations; the child is asynchronous so the stand-in keeps answering. */
export async function runSidecar(standIn, operations, extra = {}) {
  const input = { standIn: ['127.0.0.1', standIn.port], refused: ['127.0.0.1', standIn.refusedPort], operations, ...extra };
  let run;
  try {
    run = await spawnPython(process.env.PYTHON || 'python3', input);
  } catch (error) {
    if (error?.code !== 'ENOENT' || process.env.PYTHON) throw error;
    run = await spawnPython('python', input);
  }
  if (run.code !== 0) throw new Error(`Sidecar harness failed (${run.code}):\n${run.stderr}`);
  return JSON.parse(run.stdout.trim().split('\n').at(-1));
}
