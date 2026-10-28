import { runtimeValue } from './runtime';
import { normalizeDiscoveryObservation, type DiscoveryObservation } from './discovery-identity';
import { fetchWithoutRedirect } from './fetch-without-redirect';
import { observeWebsiteCandidate } from './providers';
import { archivedRequest, type ObservationArchive } from './market-observations';

export type StandaloneQuery = { mode?: string; business?: string; category?: string; city?: string; country?: string; website?: string };
export type StandaloneResult = { status: 'candidates' | 'no-matches' | 'action-required' | 'failed'; provider: string; detail: string; candidates: Array<DiscoveryObservation & { acquisitionProvider: string }>; truncated?: boolean };
export function standaloneDiscoveryReadiness(overrides:Record<string,string> = {}) {
  const value=(name:string)=>overrides[name] ?? runtimeValue(name);
  const browser = Boolean(value('GROWTH_OS_COLLECTOR_URL') && value('GROWTH_OS_COLLECTOR_TOKEN'));
  const places = value('GROWTH_OS_PLACES_ENABLED') === 'true' && Boolean(value('GOOGLE_PLACES_API_KEY'));
  // G4: Google Places is the default source when it is configured; GROWTH_OS_DISCOVERY_SOURCE=browser keeps the
  // browser collector (search links) first. Archived Places answers for the same search are reused while fresh.
  const preferBrowser = value('GROWTH_OS_DISCOVERY_SOURCE') === 'browser';
  const provider = places && !(preferBrowser && browser) ? 'google-places' : browser ? 'growth-os-browser' : 'unconfigured';
  return { extensionRequired: false, provider, configured: browser || places, workspaceView: browser && value('GROWTH_OS_LOCAL') === 'true',
    detail: provider === 'google-places' ? 'Google Places enabled. One bounded, billable Text Search call per discovery attempt; a fresh archived answer to the same search is reused instead.' : browser ? 'Standalone browser collector configured. Live availability is checked when discovery runs.' : 'Start the local app with node scripts/start-local.mjs, or configure a hosted collector / Google Places in server settings.' };
}
export function collectorUrl() {
  const url = new URL(runtimeValue('GROWTH_OS_COLLECTOR_URL'));
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback && runtimeValue('GROWTH_OS_LOCAL') === 'true'))) throw Error('Collector must use HTTPS; local mode also permits loopback HTTP.');
  return url;
}
function collectorHeaders(workspaceId='') {
  const assigned=workspaceId||runtimeValue('GROWTH_OS_COLLECTOR_WORKSPACE_ID');
  return {'content-type':'application/json',authorization:'Bearer '+runtimeValue('GROWTH_OS_COLLECTOR_TOKEN'),...(assigned?{'x-growth-workspace':assigned}:{})};
}
export async function standaloneDiscoveryStatus(live = false, overrides:Record<string,string> = {}) {
  const readiness = standaloneDiscoveryReadiness(overrides);
  if (!live || readiness.provider !== 'growth-os-browser') return readiness;
  try {
    const response = await fetchWithoutRedirect(new URL('/health', collectorUrl().origin), { headers: collectorHeaders(), signal: AbortSignal.timeout(3000) }, 'Standalone collector');
    if (!response.ok) throw Error(`Collector health check returned HTTP ${response.status}.`);
    const data = await response.json() as { progress?: { stage?: string; detail?: string }; busy?: boolean; workspaceView?: boolean };
    return { ...readiness, reachable: true, busy: data.busy === true, workspaceView: readiness.workspaceView && data.workspaceView === true, progress: data.progress ? { stage: String(data.progress.stage || '').slice(0, 80), detail: String(data.progress.detail || '').slice(0, 500) } : null };
  } catch (error) {
    return { ...readiness, reachable: false, progress: { stage: 'unavailable', detail: error instanceof Error ? error.message.slice(0,500) : 'Collector unavailable. Restart the local launcher.' } };
  }
}
export async function cancelStandaloneDiscovery(runId: string,workspaceId='') {
  if (!runId || standaloneDiscoveryReadiness().provider !== 'growth-os-browser') return false;
  try {
    const response = await fetchWithoutRedirect(new URL('/v1/cancel', collectorUrl().origin), { method: 'POST', headers: collectorHeaders(workspaceId), body: JSON.stringify({ runId }), signal: AbortSignal.timeout(3000) }, 'Standalone collector');
    if(!response.ok)return false;
    return (await response.json() as {cancelled?:boolean}).cancelled===true;
  } catch { return false; }
}
export async function discoverStandalone(query: StandaloneQuery, runId = '', sourceMode: 'search' | 'current-view' = 'search', overrides:Record<string,string> = {}, workspaceId='', archive?: ObservationArchive): Promise<StandaloneResult> {
  // Reading the open Maps view always uses the local browser collector, whatever the default source is.
  const browserReady = Boolean(runtimeValue('GROWTH_OS_COLLECTOR_URL') && runtimeValue('GROWTH_OS_COLLECTOR_TOKEN'));
  if (sourceMode === 'current-view' && (runtimeValue('GROWTH_OS_LOCAL') !== 'true' || !browserReady || query.mode === 'website')) throw Error('Reading the open Maps view requires the local standalone browser.');
  if (query.mode === 'website') {
    try {
      const candidate = await observeWebsiteCandidate(query.website || '');
      return { status: 'candidates', provider: 'public-website', detail: 'Public website observed; confirm the business before research.', candidates: [{ ...normalizeDiscoveryObservation(candidate), acquisitionProvider: 'public-website' }] };
    } catch (error) {
      return { status: 'failed', provider: 'public-website', detail: error instanceof Error ? error.message.slice(0, 500) : 'Website discovery failed.', candidates: [] };
    }
  }
  const ready = standaloneDiscoveryReadiness(overrides);
  const readiness = sourceMode === 'current-view' ? { ...ready, provider: 'growth-os-browser' } : ready;
  if (!readiness.configured) return { status: 'action-required', provider: readiness.provider, detail: readiness.detail, candidates: [] };
  const textQuery = [query.mode === 'market' ? query.category : query.business, query.city, query.country].filter(Boolean).join(', ').slice(0, 500);
  if (!textQuery) throw Error('A business or market query is required.');
  try {
    let raw: Record<string, unknown>[], emptyObserved = false, truncated = false, reusedFrom = '';
    if (readiness.provider === 'growth-os-browser') {
      const assigned=runtimeValue('GROWTH_OS_COLLECTOR_WORKSPACE_ID');
      if(runtimeValue('GROWTH_OS_LOCAL')!=='true'&&(!assigned||assigned!==workspaceId))return {status:'action-required',provider:readiness.provider,detail:'This hosted collector needs an isolated workspace assignment. A shared browser profile cannot collect for multiple workspaces.',candidates:[]};
      const url = collectorUrl();
      const response = await fetchWithoutRedirect(new URL('/v1/discover', url.origin), { method: 'POST', headers: collectorHeaders(workspaceId), body: JSON.stringify({ textQuery, mode: query.mode, limit: query.mode === 'market' ? 10 : 5, runId, sourceMode }), signal: AbortSignal.timeout(100000) }, 'Standalone collector');
      const result = await response.json() as { status?: string; candidates?: Record<string, unknown>[]; emptyObserved?: boolean; truncated?: boolean; detail?: string; error?: string };
      if (response.status === 409) return { status: 'action-required', provider: readiness.provider, detail: 'The collector is finishing another search. Wait for it to become ready, then retry this saved search.', candidates: [] };
      if (!response.ok) throw Error(String(result.detail || result.error || `Standalone collector returned HTTP ${response.status}.`).slice(0,500));
      if (result.status === 'action-required') return { status: 'action-required', provider: readiness.provider, detail: String(result.detail || 'Complete consent or source action in the collector browser.').slice(0, 500), candidates: [] };
      if (result.status !== 'complete' || !Array.isArray(result.candidates)) throw Error(String(result.detail || 'Collector did not return a completed observation batch.').slice(0, 500));
      raw = result.candidates; emptyObserved = result.emptyObserved === true; truncated = result.truncated === true;
    } else {
      const fieldMask = 'places.id,places.displayName,places.formattedAddress,places.addressComponents,places.primaryTypeDisplayName,places.nationalPhoneNumber,places.websiteUri,places.rating,places.userRatingCount,places.googleMapsUri,nextPageToken';
      const request = { textQuery, pageSize: query.mode === 'market' ? 10 : 5, fieldMask };
      const answer = await archivedRequest<{ places?: Array<Record<string, unknown>>; nextPageToken?: string; error?: unknown }>(archive, {
        provider: 'google-places', endpoint: 'places:searchText', capability: 'places-text-search', adapterVersion: 'places-text-1', scope: 'market',
        subjectKind: 'area', subjectKey: textQuery, locationCode: [query.city, query.country].filter(Boolean).join(','), language: '', device: '', request, freshnessDays: 30,
      }, async () => {
        const response = await fetchWithoutRedirect('https://places.googleapis.com/v1/places:searchText', { method: 'POST', headers: { 'content-type': 'application/json', 'X-Goog-Api-Key': overrides.GOOGLE_PLACES_API_KEY ?? runtimeValue('GOOGLE_PLACES_API_KEY'), 'X-Goog-FieldMask': fieldMask }, body: JSON.stringify({ textQuery, pageSize: request.pageSize }), signal: AbortSignal.timeout(20000) }, 'Google Places');
        if (!response.ok) throw Error(`Google Places returned HTTP ${response.status}. Check API enablement, key restrictions and billing.`);
        const body = await response.json() as { places?: Array<Record<string, unknown>>; nextPageToken?: string; error?: unknown };
        if (body.error || (body.places !== undefined && !Array.isArray(body.places))) throw Error('Google Places returned an invalid observation batch.');
        // Places does not report a price per call; the cost of a Text Search (Enterprise fields) is set on the Google account.
        return { raw: body, rows: (body.places || []).map(p => ({ id: p.id, name: (p.displayName as { text?: string })?.text, website: p.websiteUri, rating: p.rating, ratings: p.userRatingCount, category: (p.primaryTypeDisplayName as { text?: string })?.text })), itemCount: (body.places || []).length, costUsd: 0 };
      });
      const payload = answer.raw;
      reusedFrom = answer.observation?.reused ? answer.observation.capturedAt : '';
      raw = (payload.places || []).map(place => {
        const components = Array.isArray(place.addressComponents) ? place.addressComponents as Array<{ longText?: string; types?: string[] }> : [];
        const component = (type: string) => components.find(row => row.types?.includes(type))?.longText || '';
        return { name: (place.displayName as { text?: string })?.text, category: (place.primaryTypeDisplayName as { text?: string })?.text, address: place.formattedAddress, phone: place.nationalPhoneNumber, website: place.websiteUri, placeId: place.id, mapsUrl: place.googleMapsUri || 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(String((place.displayName as { text?: string })?.text || textQuery)) + '&query_place_id=' + encodeURIComponent(String(place.id || '')), city: component('locality') || component('postal_town'), country: component('country'), rating: place.rating, reviewCount: place.userRatingCount, observedAt: new Date().toISOString() };
      });
      emptyObserved = raw.length === 0; truncated = Boolean(payload.nextPageToken);
    }
    const seen = new Set<string>();
    const candidates = raw.slice(0, 10).map(value => ({ ...normalizeDiscoveryObservation(value), acquisitionProvider: readiness.provider })).filter(value => {
      const key = value.placeId || value.mapsUrl || value.sourceUrl;
      if (!value.name || !key || seen.has(key)) return false;
      seen.add(key); return true;
    });
    if (!candidates.length && !emptyObserved) throw Error('No anchored candidates and no observed completed empty search.');
    const detail = (truncated ? 'Bounded batch captured; more source results may exist.' : 'Completed bounded source observation.') + (reusedFrom ? ` Reused from the scan archive (captured ${reusedFrom}); no Places request was made.` : '');
    return { status: candidates.length ? 'candidates' : 'no-matches', provider: readiness.provider, detail, candidates, truncated };
  } catch (error) {
    return { status: 'failed', provider: readiness.provider, detail: error instanceof Error ? error.message.slice(0, 500) : 'Standalone discovery failed.', candidates: [] };
  }
}
