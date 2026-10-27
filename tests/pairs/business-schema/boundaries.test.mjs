import test from 'node:test';import assert from 'node:assert/strict';import {buildBusinessSchema} from '../../../lib/business-schema.ts';
const base={kind:'restaurant',name:'Example',url:'https://example.invalid/',phone:'',street:'Sample 1',city:'Example',postal:'',country:'LT',publicAddress:true,factsConfirmed:true};
test('missing confirmation, public address and unsafe or malformed URLs are rejected',()=>{
 for(const url of ['http://example.invalid','https://user:pass@example.invalid','javascript:alert(1)','https://example.invalid/\nfoo',''])assert.ok(buildBusinessSchema({...base,url}).errors.includes('url'));
 assert.ok(buildBusinessSchema({...base,factsConfirmed:false}).errors.includes('confirmation'));assert.ok(buildBusinessSchema({...base,street:''}).errors.includes('address'));assert.ok(buildBusinessSchema({...base,phone:'555'}).errors.includes('phone'));assert.ok(buildBusinessSchema({...base,kind:'nonsense'}).errors.includes('kind'));
});
test('untrusted text cannot terminate the script or add invented review data',()=>{
 const value='Example </script><script>alert(1)</script> & partners';const result=buildBusinessSchema({...base,name:value});assert.equal(result.ok,true);assert.equal(JSON.parse(result.json).name,value);assert.equal((result.script.match(/<\/script>/g)||[]).length,1);assert.ok(result.script.includes('\\u003c'));assert.doesNotMatch(result.json,/aggregateRating|reviewCount|ratingValue/);
});
