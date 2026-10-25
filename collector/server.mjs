import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createPublicFetcher } from './public-fetch.mjs';
import { createMapsBrowserCollector } from './maps-browser.mjs';

export function createCollectorServer({ token, collect, frame, input: browserInput, origin = '', workspaceId = '' }) {
  if (!token || token.length < 32) throw Error('A collector authentication token of at least 32 characters is required.');
  const publicFetch = createPublicFetcher();
  let busy = false;
  let activeRun = '', activeController;
  let progress = { stage: 'ready', detail: 'Ready. The Maps browser opens when a search starts.' };
  const onProgress = update => { progress = { stage: String(update.stage || 'collecting').slice(0,80), detail: String(update.detail || '').slice(0,500) }; };
  const reply = (response, status, body) => { response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); response.end(JSON.stringify(body)); };
  return createServer(async (request, response) => {
    // Browser-origin requests are not part of this server-to-server protocol.
    if (request.headers.origin && request.headers.origin !== origin) return reply(response, 403, { error: 'Browser-origin access is disabled.' });
    const supplied = Buffer.from(String(request.headers.authorization || ''));
    const expected = Buffer.from('Bearer ' + token);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return reply(response, 401, { error: 'Collector authentication required.' });
    if (request.method === 'POST' && request.url === '/v1/fetch') {
      try {
        let body=''; for await (const chunk of request) { body+=chunk; if(Buffer.byteLength(body)>4096)return reply(response,413,{error:'Request too large.'}); }
        const input=JSON.parse(body);
        if(typeof input.url!=='string'||input.url.length>2048)return reply(response,400,{error:'A bounded public URL is required.'});
        return reply(response,200,await publicFetch(input.url));
      } catch(error) {return reply(response,502,{error:error instanceof Error?error.message:'Public collection failed.'});}
    }
    if(workspaceId&&request.url.startsWith('/v1/')&&request.url!=='/v1/fetch'&&request.headers['x-growth-workspace']!==workspaceId)return reply(response,403,{error:'Collector workspace assignment mismatch.'});
    if (request.method === 'GET' && request.url === '/health') return reply(response, 200, { ok: true, extensionRequired: false, busy, browserVerified: false, workspaceView: Boolean(frame && browserInput), progress:workspaceId&&request.headers['x-growth-workspace']!==workspaceId?{stage:'isolated',detail:'Dedicated workspace collector.'}:progress });
    if (request.method === 'GET' && request.url === '/v1/browser/frame') {
      if (!frame) return reply(response, 501, { error: 'Update the collector to enable the live Maps panel.' });
      try { return reply(response, 200, await frame()); }
      catch { return reply(response, 503, { error: 'The Maps browser is changing pages or unavailable. Refresh the live view.' }); }
    }
    if (request.method === 'POST' && request.url === '/v1/browser/input') {
      if (!browserInput) return reply(response, 501, { error: 'Update the collector to enable the live Maps panel.' });
      try {
        let body = ''; for await (const chunk of request) { body += chunk; if (Buffer.byteLength(body) > 4096) return reply(response, 413, { error: 'Request too large.' }); }
        return reply(response, 200, await browserInput(JSON.parse(body)));
      } catch (error) { return reply(response, 409, { error: error instanceof Error ? error.message : 'Maps interaction failed.' }); }
    }
    if (request.method === 'POST' && request.url === '/v1/cancel') {
      try {
        let body='';for await (const chunk of request) {body+=chunk;if(Buffer.byteLength(body)>1024)return reply(response,413,{error:'Request too large.'});}
        const input=JSON.parse(body), cancelled=Boolean(activeRun && input.runId===activeRun && activeController);
        if(cancelled) activeController.abort();
        return reply(response,200,{cancelled});
      }catch{return reply(response,400,{error:'A valid collection run identifier is required.'});}
    }
    if (request.method !== 'POST' || request.url !== '/v1/discover') return reply(response, 404, { error: 'Unknown collector operation.' });
    if (busy) return reply(response, 409, { error: 'A bounded collection is already running. Retry after it finishes.' });
    let body = '', ownsLease = false;
    try {
      for await (const chunk of request) { body += chunk; if (Buffer.byteLength(body) > 4096) return reply(response, 413, { error: 'Request too large.' }); }
      const input = JSON.parse(body);
      if (typeof input.textQuery !== 'string' || !input.textQuery.trim() || input.textQuery.length > 500) return reply(response, 400, { error: 'A bounded text query is required.' });
      const limit = Math.max(1, Math.min(10, Number(input.limit) || 5));
      if (busy) return reply(response, 409, { error: 'A bounded collection is already running.' });
      busy = true; ownsLease = true;
      activeRun = typeof input.runId === 'string' ? input.runId.slice(0,100) : '';
      activeController = new AbortController();
      onProgress({ stage: 'opening', detail: 'Opening Google Maps for this search.' });
      if (!['search', 'current-view'].includes(input.sourceMode || 'search')) return reply(response, 400, { error: 'Unknown Maps source mode.' });
      const result = await collect({ textQuery: input.textQuery.trim(), limit, mode: input.mode, sourceMode: input.sourceMode || 'search', onProgress, signal: activeController.signal });
      activeController.signal.throwIfAborted();
      onProgress({ stage: result.status, detail: result.status === 'complete' ? `${result.candidates?.length || 0} observed businesses returned to Growth OS for confirmation.` : result.detail || 'Source needs attention.' });
      reply(response, 200, result);
    } catch (error) { const cancelled=ownsLease && activeController?.signal.aborted; const detail = cancelled ? 'Search cancelled. No results were accepted.' : error instanceof Error ? error.message : 'Collection failed.'; if (ownsLease) onProgress({ stage: cancelled?'cancelled':'failed', detail }); reply(response, cancelled?409:500, { status: cancelled?'cancelled':'failed', detail }); }
    finally { if (ownsLease) {busy = false;activeRun='';activeController=undefined;} }
  });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const browser = createMapsBrowserCollector();
  const server = createCollectorServer({ token: process.env.GROWTH_OS_COLLECTOR_TOKEN, workspaceId:process.env.GROWTH_OS_COLLECTOR_WORKSPACE_ID||'', collect: browser.collect, frame: browser.frame, input: browser.input });
  const host = process.env.GROWTH_OS_COLLECTOR_BIND || '127.0.0.1';
  const port = Number(process.env.GROWTH_OS_COLLECTOR_PORT || process.env.PORT || 4319);
  server.listen(port, host, () => console.log('Growth OS standalone collector ready on ' + host + ':' + port + '. Browser starts on first discovery.'));
  const stop = async () => { server.close(); await browser.close(); process.exit(0); };
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
}
