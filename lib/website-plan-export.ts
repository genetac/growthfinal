import {websitePlanPhases,websitePlanGroups,type WebsiteImplementationPlan} from './website-implementation-plan.ts';

const escape=(value:string)=>value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const list=(values:string[])=>values.length?`<ul>${values.map(value=>`<li>${escape(value)}</li>`).join('')}</ul>`:'';

export function exportWebsiteImplementationPlan(plan:WebsiteImplementationPlan){
  const {recipe,source}=plan;
  const byId=new Map(plan.features.map(feature=>[feature.id,feature]));
  const featureDetails=(feature:WebsiteImplementationPlan['features'][number])=>`
    <p><strong>Why it fits.</strong> ${escape(feature.why)}</p>
    <p><strong>Business benefit.</strong> ${escape(feature.outcome)}</p>
    <p><strong>Scope to agree.</strong> ${escape(feature.scope)}</p>
    ${feature.evidence.length?`<h5>Website evidence</h5>${list(feature.evidence)}`:''}
    <h5>How it would work</h5>${list(feature.how)}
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
<p>Website implementation plan</p><code>${escape(plan.version)}</code></header>
<h2>What we reviewed</h2><p><strong>${escape(source.label)}</strong></p><p>${escape(source.scope)}</p>
${list(source.evidence.map(row=>`${row.label} (${row.basis})`))}
${list(source.notices)}
<h2>Recommended build configuration</h2>
<p><strong>${escape(recipe.target)}</strong> · Growthfinal source ${escape(recipe.sourceRelease)}</p>
<p>${escape(recipe.runtimeReason)}</p><p>${escape(recipe.requirements)}</p>
<p>Keep the current site and integrations where they meet the agreed scope. Confirm the proposed changes on a staging copy before choosing a rollout path.</p>
<p><strong>Business context.</strong> ${escape(plan.category||recipe.industry)}.</p>
${recipe.goals.length?`<p><strong>Business goals.</strong> ${escape(recipe.goals.join(', '))}.</p>`:''}
${recipe.blockers.length?`<h3>Adapter work to resolve</h3>${list(recipe.blockers)}`:''}
<h3>Confirm before build</h3>${list(recipe.confirmations)}
<details><summary>Candidate backend modules (${recipe.modules.length})</summary>${list(recipe.modules.map(module=>`${module.title} (${module.status}). ${module.note}`))}</details>
<h2>Proposed implementation</h2>
${websitePlanPhases.map(phase=>{
  const rows=recipe.solutions.map(id=>byId.get(id)!).filter(feature=>feature.phase===phase.id);
  return rows.length?`<section><h3>${phase.title}</h3><p>${phase.description}</p>${rows.map(feature=>`<article class="card"><h4>${escape(feature.title)}</h4><small>${escape(feature.decision)}</small>${featureDetails(feature)}</article>`).join('')}</section>`:'';
}).join('')}
<h2>Other capabilities to review</h2>
<p>These capabilities can be considered when the business need and the required inputs are confirmed.</p>
${websitePlanGroups.map(([group,label])=>{
  const rows=plan.features.filter(feature=>feature.group===group&&!feature.selected);
  return rows.length?`<section><h3>${label}</h3>${rows.map(feature=>`<details class="card"><summary>${escape(feature.title)}</summary>${featureDetails(feature)}</details>`).join('')}</section>`:'';
}).join('')}
<footer><p>Draft for client and technical review. Confirm business details, access, scope, provider costs, acceptance checks and launch approval before implementation.</p>
<p>Catalog ${escape(recipe.catalogVersion)} · Delivery scopes ${escape(recipe.scopeVersion)}</p></footer>
</main></body></html>`;
}
