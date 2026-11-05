// Edges: a wrong password is refused, the generated PHP pages carry no template identity, and the member link points at
// a page that exists on both runtimes.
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

// Revision 2026-11-05: PHP clients with accounts now ship a neutral member page (pair php-member-page), so the home page
// links it again; the check is now that every generated PHP page is free of the template identity.
test('generated PHP pages carry no template identity, and the member link points at a page that exists',()=>{
 const php=build('php',['admin','accounts','appointments']),node=build('node',['admin','accounts','appointments']);
 const admin=php.text('public_html/admin.html'),home=php.text('public_html/index.html'),member=php.text('public_html/mano.html');
 for(const text of [admin,home,member]){assert.doesNotMatch(text,/Alma Chaab|666 ?13 ?055/);}
 assert.match(home,/href="\/mano"/);assert.match(member,/<title>My account \| Sample Studio|<title>My account \|/,'the member page is the neutral one');
 assert.match(node.text('src/app/page.tsx'),/href=\\?"\/mano\\?"/,'Node clients keep their member page link');
 assert.match(admin,/\[hidden\]\{display:none!important\}/,'hidden forms stay hidden');
});
