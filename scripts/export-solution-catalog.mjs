import {almaCatalogCoverage,almaReferenceModules,almaScopeBoundary} from '../lib/alma-kit-capabilities.ts';
import {readFileSync,writeFileSync} from 'node:fs';
import {solutions,solutionGroups,solutionProviders,industryStarters,referenceSolutionMap,compileSolutionScope,solutionCatalogVersion} from '../lib/solution-catalog.ts';
import {welcomeProposalOffers,welcomeCatalogVersion} from '../lib/welcome-catalog.ts';
import {backboneModules} from '../lib/client-backbone.ts';
import {convertedQuoteAmount,displayExchangeRate,displayExchangeNote} from '../lib/price-display.ts';
const cell=value=>String(value).replaceAll('|','/').replaceAll('\n',' ');
let md=`# Growth OS — all-in-one solutions catalog\n\nCatalog ${solutionCatalogVersion}. ${solutions.length} solution areas; ${solutionGroups.length} categories; ${industryStarters.length} industry starters.\n\nSelection proposes scope. A source record, provider API or managed service is not a verified client deployment. Implementation, subscriptions, usage, hardware and support require a reviewed quote.\n\n`;
const pricing=welcomeProposalOffers.map(o=>({id:o.key,title:o.name,group:o.bundle?'plans':solutions.find(s=>s.id===o.key).group,amount:o.amount,currency:o.currency,usdEstimate:o.amount===null?null:convertedQuoteAmount(o.amount,o.currency),cadence:o.cadence,priceType:o.priceType,solutionIds:o.solutionIds,availability:o.availability,leadTime:o.leadTime,proposalOnly:true}));
const money=n=>n===null?'Quote':n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
md+='## Proposed implementation prices\n\nAll figures below are **our proposed starting prices for one agreed business scope**, not market benchmarks, provider charges or activated offers. Monthly care is marked separately. Dependent modules, migration, extra locations, unusual data or devices can change the final scope. Existing signed quotes keep their saved price and currency.\n\n'+displayExchangeNote+' Reference: '+displayExchangeRate.url+'\n\n| Category | Module | EUR | Approx. USD | Billing |\n| --- | --- | ---: | ---: | --- |\n';
for(const row of pricing.filter(p=>p.group!=='plans'))md+=`| ${cell(solutionGroups.find(g=>g[0]===row.group)[1])} | ${cell(row.title)} | €${money(row.amount)} | $${money(row.usdEstimate)} | ${row.cadence==='monthly'?'Per month':'One time'} |\n`;
md+='\n### Compact plan suggestions\n\nThese plans are optional reviewed starting scopes; the complete capability catalog is not included in any website price.\n\n| Plan | EUR | Approx. USD | Billing | Included module IDs |\n| --- | ---: | ---: | --- | --- |\n';
for(const row of pricing.filter(p=>p.group==='plans'))md+=`| ${cell(row.title)} | €${money(row.amount)} | $${money(row.usdEstimate)} | ${row.cadence==='monthly'?'Per month':'One time'} | ${row.solutionIds.join(', ')} |\n`;
md+='\n## Reusable client backend modules\n\nSource inspection only. Each new client needs their own identity, accounts, data, configuration and acceptance checks. The restaurant kit is not a generic gym, payroll or POS backend.\n\n| Module | Node.js source | PHP source | Connections |\n| --- | --- | --- | --- |\n';
for(const row of backboneModules)md+=`| ${cell(row.title)} | ${cell(row.node.status+': '+row.node.note)} | ${cell(row.php.status+': '+row.php.note)} | ${row.connections.join(', ')||'Local application data'} |\n`;
const connections=[
 ['Growth OS browser / Maps collector','Collector source; a reachable separately configured collector is required. Scout and Places are optional.','collector/README.md'],
 ['Public website research / crawler','Source exists; current source-policy and collector repair findings remain open.','lib/providers.ts'],
 ['Google Search Console','Owner-authorized property selection and bounded search evidence source. No client account verified here.','lib/google-search-console-connections.ts'],
 ['Google Analytics 4','Owner-authorized property and measurement source. No account or conversion verified here.','lib/google-analytics-connections.ts'],
 ['Google Business Profile','Owner-authorized location/review/post source; permitted actions need exact business scope and approval.','lib/google-business-profile-connections.ts'],
 ['Gmail outreach','Per-business authorization and reviewed outreach source; no message is sent by this catalog.','app/api/connections/gmail-outreach/route.ts'],
 ['WordPress REST','Connection and governed content execution source; the generic connector framework does not enable arbitrary execution.','app/api/connections/wordpress/route.ts'],
 ['DataForSEO','Measured keyword, SERP, local, backlink and AI Mode executor source; paid account and dated requests required.','lib/provider-orchestration.ts'],
 ['SerpApi / VALUE SERP','Server-owned localized SERP fallback source; credentials and live verification required.','lib/research-provider-credentials.ts'],
 ['PageSpeed Insights / Lighthouse / CrUX','Lab and eligible field-performance collection source. Missing field data stays unknown.','lib/performance-evidence.ts'],
 ['Rekvizitai licensed gateway','Licensed company-evidence gateway setting; a permitted real gateway is required.','lib/integration-settings.ts'],
 ['Google Places','Explicit optional billable discovery/rating path; not required for standalone browser research.','lib/integration-settings.ts'],
 ['Sender','Encrypted workspace credential and bounded account-read check. Campaign sending, SMS and contact sync need implementation.','lib/sender-connection.ts'],
 ['Ahrefs / Semrush / Moz','Catalog and protected credential declarations; no live Growth OS dataset executor.','research-provider-catalog.js'],
 ['BrightLocal','Catalog/planning option; no live Growth OS dataset executor.','scout-provider-catalog.js'],
 ['Stripe / PayPal client checkout','Node source for checkout and callbacks/capture; PHP kit needs adapters. No provider account or settlement verified.','lib/client-backbone.ts'],
 ['Google / Facebook / Telegram sign-in','Node client social-login source; PHP providers are disabled pending adapters.','lib/client-backbone.ts'],
 ['SMTP / Web Push','Configurable transactional mail and push source; isolated client credentials and delivered-notification testing required.','lib/client-backbone.ts'],
 ['Wolt / Bolt Food / Facebook / Maps links','Configurable external destination links; not ordering or social API adapters.','lib/client-backbone.ts'],
];
const aiSource=readFileSync('lib/ai-provider-connections.ts','utf8').split('const definitions:')[1].split('export function supportedAIProviderIds')[0];
for(const match of aiSource.matchAll(/\n  (?:"([^"]+)"|(\w+)): \{\s+label: "([^"]+)"/g))connections.push([match[3],match[3]==='Local Ollama'?'Local model endpoint source; a hosted Worker cannot use a customer PC loopback address. No model connection verified here.':'Configured AI endpoint adapter source; credentials, task permissions, model availability and usage budget must be reviewed. No model connection verified here.','lib/ai-provider-connections.ts']);
md+='\n## Named application connections\n\nThese are source/configuration options. They were inventoried, not connected or live-certified in this change. The eight specialist business-provider options are described separately below.\n\n| Connection | Current source boundary | Source |\n| --- | --- | --- |\n';
for(const [name,status,source] of connections)md+=`| ${cell(name)} | ${cell(status)} | ${source} |\n`;
md+='\n## Broader kit coverage\n\n'+almaScopeBoundary+' Existing categories remain unchanged. The Broader kit project proposal is €2,499; its existing foundations include the partly covered areas. Extensions remain explicitly scoped.\n\n| Catalog area | Kit status | Node foundation | PHP foundation | Scope / remaining work |\n| --- | --- | --- | --- | --- |\n';
for(const r of almaCatalogCoverage)md+=`| ${cell(r.title)} | ${r.label} | ${r.node} | ${r.php} | ${cell(r.note+' '+r.remaining.join(' '))} |\n`;
md+='\nThe private administrator offers view also maps the 13 reference modules and distinguishes bundled code, missing catalog entries and new implementation work. Internal AI-review pricing is not part of this public catalog export.\n\n## Capability details and acceptance\n\n';
for(const [id,title] of solutionGroups){md+=`## ${title}\n\n| Solution | Intended value | Current delivery path | Acceptance gate |\n| --- | --- | --- | --- |\n`;for(const row of solutions.filter(item=>item.group===id)){const status=compileSolutionScope([row.id]).find(item=>item.id===row.id).readiness;md+=`| ${cell(row.title)} | ${cell(row.outcome)} | ${cell(status)} | ${cell(row.acceptance)} |\n`;}md+='\n';}
md+='## Industry starter ideas\n\n';for(const row of industryStarters)md+=`- **${row.label}:** ${row.ids.map(id=>solutions.find(item=>item.id===id).title).join('; ')}.\n`;
md+='\n## Coverage of the supplied reference\n\nThe functional rows below are mapped; its headline and prices are not adopted.\n\n| Reference item | Growth OS scope areas |\n| --- | --- |\n';for(const [title,ids] of referenceSolutionMap)md+=`| ${cell(title)} | ${ids.map(id=>solutions.find(row=>row.id===id).title).join('; ')} |\n`;
md+='\n## Proposed providers\n\n';for(const row of solutionProviders)md+=`### ${row.name}\n\n${row.status}\n\n${row.cost}\n\nDocumentation: ${row.docs}\n\n`;
md+='## What to implement next\n\nBind priced service packages to included scope; implement Sender per-business audiences, consent and campaign outbox; pilot booking/voice; then CRM/POS/accounting, memberships and access hardware. See ALL-IN-ONE-IMPLEMENTATION.md for gates and operating requirements.\n';
writeFileSync('docs/current/ALL-IN-ONE-CATALOG.md',md);
writeFileSync('docs/current/ALL-IN-ONE-CATALOG.json',JSON.stringify({version:solutionCatalogVersion,broaderKit:{scope:almaScopeBoundary,coverage:almaCatalogCoverage,referenceModules:almaReferenceModules},solutions,providers:solutionProviders,pricingVersion:welcomeCatalogVersion,pricing,displayExchangeRate,backboneModules,applicationConnections:connections.map(([name,status,source])=>({name,status,source,liveVerified:false})),industries:industryStarters.map(({match,...row})=>row),referenceCoverage:referenceSolutionMap},null,2)+'\n');
console.log(JSON.stringify({solutions:solutions.length,categories:solutionGroups.length,industryStarters:industryStarters.length,referenceItems:referenceSolutionMap.length}));
