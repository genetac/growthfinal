// Edges of PHP intake, compared with Node request by request: sign-in, owner and origin guards, content type, body
// size, malformed JSON and smuggled fields, invalid form definitions, inbox paging, and the durable public rate cap.
import test from 'node:test';
import assert from 'node:assert/strict';
import {standaloneParity,firstDifference} from '../../helpers/standalone-parity.mjs';
import {servePhpClient} from '../../helpers/php-client-kit.mjs';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {clientIntakePhpSourceSha256} from '../../../lib/client-intake-source.generated.ts';

test('a generated PHP client serves intake through the real kit router, sessions and origin check',async t=>{
 const {call,dir}=await servePhpClient(t,['admin','intake']);
 const manifest=JSON.parse(readFileSync(join(dir,'almachaab-app/growth-client.manifest.json'),'utf8'));
 assert.deepEqual(manifest.intakeSource,{version:'standalone-intake-v1',sha256:clientIntakePhpSourceSha256},'the PHP kit records the PHP twin it ships');
 assert.match(readFileSync(join(dir,'almachaab-app/routes.php'),'utf8'),/GrowthIntakeApi::submit/);
 const form={title:'Contact',notice:'We reply to you.',published:true,fields:[{key:'name',label:'Name',kind:'text',required:true}]};
 assert.equal((await call('/api/admin/intake',{owner:false})).status,401,'sign-in required');
 assert.equal((await call('/api/admin/intake',{method:'POST',body:{action:'save-form',id:'contact',form,revision:0},headers:{origin:'http://evil.test'}})).status,403,'cross-origin refused');
 assert.equal((await call('/api/admin/intake',{method:'POST',body:{action:'save-form',id:'contact',form,revision:0}})).status,200);
 const page=await call('/intake.html',{owner:false});assert.equal(page.status,200);
 const shown=await call('/api/intake/form?id=contact',{owner:false});assert.equal(shown.body.form.title,'Contact');
 const sent=await call('/api/intake/submit',{method:'POST',owner:false,body:{formId:'contact',requestKey:'kit-token-0001',answers:{name:'Ada'}}});
 assert.deepEqual([sent.status,sent.body.created],[200,true]);
 const inbox=await call('/api/admin/intake');assert.equal(inbox.body.submissions[0].answers.name,'Ada');
 assert.equal((await call('/api/admin/intake?submission='+sent.body.id)).body.submission.state,'new');
});

const form={title:'Contact',notice:'Notice.',published:true,fields:[{key:'name',label:'Name',kind:'text',required:true}]};
test('guards, malformed requests and invalid definitions fail the same way in PHP and Node',async()=>{
 const bad=f=>({route:'adminPost',as:'owner',body:{action:'save-form',id:'c',form:f,revision:0}});
 const steps=[
  {route:'adminGet',as:'anon'},{route:'adminPost',as:'anon',body:{action:'move',id:'x',state:'new',revision:1}},
  {route:'adminPost',as:'owner',crossOrigin:true,body:{action:'save-form',id:'c',form,revision:0}},
  {route:'adminPost',as:'owner',contentType:'text/plain',body:{action:'save-form',id:'c',form,revision:0}},
  {route:'adminPost',as:'owner',raw:'{"action":'},{route:'adminPost',as:'owner',raw:'[1]'},{route:'adminPost',as:'owner',raw:'null'},
  {route:'adminPost',as:'owner',body:{action:'save-form',id:'c',form,revision:0,extra:1}},{route:'adminPost',as:'owner',body:{action:'nope',id:'c'}},
  {route:'adminPost',as:'owner',body:{action:'erase',id:7}},
  {route:'adminPost',as:'owner',raw:JSON.stringify({action:'save-form',id:'c',form:{...form,title:'x'.repeat(70_000)},revision:0})},
  bad({...form,published:true,notice:' '}),bad({...form,fields:[]}),bad({...form,fields:[form.fields[0],form.fields[0]]}),
  bad({...form,fields:[{key:'n',label:'N',kind:'select',required:false,options:['a','a']}]}),bad({...form,fields:[{key:'n',label:'N',kind:'text',required:false,options:['a']}]}),
  bad({...form,fields:[{key:'n',label:'N',kind:'checkbox',required:false,maxLength:5}]}),bad({...form,fields:[{key:'N',label:'N',kind:'text',required:false}]}),
  {route:'adminPost',as:'owner',body:{action:'save-form',id:'Bad',form,revision:0}},
  {route:'adminPost',as:'owner',body:{action:'save-form',id:'c',form,revision:-1}},
  {route:'adminPost',as:'owner',body:{action:'save-form',id:'c',form,revision:0}},
  {route:'adminGet',as:'staff',query:{before:'unknown-cursor'}},
  {route:'adminGet',as:'staff',query:{form:'missing'}},{route:'adminGet',as:'owner',query:{submission:'missing'}},
  {route:'submit',as:'anon',raw:'{"formId":"c","requestKey":"short","answers":{}}'},
  {route:'submit',as:'anon',body:{formId:'c',requestKey:'token-0001',answers:{name:'Ada'},website:'bot'}},
  {route:'submit',as:'anon',body:{formId:'c',requestKey:'token-0001',answers:['Ada']}},
  {route:'submit',as:'anon',body:{formId:'c',requestKey:'token-0001'}},
  {route:'submit',as:'anon',body:{formId:'c',requestKey:'token-0001',answers:{name:'Ada'},other:1}},
  {route:'submit',as:'anon',raw:JSON.stringify({formId:'c',requestKey:'token-0001',answers:{name:'x'.repeat(17_000)}})},
  {route:'submit',as:'anon',body:{formId:'missing',requestKey:'token-0001',answers:{name:'Ada'}}},
  {route:'adminGet',as:'staff',disabled:true},{route:'form',disabled:true,query:{id:'c'}},
 ];
 const {node,php}=await standaloneParity('intake',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.slice(0,11).map(r=>r.status),[401,401,403,415,400,400,400,400,400,400,413]);
 assert.ok(node.slice(11,20).every(r=>r.status===400),'every invalid definition is refused');
 assert.equal(node[20].status,200);assert.equal(node[21].body.code,'invalid_request');
 assert.deepEqual(node.slice(22,24).map(r=>r.status),[404,404]);
 assert.deepEqual(node.slice(24,31).map(r=>r.status),[400,400,400,400,400,413,404]);
 assert.deepEqual(node.slice(31).map(r=>r.status),[404,404]);
});

test('the inbox pages by cursor and the public cap is durable, in both runtimes',async()=>{
 const submits=Array.from({length:62},(_,i)=>({route:'submit',as:'anon',body:{formId:'c',requestKey:'token-'+String(i).padStart(4,'0'),answers:{name:'P'+i}}}));
 const steps=[{route:'adminPost',as:'owner',body:{action:'save-form',id:'c',form,revision:0}},...submits,{route:'adminGet',as:'staff'},{route:'adminGet',as:'staff',query:{before:'$63.submissions.49.id'}}];
 const {node,php}=await standaloneParity('intake',steps);
 const statuses=r=>r.slice(1,63).map(x=>x.status);
 // Node reads the wall clock (all requests in one minute); the PHP clock moves one second per step, so at most a
 // minute boundary separates them. Both must cap at 60 accepted submissions per minute and send Retry-After.
 assert.equal(statuses(node).filter(s=>s===200).length,60);assert.deepEqual(statuses(node).slice(60),[429,429]);assert.equal(node[61].retryAfter,'set');
 assert.ok(statuses(php).filter(s=>s===429).length<=2);
 assert.equal(Object.keys(node[63].body.submissions).length,50);assert.equal(Object.keys(node[64].body.submissions).length,10,'the second page');
 assert.equal(Object.keys(php[63].body.submissions).length,50);assert.ok(php[63].body.nextBefore);
});
