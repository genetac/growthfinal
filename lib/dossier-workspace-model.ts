import { sitePageBriefs } from './site-delivery-plan.ts';
import type { UnifiedDossier } from './unified-dossier';

export type SectionTone = 'observed' | 'planned' | 'attention' | 'missing' | 'running' | 'optional';
export type DossierSectionId = 'identity' | 'website' | 'competitors' | 'keywords' | 'content' | 'authority' | 'plan' | 'integrations' | 'analysis' | 'evidence' | 'research';
export type DossierSection = { id: DossierSectionId; title: string; summary: string; status: string; tone: SectionTone; count: number; hasData: boolean };
export type ComparisonRow = { id: string; name: string; category: string; address: string; website: string; sourceUrl: string; rating: number | null; reviewCount: number | null; observedAt: string; kind: 'maps' | 'search'; context: string };

export function safeDossierUrl(value: unknown): string {
  try { const url = new URL(typeof value === 'string' ? value : ''); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''; }
  catch { return ''; }
}
export function dossierComparisonRows(data: UnifiedDossier): ComparisonRow[] {
  const rows: ComparisonRow[] = [], seen = new Set<string>();
  for (const area of data.areaObservations) for (const candidate of area.listings) {
    const row = candidate.observation;
    const key = candidate.businessId || row.placeId || row.mapsUrl || [row.name, row.address, row.city].join('|');
    if (candidate.businessId === data.businessId || seen.has(key)) continue;
    seen.add(key);
    rows.push({ id: key, name: String(row.name||''), category: String(row.category||''), address: String(row.address || row.city || ''), website: safeDossierUrl(row.website), sourceUrl: safeDossierUrl(row.mapsUrl || row.sourceUrl), rating: typeof row.rating==='number'&&Number.isFinite(row.rating)?row.rating:null, reviewCount: typeof row.reviewCount==='number'&&Number.isFinite(row.reviewCount)?row.reviewCount:null, observedAt: String(row.observedAt||''), kind: 'maps', context: [area.query.category, area.query.city, area.query.country].filter(Boolean).join(' · ') });
  }
  for (const [index, row] of data.presentation.competitors.entries()) {
    const source = safeDossierUrl(row.sourceUrl || row.url);
    // A search source may cite several businesses. A shared search URL is not
    // enough to merge those identities, nor is a shared business name.
    if (rows.some(existing => existing.sourceUrl === source && existing.name === row.name)) continue;
    const key = 'search:' + row.name + ':' + source;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ id: key || String(index), name: row.name, category: '', address: '', website: '', sourceUrl: source, rating: null, reviewCount: null, observedAt: row.capturedAt, kind: 'search', context: row.query || row.position });
  }
  return rows;
}
export function dossierSections(data: UnifiedDossier): DossierSection[] {
  const p = data.presentation, z = data.zeroBudgetPlan, m = data.masterPlan;
  const comparisons = dossierComparisonRows(data), running = data.progress.active;
  const confirmed = data.pipeline.some(layer => layer.id === 'identity' && layer.status === 'confirmed');
  const measuredKeywords = p.providerEvidence?.measuredDatasetIds.includes('keywords') || false;
  const measuredBacklinks = p.providerEvidence?.measuredDatasetIds.some(id => /backlink|referring-domain/.test(id)) || false;
  return [
    { id:'identity', title:'Business & contacts', summary:[p.identity.category, p.identity.market, p.contacts.length ? `${p.contacts.length} public contacts` : 'Profile and source links'].filter(Boolean).join(' · '), status:confirmed?'Confirmed':'Review identity', tone:confirmed?'observed':'attention', count:p.contacts.length, hasData:confirmed },
    { id:'website', title:'Website & technical audit', summary:`${p.pages.length} pages inspected · ${p.findings.length} findings`, status:p.pages.length?'Observed':running?'Collecting':'Website needed', tone:p.pages.length?'observed':running?'running':'missing', count:p.findings.length, hasData:p.pages.length>0 },
    { id:'competitors', title:'Competitors & local market', summary:`${comparisons.length} comparison listings · ratings and source details`, status:comparisons.length?'Observed':'Not observed', tone:comparisons.length?'observed':'missing', count:comparisons.length, hasData:comparisons.length>0 },
    { id:'keywords', title:'Keywords & search intent', summary:`${z.keywords.length} keyword ideas · ${measuredKeywords?'source measurements available':'demand not measured'}`, status:z.keywords.length?'Ideas ready':'Needs evidence', tone:z.keywords.length?'planned':'missing', count:z.keywords.length, hasData:z.keywords.length>0 },
    { id:'content', title:'Content & website structure', summary:`${sitePageBriefs(data).length} page briefs · ${m.articlePlan.length} content briefs`, status:m.websiteArchitecture.length||m.articlePlan.length?'Plan ready':'Not planned', tone:m.websiteArchitecture.length||m.articlePlan.length?'planned':'missing', count:sitePageBriefs(data).length+m.articlePlan.length, hasData:Boolean(m.websiteArchitecture.length+m.articlePlan.length) },
    { id:'authority', title:'Authority, citations & backlinks', summary:`${z.authorityResearch.length} research paths · ${measuredBacklinks?'index measurements available':'backlinks not measured'}`, status:z.authorityResearch.length?'Research paths':'Not researched', tone:z.authorityResearch.length?'planned':'missing', count:z.authorityResearch.length, hasData:z.authorityResearch.length>0 },
    { id:'plan', title:'Growth strategy & priorities', summary:`${m.nextSequence.length} sequenced steps · ${data.blueprint.actionAuthority.canonicalActionCount} evidence-bound actions`, status:data.compilerBinding.status==='references-current-evidence'?'Plan compiled':data.compilerBinding.status==='requires-refresh'?'Refresh needed':'Draft proposals', tone:data.compilerBinding.status==='requires-refresh'?'attention':'planned', count:m.nextSequence.length, hasData:m.nextSequence.length>0 },
    { id:'integrations', title:'Integrations & measurement', summary:`${z.connectionRoadmap.filter(item=>item.status==='connected'||item.status==='active').length} active research connections · setup roadmap`, status:'Setup plan', tone:'planned', count:z.connectionRoadmap.length, hasData:z.connectionRoadmap.length>0 },
    { id:'analysis', title:'AI reviews & saved plans', summary:`${data.artifacts.length} saved versions · optional AI interpretation`, status:data.artifacts.length?'Saved versions':'Optional', tone:data.artifacts.length?'observed':'optional', count:data.artifacts.length, hasData:data.artifacts.length>0 },
    { id:'evidence', title:'Sources & verification', summary:`${data.evidence.length} evidence records · ${data.conflicts.length} conflicts`, status:data.conflicts.length?'Review conflicts':data.evidence.length?'Source-linked':'No evidence yet', tone:data.conflicts.length?'attention':data.evidence.length?'observed':'missing', count:data.evidence.length, hasData:data.evidence.length>0 },
    { id:'research', title:'Research progress & activity', summary:`${data.pipeline.length} research layers · ${data.research.length} confirmed research requests`, status:data.progress.title, tone:running?'running':data.progress.needsAttention?'attention':p.metadata.scanId?'observed':'missing', count:data.pipeline.length, hasData:data.research.length>0 },
  ];
}
export function dossierNextFocus(data:UnifiedDossier):{section:DossierSectionId;title:string;reason:string} {
  if (data.progress.needsAttention) return {section:'research',title:data.progress.title,reason:data.progress.detail};
  if (data.progress.active) return {section:'research',title:'Follow the public research in progress',reason:'The current job will save its evidence and plans here. You can review the last saved version while it runs.'};
  if (!data.presentation.identity.website) return {section:'identity',title:'Review the business’s website and public links',reason:'An official website has not been observed. Check the source links or confirm that no owned website was found before planning website changes.'};
  if (!data.presentation.pages.length) return {section:'website',title:'Collect and review the website evidence',reason:'A website candidate exists, but no inspected pages are saved. Review the audit state before implementing changes.'};
  const next=data.masterPlan.nextSequence[0];
  return {section:'plan',title:next?.title||data.presentation.headline,reason:next?.reason||data.presentation.executiveSummary};
}
