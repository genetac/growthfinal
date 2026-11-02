import test from 'node:test';
import assert from 'node:assert/strict';
import {stripTypeScriptTypes} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {SqliteEngagement} from '../../../engagement/adapters/sqlite/store.ts';
import {ContactStore} from '../../../engagement/adapters/sqlite/contacts.ts';
import {build} from '../../helpers/standalone-crm.mjs';

function handlers(source,contacts,authorized=true){
 const clean=stripTypeScriptTypes(source.replace(/^import .*;\s*$/gm,'').replace(/^export const dynamic=.*;\s*$/m,'').replace(/export async function /g,'async function '));
 return new Function('can','runtime','requireClientModule',clean+'\nreturn {GET,POST};')(
  async()=>authorized,async()=>({contacts}),id=>id==='crm'?null:Response.json({error:'disabled'},{status:404}));
}
function request(body){return new Request('https://example.test/api/admin/crm/contacts',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});}

test('CRM-only generated Node kit creates and searches canonical contacts without orders or loyalty enrollment',async()=>{
 const generated=build('node',['crm']);
 assert.deepEqual(generated.plan.blockers,[]);
 for(const id of ['loyalty','pickup','menu','push','accounts'])assert.ok(!generated.manifest.enabledModules.includes(id),id);
 assert.ok(generated.output.has('public/customer-directory.html'));
 const engine=new SqliteEngagement(new DatabaseSync(':memory:'),'test');engine.migrate();const contacts=new ContactStore(engine);
 const api=handlers(generated.text('src/app/api/admin/crm/contacts/route.ts'),contacts);
 const created=await api.POST(request({name:'Rūta',email:'Ruta@Example.test',phone:''}));assert.equal(created.status,201);
 const person=(await created.json()).contact;assert.equal(person.email,'ruta@example.test');
 const again=await api.POST(request({name:'Rūta',email:'ruta@example.test',phone:''}));assert.equal(again.status,200);assert.equal((await again.json()).created,false);
 const search=await api.GET(new Request('https://example.test/api/admin/crm/contacts?q=r%C5%ABta'));const found=await search.json();assert.equal(found.total,1);assert.equal(found.contacts[0].id,person.id);
 assert.equal(contacts.canContact(person.id,'marketing_email'),false);assert.equal(contacts.canContact(person.id,'loyalty'),false);
 assert.equal(engine.db.prepare('SELECT count(*) AS n FROM eng_accounts').get().n,0);
});

test('loyalty-only generation does not pull in restaurant orders, CRM or push',()=>{
 const generated=build('node',['loyalty']),ids=generated.manifest.enabledModules;
 assert.ok(ids.includes('loyalty')&&ids.includes('accounts'));
 for(const id of ['crm','pickup','menu','push'])assert.ok(!ids.includes(id),id);
 assert.deepEqual(generated.plan.blockers,[]);
 assert.match(generated.text('public/engagement-review.html'),/section\[aria-labelledby="h-mail"\]/);
 assert.ok(!generated.output.has('public/customer-directory.html'));
});
