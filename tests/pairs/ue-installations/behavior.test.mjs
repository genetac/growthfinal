// UE installation setup. A business administrator registers a Growthfinal installation and receives its token once; that
// token sends events for that installation only. Rotation issues a new token while the old one works for a set overlap;
// a later rotation ends any earlier overlap; zero overlap ends the old token at once. Credentials close to expiry or expired
// show in the health view. Revocation ends every token. Older tokens still work for unregistered installations.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {ueOutboxSchema} from '../../../client-runtime-adapters/kernel/node/kernel.ts';
import {reportUeHealth} from '../../../client-runtime-adapters/kernel/node/bridge.ts';
import {startUe,ueCall} from '../../helpers/ue-test-server.mjs';
import {healthReport} from '../../helpers/ue-health-report.mjs';

const DAY=86_400_000,HOUR=3_600_000;
test('register, use, rotate with overlap, expire and revoke an installation credential',async t=>{
 const ue=await startUe();t.after(()=>ue.close());const url=await ue.listen();let A=ue.tokens.alphaAdmin;
 // Test staff tokens last 30 days; after a long clock jump a fresh one is issued.
 const freshAdmin=async()=>{A=(await ue.engine.security.issue({tenant:'growthfinal',actor:'ada',grant:{actions:['data.read','installation.*'],businesses:['alpha']},expiresAt:ue.clock.now+30*DAY})).token;};
 const cmd=(operation,input,key)=>ueCall(url,A,'/v1/command',{business:'alpha',operation,key,input});
 const list=async()=>(await ueCall(url,A,'/v1/installations?business=alpha')).body.items;
 const app=async()=>(await ueCall(url,A,'/v1/health?business=alpha')).body.dimensions.find(d=>d.id==='application');
 // Register: the token and setup are returned once.
 const reg=await cmd('installation.register',{installation:'gf-shop',label:'Main shop site',runtime:'node',days:60},'reg-shop');
 assert.equal(reg.status,200,JSON.stringify(reg.body));
 const tok1=reg.body.setup.GROWTH_UE_TOKEN;
 assert.deepEqual({...reg.body.setup,GROWTH_UE_TOKEN:'*',note:undefined},{GROWTH_UE_MODE:'CONNECTED',GROWTH_UE_BUSINESS:'alpha',GROWTH_UE_INSTALLATION:'gf-shop',GROWTH_UE_TOKEN:'*',note:undefined});
 assert.equal(reg.body.expiresMs,ue.clock.now+60*DAY);
 let items=await list();
 assert.equal(items.length,1);assert.equal(items[0].label,'Main shop site');assert.equal(items[0].credential,'valid');
 assert.equal(items[0].token.id,reg.body.tokenId.slice(0,8));
 assert.doesNotMatch(JSON.stringify(items),new RegExp(tok1.split('.')[3]),'the list never shows a token secret');
 assert.doesNotMatch(JSON.stringify(items),new RegExp(reg.body.tokenId),'nor a full token ID');
 // A registered-but-silent installation is listed in the health view, with its credential.
 let i=(await app()).installations.find(x=>x.id==='gf-shop');
 assert.equal(i.registered,true);assert.equal(i.label,'Main shop site');assert.equal(i.state,'UNKNOWN');
 assert.deepEqual(i.components.map(c=>[c.name,c.state]),[['health report','UNKNOWN'],['credential','HEALTHY']]);
 // The token works for this installation through the real client code, and for nothing else.
 const db=new DatabaseSync(':memory:');db.exec(ueOutboxSchema);t.after(()=>db.close());
 const env=(token,installation='gf-shop')=>({GROWTH_UE_MODE:'CONNECTED',GROWTH_UE_URL:url,GROWTH_UE_TOKEN:token,GROWTH_UE_BUSINESS:'alpha',GROWTH_UE_INSTALLATION:installation});
 const send=(token,installation='gf-shop')=>reportUeHealth(db,{scheduled:{results:[{module:'x'}]},delivery:{}},{env:env(token,installation),now:()=>new Date(ue.clock.now).toISOString()});
 assert.equal((await send(tok1)).sent,true);
 assert.deepEqual(await send(tok1,'gf-other'),{sent:false,status:403,error:'credential_rejected'},'a registered token cannot speak for another installation');
 assert.equal((await send(ue.tokens.alphaInstall)).sent,false,'an older unregistered token cannot speak for a registered installation');
 assert.equal((await healthReport(url,ue.tokens.alphaInstall,ue.clock.now,{},'gf-legacy')).status,200,'older tokens still work for unregistered installations');
 i=(await app()).installations;
 assert.equal(i.find(x=>x.id==='gf-legacy').registered,false);assert.equal(i.find(x=>x.id==='gf-shop').components.at(-1).name,'credential');
 // Rotate with a two-hour overlap: both work, then only the new one.
 ue.clock.now+=HOUR;
 const rot=await cmd('installation.rotate',{installation:'gf-shop',graceHours:2},'rot-1');
 assert.equal(rot.status,200,JSON.stringify(rot.body));const tok2=rot.body.setup.GROWTH_UE_TOKEN;
 assert.equal(rot.body.previousTokenEndsMs,ue.clock.now+2*HOUR);assert.equal(rot.body.expiresMs,ue.clock.now+90*DAY);
 ue.clock.now+=60_000;
 assert.equal((await send(tok1)).sent,true,'old token during the overlap');assert.equal((await send(tok2)).sent,true);
 items=await list();assert.equal(items[0].previousTokenEndsMs,rot.body.previousTokenEndsMs);assert.equal(items[0].rotations,1);assert.equal(items[0].rotatedBy,'ada');
 ue.clock.now+=2*HOUR;
 assert.deepEqual(await send(tok1),{sent:false,status:401,error:'credential_rejected'},'old token after the overlap');
 assert.equal((await send(tok2)).sent,true);
 assert.equal((await list())[0].previousTokenEndsMs,undefined);
 // A rotation during an overlap ends the earlier overlap at once; zero overlap ends the current token at once.
 const rot2=await cmd('installation.rotate',{installation:'gf-shop',graceHours:24},'rot-2');const tok3=rot2.body.setup.GROWTH_UE_TOKEN;
 const rot3=await cmd('installation.rotate',{installation:'gf-shop',graceHours:0},'rot-3');const tok4=rot3.body.setup.GROWTH_UE_TOKEN;
 ue.clock.now+=1000;
 assert.equal((await send(tok2)).status,401,'the overlap from rotation 2 ended with rotation 3');
 assert.equal((await send(tok3)).status,401,'zero overlap');
 assert.equal((await send(tok4)).sent,true);
 // Close to expiry: DEGRADED; after expiry: UNAVAILABLE and the token stops working.
 ue.clock.now=rot3.body.expiresMs-10*DAY;await freshAdmin();
 assert.equal((await list())[0].credential,'expires-soon');
 i=(await app()).installations.find(x=>x.id==='gf-shop');assert.equal(i.components.at(-1).state,'DEGRADED');assert.match(i.components.at(-1).detail,/rotate it/);
 ue.clock.now=rot3.body.expiresMs+1000;
 assert.equal((await list())[0].credential,'expired');assert.equal((await send(tok4)).status,401);
 // Recovery by rotation, then revocation.
 const rot4=await cmd('installation.rotate',{installation:'gf-shop',graceHours:1},'rot-4');const tok5=rot4.body.setup.GROWTH_UE_TOKEN;
 assert.equal((await send(tok5)).sent,true);
 const rev=await cmd('installation.revoke',{installation:'gf-shop',reason:'Site moved to a new host.'},'rev-1');
 assert.deepEqual(rev.body,{installation:'gf-shop',state:'revoked',tokensEnded:1});
 assert.equal((await send(tok5)).status,401);
 items=await list();assert.equal(items[0].state,'revoked');assert.equal(items[0].credential,'revoked');assert.equal(items[0].revokedReason,'Site moved to a new host.');
 // A revoked installation is listed as retired and no longer counts towards the application state.
 const appDim=await app();i=appDim.installations.find(x=>x.id==='gf-shop');
 assert.equal(i.state,'NOT_CONFIGURED');assert.equal(i.retired,true);assert.equal(i.components.at(-1).state,'NOT_CONFIGURED');
 assert.equal(appDim.installations.find(x=>x.id==='gf-legacy').state,appDim.state,'only active installations set the dimension');
 assert.equal((await cmd('installation.rotate',{installation:'gf-shop'},'rot-5')).status,409);
 assert.equal((await cmd('installation.register',{installation:'gf-shop',label:'Again',runtime:'node'},'reg-again')).status,409);
});
