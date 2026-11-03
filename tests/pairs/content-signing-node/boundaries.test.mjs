import test from 'node:test';
import assert from 'node:assert/strict';
import {TranslationsStore} from '../../../client-runtime-adapters/modules/translations/store.ts';
import {api as trApi} from '../../../client-runtime-adapters/modules/translations/api.ts';
import {EsignStore} from '../../../client-runtime-adapters/modules/esign/store.ts';
import {api as esApi} from '../../../client-runtime-adapters/modules/esign/api.ts';
import {packFixture} from '../../helpers/module-pack.mjs';
import {queuePack} from '../../helpers/queue-pack.mjs';

test('translations refuse unknown locales, orphan translations, bad paths and staff configuration',async t=>{
 const f=packFixture(t,(db,x)=>new TranslationsStore(db,x),trApi),owner=f.admin(),staff=f.admin({owner:false}),pub=f.pub();
 assert.equal((await f.call(owner,{action:'configure',settings:{defaultLocale:'lt',locales:['lt'],origin:'http://example.lt'}})).status,400,'https only');
 await f.ok(owner,{action:'configure',settings:{defaultLocale:'lt',locales:['lt','en'],origin:'https://example.lt'}});
 assert.equal((await f.call(staff,{action:'configure',settings:{defaultLocale:'en',locales:['en'],origin:'https://x.lt'}})).status,403);
 assert.equal((await f.call(staff,{action:'set-text',key:'a.b',locale:'en',text:'Hi'})).body.code,'invalid_state','write the default text first');
 assert.equal((await f.call(staff,{action:'set-text',key:'a.b',locale:'de',text:'Hallo'})).status,400);
 assert.equal((await f.call(staff,{action:'set-text',key:'Bad Key',locale:'lt',text:'x'})).status,400);
 assert.equal((await f.call(staff,{action:'set-page',page:'p',locale:'lt',path:'https://evil.test/',keys:[]})).status,400);
 await f.ok(staff,{action:'set-page',page:'p',locale:'lt',path:'/p',keys:[]});assert.equal((await f.call(staff,{action:'set-page',page:'q',locale:'lt',path:'/p',keys:[]})).status,409);
 assert.equal((await f.query(pub,'bundle',{locale:'de'})).status,400);assert.equal((await f.call(owner,{action:'remove',key:'a.b',locale:'lt'})).body.code,'invalid_state');
 await f.ok(staff,{action:'set-text',key:'a.b',locale:'lt',text:'<script>x</script>'});await f.ok(staff,{action:'review',key:'a.b',locale:'lt'});
 assert.doesNotMatch((await f.query(pub,'alternates',{page:'p'})).body.html,/<script/,'alternates HTML is escaped');
});

test('signatures refuse wrong names, missing consent, changed text, guessed links, edits after sending and finished documents',async t=>{
 let clock='2026-11-03T10:00:00.000Z';const f=packFixture(t,(db,x)=>new EsignStore(db,x),esApi,{clock:()=>clock}),owner=f.admin(),pub=f.pub();
 for(const doc of [{title:'x',body:'y',signers:[]},{title:'x',body:'y',signers:[{name:'A',email:'bad'}]},{title:'x',body:'y',signers:[{name:'A',email:'a@b.cd'},{name:'B',email:'A@b.cd'}]}])assert.equal((await f.call(owner,{action:'draft',document:doc})).status,400);
 const d=await f.ok(owner,{action:'draft',document:{title:'NDA',body:'Keep it secret.',signers:[{name:'Ada Client',email:'ada@example.test'}],expiresOn:'2026-11-10'}});
 assert.equal((await f.call(f.admin({owner:false}),{action:'send',id:d.id,revision:1})).status,403);
 const s=await f.ok(owner,{action:'send',id:d.id,revision:1}),k=s.links[0].link;
 assert.throws(()=>f.db.exec("UPDATE esign_packets SET body='Different text'"),/append_only/,'the sent text cannot change');
 assert.equal((await f.call(pub,{action:'view',key:'A'.repeat(32)})).status,404);
 assert.equal((await f.call(pub,{action:'sign',key:k,typedName:'Someone Else',consent:true,documentSha256:s.documentSha256})).status,400);
 assert.equal((await f.call(pub,{action:'sign',key:k,typedName:'Ada Client',consent:false,documentSha256:s.documentSha256})).status,400);
 assert.equal((await f.call(pub,{action:'sign',key:k,typedName:'Ada Client',consent:true,documentSha256:'0'.repeat(64)})).status,409,'the signer must have seen the frozen version');
 clock='2026-11-11T09:00:00.000Z';assert.match((await f.call(pub,{action:'sign',key:k,typedName:'Ada Client',consent:true,documentSha256:s.documentSha256})).body.error,/expired/);
 clock='2026-11-03T10:00:00.000Z';await f.ok(pub,{action:'decline',key:k,reason:'Wrong company name'});
 assert.equal((await f.call(owner,{action:'cancel',id:d.id,reason:'x',revision:3})).body.code,'invalid_state');
 assert.throws(()=>f.db.exec('DELETE FROM esign_events'),/append_only/);
 f.db.exec('DROP TRIGGER esign_events_no_update');f.db.exec("UPDATE esign_events SET detail_json='{}' WHERE seq=1");
 assert.equal(f.store.evidence(d.id).chainIntact,false,'tampering with the log is detected');
});

test('draft review refuses unchecked claims and campaigns without audience permission',async t=>{
 const q=await queuePack(t,'draft-review'),o=q.admin();
 const a=await q.create(o,'Reply',{kind:'reply',origin:'staff',sources:'FAQ',draft:'Hi'});assert.match((await q.move(o,{id:a.id,revision:1},'review')).body.error,/claim/);
 const b=await q.create(o,'Campaign',{kind:'campaign-concept',origin:'ai-assisted',sources:'Price list',draft:'Offer',claimsChecked:true});const bi={id:b.id,revision:1};
 await q.move(o,bi,'review');assert.match((await q.move(o,bi,'approved')).body.error,/audience permission/);
});
