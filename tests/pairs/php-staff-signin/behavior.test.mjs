// Generated PHP clients get a neutral staff sign-in at /admin on the kit's own session API: the owner signs in, sees
// the selected modules' staff pages, and a staff page then works with that session. Found in the browser journey of
// acceptance scenario A: /admin and the member page were removed (they carry the template business's identity) and
// nothing replaced the sign-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import {servePhpClient} from '../../helpers/php-client-kit.mjs';
import {setOwnerPassword,signIn} from './helpers.mjs';

test('the owner signs in on the neutral page and a selected staff page works with that session',async t=>{
 const {call,dir,origin}=await servePhpClient(t,['admin','appointments','intake']);
 const page=await fetch(origin+'/admin');
 assert.equal(page.status,200);const html=await page.text();void call;
 assert.match(html,/<title>Staff sign-in \| Sample Studio<\/title>/);
 assert.match(html,/href="\/appointments-admin.html">Appointments<\/a>/);assert.match(html,/href="\/intake-admin.html">Forms and requests<\/a>/);
 const password=setOwnerPassword(dir);
 const login=await signIn(origin,{username:'',password});
 assert.deepEqual([login.status,login.body.mustChangePassword],[200,false]);
 const session=await fetch(origin+'/api/admin/session',{headers:{cookie:login.cookie}}).then(r=>r.json());
 assert.deepEqual([session.authenticated,session.role],[true,'owner']);
 const calendar=await fetch(origin+'/api/admin/appointments?from=2026-11-01T00:00:00Z&to=2026-11-08T00:00:00Z',{headers:{cookie:login.cookie}});
 assert.equal(calendar.status,200,'the staff page API accepts the session from the sign-in page');
});
