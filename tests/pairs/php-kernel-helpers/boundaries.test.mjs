import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../../../client-runtime-adapters/kernel/node/kernel.ts';
import * as T from '../../../client-runtime-adapters/kernel/node/time.ts';
import * as S from '../../../client-runtime-adapters/kernel/node/signatures.ts';
import {php,node} from '../../helpers/php-kernel.mjs';

test('PHP kernel helpers refuse exactly the inputs Node refuses, with the same error codes',()=>{
 const badLines=[[],[{description:'',quantity:1,unitMinor:1,taxBasisPoints:0}],[{description:'a',quantity:0,unitMinor:1,taxBasisPoints:0}],[{description:'a',quantity:1,unitMinor:-1,taxBasisPoints:0}],[{description:'a',quantity:1,unitMinor:1,taxBasisPoints:10001}],[{description:'a',quantity:1,unitMinor:1,taxBasisPoints:0,extra:1}],[{description:'a',quantity:1.5,unitMinor:1,taxBasisPoints:0}],'lines'];
 const cases=[
  ...badLines.map(l=>[['Money::lines',[l]],()=>K.lines(l)]),
  ...['eur','XXX','EURO',null,5].map(c=>[['Money::currency',[c]],()=>K.currency(c)]),
  ...[-1,1.5,'5',10_000_000_000_001].map(v=>[['Money::minor',[v]],()=>K.minor(v)]),
  ...['short','has spaces in it!!','x'.repeat(129),12345678901234567].map(v=>[['V::requestKey',[v]],()=>K.requestKey(v)]),
  ...['not a time','',null,'tomorrow','2026-13-01','2026-11-04T10:00:60Z','2026-11-04Z'].map(v=>[['V::stamp',[v]],()=>K.stamp(v)]),
  ...['2026-02-30','2026-11-04T24:00:00Z','2026-11-04T10:00Z','2026-11-04T10:00:00.1234Z','2026-11-04 10:00:00Z','2026-11-04T10:00:00+0200','2026-11-04T10:00:00-05:30','2026-11','2026','2026-11-04t10:00:00z','Tue, 04 Nov 2026 10:00:00 GMT'].map(v=>[['V::stamp',[v]],()=>K.stamp(v)]),
  ...['', 'x'.repeat(121),'tab\there'].map(v=>[['V::actor',[v]],()=>K.actor(v)]),
  // Known PHP limitation: an empty JSON array decodes like an empty object, so PHP accepts [] where Node wants {} (docs/current/VALIDATION.md).
  ...[[[1,2]],['x'],[5]].map(([v])=>[['V::plain',[v]],()=>K.plain(v)]),
  ...['Mars/Olympus',123,'x'.repeat(65)].map(z=>[['Time::validZone',[z]],()=>T.validZone(z)]),
  ...[['2026-02-30','10:00'],['2026-03-01','24:00'],['2026-03-01','9:00']].map(([d,t])=>[['Time::zonedInstant',['Europe/Vilnius',d,t]],()=>T.zonedInstant('Europe/Vilnius',d,t)]),
  [['Money::format',[-5,'EUR']],()=>K.formatMinor(-5,'EUR')],[['Money::format',[1234,'KWD']],()=>K.formatMinor(1234,'KWD')],[['Money::format',[7,'JPY']],()=>K.formatMinor(7,'JPY')],
  [['Signatures::hmacSha256',['{"a":1}','sha256=deadbeef','secret']],()=>S.verifyHmacSha256('{"a":1}','sha256=deadbeef','secret')],
  [['Signatures::hmacSha256',['{"a":1}',S.signHmacSha256('{"a":1}','secret'),'']],()=>S.verifyHmacSha256('{"a":1}',S.signHmacSha256('{"a":1}','secret'),'')],
  [['Signatures::twilio',['https://x.test',{},null,'token']],()=>S.verifyTwilioSignature('https://x.test',{},null,'token')],
 ];
 const p=php(cases.map(c=>c[0])),n=cases.map(c=>node(c[1]));
 for(let i=0;i<cases.length;i++)assert.deepEqual(p[i],n[i],JSON.stringify(cases[i][0]));
 assert.ok(n.filter(r=>r.error).length>=30,'most cases are refusals');assert.ok(!p.some(r=>r.crash),'PHP never crashes where Node refuses');
});
