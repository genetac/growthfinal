import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {dossierWorkspaceFixture} from './helpers/dossier-workspace-fixture.mjs';
import {localKeywordSeeds} from '../lib/local-search-scope.ts';
import {businessPresence} from '../lib/business-presence.ts';
import {clientServiceEstimate} from '../lib/client-service-estimate.ts';
import {buildClientPlan} from '../lib/client-plan.ts';
import {clientPlanHtml} from '../lib/client-plan-html.ts';
import {selectedDeliveryPhases} from '../lib/selected-delivery-plan.ts';
import {requestAuthPolicy} from '../lib/request-auth-policy.ts';
import {normalizeDiscoveryObservation} from '../lib/discovery-identity.ts';
import {classifiedBusinessLinks} from '../lib/business-link-classification.ts';

const fixture=await dossierWorkspaceFixture(),db=fixture.shim.sqlite,businessId=fixture.data.businessId,workspaceId=db.prepare('SELECT workspace_id FROM businesses WHERE id=?').get(businessId).workspace_id;
const owner='workspace-ui-fixture@growth-os.local';
const request=(path,method='GET',body)=>new Request('http://localhost'+path,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
const catalog=[{id:'fixture-site',name:'Website foundation',description:'Selected design and reviewed pages',currency:'EUR',priceType:'fixed',amount:2500,billingCadence:'one-time',deliverables:['Staging preview','Reviewed launch']},{id:'fixture-monitor',name:'Website care',description:'Dated technical reviews',currency:'EUR',priceType:'from',amount:125,billingCadence:'monthly',deliverables:['Monthly review']},{id:'fixture-custom',name:'Custom automation',description:'Scope review before pricing',currency:'EUR',priceType:'custom',amount:null,billingCadence:'one-time',deliverables:[]}];
for(const row of catalog)db.prepare("INSERT INTO agency_service_catalog_items(id,workspace_id,code,name,description,status,currency,price_type,amount,billing_cadence,deliverables_json,eligibility_json,created_by,created_at,updated_at) VALUES(?,?,?,?,?,'active',?,?,?,?,?,?,'test',?,?)").run(row.id,workspaceId,row.id,row.name,row.description,row.currency,row.priceType,row.amount,row.billingCadence,JSON.stringify(row.deliverables),'{"orderable":true}',new Date().toISOString(),new Date().toISOString());
const {saveClientPresentationSelection}=await import('../lib/client-presentation-storage.ts');
const saved=await saveClientPresentationSelection(workspaceId,businessId,{runtime:'node',modules:['seo','content','email'],serviceIds:['fixture-site','fixture-monitor'],solutionIds:['email-marketing'],providerChoices:{'email-marketing':'sender'}},0,owner);
const dossierRoute=await import('../app/api/unified-dossier/route.ts');
let data=await (await dossierRoute.GET(request('/api/unified-dossier?businessId='+businessId))).json();
const planRoute=await import('../app/api/client-plan/route.ts');
const {publicClientPlan,submitClientPlan}=await import('../lib/client-plan-storage.ts');
let token,shared;

test('local keyword seeds vary by actual city/category/name and normalize Unicode lowercase without making measurements',()=>{
 const a=localKeywordSeeds({name:'Harbor Table',category:'Restaurant',city:'Kėdainiai',country:'Lithuania'}),b=localKeywordSeeds({name:'Forest Café',category:'Café',city:'Vilnius',country:'Lithuania'}),c=localKeywordSeeds({name:'Legal Oak',category:'Law firm',city:'Berlin',country:'Germany'});
 assert.ok(a.length>=12);assert.ok(b.length>=12);assert.ok(a.every(row=>row===row.toLowerCase()));assert.ok(a.includes('kur pavalgyti kėdainiai'));assert.ok(b.includes('kavinės vilnius'));assert.ok(!b.some(row=>/kėdainiai|harbor/.test(row)));assert.ok(c.includes('law firm berlin'));assert.ok(!c.some(row=>/meniu|restaurant/.test(row)));
 assert.ok(localKeywordSeeds({name:'Unknown company',category:'Maps discovery',city:'Vilnius',country:'Lithuania'}).every(row=>!row.includes('maps discovery')));
});
test('social links survive discovery and are classified without turning Wolt or a share URL into an official site',()=>{
 const observed=normalizeDiscoveryObservation({name:'Fixture',website:'https://wolt.com/test',socialProfiles:['https://www.instagram.com/fixture/','javascript:alert(1)']});
 const links=classifiedBusinessLinks(observed);assert.equal(links.find(row=>row.url.includes('wolt')).kind,'ordering-platform');assert.equal(links.find(row=>row.url.includes('instagram')).kind,'social-profile');assert.equal(observed.socialProfiles.length,1);
 const copy=structuredClone(data);copy.presentation.identity.website='';copy.observedLinks=links;copy.presentation.pages=[{socialProfileLinks:['https://facebook.com/fixture','https://facebook.com/sharer.php?u=other'],finalUrl:'https://fixture.example',observedAt:'2026-10-25T00:00:00Z'}];
 const result=businessPresence(copy);assert.equal(result.find(row=>row.channel==='Website').status,'not-observed');assert.equal(result.find(row=>row.channel==='Facebook').sourceUrl,'https://fixture.example/');assert.ok(!result.some(row=>row.url.includes('sharer')));
});
test('money keeps cadence/currency separate, uses integer cents and never treats custom or missing services as free',()=>{
 const result=clientServiceEstimate(catalog,['fixture-site','fixture-site','fixture-monitor','fixture-custom']);assert.equal(result.selected.length,3);assert.deepEqual(result.totals.map(row=>[row.cadence,row.amount,row.from,row.quoted]),[['one-time',2500,false,1],['monthly',125,true,0]]);
 assert.throws(()=>clientServiceEstimate(catalog,['foreign']),/no longer/);assert.equal(clientServiceEstimate([...catalog,{...catalog[0],id:'usd',currency:'USD',amount:.1}],['fixture-site','usd']).totals.length,2);
});
test('timeline only includes chosen integrations plus dependencies',()=>{
 const model=buildClientPlan(data);assert.equal(model.deliveryProposal.days,30);assert.deepEqual(model.phases.map(p=>p.days),['1–5','6–15','16–23','24–30']);assert.match(model.deliveryProposal.support,/final payment/);assert.match(clientPlanHtml(model),/proposed 30-day roadmap/);assert.ok(!JSON.stringify(model.phases).includes('pickup order'));assert.ok(!model.modules.some(row=>row.id==='pickup'));assert.ok(JSON.stringify(model.phases).includes('sitemap'));
 assert.equal(model.business.name,'Harbor Table');assert.ok(!JSON.stringify(model).includes('secret_encrypted'));assert.equal(model.demo.name,'Broader kit reference design');
});
test('exports are escaped and do not contain raw private evidence or credentials',async()=>{
 const unsafe=structuredClone(data);unsafe.presentation.identity.name='</script><img src=x onerror=alert(1)>';const model=buildClientPlan(unsafe,{runtime:'node',modules:['seo'],previewOrigin:'https://internal.example'});assert.equal(model.selection.previewOrigin,undefined);const html=clientPlanHtml(model,'javascript:alert(1)');
 assert.ok(!html.includes('<img src=x'));assert.ok(html.includes('&lt;/script&gt;'));assert.ok(!html.includes('href="javascript:'));assert.ok(html.includes('application/json'));assert.ok(!html.includes('client-plan-portal:'));assert.ok(!html.includes('secret_encrypted'));
 const exported=await planRoute.GET(request('/api/client-plan?businessId='+businessId+'&format=html'));assert.equal(exported.status,200,await exported.clone().text());assert.match(exported.headers.get('content-disposition'),/\.html/);
 const json=await planRoute.GET(request('/api/client-plan?businessId='+businessId));assert.equal((await json.json()).business.name,'Harbor Table');
});
test('only explicit capability paths bypass workspace identity',()=>{
 const t='a'.repeat(64);for(const path of ['/client-plan/'+t,'/api/client-plan/'+t])assert.equal(requestAuthPolicy(request(path)),'capability');assert.equal(requestAuthPolicy(request('/api/client-plan/'+t+'/request','POST',{})),'capability');
 assert.equal(requestAuthPolicy(request('/api/client-plan')),'workspace');assert.equal(requestAuthPolicy(request('/api/client-plan/'+t+'/request')),'workspace');assert.equal(requestAuthPolicy(request('/api/client-plan/'+t+'/other','POST',{})),'workspace');
});
test('a client link requires saved revision and has an immutable safe snapshot bound to the right business',async()=>{
 assert.equal((await planRoute.POST(request('/api/client-plan','POST',{businessId,revision:0}))).status,400);
 const response=await planRoute.POST(request('/api/client-plan','POST',{businessId,revision:saved.revision}));assert.equal(response.status,200,await response.clone().text());const body=await response.json();token=new URL(body.url).pathname.split('/').at(-1);shared=await publicClientPlan(token);assert.equal(shared.businessId,businessId);assert.equal(shared.model.selectionRevision,1);assert.equal(shared.model.business.name,'Harbor Table');
 assert.ok(!JSON.stringify(shared.model).includes(workspaceId));assert.ok(!JSON.stringify(shared.model).includes(owner));
});
test('prices and service IDs are recomputed by server and changes require another review',async()=>{
 const valid={snapshotId:shared.snapshotId,catalogHash:shared.catalogHash,idempotencyKey:'client-plan:pricing-test',selectedServiceIds:['fixture-site'],contactName:'Controlled QA',contactEmail:'qa@example.com',consent:true};
 await assert.rejects(()=>submitClientPlan(token,{...valid,selectedServiceIds:['foreign']}),/no longer/);await assert.rejects(()=>submitClientPlan(token,{...valid,selectedSolutionIds:['unknown-integration']}),/known solution/);
 db.prepare('UPDATE agency_service_catalog_items SET amount=3000 WHERE id=?').run('fixture-site');await assert.rejects(()=>submitClientPlan(token,valid),/prices changed/);db.prepare('UPDATE agency_service_catalog_items SET amount=2500 WHERE id=?').run('fixture-site');
 await assert.rejects(()=>submitClientPlan(token,{...valid,consent:false}),/privacy/);
});
test('confirmed requests and retries produce one order linked to business, a stored estimate and an inbox event',async()=>{
 const input={snapshotId:shared.snapshotId,catalogHash:shared.catalogHash,idempotencyKey:'client-plan:once-test',selectedServiceIds:['fixture-site','fixture-monitor'],contactName:'Controlled QA',contactEmail:'qa@example.com',consent:true,note:'Use our green brand colours',amount:1};
 const before=fixture.counts();const first=await submitClientPlan(token,input),second=await submitClientPlan(token,input);assert.equal(first.reference,second.reference);assert.equal(second.duplicate,true);assert.equal(first.notification,'agency-inbox');
 await assert.rejects(()=>submitClientPlan(token,{...input,selectedSolutionIds:['payroll'],providerChoices:{}}),/different intake/);
 const rows=db.prepare("SELECT * FROM agency_order_requests WHERE source='client-plan'").all();assert.equal(rows.length,1);assert.equal(rows[0].linked_business_id,businessId);const snapshot=JSON.parse(rows[0].intake_snapshot_json);assert.equal(snapshot.clientPlan.estimate.totals[0].amount,2500);assert.equal(snapshot.clientPlan.estimate.totals[1].amount,125);assert.deepEqual(snapshot.clientPlan.selection.serviceIds,['fixture-monitor','fixture-site']);assert.deepEqual(snapshot.clientPlan.selection.solutionIds,['email-marketing']);assert.equal(snapshot.clientPlan.selection.providerChoices['email-marketing'],'sender');assert.ok(snapshot.clientPlan.solutionScope.some(row=>row.id==='consent'&&row.dependency));assert.equal(db.prepare("SELECT COUNT(*) n FROM activity_events WHERE action='agency-order-received' AND business_id=?").get(businessId).n,1);assert.deepEqual(fixture.counts(),before);
 const {getAgencyOrderState}=await import('../lib/agency-order-engine.ts');const state=await getAgencyOrderState(request('/api/agency/orders'));assert.equal(state.orders.find(row=>row.publicReference===first.reference).clientPlan.snapshotId,shared.snapshotId);
 await assert.rejects(()=>submitClientPlan(token,{...input,note:'Different scope with the same key'}),/different intake/);
});
test('a failed inbox write rolls back the order, and concurrent retries record one request',async()=>{
 const input={snapshotId:shared.snapshotId,catalogHash:shared.catalogHash,idempotencyKey:'client-plan:atomic-test',selectedServiceIds:['fixture-custom'],contactName:'Controlled QA',contactEmail:'qa@example.com',consent:true};
 const count=()=>db.prepare("SELECT COUNT(*) n FROM agency_order_requests WHERE source='client-plan'").get().n,before=count();
 db.exec("CREATE TRIGGER qa_fail_inbox BEFORE INSERT ON activity_events WHEN NEW.action='agency-order-received' BEGIN SELECT RAISE(ABORT,'controlled inbox failure'); END");
 try{await assert.rejects(()=>submitClientPlan(token,input));assert.equal(count(),before);}finally{db.exec('DROP TRIGGER qa_fail_inbox');}
 const results=await Promise.all([submitClientPlan(token,input),submitClientPlan(token,input)]);assert.equal(results[0].reference,results[1].reference);assert.equal(count(),before+1);
 const stored=JSON.parse(db.prepare('SELECT intake_snapshot_json FROM agency_order_requests WHERE public_reference=?').get(results[0].reference).intake_snapshot_json);assert.deepEqual(stored.clientPlan.selection.serviceIds,['fixture-custom']);assert.equal(stored.clientPlan.estimate.totals[0].quoted,1);
 db.exec("CREATE TRIGGER qa_fail_qualification BEFORE INSERT ON agency_order_qualification_runs BEGIN SELECT RAISE(ABORT,'controlled qualification failure'); END");
 try{const received=await submitClientPlan(token,{...input,idempotencyKey:'client-plan:qualification-test'});assert.equal(received.status,'received');assert.equal(received.qualification,'pending-review');assert.equal(count(),before+2);}finally{db.exec('DROP TRIGGER qa_fail_qualification');}
});
test('source restrictions, tenant scope, request origin, and revocation remain enforced',async()=>{
 const {assertClientPlanExport}=await import('../lib/client-plan-storage.ts');const restricted=structuredClone(data);restricted.evidence.push({id:'licensed',field:'search.volume',provider:'dataforseo',provenance:'external-dataset',observedAt:new Date().toISOString()});assert.throws(()=>assertClientPlanExport(restricted),/source data/);
 process.env.GROWTH_OS_LOCAL_OWNER_EMAIL='foreign@example.com';try{assert.ok((await planRoute.GET(request('/api/client-plan?businessId='+businessId))).status>=400);}finally{process.env.GROWTH_OS_LOCAL_OWNER_EMAIL=owner;}
 const submitRoute=await import('../app/api/client-plan/[token]/request/route.ts');const cross=new Request('http://localhost/api/client-plan/'+token+'/request',{method:'POST',headers:{origin:'https://evil.example','Content-Type':'application/json'},body:'{}'});assert.equal((await submitRoute.POST(cross,{params:Promise.resolve({token})})).status,403);
 const {revokeAgencyOrderPortal}=await import('../lib/agency-order-engine.ts');await revokeAgencyOrderPortal(request('/api/agency/orders','POST',{}),shared.portalId);assert.equal(await publicClientPlan(token),null);await assert.rejects(()=>submitClientPlan(token,{}),/unavailable/);
});
test('installer downloads use the configured HTTPS destination and remain workspace authenticated',async()=>{
 const route=await import('../app/api/product-download/route.ts');
 const previous=process.env.GROWTH_OS_RELEASE_DOWNLOAD_URL;
 try{delete process.env.GROWTH_OS_RELEASE_DOWNLOAD_URL;assert.equal((await route.GET(request('/api/product-download'))).status,503);
 process.env.GROWTH_OS_RELEASE_DOWNLOAD_URL='javascript:alert(1)';assert.equal((await route.GET(request('/api/product-download'))).status,503);
 process.env.GROWTH_OS_RELEASE_DOWNLOAD_URL='https://downloads.example/release.zip';const result=await route.GET(request('/api/product-download?url=https://evil.example'));assert.equal(result.status,302);assert.equal(result.headers.get('location'),'https://downloads.example/release.zip');assert.equal(result.headers.get('cache-control'),'no-store');
 process.env.GROWTH_OS_REQUIRE_AUTH='true';assert.equal((await route.GET(request('/api/product-download'))).status,403);
 }finally{process.env.GROWTH_OS_REQUIRE_AUTH='false';if(previous===undefined)delete process.env.GROWTH_OS_RELEASE_DOWNLOAD_URL;else process.env.GROWTH_OS_RELEASE_DOWNLOAD_URL=previous;}
});
test('the default dossier is a compact client plan and detailed evidence stays behind an explicit switch',async()=>{
 mkdirSync('node_modules/.cache',{recursive:true});const dir=mkdtempSync(join(process.cwd(),'node_modules/.cache/client-plan-')),entry=join(dir,'view.mjs');
 try{await build({entryPoints:['app/dossier/dossier-view.tsx'],bundle:true,platform:'node',format:'esm',outfile:entry,external:['react','react/jsx-runtime']});const {DossierView}=await import(pathToFileURL(entry));const html=renderToStaticMarkup(createElement(DossierView,{data,onRefresh:()=>{},onRescan:()=>{},onAnalyze:()=>{}}));assert.match(html,/data-testid="client-plan"/);assert.match(html,/Free research|free research/);assert.match(html,/Open research workspace/);assert.ok(!html.includes('role="tabpanel"'));assert.ok(!html.includes('strategy.compiler.run'));assert.equal((html.match(/<details[^>]*open/g)||[]).length,0);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
if(process.env.GROWTH_OS_WRITE_CLIENT_PLAN_FIXTURE==='1'){
 mkdirSync('artifacts/client-plan',{recursive:true});writeFileSync('artifacts/client-plan/fixture.json',JSON.stringify(buildClientPlan(data)));writeFileSync('artifacts/client-plan/offline.html',clientPlanHtml(buildClientPlan(data)));
}
