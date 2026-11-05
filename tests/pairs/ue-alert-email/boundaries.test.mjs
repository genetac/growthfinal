// UE alert email refusals: only a business's own managers set its recipients, addresses and revisions are checked, the
// mail transport refuses unencrypted or misconfigured settings, an unconfigured worker never pretends to send, and
// mail settings and credentials stay out of client kits.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startUe,ueCall} from '../../helpers/ue-test-server.mjs';
import {alertMailer} from '../../../universal-engine/src/runtime.mjs';
import {build} from '../../helpers/standalone-crm.mjs';

test('recipient settings are business-scoped and validated',async t=>{
 const ue=await startUe();t.after(()=>ue.close());const url=await ue.listen();
 const set=(token,business,input,key)=>ueCall(url,token,'/v1/command',{business,operation:'alert.configure',key,input});
 const base={email:['owner@alpha.test'],enabled:true,expected:0};
 assert.equal((await set(ue.tokens.alphaInstall,'alpha',base,'cfg-install-1')).status,403,'an installation cannot change recipients');
 assert.equal((await set(ue.tokens.betaManager,'alpha',base,'cfg-cross-1')).status,403,'Beta cannot change Alpha');
 assert.equal((await ueCall(url,ue.tokens.betaManager,'/v1/alert-route?business=alpha')).status,403);
 for(const [input,why] of [[{...base,email:['not-an-address']},'address'],[{...base,email:Array.from({length:11},(_,i)=>`p${i}@alpha.test`)},'too many'],[{...base,email:[]},'enabled without addresses'],[{...base,enabled:'yes'},'flag'],[{...base,extra:1},'unknown field'],[{...base,email:['a@b.test,c@d.test']},'list in one entry']])
  assert.equal((await set(ue.tokens.alphaManager,'alpha',input,'cfg-bad-'+why.replace(/\W/g,''))).status,400,why);
 assert.equal((await set(ue.tokens.alphaManager,'alpha',base,'cfg-ok-1')).status,200);
 assert.equal((await set(ue.tokens.alphaManager,'alpha',{...base,email:['other@alpha.test']},'cfg-stale-1')).status,409,'a stale revision is refused');
 assert.deepEqual((await ueCall(url,ue.tokens.betaManager,'/v1/alert-route?business=beta')).body,{revision:0,email:[],enabled:false});
});

test('the mail transport requires TLS, a valid sender and an https console link; an unconfigured worker sends nothing',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'ue-mail-cfg-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const remote=await alertMailer(dir,{host:'smtp.example.test',port:587,from:'alerts@growthfinal.test',allowPlaintextLoopback:true});
 assert.equal(remote.mailer.options.requireTLS,true,'plaintext is never allowed for a remote host');assert.equal(remote.mailer.options.tls.rejectUnauthorized,true);
 assert.equal((await alertMailer(dir,{host:'smtp.example.test',port:465,from:'alerts@growthfinal.test'})).mailer.options.secure,true);
 const local=await alertMailer(dir,{host:'127.0.0.1',port:2525,from:'alerts@growthfinal.test'});assert.equal(local.mailer.options.requireTLS,true,'loopback needs an explicit plaintext opt-in');
 for(const [c,why] of [[{host:'',port:587,from:'a@b.test'},'host'],[{host:'smtp.example.test',port:70000,from:'a@b.test'},'port'],[{host:'smtp.example.test',port:587,from:'nobody'},'from'],[{host:'smtp.example.test',port:587,from:'a@b.test',consoleUrl:'http://console.example.test'},'console link']])
  await assert.rejects(alertMailer(dir,c),{code:'invalid_configuration'},why);
 const ue=await startUe();t.after(()=>ue.close());
 await assert.rejects(ue.bridge.sendEmail({tenant:'growthfinal',business:'alpha',id:'email-x',data:{alert:'alert-x'}},ue.tokens.worker,{}),{code:'destination_denied'});
 for(const runtime of ['node','php']){const kit=build(runtime,['cash-flow']);for(const f of kit.output.keys())if(/\.(php|json|ts|mts|env|example)$/.test(f))assert.doesNotMatch(kit.text(f),/alertEmail|nodemailer"|smtp\.example/,runtime+' '+f);}
});
