import {websitePlanGroups,type WebsiteImplementationPlan} from './website-implementation-plan.ts';

const escape=(value:string)=>value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const list=(values:string[])=>values.length?`<ul>${values.map(value=>`<li>${escape(value)}</li>`).join('')}</ul>`:'';

export function exportWebsiteImplementationPlan(plan:WebsiteImplementationPlan){
  const {recipe,source}=plan;
  // Client documents use stable page labels for ZIPs. Internal archive paths
  // remain in the local assessment and are not shared with the client.
  const paths=[...new Set(plan.review.checks.map(check=>check.source))];
  const publicText=(text:string)=>source.kind==='zip'?paths.reduce((value,path,index)=>value.replaceAll(path,`Archive page ${index+1}`),text).replace(/(?:module manifest|source path):[^\n]+/g,'Module source or declaration found in the reviewed archive'):text;
  const byId=new Map(plan.features.map(feature=>[feature.id,feature]));
  const featureDetails=(feature:WebsiteImplementationPlan['features'][number])=>`
    <p><strong>${escape(feature.assessment.label)}.</strong> ${escape(feature.assessment.summary)}</p>
    <p><strong>Why it fits.</strong> ${escape(feature.why)}</p>
    <p><strong>Business benefit.</strong> ${escape(feature.outcome)}</p>
    <p><strong>Scope to agree.</strong> ${escape(feature.scope)}</p>
    ${feature.evidence.length?`<h5>Website evidence</h5>${list(feature.evidence.map(publicText))}`:''}
    <h5>How it would work</h5>${list(feature.how.map(publicText))}
    <h5>What we need</h5>${list(feature.inputs)}
    ${feature.dependencies.length?`<h5>Related capabilities</h5>${list(feature.dependencies.map(row=>`${row.title} (${row.kind}). ${row.when} ${row.reason}`))}`:''}
    ${feature.providers.observed.length?`<p><strong>Provider references to verify.</strong> ${escape(feature.providers.observed.join(', '))}</p>`:''}
    ${feature.providers.options.length?`<p><strong>Provider options to review.</strong> ${escape(feature.providers.options.join(', '))}</p>`:''}
    <p>${escape(feature.delivery)}</p>${list(feature.adapterWork)}
    <h5>How we verify</h5>${list(feature.checks)}`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${escape(plan.businessName)} | Website implementation proposal</title>
<style>
  *{box-sizing:border-box}body{font:16px/1.55 system-ui,sans-serif;margin:0;color:#182e24;background:#f1f5ef}main{margin:auto;padding:clamp(18px,5vw,56px);max-width:1060px;background:white}
  h1{font-size:clamp(32px,6vw,54px);line-height:1.08;margin:8px 0}h2{margin-top:34px;border-bottom:1px solid #d7e6d9;padding-bottom:6px}
  h3{margin-bottom:0}h4,h5{margin:16px 0 4px}h5{font-size:1em}p,ul{margin:8px 0}li{margin:3px 0}small,code{overflow-wrap:anywhere}
  .eyebrow{color:#317751;letter-spacing:.1em;font-size:12px;font-weight:750}.card{padding:16px 20px;margin:14px 0;border:1px solid #d7e6d9;border-radius:12px}
  .card h4{margin-top:0}summary{cursor:pointer;font-weight:650;padding:6px 0}summary small{font-weight:400}footer{border-top:1px solid #d7e6d9;margin-top:36px;padding-top:14px}
  @media print{body{background:white}main{padding:0}.card{border:none;padding:0}h2,h3,h4,h5{break-after:avoid}}
</style></head><body><main>
<header><p class="eyebrow">GROWTHFINAL · PROPOSAL FOR REVIEW</p><h1>${escape(plan.businessName)}</h1>
<p>${escape(plan.direction?.title??'Website implementation plan')}</p><code>${escape(plan.version)}</code></header>
${plan.implementationMode==='enrich-existing'?'<p>Retain the existing website and add the selected features through reviewed integration points. Agree compatibility, setup and acceptance before implementation.</p>':''}
${plan.maps?`<h2>Google Maps website link</h2><p>${escape(plan.maps.finding)}</p>
${plan.maps.searchUrl?`<p><a href="${escape(plan.maps.searchUrl)}" target="_blank" rel="noopener noreferrer">Find the listing on Google Maps</a></p>`:''}`:''}
<h2>What we reviewed</h2><p><strong>${escape(source.label)}</strong></p><p>${escape(source.scope)}</p>
<p><strong>${escape(plan.review.label)}: ${plan.review.score===null?'Not measured':plan.review.score+'/100'}</strong> · ${plan.review.pages} pages · ${plan.review.passed} checks passed · ${plan.review.failed} checks need review.</p><p>${escape(plan.review.method)}</p>
${plan.review.checks.length?`<details><summary>Check results and source pages</summary>${list(plan.review.checks.map(check=>publicText(`${check.label} (${check.state}) — ${check.source}. ${check.detail}`)))}</details>`:''}
${list(source.evidence.map(row=>`${row.label} (${row.basis})`))}
${list(source.notices)}
<h2>Business input and local research</h2>
<p>${escape(plan.research.boundary)}</p>
${list([`Provided by: ${plan.research.brief.suppliedBy}`,`Market: ${[plan.research.market.city,plan.research.market.country].filter(Boolean).join(', ')}`,...(['services','audience','priorities','constraints'] as const).flatMap(key=>plan.research.brief[key]?[`${key}: ${plan.research.brief[key]}`]:[])])}
${plan.research.linkedResearch?`<p>Linked saved research: ${escape(plan.research.linkedResearch.evidenceHash)} · ${escape(plan.research.linkedResearch.compilerStatus)}. ${plan.research.linkedResearch.withheld} restricted or expired records withheld.</p>`:''}
<details><summary>Keyword opportunities (${plan.research.keywords.length})</summary><p>Priority is a planning heuristic, not measured demand. Volume and rankings remain unmeasured.</p>${list(plan.research.keywords.map(row=>`${row.keyword} · priority ${row.opportunityScore}/100 · ${row.intent} · ${row.source} · proposed page ${row.destination}`))}</details>
<h3>Existing website structure and page plan</h3>
${plan.research.architecture.map(row=>`<article class="card"><h4>${escape(row.destination)}</h4><p>${escape(row.status)}${row.existingSource?' · '+escape(publicText(row.existingSource)):''}</p><p>${escape(row.queries.join(' · '))}</p><p>Proof: ${escape(row.proof)}</p><p>Customer next step: ${escape(row.goal.replaceAll('_',' '))}</p><p>Related modules: ${escape(row.modules.join(', '))}</p></article>`).join('')}
<details><summary>Observed page outlines</summary>${list(plan.research.pages.map(page=>publicText(`${page.source}: ${page.structure?.title||'Title unavailable'}; ${page.structure?.wordCount??'Unknown'} words in inspected markup. ${(page.structure?.headings||[]).map(row=>`H${row.level}: ${row.text}`).join(' · ')}`)))}</details>
<h3>Article and supporting content briefs</h3>
${plan.research.articles.map(row=>`<article class="card"><h4>${escape(row.title)}</h4><p>${escape(row.why)}</p><p>Proposed page: ${escape(row.destination)}</p>${list(row.proofNeeded)}<p>Internal links: ${escape(row.internalLinks.join(' → '))}</p><p>${escape(row.measurement)}</p></article>`).join('')}
${plan.research.technical.length||plan.research.local.length?`<h3>Saved SEO / GEO priorities</h3>${[...plan.research.technical,...plan.research.local].map(row=>`<article class="card"><h4>${escape(row.priority+' · '+row.change)}</h4><p>${escape(row.why)}</p>${list(row.verification)}<p>Evidence: ${escape(row.evidenceRefs.join(', ')||'Planning recommendation; needs verification')}</p></article>`).join('')}`:''}
${plan.research.linkedResearch?`<details><summary>Research source references</summary>${list(plan.research.linkedResearch.sources.map(row=>`${row.id} · ${row.field} · ${row.provider} · ${row.observedAt} · ${row.sourceUrl}`))}</details>`:''}
<p>In Growthfinal, the proposal includes an isolated customer/staff walkthrough for selected request workflows and owner editing. That demonstration does not create a live booking, order, payment or message. Live behavior requires the selected modules’ acceptance checks.</p>
<h2>${recipe.runtime?'Recommended build configuration':'Recommended visibility work'}</h2>
<p><strong>${escape(recipe.target)}</strong>${recipe.runtime?` · Growthfinal source ${escape(recipe.sourceRelease)}`:''}</p>
<p>${escape(recipe.runtimeReason)}</p><p>${escape(recipe.requirements)}</p>
${plan.direction?'':'<p>Keep the current site and integrations where they meet the agreed scope. Confirm the proposed changes on a staging copy before choosing a rollout path.</p>'}
<p><strong>Business context.</strong> ${escape([plan.category||recipe.industry,plan.location].filter(Boolean).join(' · '))}.</p>
${recipe.goals.length?`<p><strong>Business goals.</strong> ${escape(recipe.goals.join(', '))}.</p>`:''}
${recipe.blockers.length?`<h3>Adapter work to resolve</h3>${list(recipe.blockers)}`:''}
<h3>${recipe.runtime?'Confirm before build':'Confirm before changes'}</h3>${list(recipe.confirmations)}
${recipe.runtime?`<details><summary>Candidate backend modules (${recipe.modules.length})</summary>${list(recipe.modules.map(module=>`${module.title} (${module.status}). ${module.note}`))}</details>`:''}
<h2>Individual growth plan</h2><p>${escape(plan.growth.boundary)}</p>
${plan.growth.existingReported.length?`<p><strong>Existing capabilities reported by the client, not verified:</strong> ${escape(plan.growth.existingReported.map(id=>byId.get(id)?.title||id).join(', '))}.</p>`:''}
${plan.growth.journeys.map(j=>`<article class="card"><h3>${escape(j.title)}</h3><p>${escape(j.basis)} · Proposed</p><p><strong>Trigger:</strong> ${escape(j.trigger)}</p><p>${escape(j.result)}</p>${list(j.steps.map(step=>`${step.title}: ${step.inScope?'in this proposed scope':'optional later scope'}${step.existingReported?' · client reports an existing system':''}`))}<p><strong>Measure:</strong> ${escape(j.measurement.label)}. Baseline and target need agreement.</p>${list(j.activation)}</article>`).join('')}
${list(plan.growth.phases.map(p=>p.period+': '+p.work))}
<h2>Connection guidance and implementation</h2><p><strong>${escape(plan.growth.connections.delivery.title)}.</strong> ${escape(plan.growth.connections.delivery.description)}</p>
${plan.growth.connections.links.map(c=>`<article class="card"><h3>${escape(byId.get(c.from)?.title||c.from)} → ${escape(byId.get(c.to)?.title||c.to)}</h3><p>${escape(c.implementationLabel)}. ${escape(c.reason)}</p><p>${escape(c.dataFlow)}</p>${list(c.guidance)}<p>${escape(c.commercial)}</p></article>`).join('')}
${plan.growth.connections.recommendations.length?`<details><summary>Optional connected capabilities to consider</summary>${list(plan.growth.connections.recommendations.map(c=>`${c.module.title}: ${c.reason} ${c.implementationLabel}.`))}</details>`:''}
<h2>Proposed implementation</h2>
${plan.phases.map(phase=>{
  const rows=recipe.solutions.map(id=>byId.get(id)!).filter(feature=>feature.phase===phase.id);
  return rows.length?`<section><h3>${phase.title}</h3><p>${phase.description}</p>${rows.map(feature=>`<article class="card"><h4>${escape(feature.title)}</h4><small>${escape(feature.decision)}</small>${featureDetails(feature)}</article>`).join('')}</section>`:'';
}).join('')}
<h2>Other capabilities to review</h2>
<p>This coverage inventory is not an offer to install every module. Unchecked capabilities may already exist privately or may be unnecessary. Review need and evidence first.</p>
${websitePlanGroups.map(([group,label])=>{
  const rows=plan.features.filter(feature=>feature.group===group&&!feature.selected);
  return rows.length?`<section><h3>${label}</h3>${rows.map(feature=>`<p><strong>${escape(feature.title)}:</strong> ${escape(feature.assessment.label)}. ${escape(feature.assessment.summary)}</p>`).join('')}</section>`:'';
}).join('')}
<footer><p>Draft for client and technical review. Confirm business details, access, scope, provider costs, acceptance checks and launch approval before implementation.</p>
<p>Catalog ${escape(recipe.catalogVersion)} · Delivery scopes ${escape(recipe.scopeVersion)}</p></footer>
</main></body></html>`;
}
