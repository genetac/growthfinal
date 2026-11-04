import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import * as K from '../../../client-runtime-adapters/kernel/node/kernel.ts';
import * as T from '../../../client-runtime-adapters/kernel/node/time.ts';
import * as S from '../../../client-runtime-adapters/kernel/node/signatures.ts';

import {php,node} from '../../helpers/php-kernel.mjs';

const zones=['Europe/Vilnius','America/New_York','Australia/Lord_Howe','Asia/Kolkata','Pacific/Chatham','America/Sao_Paulo','UTC'];
const dates=['2026-01-15','2026-03-08','2026-03-29','2026-03-29','2026-10-25','2026-11-01','2026-04-05','2026-09-27','2024-02-29'];
const times=['00:00','01:30','02:00','02:30','03:00','03:30','12:00','23:59'];
test('PHP local-time conversion matches Node across zones, DST gaps and repeats, including skipped and doubled wall times',()=>{
 const cases=[];for(const z of zones)for(const d of dates)for(const t of times)cases.push([z,d,t]);
 const p=php([...cases.map(c=>['Time::zonedInstant',c]),...cases.map(([z,d,t])=>['Time::localParts',[z,Date.parse(d+'T'+t+':00Z')+37_000]])]);
 const n=[...cases.map(c=>node(()=>T.zonedInstant(...c))),...cases.map(([z,d,t])=>node(()=>T.localParts(z,Date.parse(d+'T'+t+':00Z')+37_000)))];
 assert.deepEqual(p,n);
 assert.deepEqual(php([['Time::addDays',['2026-03-28',2]],['Time::addDays',['2024-02-28',1]],['Time::weekdayOf',['2026-11-04']],['Time::clockMinutes',['09:45']],['Time::clockMinutes',['24:00']]]),
  [node(()=>T.addDays('2026-03-28',2)),node(()=>T.addDays('2024-02-28',1)),node(()=>T.weekdayOf('2026-11-04')),node(()=>T.clockMinutes('09:45')),node(()=>T.clockMinutes('24:00'))]);
});
test('PHP money, validation and signatures match Node: shares, totals, tax-inclusive prices, currencies and HMACs',()=>{
 const lines=[{description:'A',quantity:3,unitMinor:333,taxBasisPoints:2100},{description:'B',quantity:7,unitMinor:1999,taxBasisPoints:900},{description:'C',quantity:1,unitMinor:1,taxBasisPoints:500}];
 const shares=[[1050,2100],[1,5000],[-1,5000],[333,3333],[-12345,1750],[999999,1]];
 const p=php([...shares.map(a=>['Money::share',a]),['Money::totals',[lines]],['Money::inclusiveTotals',[lines]],['Money::exponent',['JPY']],['Money::exponent',['KWD']],['Money::exponent',['EUR']],
  ['V::isDate',['2026-02-29']],['V::isDate',['2024-02-29']],['V::isEmail',['a@b.co']],['V::isEmail',['a@b']],['V::iso',['2026-11-04T10:00:00+02:00']],['V::sha',['growth']],
  ['Signatures::signHmacSha256',['{"a":1}','secret']],['Signatures::twilio',['https://x.test/hook',{To:'+1',From:'+2',CallSid:'CA1'},'bad','token']]]);
 const n=[...shares.map(a=>node(()=>K.share(...a))),node(()=>K.totals(lines)),node(()=>K.inclusiveTotals(lines)),node(()=>K.exponentOf('JPY')),node(()=>K.exponentOf('KWD')),node(()=>K.exponentOf('EUR')),
  node(()=>K.isDate('2026-02-29')),node(()=>K.isDate('2024-02-29')),node(()=>K.isEmail('a@b.co')),node(()=>K.isEmail('a@b')),node(()=>K.iso('2026-11-04T10:00:00+02:00')),node(()=>K.sha('growth')),
  node(()=>S.signHmacSha256('{"a":1}','secret')),node(()=>S.verifyTwilioSignature('https://x.test/hook',{To:'+1',From:'+2',CallSid:'CA1'},'bad','token'))];
 assert.deepEqual(p,n);
 const url='https://x.test/hook',params={To:'+1',From:'+2',CallSid:'CA1'},good=createHmac('sha1','token').update(url+'CallSidCA1From+2To+1').digest('base64');
 assert.deepEqual(php([['Signatures::twilio',[url,params,good,'token']],['Signatures::hmacSha256',['{"a":1}',S.signHmacSha256('{"a":1}','secret'),'secret']]]),[{value:true},{value:true}]);
});
