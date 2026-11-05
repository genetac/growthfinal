import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {request} from 'node:http';
import {harness} from '../../../fixtures/workflow-harness.mjs';
import {createEncryptedCodec} from '../../../src/storage-codec.mjs';
import {SecureRuntime,allOperatorGrants} from '../../../src/secure-runtime.mjs';
import {createHttpService} from '../../../src/http-service.mjs';
async function use(fn,options={}){const codec=createEncryptedCodec({keyId:'test',keys:{test:Buffer.alloc(32,1)},fingerprintKey:Buffer.alloc(32,2)}),h=harness('cash-flow',{codec}),runtime=new SecureRuntime({workspace:h.w}),c=runtime.access.issueToken({...h.scope,actor:'owner',grants:allOperatorGrants(),expiresAtMs:h.now()+60000}),logs=[],server=createHttpService({runtime,log:x=>logs.push(x),...options});try{server.listen(0,'127.0.0.1');await once(server,'listening');await fn({h,runtime,logs,url:`http://127.0.0.1:${server.address().port}`,headers:{authorization:`Bearer ${c.token}`,'content-type':'application/json'}});}finally{await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});h.w.close();}}
test('HTTP rejects cross-origin calls, spoofed scope, invalid JSON and unexpected media without logging payloads',async()=>use(async({url,headers,logs})=>{
 const post=(body,extra={})=>fetch(url+'/v1/command',{method:'POST',headers:{...headers,...extra},body});assert.equal((await post('{}',{origin:'https://attacker.test'})).status,403);assert.equal((await post('{}',{'content-type':'text/plain'})).status,415);assert.equal((await post('{broken')).status,400);const response=await post(JSON.stringify({operation:'getRecord',commandKey:null,input:{moduleId:'cash-flow',recordId:'sample',actor:'sensitive-person-label'}}));assert.equal(response.status,400);assert.doesNotMatch(JSON.stringify(await response.json()),/sensitive-person-label/);assert.doesNotMatch(JSON.stringify(logs),/sensitive-person-label|Bearer|gf1\./);assert.equal((await fetch(url+'/other')).status,404);
}));
test('actual streaming body limit applies without Content-Length',async()=>use(async({url,headers})=>{
 const status=await new Promise((resolve,reject)=>{const req=request(url+'/v1/command',{method:'POST',headers},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});req.on('error',reject);req.write('x'.repeat(700));req.end('y'.repeat(700));});assert.equal(status,413);
},{maxBodyBytes:1024}));
test('private service enforces a bounded peer request rate',async()=>use(async({url,headers})=>{const body=JSON.stringify({operation:'listModules',commandKey:null,input:{}});for(let i=0;i<2;i++)assert.equal((await fetch(url+'/v1/command',{method:'POST',headers,body})).status,200);assert.equal((await fetch(url+'/v1/command',{method:'POST',headers,body})).status,429);},{requestsPerMinute:2}));
