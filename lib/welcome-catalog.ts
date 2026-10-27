import type {PresetQualificationDraft} from './preset-qualification.ts';
import {bundledModuleSolutions} from './module-delivery-scopes.ts';
import {almaCatalogCoverage} from './alma-kit-capabilities.ts';
import { solutions, compileSolutionScope, industryStarters } from './solution-catalog.ts';
import { backboneModules } from './client-backbone.ts';
import {modulePriceProposals} from './module-pricing.ts';
import {quoteMoney} from './price-display.ts';
export const welcomeCatalogVersion = '2026-10-27.7';
export const welcomeStages = [{ id: 'discover', number: '01', title: 'Understand', subtitle: 'Research & a clear direction', groups: ['visibility'] }, { id: 'build', number: '02', title: 'Build', subtitle: 'Your website & customer experience', groups: ['website'] }, { id: 'connect', number: '03', title: 'Connect', subtitle: 'Less manual work, better service', groups: ['sales', 'messaging', 'commerce', 'members', 'team', 'automation'] }, { id: 'care', number: '04', title: 'Improve', subtitle: 'Security, support & measurement', groups: ['care'] }] as const;
export type WelcomeOffer = {
    key: string;
    serviceId?: string;
    name: string;
    description: string;
    stage: string;
    solutionIds: string[];
    amount: number | null;
    currency: string;
    cadence: 'one-time' | 'monthly';
    priceType: 'from' | 'custom' | 'fixed';
    availability: 'review-first' | 'custom-project' | 'consultation';
    leadTime: string;
    enabled: boolean;
    bundle: boolean;
    includedFoundationIds?: string[];
    qualification?: PresetQualificationDraft | null;
};
export const welcomeProposalOffers: WelcomeOffer[] = [
    {key:'plan-partner',name:'Broader kit website project',description:'One agreed website, owner editing, local SEO, content, handover and the kit’s existing foundations. Partly covered areas include their existing foundation; extensions are scoped separately.',stage:'build',solutionIds:['website','visual-editor','local-seo','public-research','keyword-research','content-program','analytics','training'],amount:2499,currency:'EUR',cadence:'one-time',priceType:'fixed',availability:'review-first',leadTime:'30 calendar days from the deposit, agreed scope and required inputs',enabled:true,bundle:true,includedFoundationIds:almaCatalogCoverage.filter(c=>['in-kit','partial'].includes(c.presence)).map(c=>c.id)},
    { key: 'plan-discover', name: 'Clarity first', description: 'A reviewed business audit, keyword directions and a practical next-step plan.', stage: 'discover', solutionIds: ['public-research', 'keyword-research', 'quotes'], amount: 490, currency: 'EUR', cadence: 'one-time', priceType: 'from', availability: 'review-first', leadTime: 'Usually 2–3 working days after scope review', enabled: true, bundle: true },
    { key: 'plan-build', name: 'A stronger website', description: 'A supported website foundation, owner editing and essential local SEO.', stage: 'build', solutionIds: ['website', 'visual-editor', 'local-seo'], amount: 1990, currency: 'EUR', cadence: 'one-time', priceType: 'from', availability: 'review-first', leadTime: 'Usually 1–2 weeks after content and scope approval', enabled: true, bundle: true },
    { key: 'plan-connect', name: 'Connected operations', description: 'Scope useful workflows, transactional messages and a clear human handoff.', stage: 'connect', solutionIds: ['workflow-automation', 'transactional-email', 'human-handoff'], amount: 1290, currency: 'EUR', cadence: 'one-time', priceType: 'from', availability: 'custom-project', leadTime: 'Usually 1–2 weeks; custom systems may take longer', enabled: true, bundle: true },
    { key: 'plan-care', name: 'Keep it working', description: 'Agreed monitoring, backup checks and ongoing maintenance for your delivered scope.', stage: 'care', solutionIds: ['monitoring', 'backups', 'access-security'], amount: 199, currency: 'EUR', cadence: 'monthly', priceType: 'from', availability: 'review-first', leadTime: 'Starts after onboarding and scope approval', enabled: true, bundle: true },
    {key:'plan-premium',name:'Premium connected business',description:'Broader kit foundations plus a bounded intake, CRM, transactional email and staffed handoff project. Additional adapters and extensions require review.',stage:'connect',solutionIds:['website','visual-editor','local-seo','public-research','keyword-research','content-program','analytics','training','online-intake','crm','transactional-email','human-handoff'],amount:4990,currency:'EUR',cadence:'one-time',priceType:'from',availability:'custom-project',leadTime:'A reviewed milestone schedule; the Core 30-day window is not a promise for the full extension project',enabled:true,bundle:true,includedFoundationIds:almaCatalogCoverage.filter(c=>['in-kit','partial'].includes(c.presence)).map(c=>c.id)},
    {key:'plan-enterprise',name:'Enterprise architecture',description:'A separately designed multi-team or multi-project system with an approved architecture, adapter list, migration and acceptance plan. General AI OS is excluded.',stage:'connect',solutionIds:['public-research','quotes'],amount:null,currency:'EUR',cadence:'one-time',priceType:'custom',availability:'custom-project',leadTime:'Discovery and capacity review before a schedule or price is agreed',enabled:true,bundle:true},
    ...solutions.map(s => { const custom = s.delivery === 'integration-project', consultation = ['voice-receptionist','payroll','door-access','member-mobile','point-of-sale','accounting','payment-security'].includes(s.id); return { key: s.id, name: s.title, description: s.outcome, stage: welcomeStages.find(c => (c.groups as readonly string[]).includes(s.group))!.id, solutionIds: [s.id], amount: modulePriceProposals[s.id] ?? null, currency: 'EUR', cadence: (s.group === 'care' && ['monitoring', 'hosting', 'backups', 'engineering-support'].includes(s.id) ? 'monthly' : 'one-time') as WelcomeOffer['cadence'], priceType: 'from' as WelcomeOffer['priceType'], availability: (consultation ? 'consultation' : custom ? 'custom-project' : 'review-first') as WelcomeOffer['availability'], leadTime: consultation ? 'Individual scope and availability review required' : custom ? 'Usually 1–2 weeks after technical review' : 'Available for a professional scope review', enabled: true, bundle: false }; }),
];
export function welcomeServiceCode(key: string) { if (!welcomeProposalOffers.some(o => o.key === key))
    throw Error('Unknown service offer.'); return 'service.welcome-' + key; }
export function welcomePrice(offer: WelcomeOffer) { return offer.amount === null ? 'Personal quote' : `${offer.priceType === 'from' ? 'From ' : ''}${quoteMoney(offer.amount, offer.currency)}${offer.cadence === 'monthly' ? ' / month' : ''}`; }
/** Existing complete foundations are not charged again; partial areas retain separately scoped extensions. */
export function welcomeCoveredSolutions(offer:WelcomeOffer){const covered=new Set<string>();function add(id:string){if(covered.has(id))return;covered.add(id);for(const child of bundledModuleSolutions[id]||[])add(child);}for(const id of [...offer.solutionIds,...(offer.includedFoundationIds||[]).filter(id=>almaCatalogCoverage.find(c=>c.id===id)?.presence==='in-kit')])add(id);return [...covered];}
export function validateWelcomeCart(value: unknown, offers: WelcomeOffer[]) { if (!Array.isArray(value) || !value.length || value.length > 12 || value.some(id => typeof id !== 'string'))
    throw Error('Choose between one and twelve services or plans.'); const keys = [...new Set(value as string[])]; if (keys.length !== value.length)
    throw Error('Remove duplicate selections.'); const selected = keys.map(key => offers.find(o => o.key === key && o.enabled)); if (selected.some(o => !o))
    throw Error('A selected service is no longer offered. Reload the page.'); const rows = selected as WelcomeOffer[], seen = new Set<string>();if(new Set(rows.map(o=>o.currency)).size>1)throw Error('Use one quote currency. Ask the operator to align the saved offer prices.'); for (const o of rows)
    for (const id of welcomeCoveredSolutions(o)) {
        if (seen.has(id))
            throw Error('A service is included in more than one selected plan. Remove the overlap.');
        seen.add(id);
    } compileSolutionScope([...new Set(rows.flatMap(o=>o.solutionIds))]); return rows; }
export function toggleWelcomeCart(current: string[], key: string, offers: WelcomeOffer[]) { if (current.includes(key))
    return current.filter(k => k !== key); const offer = offers.find(o => o.key === key && o.enabled); if (!offer)
    throw Error('This service needs an availability review.'); const overlap = current.filter(k => offers.find(o => o.key === k) && welcomeCoveredSolutions(offers.find(o => o.key === k)!).some(id => welcomeCoveredSolutions(offer).includes(id))); if (overlap.length && !offer.bundle && !overlap.every(k=>welcomeCoveredSolutions(offers.find(o=>o.key===k)!).every(id=>welcomeCoveredSolutions(offer).includes(id))))
    throw Error('This service is already included in your selected plan.'); const next = [...current.filter(k => !overlap.includes(k)), key]; validateWelcomeCart(next, offers); return next; }
export function recommendedWelcomeCart(category: string, offers: WelcomeOffer[]) { const starter = industryStarters.find(s => s.match.test(category)), keys: string[] = [], covered = new Set<string>(); for (const key of ['plan-discover', 'plan-build', 'transactional-email', 'plan-care', ...(starter?.ids || [])]) {
    const offer = offers.find(o => o.key === key && o.enabled && o.availability === 'review-first');
    if (!offer || welcomeCoveredSolutions(offer).some(id => covered.has(id)) || keys.length >= 12)
        continue;
    keys.push(key);
    welcomeCoveredSolutions(offer).forEach(id => covered.add(id));
} if (keys.length)
    validateWelcomeCart(keys, offers); return keys; }
export function welcomeEstimate(rows: WelcomeOffer[]) { return [...new Set(rows.map(o => o.currency))].flatMap(currency => (['one-time', 'monthly'] as const).map(cadence => { const part = rows.filter(o => o.currency === currency && o.cadence === cadence); return { currency, cadence, amount: Math.round(part.reduce((n, o) => n + (o.amount || 0), 0) * 100) / 100, quoted: part.filter(o => o.amount === null).length, count: part.length }; }).filter(r => r.count)); }
export type WelcomeBusiness = {
    name: string;
    website: string;
    category: string;
    city: string;
    country: string;
};
export function welcomeRoadmap(business: WelcomeBusiness, rows: WelcomeOffer[]) { const scope = compileSolutionScope([...new Set(rows.flatMap(o => o.solutionIds))]), requiredModules = [...new Set(scope.flatMap(s => s.modules))]; const expanded = new Set<string>(); function add(id: string) { if (expanded.has(id))
    return; const m = backboneModules.find(m => m.id === id); if (!m)
    return; expanded.add(id); m.dependencies.forEach(add); } requiredModules.forEach(add); return { business, source: 'customer-declared details; professional audit pending', solutionIds: scope.map(s => s.id), requiredBackendModules: [...expanded].sort(), stages: welcomeStages.map(stage => ({ id: stage.id, title: stage.title, selected: scope.filter(s => (stage.groups as readonly string[]).includes(s.group)).map(s => ({ id: s.id, title: s.title, acceptance: s.acceptance, dependency: s.dependency })), gate: stage.id === 'discover' ? 'Confirm the correct business and permitted sources.' : stage.id === 'build' ? 'Approve design, content, runtime and exact scope.' : stage.id === 'connect' ? 'Verify each account, permission and workflow before activation.' : 'Record handover, restore checks and the agreed support scope.' })), boundary: 'A proposed roadmap, not observed research, installed software or a launch approval.' }; }
export function welcomeExample(key: string) { const offer = welcomeProposalOffers.find(o => o.key === key); if (!offer)
    throw Error('Unknown example.'); const defs = offer.solutionIds.map(id => solutions.find(s => s.id === id)!); return { title: offer.name, label: 'Illustrative walkthrough · real setup is reviewed for your business', before: offer.stage === 'discover' ? 'Information and opportunities are scattered across different sources.' : offer.stage === 'build' ? 'Customers struggle to find clear information or take the next step.' : offer.stage === 'connect' ? 'Staff copy information between tools and manually follow up.' : 'Problems are noticed late and ownership is unclear.', after: offer.description, steps: [{ title: 'Your information', detail: defs.flatMap(s => s.needs).filter((s, i, a) => a.indexOf(s) === i).slice(0, 5).join(' · ') }, { title: 'The reviewed setup', detail: defs.map(s => s.outcome).join(' ') }, { title: 'A verifiable result', detail: defs.map(s => s.acceptance).join(' ') }], providers: [...new Set(defs.flatMap(s => s.providers))], modules: [...new Set(defs.flatMap(s => s.modules))], reference: defs.some(s => s.modules.length) ? '/client-reference/rc15/index.html' : '', automation: offer.availability === 'review-first' ? 'Existing foundations can support the work. Configuration, professional review and acceptance are still required.' : 'This is a custom integration or consultation. It is not an immediately running automation.' }; }
export const welcomeServiceTerms={
 callback:'We aim to contact you within 1–2 working hours after your request is recorded, during staffed hours.',
 scope:'Broader kit scope: existing foundations of included and partly covered areas are included; unfinished extensions require written agreement. Reference scope: an adapted 11-page outline, at least seven content units, two reasonable design/content revision cycles, work toward one relevant lawful backlink, instructions and up to 60 minutes of training. Extra content up to 20 units needs written agreement. Only the signed selection is included.',
 payments:'50% before work starts and 50% after the agreed project is completed and accepted. No payment is collected by this presentation.',
 delivery:'Complete the agreed work within 30 calendar days after the deposit, approved scope and required content/access are received. Record client delays and third-party approvals separately; changes need written agreement.',
 corrections:'30 days of support from receipt of the final payment: small adjustments within agreed scope, tutorials and review of reported blockers. We fix defects caused by our delivered work and agree a resolution time for each issue. New features and third-party outages need separate scope review.',
 technicalWarranty:'Separate technical warranty retained: two calendar months after final acceptance for defects caused by our work. Mandatory rights are not restricted.',
 feedback:'Introductory pricing supports development of our delivery systems. Feedback is voluntary; no positive review, publicity or use of private customer data is required.',
 archive:'ZIP and RAR are private review submissions. Remove passwords, API keys, customer records and databases first. Archives are not executed or installed automatically; RAR needs manual review.',version:'welcome-project-2026-10-26-v3'};
export const previousWelcomeTerms={callback:welcomeServiceTerms.callback,corrections:'30-day correction window after agreed handover: fixes to the delivered, agreed scope receive a real-person review. New features, redesigns, third-party outages and additional customization are quoted separately.',archive:welcomeServiceTerms.archive,version:'welcome-review-2026-10-26'};
export function welcomePaymentSchedule(rows:WelcomeOffer[]){return welcomeEstimate(rows).filter(r=>r.cadence==='one-time').map(r=>{const total=Math.round(r.amount*100),deposit=Math.round(total/2);return {currency:r.currency,total:total/100,deposit:deposit/100,balance:(total-deposit)/100,quoteRequired:r.quoted>0,depositPercent:50,balancePercent:50,trigger:'deposit before work; balance after completion and acceptance'};});}

/** Selection coverage describes a commercial foundation, never an installed module. */
export function selectedModuleCoverage(id:string,chosen:WelcomeOffer[]){const full=chosen.find(o=>welcomeCoveredSolutions(o).includes(id)),foundation=chosen.find(o=>o.includedFoundationIds?.includes(id));return {full:!!full,foundation:!!foundation,source:full?.name||foundation?.name||'',label:full?'Included in your selected scope':foundation?'Built-in foundation selected · completion work remains':'Not selected'};}
