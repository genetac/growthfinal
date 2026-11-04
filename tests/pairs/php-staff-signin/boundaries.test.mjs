// Edges: a wrong password is refused, the page and the home page carry no template identity, PHP clients do not link a
// member page they do not ship, and Node clients keep theirs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {servePhpClient} from '../../helpers/php-client-kit.mjs';
import {build} from '../../helpers/standalone-crm.mjs';
import {setOwnerPassword,signIn} from './helpers.mjs';

test('a wrong password is refused and no session is issued',async t=>{
 const {dir,origin}=await servePhpClient(t,['admin','appointments']);setOwnerPassword(dir);
 const r=await signIn(origin,{username:'',password:'not-the-password'});
 assert.equal(r.status,401);
 const session=await fetch(origin+'/api/admin/session',{headers:r.cookie?{cookie:r.cookie}:{}}).then(x=>x.json());
 assert.equal(session.authenticated,false);
});

test('generated PHP pages carry no template identity, and only Node links a member page',()=>{
 const php=build('php',['admin','accounts','appointments']),node=build('node',['admin','accounts','appointments']);
 const admin=php.text('public_html/admin.html'),home=php.text('public_html/index.html');
 for(const text of [admin,home]){assert.doesNotMatch(text,/Alma Chaab|666 ?13 ?055/);}
 assert.ok(!php.output.has('public_html/mano.html'),'the template member page is not shipped');
 assert.doesNotMatch(home,/href="\/mano"/,'no link to a member page that does not exist');
 assert.match(node.text('src/app/page.tsx'),/href=\\?"\/mano\\?"/,'Node clients keep their member page link');
 assert.match(admin,/\[hidden\]\{display:none!important\}/,'hidden forms stay hidden');
});
