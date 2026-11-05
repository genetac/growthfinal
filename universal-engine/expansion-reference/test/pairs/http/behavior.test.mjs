import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {harness} from '../../../fixtures/workflow-harness.mjs';
import {createEncryptedCodec} from '../../../src/storage-codec.mjs';
import {SecureRuntime,allOperatorGrants} from '../../../src/secure-runtime.mjs';
import {createHttpService} from '../../../src/http-service.mjs';
test('private HTTP service authenticates real JSON requests and returns a scoped record',async()=>{
 const codec=createEncryptedCodec({keyId:'test',keys:{test:Buffer.alloc(32,1)},fingerprintKey:Buffer.alloc(32,2)}),h=harness('cash-flow',{codec}),runtime=new SecureRuntime({workspace:h.w}),c=runtime.access.issueToken({...h.scope,actor:'owner',grants:allOperatorGrants(),expiresAtMs:h.now()+60000}),server=createHttpService({runtime});
 try{server.listen(0,'127.0.0.1');await once(server,'listening');const url=`http://127.0.0.1:${server.address().port}`;assert.equal((await fetch(url+'/health')).status,200);const req={operation:'getRecord',commandKey:null,input:{moduleId:'cash-flow',recordId:'sample'}};const response=await fetch(url+'/v1/command',{method:'POST',headers:{authorization:`Bearer ${c.token}`,'content-type':'application/json'},body:JSON.stringify(req)});assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');assert.equal((await response.json()).result.record.openingMinor,'10000');runtime.access.revokeToken(c.tokenId);assert.equal((await fetch(url+'/v1/command',{method:'POST',headers:{authorization:`Bearer ${c.token}`,'content-type':'application/json'},body:JSON.stringify(req)})).status,401);
 }finally{await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});h.w.close();}
});
