import test from 'node:test';
import assert from 'node:assert/strict';
import {readIntakeJson,sameIntakeOrigin} from '../../../client-runtime-adapters/standalone/intake-http.ts';
test('bounded JSON accepts a normal request and exact staff origin',async()=>{
 const req=new Request('https://business.example/api/admin/intake',{method:'POST',headers:{'content-type':'application/json; charset=utf-8',origin:'https://business.example'},body:JSON.stringify({name:'Rūta'})});
 assert.equal(sameIntakeOrigin(req),true);assert.deepEqual(await readIntakeJson(req),{name:'Rūta'});
});
