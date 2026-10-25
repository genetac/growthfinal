// Isolated controlled backend for browser journeys. Never uses .env.local or a
// real D1 binding, and every provider HTTP request is intercepted below.
import '../helpers/alias-loader.mjs';
import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { configureTestDb } from '../helpers/stub-db.mjs';
import { createD1Shim } from '../helpers/d1-shim.mjs';
const shim = createD1Shim({ enforceD1Limits: true });
for (const name of readdirSync(new URL('../../drizzle/', import.meta.url)).filter(name => name.endsWith('.sql')).sort()) shim.exec(readFileSync(new URL('../../drizzle/' + name, import.meta.url), 'utf8'));
configureTestDb(shim);
const services = await import('../../lib/product-data.ts');
const { discoverMapBusinesses } = await import('../../lib/providers.ts');
const { prepareBusinessLookup } = await import('../../lib/business-lookup.ts');
const { loadCanonicalBusinessEvidenceSnapshot, loadCanonicalBusinessEngineSnapshot } = await import('../../lib/canonical-business-engine.ts');
const { compileApplicationBusinessIntelligence, rankApplicationLeads } = await import('../../lib/application-business-intelligence.ts');
const owner = 'browser-fixture@growth-os.local';
const research = await import('../../lib/research-requests.ts');
const { observeWebsiteCandidate } = await import('../../lib/providers.ts');
let failPersistence = 0;
const calls = [];
globalThis.fetch = async input => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (url.hostname !== 'synthetic.example') throw new Error('Controlled fixture source unavailable; no external HTTP request was made');
  if (url.pathname === '/robots.txt') return new Response('User-agent: *\nAllow: /', { headers: { 'content-type': 'text/plain' } });
  if (url.pathname !== '/') return new Response('Not found', { status: 404 });
  return new Response('<!doctype html><html lang="en"><head><title>Synthetic Browser Restaurant</title><meta name="description" content="Controlled browser fixture for restaurant research"></head><body><h1>Synthetic Browser Restaurant</h1><p>Fixture Street 7, Fixture City. Restaurant opening hours and dining.</p><a href="tel:+000000000">Fixture phone</a></body></html>', { headers: { 'content-type': 'text/html' } });
};
const server = createServer(async (request, response) => {
  let status = 200, result;
  const path = new URL(request.url, 'http://fixture.local');
  let raw = ''; for await (const chunk of request) raw += chunk;
  const input = raw ? JSON.parse(raw) : {};
  calls.push({ method: request.method, path: path.pathname });
  try {
    if (path.pathname.startsWith('/api/research-requests')) {
      if (request.method === 'GET') {
        result = { requests: await research.researchSnapshot(owner, path.searchParams.get('requestId') || undefined) };
        if (path.pathname.endsWith('/report')) { response.writeHead(200, { 'content-type': 'application/json', 'content-disposition': 'attachment; filename="growth-os-research-report.json"' }); response.end(JSON.stringify(result)); return; }
      } else {
        if (input.operation === 'capture' && failPersistence-- > 0) { response.writeHead(503, { 'content-type': 'application/json' }); response.end(JSON.stringify({ error: 'Controlled temporary persistence failure' })); return; }
        let value;
        if (input.operation === 'create') value = await research.createResearchRequest(owner, owner, input);
        else if (input.operation === 'capture') value = await research.captureResearchCandidates(owner, owner, input.requestId, input.candidates, input.revision);
        else if (input.operation === 'state') value = await research.setResearchDiscoveryState(owner, owner, input.requestId, input.state, input.detail, input.revision);
        else if (input.operation === 'cancel-discovery') value = await research.cancelResearchDiscovery(owner, owner, input.requestId);
        else if (input.operation === 'select') value = await research.selectResearchCandidate(owner, owner, input.requestId, input.businessId);
        else if (input.operation === 'edit') value = await research.editResearchObservation(owner, owner, input.requestId, input.businessId, input.revision, input.patch);
        else if (input.operation === 'confirm') value = await research.confirmResearchIdentity(owner, owner, input.requestId, input.businessId, input.revision);
        else if (input.operation === 'reject' || input.operation === 'change-identity') value = await research.rejectResearchIdentity(owner, owner, input.requestId, input.businessId);
        else if (input.operation === 'run') value = await research.processResearchJob(owner, input.requestId);
        else if (input.operation === 'retry') value = await research.retryResearchJob(owner, owner, input.requestId);
        else if (input.operation === 'discover-website') { const current = (await research.researchSnapshot(owner, input.requestId))[0]; value = await research.captureResearchCandidates(owner, owner, input.requestId, [await observeWebsiteCandidate(current.query.website)], current.revision); }
        else throw Error('Unknown research operation');
        result = { request: value };
      }
    }
    else if (path.pathname === '/fixture/control') { failPersistence = Number(input.failPersistence || 0); result = { ok: true }; }
    else if (path.pathname === '/fixture/stats') result = {
      calls, businesses: shim.sqlite.prepare('SELECT id, name, address, status, discovery_json FROM businesses').all(),
      scans: shim.sqlite.prepare('SELECT id, business_id, status, evidence_hash FROM scans').all(),
      researchJobs: shim.sqlite.prepare('SELECT id,request_id,status FROM research_jobs').all(),
      claimCount: shim.sqlite.prepare('SELECT COUNT(*) n FROM evidence_claims').get().n,
    };
    else if (path.pathname === '/api/workspace' && request.method === 'GET') result = await services.getWorkspaceSnapshot(owner);
    else if (path.pathname === '/api/discovery/maps') result = await discoverMapBusinesses(input);
    else if (path.pathname === '/api/discovery/business') result = prepareBusinessLookup(input);
    else if (path.pathname === '/api/discovery/candidates' && request.method === 'GET') result = { pending: await services.listPendingBusinessCandidates(owner) };
    else if (path.pathname === '/api/discovery/candidates') {
      if (failPersistence-- > 0) { status = 503; result = { error: 'Controlled temporary persistence failure' }; }
      else result = await services.upsertPendingBusinessCandidates(owner, owner, input.market || {}, input.candidates || []);
    } else if (path.pathname === '/api/discovery/candidates/decide') {
      if (!['approve', 'reject'].includes(input.decision)) throw new Error('Explicit decision required');
      result = await services.decidePendingBusinessCandidate(owner, owner, input.businessId, input.decision);
    } else if (path.pathname === '/api/scan/intake') result = { businessId: await services.runScanIntake(owner, owner, input) };
    else if (path.pathname === '/api/actions') { await services.runProductAction(owner, owner, input.action, input.businessId); result = { ok: true }; }
    else if (path.pathname === '/api/lead-intelligence') {
      const workspace = await services.getWorkspaceSnapshot(owner);
      const leads = await Promise.all(workspace.businesses.filter(b => b.status !== 'pending-approval').map(async business => compileApplicationBusinessIntelligence({ workspace, business, canonical: await loadCanonicalBusinessEvidenceSnapshot(business.id) })));
      result = { leads: rankApplicationLeads(leads) };
    } else if (path.pathname === '/api/business-intelligence') {
      const workspace = await services.getWorkspaceSnapshot(owner);
      const business = workspace.businesses.find(b => b.id === path.searchParams.get('businessId'));
      if (!business) throw new Error('Fixture business not found');
      const canonicalEngine = await loadCanonicalBusinessEngineSnapshot({ workspace, business });
      result = { ...compileApplicationBusinessIntelligence({ workspace, business, canonical: canonicalEngine.evidence }), canonicalEngine };
    } else { status = 501; result = { error: 'This endpoint is outside the controlled fixture contract: ' + path.pathname }; }
  } catch (error) { status = 400; result = { error: error.message }; }
  response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(result));
});
server.listen(0, '127.0.0.1', () => process.send?.({ port: server.address().port }));
process.on('disconnect', () => server.close(() => process.exit()));
