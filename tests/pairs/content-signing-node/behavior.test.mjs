import test from 'node:test';
import assert from 'node:assert/strict';
import {TranslationsStore} from '../../../client-runtime-adapters/modules/translations/store.ts';
import {api as trApi} from '../../../client-runtime-adapters/modules/translations/api.ts';
import {EsignStore} from '../../../client-runtime-adapters/modules/esign/store.ts';
import {api as esApi} from '../../../client-runtime-adapters/modules/esign/api.ts';
import {packFixture} from '../../helpers/module-pack.mjs';
import {queuePack} from '../../helpers/queue-pack.mjs';

test('only reviewed translations publish; outdated ones fall back and are flagged; hreflang lists only ready pages',async t=>{
 const f=packFixture(t,(db,x)=>new TranslationsStore(db,x),trApi),owner=f.admin(),staff=f.admin({owner:false}),pub=f.pub();
 await f.ok(owner,{action:'configure',settings:{defaultLocale:'lt',locales:['lt','en'],origin:'https://example.lt/'}});
 for(const [k,v] of [['services.title','Paslaugos'],['services.intro','Kirpimas ir dažymas']]){await f.ok(staff,{action:'set-text',key:k,locale:'lt',text:v});await f.ok(staff,{action:'review',key:k,locale:'lt'});}
 await f.ok(staff,{action:'set-text',key:'services.title',locale:'en',text:'Services'});
 let b=(await f.query(pub,'bundle',{locale:'en'})).body;assert.deepEqual(b.texts['services.title'],{text:'Paslaugos',fallback:true},'a draft translation is not published');
 await f.ok(staff,{action:'review',key:'services.title',locale:'en'});b=(await f.query(pub,'bundle',{locale:'en'})).body;assert.deepEqual(b.texts['services.title'],{text:'Services',fallback:false});
 await f.ok(staff,{action:'set-page',page:'services',locale:'lt',path:'/paslaugos',keys:['services.title','services.intro']});
 await f.ok(staff,{action:'set-page',page:'services',locale:'en',path:'/en/services',keys:['services.title','services.intro']});
 assert.deepEqual((await f.query(pub,'alternates',{page:'services'})).body.links.map(l=>l.hreflang),['lt','x-default'],'English is not ready: intro is untranslated');
 await f.ok(staff,{action:'set-text',key:'services.intro',locale:'en',text:'Cuts and colour'});await f.ok(staff,{action:'review',key:'services.intro',locale:'en'});
 const alt=(await f.query(pub,'alternates',{page:'services'})).body;assert.deepEqual(alt.links.map(l=>[l.hreflang,l.href]),[['en','https://example.lt/en/services'],['lt','https://example.lt/paslaugos'],['x-default','https://example.lt/paslaugos']]);
 assert.match((await f.query(pub,'sitemap')).body.xml,/hreflang="en" href="https:\/\/example.lt\/en\/services"/);
 await f.ok(staff,{action:'set-text',key:'services.intro',locale:'lt',text:'Kirpimas, dažymas ir šukuosenos'});await f.ok(staff,{action:'review',key:'services.intro',locale:'lt'});
 const st=(await f.query(staff,'status')).body.locales.find(l=>l.locale==='en');assert.deepEqual(st.stale,['services.intro'],'a source change marks the translation outdated');
 assert.equal((await f.query(pub,'bundle',{locale:'en'})).body.texts['services.intro'].fallback,true);
});

test('a document is signed by every invited signer against the frozen hash, with an intact evidence chain',async t=>{
 const f=packFixture(t,(db,x)=>new EsignStore(db,x),esApi),owner=f.admin(),pub=f.pub();
 const d=await f.ok(owner,{action:'draft',document:{title:'Service agreement',body:'We agree to the scope in quote Q-2026-0001.',signers:[{name:'Ada Client',email:'ada@example.test'},{name:'Jonas Owner',email:'jonas@example.test'}],expiresOn:'2026-11-30'}});
 const sent=await f.ok(owner,{action:'send',id:d.id,revision:1});assert.equal(sent.links.length,2);assert.match(sent.documentSha256,/^[0-9a-f]{64}$/);
 const v=await f.ok(pub,{action:'view',key:sent.links[0].link});assert.equal(v.you.name,'Ada Client');assert.match(v.statement,/not an advanced or qualified/);
 assert.deepEqual(await f.ok(pub,{action:'sign',key:sent.links[0].link,typedName:' ada  client ',consent:true,documentSha256:v.documentSha256}),{state:'signed',changed:true,completed:false});
 assert.equal((await f.ok(pub,{action:'sign',key:sent.links[1].link,typedName:'Jonas Owner',consent:true,documentSha256:v.documentSha256})).completed,true);
 const e=(await f.query(owner,'evidence',{id:d.id})).body;assert.equal(e.state,'completed');assert.equal(e.chainIntact,true);assert.equal(e.currentTextMatches,true);
 assert.deepEqual(e.events.map(x=>x.event),['drafted','sent','signed','signed','completed']);assert.match(e.signatureLevel,/simple/);
});

test('a draft is reviewed against its sources, approved by the owner and handed off without sending anything',async t=>{
 const q=await queuePack(t,'draft-review'),staff=q.admin({owner:false}),owner=q.admin();
 const c=await q.create(staff,'Winter offer email',{kind:'campaign-concept',origin:'ai-assisted',sources:'Approved price list Nov 2026',draft:'10% off colour in December',claimsChecked:true,audience:'Newsletter subscribers',audiencePermission:true,budgetMinor:0});const i={id:c.id,revision:1};
 await q.move(staff,i,'review');assert.equal((await q.move(staff,i,'approved')).status,403);await q.move(owner,i,'approved');
 assert.match((await q.move(staff,i,'handed_off')).body.error,/who used the draft/);
 await q.update(staff,i,'Winter offer email',{kind:'campaign-concept',origin:'ai-assisted',sources:'Approved price list Nov 2026',draft:'10% off colour in December',claimsChecked:true,audience:'Newsletter subscribers',audiencePermission:true,budgetMinor:0,handoff:'Ona, newsletter tool, 1 Dec'});
 assert.equal((await q.move(staff,i,'handed_off')).status,200);assert.equal((await q.query(owner,'item',{id:c.id})).body.item.closed,true);
});
