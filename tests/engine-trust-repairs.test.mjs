import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const {resolveEvidenceRows}=await import('../lib/canonical-evidence.ts');
const {isUsableObservation}=await import('../lib/observation-usability.ts');
const {publicAddress,resolvePublicTarget,publicTarget}=await import('../collector/public-fetch.mjs');
const time=Date.parse('2026-10-23T12:00:00Z');
const claim=(id,value,extra={})=>({id,field:'local.rating',provider:'maps',provenance:'direct-observation',qualityState:'supported',confidence:90,observedAt:new Date(time-3600000).toISOString(),valueJson:JSON.stringify(value),valueText:String(value),scopeJson:'{}',sourceUrl:'https://www.google.com/maps/place/example',supersededBy:'',...extra});
test('a changed rating from one source supersedes its earlier measurement without conflict',()=>{
 const result=Object.values(resolveEvidenceRows([claim('old',4.3,{observedAt:new Date(time-86400000).toISOString()}),claim('new',4.5)],time))[0];assert.equal(result.value,4.5);assert.equal(result.conflicted,false);
});
test('simultaneous contradictory measurements remain visible and deterministic',()=>{
 const rows=[claim('b',4.5),claim('a',4.2)];assert.deepEqual(resolveEvidenceRows(rows,time),resolveEvidenceRows([...rows].reverse(),time));assert.equal(Object.values(resolveEvidenceRows(rows,time))[0].conflicted,true);
});
test('AI cannot displace observed evidence and expired ratings cannot enter analysis',()=>{
 const fresh=claim('observed',4.5),suggestion=claim('ai',5,{provenance:'ai-inference',qualityState:'suggested',observedAt:new Date(time-1000).toISOString()});assert.equal(Object.values(resolveEvidenceRows([fresh,suggestion],time))[0].claimId,'observed');
 assert.equal(isUsableObservation(fresh,time),true);assert.equal(isUsableObservation(fresh,time+8*86400000),false);
 assert.equal(Object.values(resolveEvidenceRows([fresh],time+8*86400000))[0].freshnessState,'STALE');
});
test('public egress denies special IPv4/IPv6 and every mixed DNS response',async()=>{
 for(const address of ['127.0.0.1','100.64.0.1','0.0.0.0','169.254.169.254','192.168.0.1','::','::1','::ffff:127.0.0.1','fc00::1','2001:db8::1','2002:7f00:1::'])assert.equal(publicAddress(address),false,address);
 for(const address of ['93.184.216.34','2606:4700:4700::1111'])assert.equal(publicAddress(address),true,address);
 await assert.rejects(resolvePublicTarget('https://example.com',async()=>[{address:'93.184.216.34',family:4},{address:'10.0.0.1',family:4}]),/not exclusively public/);
 const target=await resolvePublicTarget('https://example.com',async()=>[{address:'93.184.216.34',family:4}]);assert.equal(target.address,'93.184.216.34');
 for(const url of ['https://[::ffff:127.0.0.1]','http://2130706433','https://user:pass@example.com','http://example.com:8080','file:///etc/passwd'])assert.throws(()=>publicTarget(url));
});
