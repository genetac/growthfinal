import test from 'node:test';
import assert from 'node:assert/strict';
import {readIntakeJson,sameIntakeOrigin,intakeFailure} from '../../../client-runtime-adapters/standalone/intake-http.ts';
import {IntakeError} from '../../../client-runtime-adapters/standalone/intake-node.ts';
test('oversized streamed bodies and forged origins are rejected without leaking internal errors',async()=>{
 const req=new Request('https://business.example/api/admin/intake',{method:'POST',headers:{'content-type':'application/json',origin:'https://attacker.example'},body:JSON.stringify({x:'a'.repeat(80)})});
 assert.equal(sameIntakeOrigin(req),false);await assert.rejects(()=>readIntakeJson(req,30),{code:'body_too_large'});
 const absent=new Request('https://business.example/api/admin/intake',{method:'POST',headers:{'content-type':'text/plain'},body:'{}'});assert.equal(sameIntakeOrigin(absent),false);await assert.rejects(()=>readIntakeJson(absent),{code:'content_type'});
 assert.equal(intakeFailure(new IntakeError('stale_revision','reload')).status,409);
 const failure=intakeFailure(Error('secret internal detail'));assert.equal(failure.status,500);assert.doesNotMatch(JSON.stringify(await failure.json()),/secret/);
});
