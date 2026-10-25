type Input = { confirmed: boolean; evidence: Array<{ field: string; value: string }>; pages: number; areaListings: number; keywordIdeas: number; providerDatasetIds: string[]; compilerReady: boolean; aiDraftReady: boolean; missingCompilerClaims: string[]; jobStatus: string };
export function researchPipelineLayers(input: Input) {
  const has = (pattern: RegExp) => input.evidence.some(row => pattern.test(row.field) && row.value !== '');
  return [
    { id: 'identity', label: 'Business confirmation', status: input.confirmed ? 'confirmed' : 'needs-confirmation', detail: 'The accepted identity gates collection and model analysis.' },
    { id: 'maps', label: 'Public Maps listing', status: has(/^local\.(mapsUrl|rating|reviewCount)$/) ? 'observed' : 'not-observed', detail: 'Read by Growth OS’s standalone browser. Google Places and Scout are optional.' },
    { id: 'website', label: 'Website and public contacts', status: input.pages ? 'observed' : 'not-observed', detail: input.pages ? `${input.pages} inspected pages. Ordering platforms are classified separately.` : 'An unknown official website does not stop Maps evidence or planning.' },
    { id: 'competitors', label: 'Area business comparison', status: input.areaListings ? 'observed' : 'not-observed', detail: input.areaListings ? `${input.areaListings} other observed area listings; relevance and distances require review.` : 'An area search supplies comparison listings. No exact-rating filter is required.' },
    { id: 'keywords', label: 'Keyword and content planning', status: input.keywordIdeas ? 'proposals-ready' : 'needs-evidence', detail: `${input.keywordIdeas} ideas from public evidence and business facts. Ideas are separate from measured demand.` },
    { id: 'keyword-metrics', label: 'Keyword measurements', status: input.providerDatasetIds.includes('keywords') ? 'measured' : 'optional-data-missing', detail: 'Measured volume, difficulty and rankings require a real source; their absence does not block planning.' },
    { id: 'authority', label: 'Authority and backlink planning', status: input.confirmed ? 'research-paths-ready' : 'needs-confirmation', detail: 'Research queries, qualification checks and target assets are proposals. No publisher or backlink is invented.' },
    { id: 'backlink-metrics', label: 'Backlink measurements', status: input.providerDatasetIds.some(id => /backlink|referring-domain/.test(id)) ? 'measured' : 'optional-data-missing', detail: 'A backlink index or directly verified source is needed for link measurements.' },
    { id: 'strategy', label: 'Evidence-based action plan', status: input.compilerReady && !input.missingCompilerClaims.length ? 'compiled' : 'needs-evidence', detail: 'The existing Strategy Compiler remains the action authority. Draft recommendations never authorize implementation.' },
    { id: 'ai', label: 'Optional AI interpretation', status: input.aiDraftReady ? 'draft-ready' : 'optional', detail: 'Use your configured model to expand ideas or review the plan. Public research and deterministic planning run independently.' },
    { id: 'dossier', label: 'Unified dossier', status: input.confirmed ? 'available' : 'needs-confirmation', detail: `Reads the same evidence, compiler run and saved plans. Research job: ${input.jobStatus || 'not-started'}.` },
    { id: 'execution', label: 'Integrations, implementation and outcomes', status: 'approval-required', detail: 'Connections, approvals, execution receipts and later verification remain explicit steps; a scan does not deploy changes.' },
  ];
}
