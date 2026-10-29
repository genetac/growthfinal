import { d1ObservationArchive } from './market-observations';
import { resolveWorkspaceIntegrationValues } from './integration-settings';
import { env } from 'cloudflare:workers';
import { getDb } from '@/db';
import { standaloneDiscoverySchema } from '../db/standalone-discovery-schema';
import { marketResearchSchema } from '../db/market-research-schema';
import { researchAnalysisSchema } from '../db/research-analysis-schema';
import { discoverStandalone, cancelStandaloneDiscovery, standaloneDiscoveryReadiness } from './standalone-discovery';
import { researchRequestSchema } from '../db/research-request-schema';
import { ensureWorkspaceIdentity, assertWorkspaceEntitlement, runScan, compileNextBestAction } from './product-data';
import { persistDiscoveryCandidates } from './discovery-persistence';
import { normalizeDiscoveryObservation,sameBusinessLocation } from './discovery-identity';
import { classifiedBusinessLinks, researchWebsite } from './business-link-classification';

type Row = Record<string, unknown>;
const time = () => new Date().toISOString();
const clean = (value: unknown, limit = 500) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, limit) : '';
const parse = (value: unknown) => { try { return JSON.parse(String(value || '{}')); } catch { return {}; } };
const db = () => env.DB;
const statement = (sql: string, ...values: (string | number | null)[]) => db().prepare(sql).bind(...values);
const schemaSetup = new WeakMap<object, Promise<void>>();

export async function ensureResearchRequestSchema() {
  const binding = db();
  const existing = schemaSetup.get(binding); if (existing) return existing;
  const setup = (async () => {
    await binding.batch((researchRequestSchema + standaloneDiscoverySchema + marketResearchSchema + researchAnalysisSchema).split(';').map(s => s.trim()).filter(Boolean).map(s => binding.prepare(s)));
    const columns = await binding.prepare('PRAGMA table_info(research_requests)').all<{ name: string }>();
    if (!columns.results.some(c => c.name === 'chosen_business_id')) await binding.prepare("ALTER TABLE research_requests ADD COLUMN chosen_business_id text NOT NULL DEFAULT ''").run();
  })().catch(error => { schemaSetup.delete(binding); throw error; });
  schemaSetup.set(binding, setup); return setup;
}

async function workspace(owner: string) {
  const identity = await ensureWorkspaceIdentity(owner);
  await ensureResearchRequestSchema();
  return identity.id;
}
async function requestFor(workspaceId: string, id: string) {
  const row = await statement('SELECT * FROM research_requests WHERE id=? AND workspace_id=?', id, workspaceId).first<Row>();
  if (!row) throw Error('Research request not found in this workspace.');
  return row;
}
function event(request: Row, key: string, type: string, actor: string, detail: string) {
  return statement('INSERT OR IGNORE INTO research_events(id,request_id,workspace_id,event_type,actor,detail,created_at) VALUES(?,?,?,?,?,?,?)', `${request.id}:${key}`, String(request.id), String(request.workspace_id), type, actor, detail, time());
}
export async function researchSnapshot(owner: string, requestId?: string, businessId?: string) {
  const workspaceId = await workspace(owner);
  const requests = requestId ? [await requestFor(workspaceId, requestId)] : (businessId ? (await statement('SELECT * FROM research_requests WHERE workspace_id=? AND selected_business_id=? ORDER BY updated_at DESC', workspaceId, businessId).all<Row>()).results : (await statement('SELECT * FROM research_requests WHERE workspace_id=? ORDER BY updated_at DESC LIMIT 50', workspaceId).all<Row>()).results);
  return Promise.all(requests.map(async request => {
    const id = String(request.id);
    const candidates = (await statement('SELECT c.*,l.child_request_id,r.identity_state child_identity_state FROM research_candidates c LEFT JOIN research_market_links l ON l.request_id=c.request_id AND l.business_id=c.business_id AND l.revision=? LEFT JOIN research_requests r ON r.id=l.child_request_id WHERE c.request_id=? ORDER BY c.captured_at,c.business_id', Number(request.revision), id).all<Row>()).results.map(c => ({ id: c.business_id, decision: c.child_request_id ? (c.child_identity_state === 'confirmed' ? 'confirmed' : c.decision === 'rejected' ? 'rejected' : 'pending') : c.decision, researchRequestId: c.child_identity_state === 'confirmed' ? String(c.child_request_id) : '', observation: parse(c.observation_json) }));
    const jobs = (await statement('SELECT id,business_id,revision,status,stage,attempts,error,result_json,created_at,updated_at FROM research_jobs WHERE request_id=? ORDER BY revision DESC', id).all<Row>()).results.map(j => ({ ...j, revision: Number(j.revision), status:String(j.status), stage:String(j.stage||''), error:String(j.error||''), result: parse(j.result_json), result_json: undefined }));
    const events = (await statement('SELECT id,event_type,actor,detail,created_at FROM research_events WHERE request_id=? ORDER BY created_at,id', id).all<Row>()).results;
    const parent = await statement('SELECT request_id FROM research_market_links WHERE child_request_id=?', id).first<{ request_id: string }>();
    return { ...request, id, marketParentId: parent?.request_id || '', confirmed_at: String(request.confirmed_at || ''), discovery_state: String(request.discovery_state), identity_state: String(request.identity_state), revision: Number(request.revision), selected_business_id: String(request.selected_business_id), query: parse(request.query_json), query_json: undefined, candidates, jobs, events, correlationId: id };
  }));
}
export async function createResearchRequest(owner: string, actor: string, input: Row) {
  const workspaceId = await workspace(owner);
  const id = clean(input.id, 100);
  if (!/^[a-zA-Z0-9_-]{8,100}$/.test(id)) throw Error('A stable request identifier is required.');
  const query = { business: clean(input.business, 180), city: clean(input.city, 120), country: clean(input.country, 120), website: clean(input.website, 1500), category: clean(input.category, 160), mode: ['business', 'market', 'website'].includes(String(input.mode)) ? input.mode : 'business' };
  if (query.mode === 'market' && !query.category) throw Error('Enter the type of business for this area search.');
  if (query.mode === 'website' && !query.website) throw Error('Enter a public website URL.');
  if (query.website) { const website = new URL(query.website); if (!['http:', 'https:'].includes(website.protocol) || website.username || website.password) throw Error('Use a public website URL without credentials.'); }
  if (!query.business && !query.website && !query.category) throw Error('Enter a business query, market category or website.');
  const at = time();
  await statement('INSERT OR IGNORE INTO research_requests(id,workspace_id,query_json,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?)', id, workspaceId, JSON.stringify(query), actor, at, at).run();
  const request = await requestFor(workspaceId, id);
  if (request.query_json !== JSON.stringify(query)) throw Error('This request identifier belongs to a different query. Start a new request.');
  await event(request, 'created', 'request-created', actor, 'Business query saved; identity remains unconfirmed.').run();
  return (await researchSnapshot(owner, id))[0];
}
export async function setResearchDiscoveryState(owner: string, actor: string, id: string, state: string, detail = '', expectedRevision?: number) {
  const workspaceId = await workspace(owner), request = await requestFor(workspaceId, id);
  if (expectedRevision !== undefined && request.revision !== expectedRevision) throw Error('Discovery was interrupted or changed; resume the saved request.');
  if (!['discovering', 'action-required', 'failed', 'no-matches', 'candidates'].includes(state)) throw Error('Invalid discovery state.');
  if (request.identity_state === 'confirmed') throw Error('Change identity explicitly before rediscovering this request.');
  const count = await statement("SELECT COUNT(*) n FROM research_candidates WHERE request_id=? AND decision='pending'", id).first<{ n: number }>();
  if (state === 'no-matches' && count?.n) throw Error('Captured candidates cannot be reported as no matches.');
  if (state === 'candidates' && !count?.n) throw Error('Persist observed candidates before reporting discovery success.');
  await db().batch([
    statement("UPDATE research_requests SET discovery_state=?,last_error=?,updated_at=? WHERE id=? AND identity_state<>'confirmed' AND revision=? AND (?<>'no-matches' OR NOT EXISTS(SELECT 1 FROM research_candidates WHERE request_id=? AND decision='pending'))", state, clean(detail), time(), id, Number(request.revision), state, id),
    statement("INSERT OR IGNORE INTO research_events(id,request_id,workspace_id,event_type,actor,detail,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM research_requests WHERE id=? AND revision=? AND discovery_state=? AND identity_state<>'confirmed')", `${id}:${crypto.randomUUID()}`, id, workspaceId, `discovery-${state}`, actor, clean(detail) || state, time(), id, Number(request.revision), state),
  ]);
  const snapshot = (await researchSnapshot(owner, id))[0];
  if (snapshot.discovery_state !== state) throw Error('Discovery state changed concurrently. Reload the persisted request.');
  return snapshot;
}
export async function cancelResearchDiscovery(owner: string, actor: string, id: string) {
  const workspaceId = await workspace(owner), request = await requestFor(workspaceId, id);
  if (request.identity_state === 'confirmed') throw Error('Use Change confirmed identity to cancel work after confirmation.');
  const run = await statement('SELECT lease_token FROM research_discovery_runs WHERE request_id=? AND revision=?', id, Number(request.revision)).first<{ lease_token: string }>();
  await db().batch([
    statement("UPDATE research_requests SET discovery_state='action-required',chosen_business_id='',revision=revision+1,last_error='Discovery interrupted by operator. Saved observations are retained; resume the original query.',updated_at=? WHERE id=? AND identity_state<>'confirmed'", time(), id),
    event(request, crypto.randomUUID(), 'discovery-interrupted', actor, 'Discovery interrupted. Saved observations retained; explicit resume required.'),
  ]);
  if (run?.lease_token) {
    const acknowledged=await cancelStandaloneDiscovery(run.lease_token,workspaceId);
    const detail=acknowledged?'Discovery cancelled. Saved observations retained; resume the original query.':'Late results are blocked. The collector did not acknowledge cancellation; wait for it to finish before retrying.';
    await statement("UPDATE research_requests SET last_error=? WHERE id=? AND workspace_id=? AND revision=? AND identity_state<>'confirmed'",detail,id,workspaceId,Number(request.revision)+1).run();
  }
  return (await researchSnapshot(owner, id))[0];
}
export async function captureResearchCandidates(owner: string, actor: string, id: string, raw: Row[], expectedRevision?: number) {
  const workspaceId = await workspace(owner), request = await requestFor(workspaceId, id);
  if (expectedRevision !== undefined && request.revision !== expectedRevision) throw Error('Discovery was interrupted or changed; late source results were not accepted.');
  if (request.identity_state === 'confirmed') throw Error('This identity is confirmed. Explicitly change it before capturing another candidate.');
  const query = parse(request.query_json);
  // Query location is a hint, never an observed address/city.
  const observations = raw.slice(0, 100).map(c => ({ ...normalizeDiscoveryObservation(c), category: clean(c.category, 160) }));
  if (!observations.length || observations.some(c => !c.name || (!c.sourceUrl && !c.placeId && !c.website))) throw Error('An explicit observed candidate with a source URL, identifier or website is required.');
  const persisted = await persistDiscoveryCandidates(getDb(), workspaceId, {}, observations);
  for (const [index, ack] of persisted.acknowledgements.entries()) {
    if (!ack.businessId) throw Error(ack.error || 'Candidate persistence failed; retry this capture.');
    // Snapshot remains immutable once a candidate has been offered for confirmation.
    await statement('INSERT OR IGNORE INTO research_candidates(request_id,business_id,observation_json,captured_at) VALUES(?,?,?,?)', id, ack.businessId, JSON.stringify({ ...observations[index], queryHints: { city: query.city, country: query.country }, websiteLinks: classifiedBusinessLinks(raw[index]), websiteVerification: observations[index].website ? 'observed-unverified' : 'unknown', acquisitionProvider: clean(raw[index].acquisitionProvider, 100) }), time()).run();
    await event(request, `capture:${ack.businessId}`, 'candidate-captured', actor, `Observed candidate ${ack.businessId} persisted; identity unconfirmed.`).run();
  }
  return setResearchDiscoveryState(owner, actor, id, 'candidates', '', Number(request.revision));
}
export async function confirmResearchIdentity(owner: string, actor: string, id: string, businessId: string, revision: number, marketSource?: { id: string; revision: number }) {
  const workspaceId = await workspace(owner), request = await requestFor(workspaceId, id);
  if (request.revision !== revision) throw Error('Identity changed. Reload this request before confirming.');
  if (request.chosen_business_id !== businessId && request.identity_state !== 'confirmed') throw Error('Select this captured candidate before explicitly confirming it.');
  if (request.identity_state === 'confirmed' && request.selected_business_id !== businessId) throw Error('Change identity explicitly before selecting another business.');
  const candidate = await statement("SELECT * FROM research_candidates WHERE request_id=? AND business_id=? AND decision<>'rejected'", id, businessId).first<Row>();
  if (!candidate) throw Error('Capture and select a candidate from this request before confirmation.');
  const observation = parse(candidate.observation_json);
  if (!observation.mapsUrl && !observation.placeId && !observation.address && !observation.sourceUrl && !observation.website) throw Error('Identity needs an observed source anchor. An official website is not required.');
  let businessLimit:number|null=null;
  if (request.identity_state !== 'confirmed') {
    const alreadyMetered = await statement("SELECT id FROM usage_events WHERE workspace_id=? AND business_id=? AND meter='business' LIMIT 1", workspaceId, businessId).first();
    if (!alreadyMetered){const {entitlement}=await assertWorkspaceEntitlement(owner,'business');businessLimit=entitlement.limits.businesses;}
    await assertWorkspaceEntitlement(owner, 'scan');
  }
  const jobId = `research_${id}_${revision}`, at = time();
  // Atomic confirmation + business binding + durable queue + events. There is
  // no response-acknowledgement gap or client-owned job creation step.
  await db().batch([
    ...(businessLimit===null?[]:[statement("INSERT INTO research_commit_checks(id,allowed) VALUES(?,CASE WHEN (SELECT COUNT(*) FROM businesses WHERE workspace_id=? AND status<>'pending-approval')<? OR EXISTS(SELECT 1 FROM businesses WHERE id=? AND workspace_id=? AND status<>'pending-approval') THEN 1 ELSE NULL END)",'business-quota:'+crypto.randomUUID(),workspaceId,businessLimit,businessId,workspaceId)]),
    ...(marketSource ? [statement("INSERT INTO research_commit_checks(id,allowed) VALUES(?,CASE WHEN EXISTS(SELECT 1 FROM research_requests r JOIN research_candidates c ON c.request_id=r.id WHERE r.id=? AND r.workspace_id=? AND r.revision=? AND r.identity_state<>'confirmed' AND c.business_id=? AND c.decision<>'rejected') THEN 1 ELSE NULL END)", 'market-confirm_' + crypto.randomUUID(), marketSource.id, workspaceId, marketSource.revision, businessId)] : []),
    statement("UPDATE research_requests SET identity_state='confirmed',selected_business_id=?,confirmed_by=?,confirmed_at=?,updated_at=? WHERE id=? AND workspace_id=? AND revision=? AND chosen_business_id=? AND identity_state<>'confirmed'", businessId, actor, at, at, id, workspaceId, revision, businessId),
    statement("UPDATE businesses SET status=CASE WHEN status='pending-approval' THEN 'ready' ELSE status END,updated_at=? WHERE id=? AND workspace_id=? AND EXISTS(SELECT 1 FROM research_requests WHERE id=? AND revision=? AND selected_business_id=? AND identity_state='confirmed')", at, businessId, workspaceId, id, revision, businessId),
    statement("UPDATE research_candidates SET decision='confirmed' WHERE request_id=? AND business_id=? AND EXISTS(SELECT 1 FROM research_requests WHERE id=? AND revision=? AND selected_business_id=?)", id, businessId, id, revision, businessId),
    statement("INSERT OR IGNORE INTO research_jobs(id,request_id,workspace_id,business_id,revision,created_at,updated_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM research_requests WHERE id=? AND revision=? AND identity_state='confirmed' AND selected_business_id=?)", jobId, id, workspaceId, businessId, revision, at, at, id, revision, businessId),
    statement("INSERT OR IGNORE INTO usage_events(id,workspace_id,business_id,meter,quantity,unit_cost,total_cost,source,reference_id,metadata_json,created_at) SELECT ?,?,?,'business',1,0,0,'identity-confirmation',?,'{}',? WHERE EXISTS(SELECT 1 FROM research_jobs WHERE id=? AND business_id=?)", `confirmed_usage_${businessId}`, workspaceId, businessId, businessId, at, jobId, businessId),
    statement("INSERT OR IGNORE INTO research_events(id,request_id,workspace_id,event_type,actor,detail,created_at) SELECT ?,?,?,'identity-confirmed',?,?,? WHERE EXISTS(SELECT 1 FROM research_jobs WHERE id=? AND business_id=?)", `${jobId}:confirmed`, id, workspaceId, actor, `Candidate ${businessId}; identity revision ${revision}. Website verification is separate.`, at, jobId, businessId),
    statement("INSERT OR IGNORE INTO research_events(id,request_id,workspace_id,event_type,actor,detail,created_at) SELECT ?,?,?,'research-queued',?,?,? WHERE EXISTS(SELECT 1 FROM research_jobs WHERE id=? AND business_id=?)", `${jobId}:queued`, id, workspaceId, actor, jobId, at, jobId, businessId),
    ...(marketSource ? [
      statement("UPDATE research_candidates SET decision='confirmed' WHERE request_id=? AND business_id=?", marketSource.id, businessId),
      statement("UPDATE research_requests SET updated_at=? WHERE id=?", at, marketSource.id),
      statement("INSERT OR IGNORE INTO research_events(id,request_id,workspace_id,event_type,actor,detail,created_at) VALUES(?,?,?,'market-business-confirmed',?,?,?)", `market:${jobId}`, marketSource.id, workspaceId, actor, `Business confirmed; research saved in ${id}. Other results remain available.`, at),
    ] : []),
  ]);
  const accepted = (await researchSnapshot(owner, id))[0];
  if (accepted.selected_business_id !== businessId) throw Error('Another identity was confirmed concurrently. Reload the accepted request.');
  return accepted;
}

// A single explicit UI action. Market results keep their shared observed list;
// each accepted business receives its own identity revision and durable job.
export async function confirmResearchCandidate(owner: string, actor: string, id: string, businessId: string, revision: number) {
  const workspaceId = await workspace(owner), request = await requestFor(workspaceId, id);
  if (Number(request.revision) !== revision) throw Error('Identity changed. Reload before confirming.');
  if (parse(request.query_json).mode !== 'market') {
    if (request.identity_state !== 'confirmed') await selectResearchCandidate(owner, actor, id, businessId);
    return confirmResearchIdentity(owner, actor, id, businessId, revision);
  }
  const candidate = await statement("SELECT observation_json FROM research_candidates WHERE request_id=? AND business_id=? AND decision<>'rejected'", id, businessId).first<Row>();
  if (!candidate) throw Error('Choose an available observed result.');
  const bytes = new TextEncoder().encode(`${id}:${revision}:${businessId}`);
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('');
  const childId = 'market_' + hash, observation = parse(candidate.observation_json);
  let child = await createResearchRequest(owner, actor, { id: childId, mode: 'business', business: observation.name, city: observation.city, country: observation.country });
  await statement('INSERT OR IGNORE INTO research_market_links(request_id,business_id,revision,child_request_id,created_at) VALUES(?,?,?,?,?)', id, businessId, revision, childId, time()).run();
  if (child.identity_state !== 'confirmed') {
    if (!child.candidates.length) child = await captureResearchCandidates(owner, actor, childId, [observation], child.revision);
    if (!child.candidates.some(c => c.id === businessId)) throw Error('The observed identity changed. Reload the market results.');
    await selectResearchCandidate(owner, actor, childId, businessId);
  }
  await confirmResearchIdentity(owner, actor, childId, businessId, child.revision, { id, revision });
  return (await researchSnapshot(owner, id))[0];
}
export async function rejectResearchIdentity(owner: string, actor: string, id: string, businessId?: string) {
  const workspaceId = await workspace(owner), request = await requestFor(workspaceId, id);
  if (parse(request.query_json).mode === 'market' && request.identity_state !== 'confirmed' && businessId) {
    const candidate = await statement("SELECT c.decision,r.identity_state child_state FROM research_candidates c LEFT JOIN research_market_links l ON l.request_id=c.request_id AND l.business_id=c.business_id AND l.revision=? LEFT JOIN research_requests r ON r.id=l.child_request_id WHERE c.request_id=? AND c.business_id=?", Number(request.revision), id, businessId).first<{ decision: string; child_state?: string }>();
    if (!candidate || candidate.child_state === 'confirmed') throw Error('Open the confirmed business research to change its identity.');
    await db().batch([
      statement("INSERT INTO research_commit_checks(id,allowed) VALUES(?,CASE WHEN NOT EXISTS(SELECT 1 FROM research_market_links l JOIN research_requests r ON r.id=l.child_request_id WHERE l.request_id=? AND l.business_id=? AND l.revision=? AND r.identity_state='confirmed') THEN 1 ELSE NULL END)", 'market-reject_' + crypto.randomUUID(), id, businessId, Number(request.revision)),
      statement("UPDATE research_candidates SET decision='rejected' WHERE request_id=? AND business_id=? AND decision<>'rejected'", id, businessId),
      statement("UPDATE research_requests SET chosen_business_id=CASE WHEN chosen_business_id=? THEN '' ELSE chosen_business_id END,updated_at=? WHERE id=?", businessId, time(), id),
      event(request, `rejected:${businessId}`, 'candidate-rejected', actor, 'Market result rejected. Other results and confirmed research are preserved.'),
    ]);
    return (await researchSnapshot(owner, id))[0];
  }
  if (request.identity_state === 'confirmed' && businessId && businessId !== request.selected_business_id) throw Error('The selected identity changed; reload before rejecting.');
  const at = time();
  await db().batch([
    statement("UPDATE research_jobs SET status=CASE WHEN status IN ('queued','running') THEN 'cancelled' ELSE 'superseded' END,stage='identity-invalidated',lease_token='',updated_at=? WHERE request_id=?", at, id),
    statement("UPDATE research_requests SET identity_state='unconfirmed',selected_business_id='',chosen_business_id='',confirmed_at=NULL,confirmed_by='',revision=revision+1,updated_at=? WHERE id=? AND revision=?", at, id, Number(request.revision)),
    statement("UPDATE businesses SET status='pending-approval',updated_at=? WHERE id=? AND workspace_id=? AND NOT EXISTS(SELECT 1 FROM research_requests r WHERE r.workspace_id=? AND r.selected_business_id=businesses.id AND r.identity_state='confirmed')", at, String(request.selected_business_id || ''), workspaceId, workspaceId),
    statement("UPDATE research_candidates SET decision='pending' WHERE request_id=? AND decision='confirmed'", id),
    ...(businessId ? [statement("UPDATE research_candidates SET decision='rejected' WHERE request_id=? AND business_id=?", id, businessId)] : []),
    event(request, crypto.randomUUID(), 'identity-rejected-or-changed', actor, 'Previous work cancelled; another explicit confirmation is required.'),
  ]);
  return (await researchSnapshot(owner, id))[0];
}
export async function processResearchJob(owner: string, requestId: string) {
  const workspaceId = await workspace(owner), request = await requestFor(workspaceId, requestId);
  const job = await statement('SELECT * FROM research_jobs WHERE request_id=? AND revision=?', requestId, Number(request.revision)).first<Row>();
  if (!job || request.identity_state !== 'confirmed') throw Error('Explicit identity confirmation and a queued job are required.');
  if (!['queued', 'running'].includes(String(job.status))) return (await researchSnapshot(owner, requestId))[0];
  if(Number(job.attempts)>=5){await statement("UPDATE research_jobs SET status='failed',stage='operator-attention',error='Five recovery attempts exhausted. Review the source and explicitly retry.',updated_at=? WHERE id=? AND (status='queued' OR lease_until<?)",time(),String(job.id),time()).run();return (await researchSnapshot(owner,requestId))[0];}
  const token = crypto.randomUUID(), at = time();
  await statement("UPDATE research_jobs SET status='running',stage='evidence-collection',lease_token=?,lease_until=?,attempts=attempts+1,updated_at=? WHERE id=? AND (status='queued' OR (status='running' AND lease_until<?))", token, new Date(Date.now() + 300000).toISOString(), at, String(job.id), at).run();
  const claimed = await statement('SELECT * FROM research_jobs WHERE id=? AND lease_token=?', String(job.id), token).first<Row>();
  if (!claimed) return (await researchSnapshot(owner, requestId))[0];
  await event(request, `running:${token}`, 'research-running', 'system', `Job ${job.id}; public collection only; paid providers disabled.`).run();
  let status = 'partial', error = '', result: Row = {};
  try {
    const captured = await statement('SELECT observation_json FROM research_candidates WHERE request_id=? AND business_id=?', requestId, String(job.business_id)).first<Row>();
    const observation = captured ? normalizeDiscoveryObservation(parse(captured.observation_json)) : null;
    const mapsProfile = observation?.mapsUrl ? { source: 'google-maps' as const, sourceUrl: observation.mapsUrl, name: observation.name, category: observation.category, address: observation.address, phone: observation.phone, hours: '', mapsWebsite: observation.website, suggestedWebsite: '', rating: observation.rating, reviewCount: observation.reviewCount, evidenceState: 'observed' as const, observedAt: observation.observedAt } : undefined;
    await runScan(owner, 'research-worker', String(job.business_id), { scanId: `research_scan:${job.id}`, publicOnly: true, mapsProfile, jobGuard: { jobId: String(job.id), leaseToken: token } });
    const scan = await statement('SELECT id,coverage_percent FROM canonical_scan_snapshots WHERE id=?', `research_scan:${job.id}`).first<Row>();
    status = Number(scan?.coverage_percent) === 100 ? 'completed' : 'partial';
    result = { scanId: scan?.id, coveragePercent: scan?.coverage_percent, missingEvidence: (mapsProfile && !researchWebsite(observation?.website) ? 'Official website unknown. Maps observations are retained. ' : '') + 'Public-evidence plans do not require Places or SEO subscriptions. Keyword measurements and backlink-index data remain unmeasured; AI interpretation is optional.' };
    const currentJob = await statement("SELECT j.id FROM research_jobs j JOIN research_requests r ON r.id=j.request_id WHERE j.id=? AND j.lease_token=? AND j.status='running' AND r.identity_state='confirmed' AND r.revision=j.revision", String(job.id), token).first();
    if (currentJob && observation) {
      try { result.areaResearch = await collectResearchPeers(owner, request, String(job.business_id), observation); }
      catch (failure) { result.areaResearch = { status: 'needs-attention', detail: clean(failure instanceof Error ? failure.message : 'Area source unavailable.') }; }
    }
    await db().batch([
      event(request, `evidence:${job.id}`, 'evidence-collected', 'system', `Persisted scan ${scan?.id}; unavailable evidence remains unmeasured.`),
      event(request, `analysis:${job.id}`, 'analysis-completed', 'system', 'Deterministic findings and action-plan tasks derived from the collected evidence. No paid model was invoked.'),
    ]);
  } catch (failure) {
    const observation = await statement('SELECT website FROM businesses WHERE id=?', String(job.business_id)).first<{ website: string }>();
    const website = researchWebsite(observation?.website);
    status = website ? 'failed' : 'partial';
    error = clean(failure instanceof Error ? failure.message : 'Collection failed.', 800);
    result = { missingEvidence: website ? 'Website/provider collection did not complete.' : 'Official website unknown. Identity confirmation is preserved; website and provider evidence remain unmeasured.' };
  }
  if (status === 'partial' || status === 'completed') {
    const active = await statement("SELECT j.id FROM research_jobs j JOIN research_requests r ON r.id=j.request_id WHERE j.id=? AND j.lease_token=? AND j.status='running' AND r.identity_state='confirmed' AND r.revision=j.revision", String(job.id), token).first();
    if (active) {
      try {
        const compiled = await compileNextBestAction(owner, 'research-worker', String(job.business_id)); result.compilerRunId = compiled.bundle.runId;
        const { persistResearchPlanning } = await import('./research-planning');
        result.planning = await persistResearchPlanning(owner, String(job.business_id));
        result.planStatus = 'public-research-plans-compiled';
        if(result.scanId && !error) {status='completed';result.completionProfile='public-research-v1';result.completionBoundary='Requested public collection and planning completed. Optional provider enrichment and launch verification remain separate.';}
      }
      catch (failure) { status = 'partial'; result.planStatus = 'action-required'; result.planError = clean(failure instanceof Error ? failure.message : 'Strategy compilation unavailable.', 500); }
    }
  }
  await db().batch([
    statement('UPDATE research_jobs SET status=?,stage=?,error=?,result_json=?,lease_token=\'\',lease_until=NULL,updated_at=? WHERE id=? AND lease_token=? AND status=\'running\'', status, 'analysis-and-dossier', error, JSON.stringify(result), time(), String(job.id), token),
    statement('INSERT OR IGNORE INTO research_events(id,request_id,workspace_id,event_type,actor,detail,created_at) SELECT ?,?,?,?,\'system\',?,? WHERE EXISTS(SELECT 1 FROM research_jobs WHERE id=? AND status=?)', `${job.id}:terminal:${token}`, requestId, workspaceId, `research-${status}`, error || String(result.missingEvidence), time(), String(job.id), status),
  ]);
  if (['partial', 'completed'].includes(status)) {
    await statement("INSERT OR IGNORE INTO research_events(id,request_id,workspace_id,event_type,actor,detail,created_at) SELECT ?,?,?,'dossier-available','system',?,? WHERE EXISTS(SELECT 1 FROM research_jobs WHERE id=? AND status=?)", `dossier:${job.id}`, requestId, workspaceId, `Business ${job.business_id}; dossier is provisional where evidence is missing.`, time(), String(job.id), status).run();
  }
  return (await researchSnapshot(owner, requestId))[0];
}

async function collectResearchPeers(owner: string, request: Row, businessId: string, observation: ReturnType<typeof normalizeDiscoveryObservation>) {
  // Optional browser-only public comparison: never fall back to a paid API.
  if (standaloneDiscoveryReadiness().provider !== 'growth-os-browser') return { status: 'source-not-connected', detail: 'Standalone browser comparison is optional. No Places or SEO API call was made.' };
  const query = parse(request.query_json), category = clean(observation.category, 160), locality = observation.city || clean(query.city,120) || observation.address;
  if (!category || /^(?:business|local business|unknown|not set)$/i.test(category) || !locality) return { status: 'needs-location-or-category', detail: 'An observed category and a location query are needed for a bounded area comparison.' };
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`${request.id}:${request.revision}:area`));
  const id = 'peers_' + Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  const existing=await statement('SELECT request_id FROM research_market_links WHERE child_request_id=? AND request_id=?',String(request.id),id).first<{request_id:string}>();
  if(existing)return {status:'existing-area',requestId:existing.request_id};
  const parent = await createResearchRequest(owner, 'research-worker', { id, mode: 'market', category, city: locality, country: observation.country || query.country });
  await statement('INSERT OR IGNORE INTO research_market_links(request_id,business_id,revision,child_request_id,created_at) VALUES(?,?,?,?,?)', id, businessId, parent.revision, String(request.id), time()).run();
  const result = await discoverResearchRequest(owner, 'research-worker', id, parent.revision);
  await event(request, `area:${request.revision}`, 'area-comparison-collected', 'research-worker', `Bounded area search ${id}: ${result.discovery_state}. Other identities remain unconfirmed; distances and competitor relevance are not asserted.`).run();
  return { status: result.discovery_state, requestId: id, observedListings: result.candidates.filter(candidate=>candidate.id!==businessId).length };
}

export async function processDueResearchJobs(limit = 5) {
  await ensureResearchRequestSchema();
  const due = (await db().prepare(`WITH ranked AS (
    SELECT j.request_id,w.owner_email,ROW_NUMBER() OVER (PARTITION BY j.workspace_id ORDER BY j.updated_at,j.id) AS position,j.updated_at
    FROM research_jobs j JOIN workspaces w ON w.id=j.workspace_id
    WHERE j.status='queued' OR (j.status='running' AND j.lease_until<?))
    SELECT request_id,owner_email FROM ranked WHERE position=1 ORDER BY updated_at LIMIT ?`).bind(time(),Math.min(20,Math.max(1,limit))).all<{ request_id: string; owner_email: string }>()).results;
  return Promise.allSettled(due.map(row => processResearchJob(row.owner_email, row.request_id)));
}

export async function retryResearchJob(owner: string, actor: string, id: string) {
  const workspaceId = await workspace(owner), request = await requestFor(workspaceId, id);
  if (request.identity_state !== 'confirmed') throw Error('Confirm the current identity before retrying research.');
  await db().batch([
    statement("UPDATE research_jobs SET status='queued',stage='queued',error='',attempts=0,lease_token='',lease_until=NULL,updated_at=? WHERE request_id=? AND revision=? AND (status='failed' OR (status IN ('partial','completed') AND json_extract(result_json,'$.planStatus')='action-required'))", time(), id, Number(request.revision)),
    event(request, crypto.randomUUID(), 'research-retry-requested', actor, 'Retry requested for the same persisted job; no new business or job created.'),
  ]);
  return (await researchSnapshot(owner, id))[0];
}

export async function refreshPublicResearch(owner: string, actor: string, id: string, revision: number) {
  const workspaceId = await workspace(owner), request = await requestFor(workspaceId, id);
  if (request.identity_state !== 'confirmed') throw Error('Confirm the business identity before re-scanning.');
  const active = await statement('SELECT status FROM research_jobs WHERE request_id=? AND revision=?', id, Number(request.revision)).first<{ status: string }>();
  if (Number(request.revision) === revision + 1 && await statement('SELECT id FROM research_events WHERE id=?', `${id}:refresh:${revision}`).first()) return (await researchSnapshot(owner,id))[0];
  if (Number(request.revision) !== revision) throw Error('Research changed. Refresh the dossier before requesting another scan.');
  if (active && ['queued','running'].includes(active.status)) return (await researchSnapshot(owner,id))[0];
  await assertWorkspaceEntitlement(owner,'scan');
  const next = revision + 1, at = time(), jobId = `research_${id}_${next}`;
  await db().batch([
    statement("UPDATE research_requests SET revision=?,updated_at=? WHERE id=? AND workspace_id=? AND revision=? AND identity_state='confirmed'", next, at, id, workspaceId, revision),
    statement("INSERT OR IGNORE INTO research_jobs(id,request_id,workspace_id,business_id,revision,created_at,updated_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM research_requests WHERE id=? AND revision=? AND identity_state='confirmed' AND selected_business_id=?)", jobId, id, workspaceId, String(request.selected_business_id), next, at, at, id, next, String(request.selected_business_id)),
    statement("INSERT OR IGNORE INTO research_events(id,request_id,workspace_id,event_type,actor,detail,created_at) SELECT ?,?,?,'public-rescan-requested',?,?,? WHERE EXISTS(SELECT 1 FROM research_jobs WHERE id=?)", `${id}:refresh:${revision}`, id, workspaceId, actor, 'Fresh public research queued for the unchanged confirmed business. Existing Maps observations keep their original timestamps.', at, jobId),
  ]);
  return (await researchSnapshot(owner,id))[0];
}

/** Recollect the already-confirmed listing. Identity changes never auto-approve. */
export async function refreshMapsResearch(owner:string,actor:string,id:string,revision:number) {
 const workspaceId=await workspace(owner),request=await requestFor(workspaceId,id);
 if(request.identity_state!=='confirmed'||request.revision!==revision)throw Error('Refresh the confirmed dossier before recollecting Maps.');
 const captured=await statement('SELECT observation_json FROM research_candidates WHERE request_id=? AND business_id=?',id,String(request.selected_business_id)).first<Row>();
 const previous=normalizeDiscoveryObservation(parse(captured?.observation_json));
 const result=await discoverStandalone(parse(request.query_json),crypto.randomUUID(),'search',await resolveWorkspaceIntegrationValues(workspaceId),workspaceId,d1ObservationArchive({workspaceId,businessId:null,runId:`discovery:${crypto.randomUUID()}`}));
 if(result.status!=='candidates')throw Error(result.detail||'Maps source is unavailable.');
 const matches=result.candidates.filter(row=>sameBusinessLocation(previous,row));
 if(matches.length!==1)throw Error('The exact listing could not be matched once. Open Research and confirm the identity again.');
 const next=matches[0],normalize=(value:unknown)=>String(value||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
 if(['name','address','phone','website'].some(key=>previous[key as keyof typeof previous]&&normalize(previous[key as keyof typeof previous])!==normalize(next[key as keyof typeof next])))throw Error('Business identity or website changed at the source. Open Research and explicitly confirm the new identity.');
 await db().batch([
  statement("INSERT INTO research_commit_checks(id,allowed) VALUES(?,CASE WHEN EXISTS(SELECT 1 FROM research_requests WHERE id=? AND revision=? AND identity_state='confirmed') THEN 1 ELSE NULL END)",'maps-refresh:'+crypto.randomUUID(),id,revision),
  statement('UPDATE research_candidates SET observation_json=?,captured_at=? WHERE request_id=? AND business_id=?',JSON.stringify(next),time(),id,String(request.selected_business_id)),
  event(request,crypto.randomUUID(),'maps-recollected',actor,'Matched the same accepted identity. Rating/review evidence has a fresh source timestamp; area evidence will be recollected for the new research revision.'),
 ]);
 return refreshPublicResearch(owner,actor,id,revision);
}

export async function selectResearchCandidate(owner: string, actor: string, id: string, businessId: string) {
  const workspaceId = await workspace(owner), request = await requestFor(workspaceId, id);
  if (request.identity_state === 'confirmed') throw Error('Change identity explicitly before selecting another business.');
  const candidate = await statement("SELECT 1 n FROM research_candidates WHERE request_id=? AND business_id=? AND decision<>'rejected'", id, businessId).first();
  if (!candidate) throw Error('Capture and select an available observation.');
  await db().batch([
    statement("UPDATE research_requests SET chosen_business_id=?,updated_at=? WHERE id=? AND identity_state<>'confirmed'", businessId, time(), id),
    event(request, crypto.randomUUID(), 'candidate-selected', actor, `Candidate ${businessId} selected. Identity remains unconfirmed.`),
  ]);
  return (await researchSnapshot(owner, id))[0];
}

export async function invalidateBusinessResearch(workspaceId: string, businessId: string, actor: string) {
  await ensureResearchRequestSchema();
  const rows = (await statement("SELECT DISTINCT r.* FROM research_requests r JOIN research_candidates c ON c.request_id=r.id WHERE r.workspace_id=? AND c.business_id=?", workspaceId, businessId).all<Row>()).results;
  for (const request of rows) {
    await db().batch([
      statement("UPDATE research_jobs SET status=CASE WHEN status IN ('queued','running') THEN 'cancelled' ELSE 'superseded' END,lease_token='',stage='identity-invalidated',updated_at=? WHERE request_id=?", time(), String(request.id)),
      statement("UPDATE research_requests SET identity_state='unconfirmed',selected_business_id='',chosen_business_id='',revision=revision+1,updated_at=? WHERE id=?", time(), String(request.id)),
      statement("UPDATE research_candidates SET decision='rejected' WHERE request_id=? AND business_id=?", String(request.id), businessId),
      event(request, crypto.randomUUID(), 'identity-edited', actor, 'Identity fields changed. Prior work invalidated; capture and explicitly confirm the corrected source.'),
    ]);
  }
}

export async function editResearchObservation(owner: string, actor: string, id: string, businessId: string, revision: number, patch: Row) {
  const workspaceId = await workspace(owner), request = await requestFor(workspaceId, id);
  if (request.identity_state === 'confirmed' || request.revision !== revision) throw Error('Change the confirmed identity first, or reload the current observation.');
  if (parse(request.query_json).mode === 'market' && await statement('SELECT child_request_id FROM research_market_links WHERE request_id=? LIMIT 1', id).first()) throw Error('This area already has linked research. Start a new search to correct its observations.');
  const candidate = await statement("SELECT * FROM research_candidates WHERE request_id=? AND business_id=? AND decision='pending'", id, businessId).first<Row>();
  if (!candidate) throw Error('Select an unconfirmed candidate before editing.');
  const old = parse(candidate.observation_json);
  const fields = Object.fromEntries(['name', 'address', 'city', 'country', 'category', 'phone', 'website'].map(field => [field, clean(patch[field], field === 'website' ? 1500 : 300)]));
  const observation = { ...old, ...normalizeDiscoveryObservation({ ...old, ...fields }), category: fields.category, editedAt: time(), websiteState: fields.website ? 'observed-url' : 'unknown', websiteVerification: fields.website ? 'observed-unverified' : 'unknown', websiteLinks: classifiedBusinessLinks(fields) };
  if (!observation.name) throw Error('An observed business name is required.');
  await db().batch([
    statement("INSERT INTO research_commit_checks(id,allowed) VALUES(?,CASE WHEN EXISTS(SELECT 1 FROM businesses b JOIN research_requests r ON r.workspace_id=b.workspace_id WHERE b.id=? AND b.status='pending-approval' AND r.id=? AND r.revision=? AND r.identity_state<>'confirmed') THEN 1 ELSE NULL END)", `edit_${crypto.randomUUID()}`, businessId, id, revision),
    statement("UPDATE research_requests SET chosen_business_id='',revision=revision+1,updated_at=? WHERE id=?", time(), id),
    statement('UPDATE research_candidates SET observation_json=? WHERE request_id=? AND business_id=?', JSON.stringify(observation), id, businessId),
    statement('UPDATE businesses SET name=?,address=?,city=?,country=?,category=?,phone=?,website=?,discovery_json=?,updated_at=? WHERE id=? AND workspace_id=?', observation.name, observation.address, observation.city, observation.country, observation.category, observation.phone, researchWebsite(observation.website), JSON.stringify(observation), time(), businessId, workspaceId),
    event(request, crypto.randomUUID(), 'observation-edited', actor, 'Observation edited. Selection reset; identity remains unconfirmed and no research job was created.'),
  ]).catch(() => { throw Error('The observation changed or is already confirmed elsewhere. Reload and choose another source; no edit was applied.'); });
  return (await researchSnapshot(owner, id))[0];
}

// Lease and revision are persisted server-side. Repeated requests reuse completed
// discovery; cancellation invalidates late results before candidate persistence.
export async function discoverResearchRequest(owner: string, actor: string, id: string, revision: number, retry = false, sourceMode: 'search' | 'current-view' = 'search') {
  const workspaceId = await workspace(owner), request = await requestFor(workspaceId, id);
  if (Number(request.revision) !== revision) throw Error('Discovery revision changed. Reload before retrying.');
  if (request.identity_state === 'confirmed') return (await researchSnapshot(owner, id))[0];
  const token = crypto.randomUUID(), at = time();
  await statement("INSERT OR IGNORE INTO research_discovery_runs(request_id,revision,status,lease_token,lease_until,attempts,updated_at) VALUES(?,?,'ready','','',0,?)", id, revision, at).run();
  await statement("UPDATE research_discovery_runs SET status='running',lease_token=?,lease_until=?,attempts=attempts+1,updated_at=? WHERE request_id=? AND revision=? AND (status='ready' OR (status='running' AND lease_until<?) OR (?=1 AND status IN ('failed','action-required','no-matches'))) AND EXISTS(SELECT 1 FROM research_requests WHERE id=? AND revision=? AND identity_state<>'confirmed')", token, new Date(Date.now()+120000).toISOString(), at, id, revision, at, retry ? 1 : 0, id, revision).run();
  if (!await statement('SELECT request_id FROM research_discovery_runs WHERE request_id=? AND revision=? AND lease_token=?', id, revision, token).first()) return (await researchSnapshot(owner, id))[0];
  await setResearchDiscoveryState(owner, actor, id, 'discovering', '', revision);
  let result = await discoverStandalone(parse(request.query_json), token, sourceMode, await resolveWorkspaceIntegrationValues(workspaceId),workspaceId,d1ObservationArchive({workspaceId,businessId:null,runId:`discovery:${token}`})).catch(error => ({ status: 'failed' as const, provider: 'discovery', detail: clean(error instanceof Error ? error.message : 'Discovery failed.'), candidates: [] }));
  const latest = await requestFor(workspaceId, id);
  const lease = await statement('SELECT lease_token FROM research_discovery_runs WHERE request_id=? AND revision=?', id, revision).first<{ lease_token: string }>();
  if (Number(latest.revision) !== revision || lease?.lease_token !== token || latest.identity_state === 'confirmed') return (await researchSnapshot(owner, id))[0];
  if (result.status === 'candidates') {
    try { await captureResearchCandidates(owner, actor, id, result.candidates, revision); }
    catch (error) {
      const latest = await requestFor(workspaceId, id);
      if (Number(latest.revision) !== revision || latest.identity_state === 'confirmed') return (await researchSnapshot(owner, id))[0];
      result = { ...result, status: 'failed', detail: clean(error instanceof Error ? error.message : 'Results could not be saved. Retry this search.') };
      await setResearchDiscoveryState(owner, actor, id, 'failed', result.detail, revision);
    }
  }
  else await setResearchDiscoveryState(owner, actor, id, result.status, result.detail, revision);
  await db().batch([
    statement("UPDATE research_discovery_runs SET status=?,provider=?,detail=?,lease_token='',lease_until='',updated_at=? WHERE request_id=? AND revision=? AND lease_token=?", result.status, result.provider, result.detail, time(), id, revision, token),
    event(request, `standalone:${token}`, 'standalone-discovery-'+result.status, actor, `${result.provider}: ${result.detail}`),
  ]);
  return (await researchSnapshot(owner, id))[0];
}

export async function researchAreaObservations(owner: string, businessId: string) {
  const workspaceId = await workspace(owner);
  const parents = (await statement("SELECT DISTINCT p.id,p.query_json FROM research_market_links l JOIN research_requests p ON p.id=l.request_id JOIN research_requests c ON c.id=l.child_request_id WHERE p.workspace_id=? AND c.workspace_id=? AND c.selected_business_id=? AND c.identity_state='confirmed' ORDER BY p.updated_at DESC LIMIT 5", workspaceId, workspaceId, businessId).all<Row>()).results;
  return Promise.all(parents.map(async parent => ({
    requestId: String(parent.id), query: parse(parent.query_json),
    scope:{sampleLimit:10,radiusKm:null,distanceVerified:false,requested:parse(parent.query_json),ratingFilter:'none',exclusions:'subject and rejected identity matches'},
    boundary: 'Observed area-search listings, without a rating filter. Radius, competitor relevance and website ownership are unverified; rejected identity matches remain excluded.',
    listings: (await statement("SELECT business_id,observation_json,decision FROM research_candidates WHERE request_id=? AND business_id<>? AND decision<>'rejected' ORDER BY captured_at,business_id", String(parent.id), businessId).all<Row>()).results.map(row => ({ businessId: String(row.business_id), identityState: row.decision, observation: parse(row.observation_json) })),
  })));
}
