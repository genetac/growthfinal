import {researchJobState} from './research-progress.ts';
export type Observation = { name?: string; category?: string; city?: string; country?: string; address?: string; phone?: string; mapsUrl?: string; sourceUrl?: string; placeId?: string; website?: string; rating?: number | null; reviewCount?: number | null; observedAt?: string; identityUncertainty?: string };
export type ResearchRequest = {
  id: string; revision: number; marketParentId?: string; discovery_state: string; identity_state: string;
  selected_business_id: string; chosen_business_id: string; last_error: string; query: Record<string, string>;
  candidates: Array<{ id: string; decision: string; researchRequestId?: string; observation: Observation }>;
  jobs: Array<{ id: string; revision: number; status: string; stage: string; error: string; result: Record<string, string | number> }>;
  events: Array<{ id: string; event_type: string; detail: string; created_at: string }>;
};
export const researchTitle = (request: ResearchRequest) => (request.query.mode === 'market' ? request.query.category : request.query.mode === 'website' ? request.query.website : request.query.business) || request.query.business || request.query.category || request.query.website || 'Saved search';
export const currentResearchJob = (request: ResearchRequest) => request.jobs.find(job => job.revision === request.revision);
export function researchState(request: ResearchRequest) {
  if (request.identity_state === 'confirmed') return researchJobState(currentResearchJob(request));
  if (request.discovery_state === 'candidates' && request.candidates.length && !request.candidates.some(candidate => candidate.decision === 'pending')) return request.candidates.some(candidate => candidate.decision === 'confirmed') ? 'area-reviewed' : 'rejected';
  return request.discovery_state;
}
export const researchStateLabels: Record<string, string> = {
  'not-started': 'Ready to search', discovering: 'Searching the source', 'action-required': 'Needs your attention',
  failed: 'Search failed', 'no-matches': 'No matches found', candidates: 'Review found businesses',
  queued: 'Research queued', running: 'Collecting evidence', partial: 'Dossier ready · some evidence missing',
  completed: 'Dossier ready', cancelled: 'Research cancelled', superseded: 'Identity changed',
  rejected: 'All found businesses rejected', 'area-reviewed': 'Area results reviewed',
  'planning-blocked': 'Evidence saved · planning needs attention',
};
export function researchInbox(requests: ResearchRequest[]) {
  const visible = requests.filter(request => !request.marketParentId || request.identity_state === 'confirmed');
  const pending = visible.filter(request => request.identity_state !== 'confirmed' && request.candidates.some(candidate => candidate.decision === 'pending'));
  const running = visible.filter(request => ['queued', 'running'].includes(researchState(request)));
  const attention = visible.filter(request => ['failed', 'action-required', 'planning-blocked'].includes(researchState(request)));
  return { visible, pending, running, attention, pendingCount: pending.reduce((sum, request) => sum + request.candidates.filter(candidate => candidate.decision === 'pending').length, 0) };
}
/** A link fills a form only; it does not start collection or confirm identity. */
export function websiteResearchPrefill(search:string){const params=new URLSearchParams(search);if(params.get('requestId'))return '';const value=params.get('website')||'';return value.length<=1500?value:'';}
