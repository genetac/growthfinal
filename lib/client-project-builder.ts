import {guardClientNodeHandlers} from './client-module-guards.ts';
import {createHash} from 'node:crypto';
import {compileClientBackbone,type ClientBackboneProfile} from './client-backbone.ts';
import {readClientZip,writeClientZip} from './client-project-zip.ts';
import {clientDesigns} from './client-designs.ts';
import {guardNodeEngagement,guardPhpEngagement,guardGeneralNodeRuntime,guardGeneralNodeLoyalty,guardGeneralPhpRuntime,guardGeneralPhpLoyalty,nodeModuleGuardSource,phpEngagementMethods} from './client-engagement-guards.ts';
import {customerDirectoryPage,nodeContactsRoute,phpContactsApi} from './client-project-crm.ts';
import {nodePipelineStore,nodePipelineRoute,pipelinePage} from './client-project-pipeline.ts';
import {clientEngagementOverlay,clientEngagementOverlayDigest} from './client-engagement-overlay.generated.ts';
import {clientIntakeSources,clientIntakeSourceSha256,clientIntakePhpSources,clientIntakePhpSourceSha256} from './client-intake-source.generated.ts';
import {clientAppointmentsSources,clientAppointmentsSourceSha256,clientAppointmentsPhpSources,clientAppointmentsPhpSourceSha256} from './client-appointments-source.generated.ts';
import {clientModuleKernelFiles,clientModulePhpKernelFiles,clientModulePackSources} from './client-module-packs.generated.ts';
import {clientModulePackMeta,clientModuleKernelSha256,clientModulePhpKernelSha256} from './client-module-packs-meta.generated.ts';

const encode=new TextEncoder(),decode=new TextDecoder(),escape=(value:string)=>value.replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]!));
const literal=(value:unknown)=>JSON.stringify(value).replace(/</g,'\\u003c');
function scopeEngagementReview(source:string,enabled:string[]){
 if(!source.includes('</head>'))throw Error('Review the changed customer value page before generating a client kit.');
 const hidden=[...(!enabled.includes('crm')?['review','merge','svc','mail']:[]),...(!enabled.includes('loyalty')?['launch','attention','cover','vouchers','manual','orders','words','tiers','refer','liab','boot']:[])];
 const css=hidden.map(id=>`section[aria-labelledby="h-${id}"]`).join(',');
 return css?source.replace('</head>',`<style>${css}{display:none}</style></head>`):source;
}
/** Staff pages of the selected modules, for the PHP sign-in page. */
function staffLinks(enabled:string[],packs:{id:string;label:string}[]):{href:string;label:string}[]{
 return [...(enabled.includes('appointments')?[{href:'/appointments-admin.html',label:'Appointments'}]:[]),...(enabled.includes('intake')?[{href:'/intake-admin.html',label:'Forms and requests'}]:[]),
  ...(enabled.includes('crm')?[{href:'/customer-directory.html',label:'Customers'}]:[]),...packs.map(pack=>({href:'/growth-console.html?module='+encodeURIComponent(pack.id),label:pack.label}))];
}
/** A neutral staff sign-in for PHP clients on the kit's session API (owner password or staff username), including the
 * required first password change, then links to the client's module pages. No business identity from the template. */
function phpStaffSignInPage(title:string,css:string,links:{href:string;label:string}[]):string{
 const esc=(v:string)=>v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
 const list=links.map(l=>`<li><a href="${esc(l.href)}">${esc(l.label)}</a></li>`).join('');
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Staff sign-in | ${title}</title><style>${css}
.staff [hidden]{display:none!important}.staff{max-width:420px;margin:48px auto;padding:0 16px;box-sizing:border-box}.staff form{display:grid;gap:10px;margin:16px 0}.staff label{display:grid;gap:4px}.staff input{width:100%;box-sizing:border-box;padding:10px;border:1px solid #bbb;border-radius:6px;font:inherit}.staff button{padding:10px 14px;border-radius:6px;border:0;background:#2f4a3a;color:#fff;font:inherit;cursor:pointer}.staff [role=status]{min-height:1.4em}.staff ul{padding-left:18px;line-height:1.9}</style></head>
<body><main class="staff"><a href="/">← ${title}</a><h1>Staff sign-in</h1><p id="status" role="status" aria-live="polite"></p>
<form id="login"><label>Username <small>(leave empty for the owner)</small><input name="username" autocomplete="username"></label><label>Password<input name="password" type="password" required autocomplete="current-password"></label><button>Sign in</button></form>
<form id="change" hidden><p>Choose a new password before continuing (12–200 characters).</p><label>Current password<input name="current" type="password" required autocomplete="current-password"></label><label>New password<input name="next" type="password" required minlength="12" maxlength="200" autocomplete="new-password"></label><button>Change password</button></form>
<section id="signed" hidden><p id="who"></p><ul>${list||'<li>No staff pages are selected for this client.</li>'}</ul><button id="out" type="button">Sign out</button></section></main>
<script>
const $=id=>document.getElementById(id),say=t=>{$('status').textContent=t;};
async function api(path,method,body){const r=await fetch(path,{method,credentials:'same-origin',headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||('Request failed ('+r.status+')'));return j;}
let staffUser=false;
async function refresh(){const s=await api('/api/admin/session','GET');$('login').hidden=s.authenticated||s.mustChangePassword;$('change').hidden=!s.mustChangePassword;$('signed').hidden=!s.authenticated;if(s.authenticated)$('who').textContent='Signed in'+(s.name?' as '+s.name:'')+(s.role?' ('+s.role+')':'')+'.';}
$('login').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),username=String(f.get('username')||'').trim();staffUser=!!username;try{say('Signing in…');await api('/api/admin/login','POST',{username,password:String(f.get('password'))});e.target.reset();say('');await refresh();}catch(err){say(err.message);}};
$('change').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),current=String(f.get('current')),next=String(f.get('next'));try{if(staffUser)await api('/api/admin/staff','PUT',{action:'password',current,password:next});else await api('/api/admin/settings','PUT',{key:'password',current,next});e.target.reset();say('Password changed. Sign in again with the new password.');await api('/api/admin/logout','POST',{});await refresh();}catch(err){say(err.message);}};
$('out').onclick=async()=>{await api('/api/admin/logout','POST',{}).catch(()=>{});say('Signed out.');await refresh();};
refresh().catch(()=>say('The sign-in service is unavailable.'));
</script></body></html>`;
}
/** A neutral member page for PHP clients on the kit's customer API: sign-in and registration, the newsletter switch (CRM),
 * the loyalty card and joining (loyalty), account deletion and sign-out. No business identity from the template. */
/** Account deletion for PHP clients without the customer-value engine (no CRM or loyalty records to erase): the member's
 * own User row is deleted, which cascades to linked sign-in providers, loyalty profile and push subscriptions and clears
 * the link on any orders; the signed session cookie then no longer resolves. */
const phpMemberDeleteApi=`<?php
declare(strict_types=1);
namespace Alma\\Api;
use Alma\\{Db,Http,HttpError,UserAuth};
/** Generated: POST /api/me/delete-account { confirm: true } for clients without the customer-value engine. */
final class GrowthMemberApi {
 public static function deleteAccount(): void {
  $user=UserAuth::current() ?? throw new HttpError(401,'unauthorized');
  $b=Http::json(true);
  if(($b['confirm'] ?? false)!==true) throw new HttpError(400,'Confirm the deletion.');
  Db::tx(function() use ($user) {
   Db::exec('DELETE FROM PushSubscription WHERE userId = ?',[$user['id']]);
   Db::exec('DELETE FROM Account WHERE userId = ?',[$user['id']]);
   Db::exec('UPDATE "Order" SET userId = NULL WHERE userId = ?',[$user['id']]);
   Db::exec('DELETE FROM "User" WHERE id = ?',[$user['id']]);
  });
  UserAuth::logout();
  Http::ok(['ok'=>true]);
 }
}
`;
function phpMemberPage(title:string,css:string,features:{crm:boolean;loyalty:boolean}):string{
 const eraseUrl=features.crm||features.loyalty?'/api/me/erase':'/api/me/delete-account';
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>My account | ${title}</title><style>${css}
.member [hidden]{display:none!important}.member{max-width:460px;margin:48px auto;padding:0 16px;box-sizing:border-box}.member form,.member section{display:grid;gap:10px;margin:16px 0}.member label{display:grid;gap:4px}.member label.check{display:flex;gap:8px;align-items:flex-start}.member input:not([type=checkbox]){width:100%;box-sizing:border-box;padding:10px;border:1px solid #bbb;border-radius:6px;font:inherit}.member button{padding:10px 14px;border-radius:6px;border:0;background:#2f4a3a;color:#fff;font:inherit;cursor:pointer}.member button.quiet{background:transparent;color:#2f4a3a;border:1px solid #2f4a3a}.member [role=status]{min-height:1.4em}.member .card{border:1px solid #d8d8d0;border-radius:8px;padding:12px}</style></head>
<body><main class="member"><a href="/">← ${title}</a><h1>My account</h1><p id="status" role="status" aria-live="polite"></p>
<section id="guest" hidden><form id="login"><h2>Sign in</h2><label>Email<input name="email" type="email" required autocomplete="email"></label><label>Password<input name="password" type="password" required autocomplete="current-password"></label><button>Sign in</button></form>
<form id="register"><h2>Create an account</h2><label>Name<input name="name" required maxlength="80" autocomplete="name"></label><label>Email<input name="email" type="email" required autocomplete="email"></label><label>Password <small>(at least 8 characters)</small><input name="password" type="password" required minlength="8" autocomplete="new-password"></label><button>Create account</button></form></section>
<section id="account" hidden><p id="who"></p>${features.crm?`<div class="card"><h2>Newsletter</h2><label class="check"><input id="newsletter" type="checkbox"> Send me the newsletter by email</label></div>`:''}${features.loyalty?`<div class="card" id="loyalty"><h2>Loyalty</h2><p id="loyalty-state"></p><form id="enrol" hidden><p id="terms"></p><label class="check"><input name="consent" type="checkbox" required> I agree to the loyalty terms</label><label class="check"><input name="adult" type="checkbox" required> I am 18 or older</label><button>Join</button></form></div>`:''}
<div class="card"><h2>Delete my account</h2><p>This removes your account and personal details from this business. It cannot be undone.</p><label class="check"><input id="erase-confirm" type="checkbox"> I understand</label><button id="erase" type="button" class="quiet">Delete my account</button></div><button id="out" type="button">Sign out</button></section></main>
<script>
const $=id=>document.getElementById(id),say=t=>{$('status').textContent=t;};
async function api(path,method,body){const r=await fetch(path,{method,credentials:'same-origin',headers:body?{'content-type':'application/json'}:{},body:body?JSON.stringify(body):undefined});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||('Request failed ('+r.status+')'));return j;}
async function loyalty(){const el=$('loyalty');if(!el)return;try{const v=await api('/api/me/loyalty','GET');$('enrol').hidden=!v.needsEnrolment;$('terms').textContent=v.terms||'';
 $('loyalty-state').textContent=!v.enabled?'The loyalty programme is not running yet.':v.profile?('Points: '+v.profile.points+(v.stampGoal?' · Stamps: '+v.profile.stamps+' of '+v.stampGoal:'')):'You have not joined yet.';}catch(e){$('loyalty-state').textContent=e.message;}}
async function refresh(){const me=await api('/api/auth/me','GET');$('guest').hidden=!!me.user;$('account').hidden=!me.user;if(!me.user)return;
 $('who').textContent='Signed in as '+(me.user.name||me.user.email)+'.';const n=$('newsletter');if(n){try{n.checked=(await api('/api/me/newsletter','GET')).subscribed;}catch(e){n.disabled=true;}}await loyalty();}
$('login').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);try{await api('/api/auth/login','POST',{email:String(f.get('email')),password:String(f.get('password'))});e.target.reset();say('');await refresh();}catch(err){say(err.message);}};
$('register').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);try{await api('/api/auth/register','POST',{name:String(f.get('name')),email:String(f.get('email')),password:String(f.get('password'))});e.target.reset();say('Account created.');await refresh();}catch(err){say(err.message);}};
const nl=$('newsletter');if(nl)nl.onchange=async()=>{try{await api('/api/me/newsletter','POST',{subscribe:nl.checked});say(nl.checked?'Subscribed.':'Unsubscribed.');}catch(err){nl.checked=!nl.checked;say(err.message);}};
const en=$('enrol');if(en)en.onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);try{await api('/api/me/loyalty/enrol','POST',{consent:f.get('consent')==='on',adult:f.get('adult')==='on'});say('You joined the loyalty programme.');await loyalty();}catch(err){say(err.message);}};
$('erase').onclick=async()=>{if(!$('erase-confirm').checked){say('Tick the box to confirm.');return;}try{await api('${eraseUrl}','POST',{confirm:true});await api('/api/auth/logout','POST',{}).catch(()=>{});say('Your account was deleted.');await refresh();}catch(err){say(err.message);}};
$('out').onclick=async()=>{await api('/api/auth/logout','POST',{}).catch(()=>{});say('Signed out.');await refresh();};
refresh().catch(()=>say('The account service is unavailable.'));
</script></body></html>`;
}
type ScheduledPackJob={module:string;command:string;every:string;purpose:string;env:Readonly<Record<string,string>>};
/** Node cron entry point: runs the enabled packs' scheduled commands through the kernel scheduler. */
function nodeScheduleSource(jobs:ScheduledPackJob[]):string{
 const list=jobs.map(j=>`{module:${JSON.stringify(j.module)},command:${JSON.stringify(j.command)},env:${JSON.stringify(j.env)},load:()=>import('../src/lib/growth-${j.module}-api')}`).join(',\n ');
 return `#!/usr/bin/env node
// Generated by the Growth OS builder. Run from the host's cron, from the installed kit folder:
${jobs.map(j=>`//   every ${j.every}: ${j.module} ${j.command} — ${j.purpose}`).join('\n')}
//   node --import tsx scripts/growth-schedule.mts
// Body fields come from these environment variables when set: ${[...new Set(jobs.flatMap(j=>Object.values(j.env)))].join(', ')||'none'}.
import {existsSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');process.chdir(root);
if(existsSync(resolve(root,'.env.local')))process.loadEnvFile(resolve(root,'.env.local'));
await import('../src/lib/growth-integrations');
const {clientModuleEnabled}=await import('../src/lib/growth-modules');
const {runScheduled}=await import('../src/lib/growth-kernel-schedule');
const report=await runScheduled([
 ${list}
] as never,{enabled:clientModuleEnabled,env:process.env});
// UE bridge: deliver queued events when GROWTH_UE_MODE=CONNECTED. A UE outage only delays delivery; it never fails the run.
let ue:unknown;
try{const {deliverUeOutbox}=await import('../src/lib/growth-kernel-bridge');const {moduleDatabase}=await import('../src/lib/growth-kernel-runtime');ue=await deliverUeOutbox(moduleDatabase(),{env:process.env});}
catch(e){ue={error:e instanceof Error?e.message:String(e)};}
// UE bridge: a health snapshot (counts and times only) after delivery; failure to send never fails the run.
let ueHealth:unknown;
try{const {reportUeHealth}=await import('../src/lib/growth-kernel-bridge');const {moduleDatabase}=await import('../src/lib/growth-kernel-runtime');ueHealth=await reportUeHealth(moduleDatabase(),{scheduled:report,delivery:ue},{env:process.env});}
catch(e){ueHealth={sent:false,error:e instanceof Error?e.message:String(e)};}
console.log(JSON.stringify({...report,ue,ueHealth},null,2));
if(!report.ok)process.exitCode=1;
`;
}
/** PHP cron entry point (php ~/almachaab-app/growth-schedule.php): the same jobs through the PHP packs. */
function phpScheduleSource(jobs:ScheduledPackJob[]):string{
 const list=jobs.map(j=>`['module'=>${JSON.stringify(j.module)},'command'=>${JSON.stringify(j.command)},'env'=>[${Object.entries(j.env).map(([f,v])=>`${JSON.stringify(f)}=>${JSON.stringify(v)}`).join(',')}]]`).join(',\n ');
 return `<?php
// Generated by the Growth OS builder. cPanel cron, without HTTP or secrets in URLs:
${jobs.map(j=>`//   every ${j.every}: php ~/almachaab-app/growth-schedule.php  (${j.module} ${j.command} — ${j.purpose})`).join('\n')}
declare(strict_types=1);
if(PHP_SAPI!=='cli'){http_response_code(404);exit;}
require __DIR__.'/bootstrap.php';
class_exists(\\Alma\\Growth\\Route::class);
$jobs=[
 ${list}
];
$results=[];$ok=true;
foreach($jobs as $job){
 if(!\\Alma\\GrowthModules::enabled($job['module'])){$results[]=['module'=>$job['module'],'command'=>$job['command'],'skipped'=>'The module is not enabled for this client.'];continue;}
 try{
  [$contract,$pack]=\\Alma\\Growth\\Route::load($job['module']);
  if(!isset($pack['commands'][$job['command']]))throw new RuntimeException('Unknown scheduled command.');
  if(!empty($contract['commands'][$job['command']]['owner']))throw new RuntimeException('Owner commands are never scheduled.');
  $body=['action'=>$job['command']];foreach($job['env'] as $field=>$name){$v=getenv($name);if($v!==false&&$v!=='')$body[$field]=$v;}
  $store=\\Alma\\Growth\\Runtime::store($job['module'],$pack['store']);
  $now=\\Alma\\Growth\\V::isoMs((int)floor(microtime(true)*1000));
  $results[]=['module'=>$job['module'],'command'=>$job['command'],'result'=>($pack['commands'][$job['command']])(['store'=>$store,'actor'=>'scheduler','now'=>$now,'owner'=>false],$body)];
 }catch(\\Throwable $e){$ok=false;$results[]=['module'=>$job['module'],'command'=>$job['command'],'error'=>$e->getMessage()];}
}
// UE bridge: deliver queued events when GROWTH_UE_MODE=CONNECTED. A UE outage only delays delivery; it never fails the run.
try{$ue=\\Alma\\Growth\\UeBridge::deliver(\\Alma\\Growth\\Runtime::pdo(\\Alma\\Growth\\Runtime::file()));}catch(\\Throwable $e){$ue=['error'=>$e->getMessage()];}
// UE bridge: a health snapshot (counts and times only) after delivery; failure to send never fails the run.
try{$ueHealth=\\Alma\\Growth\\UeBridge::reportHealth(\\Alma\\Growth\\Runtime::pdo(\\Alma\\Growth\\Runtime::file()),['scheduled'=>['results'=>$results],'delivery'=>$ue]);}catch(\\Throwable $e){$ueHealth=['sent'=>false,'error'=>$e->getMessage()];}
echo json_encode(['ok'=>$ok,'results'=>$results,'ue'=>$ue,'ueHealth'=>$ueHealth],JSON_PRETTY_PRINT|JSON_UNESCAPED_SLASHES|JSON_UNESCAPED_UNICODE),"\\n";
exit($ok?0:1);
`;
}
export function buildClientProject(template:Uint8Array,input:{profile:ClientBackboneProfile;identity:{phone:string;address:string;email?:string;mapsUrl?:string};evidenceHash:string;pageBriefs:unknown[]}) {
 const plan=compileClientBackbone(input.profile),profile=plan.profile,design=clientDesigns.find(row=>row.id===profile.designId);
 if(plan.blockers.length)throw Error(plan.blockers.map(row=>row.message).join(' '));
 if(plan.missingInputs.length||!design)throw Error('Complete the client origin, locale, time zone, currency and design before generating source.');
 const files=readClientZip(template),originalFiles=new Map(files),node=profile.runtime==='node';
 if(files.has('CLIENT-SOURCE-CHANGES.json'))throw Error('A generated client is not a supported source template.');
 const enabled=plan.modules.map(row=>row.id),packs=clientModulePackMeta.filter(pack=>(enabled as string[]).includes(pack.id)),customerValue=enabled.includes('crm')||enabled.includes('loyalty'),manifest={schemaVersion:1,profile,enabledModules:enabled,identity:input.identity,evidenceHash:input.evidenceHash,design,adminSections:plan.adminSections,pageBriefs:input.pageBriefs,sourceTemplateSha256:createHash('sha256').update(template).digest('hex'),...(customerValue?{engagementOverlay:{version:'merged-contact-privacy-v1',sha256:clientEngagementOverlayDigest}}:{}),...(enabled.includes('intake')?{intakeSource:{version:'standalone-intake-v1',sha256:profile.runtime==='php'?clientIntakePhpSourceSha256:clientIntakeSourceSha256}}:{}),...(enabled.includes('appointments')?{appointmentsSource:{version:'standalone-appointments-v1',sha256:profile.runtime==='php'?clientAppointmentsPhpSourceSha256:clientAppointmentsSourceSha256}}:{}),...(packs.length?{moduleKernel:{sha256:node?clientModuleKernelSha256:clientModulePhpKernelSha256},modulePacks:Object.fromEntries(packs.map(pack=>[pack.id,{version:pack.version,sha256:pack.sha256}]))}:{}),state:'staging-source',providersVerified:false,launchApproved:false};
 if(enabled.includes('crm')||enabled.includes('loyalty')){
  const required=node?['public/engagement-review.html','src/lib/engagement-runtime.ts','src/lib/loyalty.ts','src/lib/engagement/adapters/sqlite/store.ts','src/lib/engagement/adapters/sqlite/contacts.ts','src/lib/kit-capabilities.json']:['public_html/engagement-review.html','almachaab-app/src/Engagement/Runtime.php','almachaab-app/src/Engagement/Store.php','almachaab-app/src/Engagement/ContactStore.php','almachaab-app/src/Engagement/schema.sql','almachaab-app/src/Engagement/kit-capabilities.json','almachaab-app/src/Loyalty.php'];
  if(required.some(name=>!files.has(name)))throw Error('The selected kit is missing required customer-value files; rebuild its runtime adapter first.');
 }
 const set=(name:string,value:string)=>files.set(name,encode.encode(value));
 if(customerValue){
  for(const [path,overlay] of Object.entries(clientEngagementOverlay[node?'node':'php'])){
   const prior=files.get(path);if(!prior)throw Error('The selected kit is missing an engagement privacy source file: '+path);
   const sha=createHash('sha256').update(prior).digest('hex');
   if(sha!==overlay.baseSha256&&sha!==overlay.contentSha256)throw Error('The selected engagement source has changed; review the privacy overlay before generating a client kit: '+path);
   set(path,overlay.source);
  }
 }
 const manifestHash=createHash('sha256').update(JSON.stringify(manifest)).digest('hex');
 set('growth-client.manifest.json',JSON.stringify(manifest,null,2)+'\n');
 const brand={name:profile.displayName,tagline:[profile.market.city,profile.market.country].filter(Boolean).join(', '),phone:input.identity.phone,phoneDisplay:input.identity.phone,email:input.identity.email||'',address:input.identity.address,mapsUrl:input.identity.mapsUrl||'',woltUrl:'',boltFoodUrl:'',facebookUrl:'',legalName:'',companyCode:''};
 const sqlValue=(value:unknown)=>"'"+JSON.stringify(value).replaceAll("'","''")+"'",seedPath=node?'db/seed.sql':'almachaab-app/data/seed.sql';
 // Start every client with empty catalog/content and unique owner setup. The
 // original reference kit remains separately downloadable and unchanged.
 const seed=decode.decode(files.get(seedPath));
 set(seedPath,seed+`\nBEGIN;\nDELETE FROM MenuItem; DELETE FROM Category; DELETE FROM Media; DELETE FROM Article; DELETE FROM Reward; DELETE FROM Location;\nDELETE FROM Setting WHERE key LIKE 'cms:%' OR key IN ('content','managed-content-v1','visual-cms-v1','owner-content-v1');\nUPDATE Setting SET value=${sqlValue(brand)} WHERE key='site';\nUPDATE Setting SET value='{}' WHERE key='hours';
INSERT OR REPLACE INTO Setting(key,value,updatedAt) VALUES('rating','{"mode":"manual","score":0,"count":0,"placesApiKey":"","placesPlaceId":"","note":"Not measured for this client."}',CURRENT_TIMESTAMP);
INSERT OR REPLACE INTO Setting(key,value,updatedAt) VALUES('content','{}',CURRENT_TIMESTAMP);
INSERT OR REPLACE INTO Setting(key,value,updatedAt) VALUES('pickup','{"enabled":${enabled.includes('pickup')},"leadMinutes":30,"slotMinutes":30,"maxDaysAhead":7}',CURRENT_TIMESTAMP);
INSERT OR REPLACE INTO Setting(key,value,updatedAt) VALUES('email','{"enabled":false,"host":"","port":465,"secure":true,"user":"","pass":"","from":"","notifyEmail":""}',CURRENT_TIMESTAMP);
INSERT OR REPLACE INTO Setting(key,value,updatedAt) VALUES('orders','{"prefix":"CL","nextNumber":1}',CURRENT_TIMESTAMP);\nUPDATE Settings SET restaurantName='${profile.displayName.replaceAll("'","''")}',currency='${profile.market.currency}',isOpen=0;\nINSERT OR REPLACE INTO Setting(key,value,updatedAt) VALUES('growth-client-profile',${sqlValue(manifest)},CURRENT_TIMESTAMP);\nCOMMIT;\n`);
 const title=escape(profile.displayName),market=escape(brand.tagline),body=`<main class="growth-client-site"><header><a href="/">${title}</a><nav><a href="#business">Business</a><a href="#contact">Contact</a>${enabled.includes('accounts')?'<a href="/mano">My account</a>':''}${enabled.includes('crm')?'<a href="/customer-directory.html">Customers</a>':''}${enabled.includes('intake')?'<a href="/intake-admin.html">Request inbox</a>':''}${enabled.includes('appointments')?'<a href="/appointments-admin.html">Appointments</a>':''}${packs.map(pack=>'<a href="/growth-console.html?module='+pack.id+'">'+escape(pack.adminLabel)+'</a>').join('')}<a href="/admin">Team access</a></nav></header><section class="client-hero"><span>${market}</span><h1>${title}</h1><p>Information from the confirmed business profile. Review the contact details and complete your content before launch.</p><a class="client-cta" href="#contact">Get in touch ↗</a></section><section id="business"><small>THE BUSINESS</small><h2>Local information, in one place.</h2><p>${escape(input.identity.address||brand.tagline)}</p></section><section id="contact"><small>CONTACT</small><h2>Start a conversation.</h2>${input.identity.phone?`<p><a href="tel:${escape(input.identity.phone.replace(/[^+0-9]/g,''))}">${escape(input.identity.phone)}</a></p>`:''}${input.identity.email?`<p><a href="mailto:${escape(input.identity.email)}">${escape(input.identity.email)}</a></p>`:''}${enabled.includes('intake')?'<p><a href="/intake.html">Send a request</a></p>':''}${enabled.includes('appointments')?'<p><a href="/appointments.html">Book an appointment</a></p>':''}${packs.filter(pack=>pack.publicLabel).map(pack=>'<p><a href="/growth-console.html?module='+pack.id+'&amp;mode=public">'+escape(pack.publicLabel as string)+'</a></p>').join('')}</section><footer>${title} · ${market}<p>Staging draft · owner review required</p></footer></main>`;
 const css=`.growth-client-site{--accent:${design.accent};color:#252923;background:${design.background};font:17px/1.65 system-ui;margin:0;min-height:100vh}.growth-client-site header,.growth-client-site section,.growth-client-site footer{max-width:1160px;margin:auto;padding:48px 7%}.growth-client-site header{display:flex;justify-content:space-between;gap:24px;border-bottom:1px solid #0002}.growth-client-site nav{display:flex;gap:24px;flex-wrap:wrap}.growth-client-site a{color:inherit}.growth-client-site h1{font:clamp(48px,8vw,104px)/1.05 Georgia,serif;letter-spacing:-.05em;max-width:900px;margin:25px 0}.growth-client-site h2{font:clamp(30px,4vw,52px)/1.15 Georgia,serif;letter-spacing:-.03em}.growth-client-site .client-hero{padding-top:100px;padding-bottom:100px}.growth-client-site p{max-width:620px;color:#4c554f}.growth-client-site .client-cta{display:inline-block;background:var(--accent);color:white;padding:14px 26px;border-radius:40px;text-decoration:none;margin-top:20px}.growth-client-site small,.growth-client-site span{font-size:12px;letter-spacing:.13em;text-transform:uppercase}.growth-client-site footer{border-top:1px solid #0002;font-size:13px}@media(max-width:650px){.growth-client-site header{display:block;padding:24px}.growth-client-site nav{margin-top:20px;gap:15px;font-size:13px}.growth-client-site section{padding:40px 24px}.growth-client-site .client-hero{padding-top:65px;padding-bottom:65px}}`;
 if(node){
  set('src/app/api/health/route.ts',`import {db} from '@/lib/db';\nexport const dynamic='force-dynamic';\nexport async function GET(){try{await db.$queryRaw\`SELECT 1\`;return Response.json({ok:true,manifestHash:${literal(manifestHash)}},{headers:{'Cache-Control':'no-store'}});}catch{return Response.json({ok:false},{status:503});}}\n`);
  // Remove reference public pages; retain authenticated admin, account and API code.
  for(const name of [...files.keys()])if(name.startsWith('src/app/')&&!/^src\/app\/(api|admin|mano|virtuve|auth|login|register)(\/|$)/.test(name)&&/\/(page|layout)\.tsx$/.test(name))files.delete(name);
  const settingsSource=decode.decode(files.get('src/lib/settings.ts'));
  set('src/lib/settings.ts',settingsSource.replace('// ---------- Reader ----------',`Object.assign(DEFAULTS,{site:${literal(brand)},hours:{},rating:{mode:'manual',score:0,count:0,placesApiKey:'',placesPlaceId:'',note:'Not measured for this client.'},content:{}});\n// ---------- Reader ----------`));
  const siteApi=decode.decode(files.get('src/app/api/site/route.ts'));
  set('src/app/api/site/route.ts',siteApi.replace('settings: publicSettings(s)','settings: {...publicSettings(s),content:{}}').replace('categories: activeCats',`categories: ${enabled.includes('menu')?'activeCats':'[]'}`));
  set('src/app/page.tsx',`export const metadata={title:${literal(profile.displayName+' | '+brand.tagline)},description:${literal(profile.displayName+' · '+brand.tagline)}};\nexport default function Home(_props?:unknown){return <div dangerouslySetInnerHTML={{__html:${literal(body)}}}/>;}\n`);
  set('src/app/layout.tsx',`import './globals.css';\nimport './growth-client.css';\nexport default function Layout({children}:{children:React.ReactNode}){return <html lang=${literal(profile.market.locale)}><body>{children}</body></html>;}\n`);set('src/app/growth-client.css',css);
  set('src/app/robots.ts',`export default function robots(){return {rules:{userAgent:'*',disallow:'/'},sitemap:${literal(profile.origin+'/sitemap.xml')}}}\n`);
  set('src/app/sitemap.ts',`export default function sitemap(){return [{url:${literal(profile.origin)},lastModified:new Date()}]}\n`);
  set('src/lib/growth-modules.ts',nodeModuleGuardSource(enabled));
  if(enabled.includes('intake')){
   for(const [name,source] of Object.entries(clientIntakeSources)){if(files.has(name))throw Error('The selected kit already has an intake source file; review it before generation: '+name);set(name,source);}
  }
  // The Node module kernel serves the packs and the standalone intake and appointments stores; it is installed once.
  if(packs.length||enabled.includes('intake')||enabled.includes('appointments')){
   for(const [name,source] of Object.entries(clientModuleKernelFiles)){if(files.has(name))throw Error('The selected kit already has a module kernel file; review it before generation: '+name);set(name,source);}
   for(const pack of packs)for(const [name,source] of Object.entries(clientModulePackSources[pack.id].files)){if(files.has(name))throw Error('The selected kit already has a '+pack.id+' source file; review it before generation: '+name);set(name,source);}
   // Selected partner packs are set up on first need (setIntegrationInit), so a fresh installation never depends on
   // someone opening each module first. Every pack route imports this file.
   set('src/lib/growth-integrations.ts',`/** Generated: the selected module packs, set up on first need by optional integrations. */\nimport {setIntegrationInit} from './growth-kernel';\n${packs.map((pack,i)=>`import {store as s${i}} from './growth-${pack.id}-api';`).join('\n')}\nconst stores:Record<string,()=>unknown>={${packs.map((pack,i)=>`${JSON.stringify(pack.id)}:s${i}`).join(',')}};\nsetIntegrationInit(module=>{stores[module]?.();});\n`);
   // Scheduled pack commands: one cron entry point, `node --import tsx scripts/growth-schedule.mts`.
   const jobs=packs.flatMap(pack=>pack.scheduled.map(job=>({...job,module:pack.id})));
   if(jobs.length)set('scripts/growth-schedule.mts',nodeScheduleSource(jobs));
  }
  if(enabled.includes('appointments')){
   for(const [name,source] of Object.entries(clientAppointmentsSources)){if(files.has(name))throw Error('The selected kit already has an appointments source file; review it before generation: '+name);set(name,source);}
  }
  if(profile.vertical==='general'&&(enabled.includes('crm')||enabled.includes('loyalty'))){
   const runtimePath='src/lib/engagement-runtime.ts',loyaltyPath='src/lib/loyalty.ts';
   if(!files.has(runtimePath)||!files.has(loyaltyPath))throw Error('This client kit does not include the customer value runtime.');
   set(runtimePath,guardGeneralNodeRuntime(decode.decode(files.get(runtimePath))));set(loyaltyPath,guardGeneralNodeLoyalty(decode.decode(files.get(loyaltyPath))));
  }
  if(enabled.includes('crm')){
   set('src/app/api/admin/crm/contacts/route.ts',nodeContactsRoute);
   set('src/lib/growth-crm-pipeline.ts',nodePipelineStore);
   set('src/app/api/admin/crm/pipeline/route.ts',nodePipelineRoute);
   set('public/crm-pipeline.html',pipelinePage);
   const link='</main><script>',directory=customerDirectoryPage.replace(link,'<p><a href="/crm-pipeline.html">Sales pipeline</a></p>'+link);
   if(directory===customerDirectoryPage)throw Error('Review the changed customer directory before adding the pipeline link.');
   set('public/customer-directory.html',directory);
   const operationsPath='src/lib/engagement-operations.ts',operations=files.get(operationsPath);
   if(!operations)throw Error('The customer pipeline requires the owner access-request export.');
   const source=decode.decode(operations),marker='    generatedAt: new Date().toISOString(), generatedBy: by, business: process.env.SITE_URL || "", data, orders,';
   if(!source.includes(marker))throw Error('Review the changed access-request export before adding the customer pipeline.');
   set(operationsPath,"import {CrmPipeline} from './growth-crm-pipeline';\n"+source.replace(marker,'    crmPipeline: new CrmPipeline(engine).exportContact(survivor),\n'+marker));
  }
  if((enabled.includes('crm')||enabled.includes('loyalty'))&&files.has('public/engagement-review.html'))set('public/engagement-review.html',scopeEngagementReview(decode.decode(files.get('public/engagement-review.html')),enabled));
  const engagementPath='src/app/api/admin/engagement/route.ts';
  if((enabled.includes('crm')||enabled.includes('loyalty'))&&!files.has(engagementPath))throw Error('This client kit does not include the customer value runtime.');
  if(files.has(engagementPath))set(engagementPath,guardNodeEngagement(decode.decode(files.get(engagementPath))));
  const rules=[[/\/checkout\/|\/payments\//,'payments'],[/\/auth\/.*(google|facebook|telegram|social-config)/,'social-login'],[/\/recommendations\//,'recommendations'],[/\/(?:me|admin)\/loyalty\/|\/me\/redeem\//,'loyalty'],[/\/admin\/crm\/|\/admin\/customers\//,'crm'],[/\/cron\/(?:campaigns|winback)\//,'crm'],[/\/cron\/engagement-reconcile\//,'loyalty'],[/\/cron\/retention\/|\/me\/erase\//,'customer-value'],[/\/me\/newsletter\//,'crm'],[/\/me\/push\//,'push'],[/\/(?:admin\/)?(orders|track)\//,'orders'],[/\/(?:auth|me)\//,'accounts'],[/\/admin\/menu\//,'menu'],[/\/admin\/locations\//,'locations'],[/\/admin\/ai\//,'site-ai'] ] as const;
  for(const [name,bytes] of [...files])if(name.startsWith('src/app/api/')&&name.endsWith('/route.ts')){
   const rule=rules.find(([regex])=>regex.test(name));if(!rule)continue;
   set(name,guardClientNodeHandlers(name,decode.decode(bytes),rule[1]));
  }
 }else{
  for(const name of [...files.keys()])if(name.startsWith('public_html/')&&name.endsWith('.html')&&!/^public_html\/(admin|mano|virtuve)\//.test(name)&&!(name==='public_html/engagement-review.html'&&(enabled.includes('crm')||enabled.includes('loyalty'))))files.delete(name);
  set('public_html/index.html',`<!doctype html><html lang="${escape(profile.market.locale)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${title} | ${market}</title><link rel="canonical" href="${escape(profile.origin)}"><style>${css}</style></head><body>${body}</body></html>`);
  // The template's exported admin and member pages carry the reference business's name and phone, so they are not shipped;
  // staff sign in on this neutral page (the kit's own session API) and continue to the client's module pages.
  // The same reason applies to the exported member page: PHP clients with accounts get a neutral one on the kit's customer API.
  if(enabled.includes('accounts')){
   set('public_html/mano.html',phpMemberPage(title,css,{crm:enabled.includes('crm'),loyalty:enabled.includes('loyalty')}));
   const routesPath='almachaab-app/routes.php',routes=decode.decode(files.get(routesPath));
   if(!routes.includes("'#^/api/auth/me$#'"))set(routesPath,routes.trimEnd()+`\n// Member page session (generated)\nR::add('GET', '#^/api/auth/me$#', 'PublicApi::me');\n`);
   if(!enabled.includes('crm')&&!enabled.includes('loyalty')){
    set('almachaab-app/src/Api/GrowthMemberApi.php',phpMemberDeleteApi);
    set(routesPath,decode.decode(files.get(routesPath)).trimEnd()+`\nR::add('POST', '#^/api/me/delete-account$#', 'GrowthMemberApi::deleteAccount');\n`);
   }
  }
  set('public_html/admin.html',phpStaffSignInPage(title,css,staffLinks(enabled as string[],packs.map(pack=>({id:pack.id,label:pack.adminLabel})))));
  set('public_html/robots.txt','User-agent: *\nDisallow: /\nSitemap: '+profile.origin+'/sitemap.xml\n');set('public_html/sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${escape(profile.origin)}/</loc></url></urlset>`);
  set('almachaab-app/growth-client.manifest.json',JSON.stringify(manifest,null,2));
  // The PHP module kernel serves both the packs and the standalone intake twin; it is installed once.
  if(packs.length||enabled.includes('intake')||enabled.includes('appointments'))for(const [name,source] of Object.entries(clientModulePhpKernelFiles)){if(files.has(name))throw Error('The selected kit already has a module kernel file; review it before generation: '+name);set(name,source);}
  if(enabled.includes('intake')){
   // Standalone intake on PHP: the same routes and pages as the Node kit, served by the PHP twin on the module kernel.
   for(const [name,source] of Object.entries(clientIntakePhpSources)){if(files.has(name))throw Error('The selected kit already has an intake source file; review it before generation: '+name);set(name,source);}
   const routesPath='almachaab-app/routes.php',routes=decode.decode(files.get(routesPath));
   set(routesPath,routes.trimEnd()+`\n// Standalone intake (generated)\nR::add('GET', '#^/api/admin/intake$#', 'GrowthIntakeApi::admin');\nR::add('POST', '#^/api/admin/intake$#', 'GrowthIntakeApi::admin');\nR::add('GET', '#^/api/intake/form$#', 'GrowthIntakeApi::form');\nR::add('POST', '#^/api/intake/submit$#', 'GrowthIntakeApi::submit');\n`);
  }
  if(enabled.includes('appointments')){
   // Standalone appointments on PHP: the same routes and pages as the Node kit, served by the PHP twin on the module kernel.
   for(const [name,source] of Object.entries(clientAppointmentsPhpSources)){if(files.has(name))throw Error('The selected kit already has an appointments source file; review it before generation: '+name);set(name,source);}
   const routesPath='almachaab-app/routes.php',routes=decode.decode(files.get(routesPath));
   set(routesPath,routes.trimEnd()+`\n// Standalone appointments (generated)\nR::add('GET', '#^/api/admin/appointments$#', 'GrowthAppointmentsApi::admin');\nR::add('POST', '#^/api/admin/appointments$#', 'GrowthAppointmentsApi::admin');\nR::add('GET', '#^/api/appointments$#', 'GrowthAppointmentsApi::catalogue');\nR::add('POST', '#^/api/appointments/book$#', 'GrowthAppointmentsApi::book');\n`);
  }
  if(packs.length){
   // PHP twins: one kernel in src/Growth, one folder per pack, and /api/admin/<id> plus /api/<id> for public packs.
   const notReady=packs.filter(pack=>!pack.phpReady).map(pack=>pack.id);
   if(notReady.length)throw Error('These modules have no verified PHP version yet: '+notReady.join(', ')+'. Choose the Node runtime or remove them.');
   for(const pack of packs)for(const [name,source] of Object.entries(clientModulePackSources[pack.id].phpFiles)){if(files.has(name))throw Error('The selected kit already has a '+pack.id+' source file; review it before generation: '+name);set(name,source);}
   const routesPath='almachaab-app/routes.php',routes=decode.decode(files.get(routesPath)),ids=packs.map(pack=>pack.id).join('|'),publicIds=packs.filter(pack=>pack.public).map(pack=>pack.id).join('|'),hookIds=packs.filter(pack=>pack.webhook).map(pack=>pack.id).join('|'),hookGetIds=packs.filter(pack=>pack.webhookGet).map(pack=>pack.id).join('|');
   set(routesPath,routes.trimEnd()+`\n// Growth module packs (generated)\nR::add('GET', '#^/api/admin/(${ids})$#', 'GrowthModulesApi::admin');\nR::add('POST', '#^/api/admin/(${ids})$#', 'GrowthModulesApi::admin');\n`+(publicIds?`R::add('GET', '#^/api/(${publicIds})$#', 'GrowthModulesApi::public');\nR::add('POST', '#^/api/(${publicIds})$#', 'GrowthModulesApi::public');\n`:'')+(hookIds?`R::add('POST', '#^/api/(${hookIds})/webhook$#', 'GrowthModulesApi::webhook');\n`:'')+(hookGetIds?`R::add('GET', '#^/api/(${hookGetIds})/webhook$#', 'GrowthModulesApi::webhookGet');\n`:''));
   const jobs=packs.flatMap(pack=>pack.scheduled.map(job=>({...job,module:pack.id})));
   if(jobs.length)set('almachaab-app/growth-schedule.php',phpScheduleSource(jobs));
  }
  set('almachaab-app/src/Api/PublicApi.php',decode.decode(files.get('almachaab-app/src/Api/PublicApi.php')).replace("'version' => ALMA_VERSION","'version' => ALMA_VERSION, 'manifestHash' => '"+manifestHash+"'"));
  const phpPublic=decode.decode(files.get('almachaab-app/src/Api/PublicApi.php'));
  set('almachaab-app/src/Api/PublicApi.php',phpPublic.replace("'settings' => Settings::publicView($s), 'categories' => Menu::publicCategories($s['dietaryDisplay'])",`'settings' => array_merge(Settings::publicView($s), ['content'=>[]]), 'categories' => ${enabled.includes('menu')?"Menu::publicCategories($s['dietaryDisplay'])":"[]"}`));
  const router=decode.decode(files.get('almachaab-app/src/Router.php'));
  set('almachaab-app/src/Router.php',router.replace('Http::assertSameOrigin();','Http::assertSameOrigin();\n            \\Alma\\GrowthModules::guard();'));
  if(enabled.includes('crm')){
   set('public_html/customer-directory.html',customerDirectoryPage);set('almachaab-app/src/Api/CrmContactsApi.php',phpContactsApi);
   const routesPath='almachaab-app/routes.php',routes=decode.decode(files.get(routesPath)),anchor="R::add('GET', '#^/api/admin/customers$#', 'CustomersApi::list');";
   if(!routes.includes(anchor))throw Error('Review the changed PHP customer routes before generating a client kit.');
   set(routesPath,routes.replace(anchor,anchor+"\nR::add('GET', '#^/api/admin/crm/contacts$#', 'CrmContactsApi::list');\nR::add('POST', '#^/api/admin/crm/contacts$#', 'CrmContactsApi::create');"));
  }
  if(profile.vertical==='general'&&(enabled.includes('crm')||enabled.includes('loyalty'))){
   const runtimePath='almachaab-app/src/Engagement/Runtime.php',loyaltyPath='almachaab-app/src/Loyalty.php';
   if(!files.has(runtimePath)||!files.has(loyaltyPath))throw Error('This client kit does not include the customer value runtime.');
   set(runtimePath,guardGeneralPhpRuntime(decode.decode(files.get(runtimePath))));set(loyaltyPath,guardGeneralPhpLoyalty(decode.decode(files.get(loyaltyPath))));
  }
  if((enabled.includes('crm')||enabled.includes('loyalty'))&&files.has('public_html/engagement-review.html'))set('public_html/engagement-review.html',scopeEngagementReview(decode.decode(files.get('public_html/engagement-review.html')),enabled));
  const engagementPath='almachaab-app/src/Api/EngagementApi.php';
  if((enabled.includes('crm')||enabled.includes('loyalty'))&&!files.has(engagementPath))throw Error('This client kit does not include the customer value runtime.');
  if(files.has(engagementPath))set(engagementPath,guardPhpEngagement(decode.decode(files.get(engagementPath))));
  set('almachaab-app/src/GrowthModules.php',`<?php\nnamespace Alma;\nfinal class GrowthModules { ${phpEngagementMethods()} public static function guard():void { $path=Router::path();if($path==='/api/orders'&&($_SERVER['REQUEST_METHOD']??'GET')==='POST'){$body=json_decode(file_get_contents('php://input'),true)??[];$type=$body['type']??'pickup';if(!in_array($type,['pickup','reservation'],true))throw new HttpError(400,'Invalid order type.');self::requireModule($type==='reservation'?'reservations':'pickup');}$rules=['#/(checkout|payments)/#'=>'payments','#/recommendations#'=>'recommendations','#/(me|admin)/loyalty|/me/redeem#'=>'loyalty','#/admin/crm/|/admin/customers$#'=>'crm','#/cron/(campaigns|winback)$#'=>'crm','#/cron/engagement-reconcile$#'=>'loyalty','#/cron/retention$|/me/erase$#'=>'customer-value','#/me/newsletter$#'=>'crm','#/me/push$#'=>'push','#/(orders|track)(/|$)#'=>'orders','#/auth/.*(google|facebook|telegram|social-config)#'=>'social-login','#/(auth|me)/#'=>'accounts','#/admin/menu#'=>'menu','#/admin/locations#'=>'locations','#/admin/ai#'=>'site-ai'];foreach($rules as $pattern=>$module)if(preg_match($pattern,$path))self::requireModule($module);} }`);
 }
 set('CLIENT-ACCEPTANCE.md',`# ${profile.displayName}\n\nSource generated from the pinned integrity kit. This is a staging build. The original kit manifests describe the input template; CLIENT-SOURCE-CHANGES.json records this generated project's changes.\n\n- Origin: ${profile.origin}\n- Runtime: ${profile.runtime}\n- Design: ${profile.designId}\n- Locale: ${profile.market.locale}; zone: ${profile.market.timeZone}; currency: ${profile.market.currency}\n- Modules: ${enabled.join(', ')}\n\n1. Run scripts/runtime-setup.mjs with a unique CLIENT_OWNER_PASSWORD.\n2. Install locked dependencies and build for Node, or verify the PHP requirements.\n3. Test module denial, owner roles, source-bound page content, draft/publish, cart/stock, provider sandboxes, outbox and backup restore.\n4. Record build, staging, provider and restore receipts against the manifest hash.\n5. Approve this exact release before changing noindex/robots or deploying to the client domain.\n\n${enabled.includes('intake')?'Intake: sign in as owner at /admin, configure a privacy notice and publish the contact form at /intake-admin.html. The inbox shares the engagement SQLite file; include it in backups and test restore. No customer email is sent automatically.\n\n':''}${enabled.includes('appointments')?'Appointments: sign in as owner at /admin, set the time zone, privacy notice, resources with weekly hours and services at /appointments-admin.html, then publish. Customers book at /appointments.html (add ?embed=1 inside an existing website after reviewing the host frame policy). Bookings share the engagement SQLite file; include it in backups and test restore. No reminder, deposit, calendar sync or email is sent.\n\n':''}${packs.map(pack=>pack.acceptance+'\n\n').join('')}No client credentials, customers or source-client catalog are included. Paid services remain unverified. The imported admin is a reference backend; verify client-specific wording and configuration before launch.\n`);
 const digest=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex'),added:{path:string;sha256:string}[]=[],modified:{path:string;beforeSha256:string;afterSha256:string}[]=[],removed:{path:string;beforeSha256:string}[]=[];
 for(const [path,bytes] of files){const before=originalFiles.get(path);if(before===bytes)continue;const afterSha256=digest(bytes);if(!before)added.push({path,sha256:afterSha256});else{const beforeSha256=digest(before);if(beforeSha256!==afterSha256)modified.push({path,beforeSha256,afterSha256});}}
 for(const [path,bytes] of originalFiles)if(!files.has(path))removed.push({path,beforeSha256:digest(bytes)});
 const byPath=(a:{path:string},b:{path:string})=>a.path<b.path?-1:a.path>b.path?1:0;
 added.sort(byPath);modified.sort(byPath);removed.sort(byPath);
 set('CLIENT-SOURCE-CHANGES.json',JSON.stringify({schemaVersion:1,sourceTemplateSha256:manifest.sourceTemplateSha256,scope:'Changes relative to the input kit; this change record excludes itself.',added,modified,removed},null,2)+'\n');
 return {bytes:writeClientZip(files),manifest,manifestHash,plan,files:files.size};
}
