// Edges: deletion without a session is refused; the page offers the newsletter and loyalty parts only when those modules
// are selected (and then uses the engine's erase instead of the generated one); clients without accounts get no member
// page or member routes; and no generated member page carries the template identity.
import test from 'node:test';
import assert from 'node:assert/strict';
import {servePhpClient} from '../../helpers/php-client-kit.mjs';
import {build} from '../../helpers/standalone-crm.mjs';

test('deleting without a session is refused',async t=>{
 const {origin}=await servePhpClient(t,['admin','accounts']);
 const r=await fetch(origin+'/api/me/delete-account',{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify({confirm:true})});
 assert.equal(r.status,401);
});

test('the page follows the selected modules and carries no template identity',()=>{
 const only=build('php',['admin','accounts']),none=build('php',['admin','appointments']);
 const page=only.text('public_html/mano.html');
 assert.doesNotMatch(page,/id="newsletter"|id="loyalty"/,'no newsletter or loyalty parts without those modules');
 assert.doesNotMatch(page,/Alma Chaab|666 ?13 ?055/);
 assert.match(only.text('almachaab-app/routes.php'),/\/api\/me\/delete-account\$#', 'GrowthMemberApi::deleteAccount'/);
 assert.ok(only.output.has('almachaab-app/src/Api/GrowthMemberApi.php'));
 assert.ok(!none.output.has('public_html/mano.html'),'no member page without accounts');
 assert.doesNotMatch(none.text('almachaab-app/routes.php'),/delete-account|'#\^\/api\/auth\/me\$#'/,'no member routes without accounts');
 assert.doesNotMatch(none.text('public_html/index.html'),/href="\/mano"/);
});
