// UE installation setup refusals: only an administrator granted installation.* for the business may register, rotate or
// revoke; inputs are checked; another business can neither see nor change the installation; a replayed registration
// returns the same answer without a second token; a token issued for one business cannot send events for another.
import test from 'node:test';
import assert from 'node:assert/strict';
import {startUe,ueCall} from '../../helpers/ue-test-server.mjs';
import {healthReport} from '../../helpers/ue-health-report.mjs';

test('installation commands are scoped, validated and idempotent',async t=>{
 const ue=await startUe();t.after(()=>ue.close());const url=await ue.listen();
 const cmd=(token,business,operation,input,key)=>ueCall(url,token,'/v1/command',{business,operation,key,input});
 const ok={installation:'gf-shop',label:'Shop',runtime:'php'};
 assert.equal((await cmd(ue.tokens.alphaManager,'alpha','installation.register',ok,'r-m')).status,403,'alert managers cannot register');
 assert.equal((await cmd(ue.tokens.alphaInstall,'alpha','installation.register',ok,'r-i')).status,403,'installations cannot register');
 assert.equal((await cmd(ue.tokens.betaAdmin,'alpha','installation.register',ok,'r-b')).status,403,'another business cannot register');
 for(const [input,why] of [[{...ok,installation:'bad id'},'id'],[{...ok,runtime:'ruby'},'runtime'],[{...ok,days:91},'over 90 days'],[{...ok,days:0},'zero days'],[{...ok,label:' '},'blank label'],[{...ok,token:'x'},'extra field']])
  assert.equal((await cmd(ue.tokens.alphaAdmin,'alpha','installation.register',input,'r-'+why.replace(/\W/g,''))).status,400,why);
 const first=await cmd(ue.tokens.alphaAdmin,'alpha','installation.register',ok,'r-ok');assert.equal(first.status,200);
 const replay=await cmd(ue.tokens.alphaAdmin,'alpha','installation.register',ok,'r-ok');
 assert.deepEqual(replay.body,first.body,'a replay returns the same answer');
 const tokens=await ue.store.read('growthfinal',"SELECT count(*) n FROM ue_tokens WHERE tenant=? AND actor='installation-gf-shop'",['growthfinal']);
 assert.equal(Number(tokens.n),1,'and issues no second token');
 assert.equal((await cmd(ue.tokens.alphaAdmin,'alpha','installation.register',{...ok,label:'Other'},'r-ok')).status,409,'same key, different request');
 // The installation's token is limited to bridge events for Alpha.
 const tok=first.body.setup.GROWTH_UE_TOKEN;
 assert.equal((await healthReport(url,tok,ue.clock.now,{},'gf-shop','beta')).status,403,'not for another business');
 assert.equal((await ueCall(url,tok,'/v1/alerts?business=alpha')).status,403,'not for reading');
 assert.equal((await cmd(tok,'alpha','installation.rotate',{installation:'gf-shop'},'self-rotate')).status,403,'not for rotating itself');
 // Beta can neither list nor change Alpha's installation.
 assert.equal((await ueCall(url,ue.tokens.betaAdmin,'/v1/installations?business=alpha')).status,403);
 assert.equal((await cmd(ue.tokens.betaAdmin,'alpha','installation.revoke',{installation:'gf-shop',reason:'x'},'b-rev')).status,403);
 assert.equal((await ueCall(url,ue.tokens.betaAdmin,'/v1/installations?business=beta')).body.items.length,0);
 // Rotation and revocation inputs.
 for(const [op,input,code] of [['installation.rotate',{installation:'gf-shop',graceHours:73},400],['installation.rotate',{installation:'gf-shop',graceHours:-1},400],['installation.rotate',{installation:'gf-none'},404],['installation.revoke',{installation:'gf-shop'},400],['installation.revoke',{installation:'gf-shop',reason:' '},400]])
  assert.equal((await cmd(ue.tokens.alphaAdmin,'alpha',op,input,'k-'+op+code+JSON.stringify(input).length)).status,code,JSON.stringify(input));
 assert.equal((await ueCall(url,ue.tokens.alphaAdmin,'/v1/installations?business=alpha')).body.items[0].rotations,0,'refused commands changed nothing');
});
