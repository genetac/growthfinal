import test from 'node:test';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';
import {validatePresentationSelection} from '../../../lib/client-presentation.ts';
import {clientCatalogSources,clientCatalogSourceSha256} from '../../../lib/client-catalog-source.generated.ts';import {build} from '../../helpers/standalone-crm.mjs';import {fixture,draft,request} from './helpers.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
test('a catalog-only Node package contains the reviewed source and no unrelated modules',t=>{
 const {generated}=fixture(t),enabled=generated.manifest.enabledModules;assert.ok(enabled.includes('catalog'));for(const id of ['crm','loyalty','intake','accounts','email','pickup','payments'])assert.ok(!enabled.includes(id),id);
 assert.ok(validatePresentationSelection({runtime:'node',modules:[],solutionIds:['product-catalog']}).modules.includes('catalog'));
 for(const [path,content] of Object.entries(clientCatalogSources))assert.equal(generated.text(path),content,path);assert.equal(generated.manifest.catalogSource.sha256,clientCatalogSourceSha256);
 const changes=JSON.parse(generated.text('CLIENT-SOURCE-CHANGES.json'));assert.equal(changes.added.find(row=>row.path==='public/catalog.html').sha256,hash(generated.output.get('public/catalog.html')));
 for(const path of ['public/catalog.html','public/catalog-admin.html'])assert.doesNotThrow(()=>new Function(generated.text(path).match(/<script>([\s\S]*)<\/script>/)[1]));
 execFileSync(process.execPath,['scripts/generate-client-catalog-source.mjs','--check']);
});
test('owner can save, publish, privately revise and archive a catalog through generated routes',async t=>{
 const {route}=fixture(t),admin=route('src/app/api/admin/catalog/route.ts'),reader=route('src/app/api/catalog/products/route.ts');
 const send=body=>admin.POST(request('/api/admin/catalog',body));
 const save={action:'save',id:'service',revision:0,commandId:'catalog-save-0001',draft};
 assert.deepEqual(await (await send(save)).json(),{id:'service',revision:1,replayed:false});assert.equal((await reader.GET(request('/api/catalog/products?id=service'))).status,404);
 assert.deepEqual(await (await send(save)).json(),{id:'service',revision:1,replayed:true});assert.equal((await send({action:'publish',id:'service',revision:1,commandId:'catalog-publish-001'})).status,200);
 let product=(await (await reader.GET(request('/api/catalog/products?id=service'))).json()).item;assert.equal(product.variants[0].priceMinor,1299);assert.equal(Object.hasOwn(product.variants[0],'sku'),false);
 assert.equal((await send({action:'save',id:'service',revision:2,commandId:'catalog-save-0002',draft:{...draft,title:'New title'}})).status,200);product=(await (await reader.GET(request('/api/catalog/products?id=service'))).json()).item;assert.equal(product.title,'Consultation');
 const history=await (await admin.GET(request('/api/admin/catalog?history=service'))).json();assert.deepEqual(history.history.map(e=>e.action),['save','publish','save']);
 assert.equal((await send({action:'archive',id:'service',revision:3,commandId:'catalog-archive-01'})).status,200);assert.equal((await reader.GET(request('/api/catalog/products?id=service'))).status,404);
});
test('unselected source omits catalog and PHP selection refuses the missing adapter',()=>{
 const none=build('node',[]);assert.ok(!none.output.has('public/catalog.html'));assert.ok(!none.output.has('src/app/api/admin/catalog/route.ts'));assert.throws(()=>build('php',['catalog']),/not yet implemented|catalog/i);
});
test('the public design renders currency minor units and untrusted text as text',async t=>{
 const {generated}=fixture(t),{runInNewContext}=await import('node:vm'),nodes=new Map();
 const element=()=>({children:[],textContent:'',hidden:false,disabled:false,append(...x){this.children.push(...x);},appendChild(x){this.children.push(x);},addEventListener(){}});
 for(const id of ['status','items','more'])nodes.set(id,element());
 const data={items:[{id:'item',title:'<img src=x>',description:'<b>text</b>',variants:[{id:'a',label:'Japan',currency:'JPY',priceMinor:1299},{id:'b',label:'Kuwait',currency:'KWD',priceMinor:1299}]}],nextAfter:null};
 const script=generated.text('public/catalog.html').match(/<script>([\s\S]*)<\/script>/)[1];await runInNewContext(script,{document:{getElementById:id=>nodes.get(id),createElement:element},fetch:async()=>({ok:true,json:async()=>data}),Intl,encodeURIComponent,Error});
 const article=nodes.get('items').children[0];assert.equal(article.children[0].textContent,'<img src=x>');assert.equal(article.children[1].textContent,'<b>text</b>');
 const labels=article.children[2].children.map(li=>li.textContent);assert.match(labels[0],/1,299/);assert.match(labels[1],/1\.299/);
});
test('the owner page refuses to publish unsaved edits',async t=>{
 const {generated}=fixture(t),{runInNewContext}=await import('node:vm'),nodes=new Map(),calls=[];
 const element=()=>({children:[],value:'',textContent:'',hidden:false,disabled:false,append(...x){this.children.push(...x);},appendChild(x){this.children.push(x);},replaceChildren(){this.children=[];},addEventListener(){}});
 for(const id of ['status','products','more','id','title','description','variants','revision','save','publish','unpublish','archive','restore','new'])nodes.set(id,element());
 const saved={id:'service',revision:1,draft,publishedRevision:null,archived:false};
 const context={document:{getElementById:id=>nodes.get(id),createElement:element},crypto:{randomUUID:()=> 'catalog-ui-command-01'},encodeURIComponent,Error,fetch:async(url,options={})=>{calls.push({url,method:options.method||'GET'});return {ok:true,json:async()=>url.includes('?id=')?{item:saved}:{items:[],nextAfter:null}};}};
 const script=generated.text('public/catalog-admin.html').match(/<script>([\s\S]*)<\/script>/)[1];await runInNewContext(script,context);await context.open('service');nodes.get('title').value='Unsaved new price description';await context.perform('publish');
 assert.equal(nodes.get('status').textContent,'Save your changes before publishing.');assert.equal(calls.filter(c=>c.method==='POST').length,0);
});
