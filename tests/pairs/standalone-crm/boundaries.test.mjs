import test from 'node:test';
import assert from 'node:assert/strict';
import {stripTypeScriptTypes} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {SqliteEngagement} from '../../../engagement/adapters/sqlite/store.ts';
import {ContactStore} from '../../../engagement/adapters/sqlite/contacts.ts';
import {nodeModuleGuardSource,engagementRequirement} from '../../../lib/client-engagement-guards.ts';
import {build} from '../../helpers/standalone-crm.mjs';

function guard(enabled){const source=stripTypeScriptTypes(nodeModuleGuardSource(enabled).replace(/export function /g,'function '));return new Function(source+'\nreturn {requireClientModule,requireClientEngagementAction,filterClientEngagement};')();}
function handlers(source,contacts,authorized){const clean=stripTypeScriptTypes(source.replace(/^import .*;\s*$/gm,'').replace(/^export const dynamic=.*;\s*$/m,'').replace(/export async function /g,'async function '));return new Function('can','runtime','requireClientModule',clean+'\nreturn {GET,POST};')(async()=>authorized,async()=>({contacts}),()=>null);}
const post=body=>new Request('https://example.test/api/admin/crm/contacts',{method:'POST',body:JSON.stringify(body)});

test('module checks fail closed for unselected actions and the approval subject controls which module can decide',()=>{
 const crm=guard(['crm']),loyalty=guard(['loyalty']),none=guard([]);
 assert.equal(crm.requireClientEngagementAction('campaign-create'),null);
 assert.equal(crm.requireClientEngagementAction('adjust').status,404);
 assert.equal(crm.requireClientEngagementAction('decide','balance_transfer'),null);
 assert.equal(crm.requireClientEngagementAction('decide','adjustment').status,404);
 assert.equal(loyalty.requireClientEngagementAction('decide','adjustment'),null);
 assert.equal(loyalty.requireClientEngagementAction('decide','balance_transfer').status,404);
 assert.equal(loyalty.requireClientEngagementAction('future-action').status,404);
 assert.equal(none.requireClientModule('customer-value').status,404);
 assert.equal(engagementRequirement('decide','unknown'),'denied');
 const filtered=crm.filterClientEngagement({review:['match'],vouchers:['private'],loyalty:'x',liability:{points:10},approvals:[{subject:'balance_transfer'},{subject:'adjustment'}]});
 assert.deepEqual(filtered.vouchers,[]);assert.deepEqual(filtered.liability,{});assert.deepEqual(filtered.approvals,[{subject:'balance_transfer'}]);
});

test('contacts require staff permission, validated identifiers and never guess an ambiguous match',async()=>{
 const generated=build('node',['crm']),source=generated.text('src/app/api/admin/crm/contacts/route.ts');
 const engine=new SqliteEngagement(new DatabaseSync(':memory:'),'test');engine.migrate();const contacts=new ContactStore(engine);
 assert.equal((await handlers(source,contacts,false).POST(post({name:'A',email:'a@example.test'}))).status,401);
 const api=handlers(source,contacts,true);
 for(const body of [{name:'A'},{name:'',email:'a@example.test'},{name:'A',email:'wrong'},{name:'A',phone:'123'},{name:'A',email:'a@example.test',consent:true}])assert.equal((await api.POST(post(body))).status,400);
 for(const email of ['a@example.test','b@example.test'])assert.equal((await api.POST(post({name:email,email}))).status,201);
 engine.db.prepare('UPDATE eng_contacts SET phone_norm = ?').run('37068888888');
 const response=await api.POST(post({name:'Possible duplicate',phone:'+37068888888'}));assert.equal(response.status,409);assert.equal((await response.json()).reviewRequired,true);
 assert.equal(contacts.list().length,2);assert.equal(contacts.reviewList().length,1);
});

test('PHP generation includes the independent directory and the shared endpoint checks; it remains subject to PHP runtime verification',()=>{
 const crm=build('php',['crm']),loyalty=build('php',['loyalty']);
 assert.ok(crm.output.has('public_html/customer-directory.html'));
 assert.match(crm.text('almachaab-app/routes.php'),/CrmContactsApi::create/);
 assert.match(crm.text('almachaab-app/src/Api/EngagementApi.php'),/GrowthModules::engagementAction/);
 assert.match(crm.text('almachaab-app/src/GrowthModules.php'),/cron\/\(campaigns\|winback\)/);
 assert.ok(loyalty.output.has('public_html/engagement-review.html'));
 assert.ok(!loyalty.output.has('public_html/customer-directory.html'));
 assert.throws(()=>build('node',['crm'],['src/lib/engagement/adapters/sqlite/contacts.ts']),/missing required customer-value files/);
 assert.throws(()=>build('php',['loyalty'],['almachaab-app/src/Engagement/schema.sql']),/missing required customer-value files/);
});

test('a general business is not treated as a restaurant and loyalty stays off until its signed program has both configured units',async()=>{
 const generated=build('node',['loyalty']),runtime=generated.text('src/lib/engagement-runtime.ts');
 assert.match(runtime,/businessType: imported\?\.businessType \?\? "general"/);
 const start=runtime.indexOf('export async function generalProgramsReady()'),end=runtime.indexOf('\n\n/** Programs as the owner configured them',start);
 assert.ok(start>0&&end>start);
 const source=stripTypeScriptTypes(runtime.slice(start,end).replace(/export async function /g,'async function '));
 let config=null;const getSetting=async key=>key==='loyalty'?{enabled:true}:config;
 const settings=new Function('getSetting','LOYALTY_DEFAULTS',source+'\nreturn {generalProgramsReady,loyaltySettings};')(getSetting,{enabled:false,pointsPerEuro:1,stampGoal:8,welcomeBonus:0});
 assert.equal((await settings.loyaltySettings()).enabled,false);
 config={programs:[{key:'points'}]};assert.equal((await settings.loyaltySettings()).enabled,false);
 config={programs:[{key:'points'},{key:'stamps'}]};assert.equal((await settings.loyaltySettings()).enabled,false);
 config={...config,payloadSha256:'a'.repeat(64),importedAt:'2026-11-02T00:00:00Z',importedBy:'operator'};assert.equal((await settings.loyaltySettings()).enabled,true);
 config={...config,programs:{}};assert.equal((await settings.loyaltySettings()).enabled,false);
 const loyalty=generated.text('src/lib/loyalty.ts');assert.match(loyalty,/Import an approved signed program before enabling loyalty/);assert.match(loyalty,/Import an approved signed program before enrolling members/);
 const php=build('php',['loyalty']);assert.match(php.text('almachaab-app/src/Engagement/Runtime.php'),/businessType' => \$imp\['businessType'\] \?\? 'general'/);assert.match(php.text('almachaab-app/src/Loyalty.php'),/generalProgramsReady/);
});
