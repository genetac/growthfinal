// Generated PHP clients with accounts get a neutral member page at /mano on the kit's customer API: register, the session
// shows at /api/auth/me, sign out and in, and delete the account (accounts-only clients use the generated
// /api/me/delete-account, since there is no customer-value engine to erase). Found in the browser journey of scenario A.
import test from 'node:test';
import assert from 'node:assert/strict';
import {servePhpClient} from '../../helpers/php-client-kit.mjs';

const post=(origin,path,body,cookie)=>fetch(origin+path,{method:'POST',headers:{'content-type':'application/json',origin,...(cookie?{cookie}:{})},body:JSON.stringify(body)});
const cookieOf=r=>(r.headers.get('set-cookie')||'').split(';')[0];

test('a customer registers, signs out and in, and deletes the account on an accounts-only PHP client',async t=>{
 const {origin}=await servePhpClient(t,['admin','accounts']);
 const page=await fetch(origin+'/mano');assert.equal(page.status,200);
 const html=await page.text();assert.match(html,/<title>My account \| Sample Studio<\/title>/);assert.match(html,/\/api\/me\/delete-account/);
 const reg=await post(origin,'/api/auth/register',{name:'Test Member',email:'member.test@example.test',password:'Local-test-pass-2026'});
 assert.equal(reg.status,200);const cookie=cookieOf(reg);
 assert.equal((await fetch(origin+'/api/auth/me',{headers:{cookie}}).then(r=>r.json())).user.email,'member.test@example.test');
 assert.equal((await post(origin,'/api/auth/logout',{},cookie)).status,200);
 const login=await post(origin,'/api/auth/login',{email:'member.test@example.test',password:'Local-test-pass-2026'});
 assert.equal(login.status,200);const again=cookieOf(login);
 assert.equal((await post(origin,'/api/me/delete-account',{confirm:false},again)).status,400,'deletion needs an explicit confirmation');
 assert.equal((await post(origin,'/api/me/delete-account',{confirm:true},again)).status,200);
 assert.equal((await fetch(origin+'/api/auth/me',{headers:{cookie:again}}).then(r=>r.json())).user,null,'the old session no longer resolves');
 assert.equal((await post(origin,'/api/auth/login',{email:'member.test@example.test',password:'Local-test-pass-2026'})).status,401,'the account is gone');
});
