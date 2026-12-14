import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {gzipSync,deflateSync,brotliCompressSync} from 'node:zlib';
import {boundedPublicBody,pinnedLookup,resolvePublicTarget} from '../../../collector/public-fetch.mjs';

test('the validated public address is pinned in both Node lookup callback shapes',async()=>{
  const target=await resolvePublicTarget('https://site.example/',async()=>[{address:'8.8.8.8',family:4},{address:'1.1.1.1',family:4}]);
  const lookup=pinnedLookup(target.address,target.family);
  await new Promise((resolve,reject)=>lookup('site.example',{all:true},(error,rows)=>{try{assert.ifError(error);assert.deepEqual(rows,[{address:'8.8.8.8',family:4}]);resolve();}catch(cause){reject(cause);}}));
  await new Promise((resolve,reject)=>lookup('site.example',{},(error,address,family)=>{try{assert.ifError(error);assert.equal(address,'8.8.8.8');assert.equal(family,4);resolve();}catch(cause){reject(cause);}}));
});

test('compressed and uncompressed public HTML decode to identical bounded evidence',async()=>{
  const html=Buffer.from('<html lang="lt"><title>Example restaurant</title><h1>Menu</h1></html>');
  for(const [encoding,body] of [['identity',html],['gzip',gzipSync(html)],['deflate',deflateSync(html)],['br',brotliCompressSync(html)]]){
    const response=Readable.from([body.subarray(0,5),body.subarray(5)]);response.headers={'content-encoding':encoding,'content-length':String(body.length)};
    assert.deepEqual(await boundedPublicBody(response,1024),html,encoding);
  }
});
