import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {clientIntakeSources,clientIntakeSourceSha256} from '../../../lib/client-intake-source.generated.ts';
import {validatePresentationSelection} from '../../../lib/client-presentation.ts';
import {build} from '../../helpers/standalone-crm.mjs';
import {fixture,form,request} from './helpers.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
test('the Node intake-only package contains the standalone workflow and preserves selected scope',t=>{
 const {generated}=fixture(t),enabled=generated.manifest.enabledModules;
 assert.ok(enabled.includes('intake'));for(const id of ['crm','loyalty','accounts','email','pickup','payments'])assert.ok(!enabled.includes(id),id);
 for(const [path,content] of Object.entries(clientIntakeSources))assert.equal(generated.text(path),content,path);
 assert.equal(generated.manifest.intakeSource.sha256,clientIntakeSourceSha256);
 const log=JSON.parse(generated.text('CLIENT-SOURCE-CHANGES.json'));assert.equal(log.added.find(row=>row.path==='public/intake.html').sha256,hash(generated.output.get('public/intake.html')));
 assert.ok(validatePresentationSelection({runtime:'node',modules:[],solutionIds:['online-intake']}).modules.includes('intake'));
 for(const name of ['public/intake.html','public/intake-admin.html']){const script=generated.text(name).match(/<script>([\s\S]*)<\/script>/)[1];assert.doesNotThrow(()=>new Function(script));}
 execFileSync(process.execPath,['scripts/generate-client-intake-source.mjs','--check']);
});
test('owner publishes a form; the public submits once; staff update and owner exports and erases',async t=>{
 const {route}=fixture(t),admin=route('src/app/api/admin/intake/route.ts'),reader=route('src/app/api/intake/form/route.ts'),submit=route('src/app/api/intake/submit/route.ts');
 const saved=await admin.POST(request('/api/admin/intake',{action:'save-form',id:'contact',form,revision:0}));assert.deepEqual(await saved.json(),{id:'contact',revision:1});
 const publicForm=await reader.GET(request('/api/intake/form?id=contact'));assert.equal((await publicForm.json()).form.title,'Contact us');
 const payload={formId:'contact',requestKey:'request-token-001',answers:{name:'Ada',email:'ada@example.test'},website:''};
 const initial=await (await submit.POST(request('/api/intake/submit',payload))).json(),retry=await (await submit.POST(request('/api/intake/submit',payload))).json();
 assert.equal(initial.created,true);assert.deepEqual(retry,{id:initial.id,created:false});
 const inbox=await (await admin.GET(request('/api/admin/intake'))).json();assert.equal(inbox.submissions.length,1);assert.equal(inbox.submissions[0].answers.name,'Ada');
 const staff=route('src/app/api/admin/intake/route.ts',{owner:false});assert.equal((await staff.POST(request('/api/admin/intake',{action:'move',id:initial.id,state:'in_progress',revision:1}))).status,200);
 const exported=await (await admin.GET(request('/api/admin/intake?submission='+initial.id))).json();assert.equal(exported.submission.answers.email,'ada@example.test');
 assert.equal((await admin.POST(request('/api/admin/intake',{action:'erase',id:initial.id}))).status,200);assert.equal((await admin.GET(request('/api/admin/intake?submission='+initial.id))).status,404);
 assert.equal((await submit.POST(request('/api/intake/submit',payload))).status,409);
});
test('unselected packages omit intake files, and a PHP kit ships the PHP twin instead of Node routes',()=>{
 const none=build('node',[]);assert.ok(!none.output.has('public/intake.html'));assert.ok(!none.output.has('src/app/api/intake/submit/route.ts'));
 // Revision 2026-11-04: PHP intake now exists (PHP twin, tests/pairs/intake-php), so the PHP kit ships it instead of refusing.
 const php=build('php',['intake']);assert.ok(php.output.has('almachaab-app/src/Growth/Intake.php')&&php.output.has('public_html/intake.html'));assert.ok(!php.output.has('src/app/api/intake/submit/route.ts'),'no Node route in a PHP kit');
});
