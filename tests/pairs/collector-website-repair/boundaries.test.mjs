import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {gzipSync} from 'node:zlib';
import {boundedPublicBody,resolvePublicTarget,publicCollectionFailure} from '../../../collector/public-fetch.mjs';
import {PublicWebError} from '../../../lib/public-web-error.ts';

test('private DNS, decompression bombs, truncated streams and unsupported encodings are refused',async()=>{
  await assert.rejects(resolvePublicTarget('https://site.example/',async()=>[{address:'8.8.8.8',family:4},{address:'127.0.0.1',family:4}]),/exclusively public/);
  const read=(bytes,encoding)=>{const stream=Readable.from([bytes]);stream.headers={'content-encoding':encoding};return boundedPublicBody(stream,1024);};
  await assert.rejects(read(gzipSync(Buffer.alloc(1025)),'gzip'),/limit/);
  await assert.rejects(read(Buffer.alloc(1025),'identity'),/limit/);
  await assert.rejects(read(gzipSync(Buffer.from('hello')).subarray(0,12),'gzip'));
  await assert.rejects(read(Buffer.from('bad'),'gzip, br'),/encoding/);
});

test('diagnostics classify actionable failures without copying secret response text',()=>{
  assert.equal(publicCollectionFailure(Object.assign(new Error('private text'),{code:'ENOTFOUND'})).code,'WEBSITE_DNS');
  assert.equal(publicCollectionFailure(Object.assign(new Error('private text'),{code:'CERT_HAS_EXPIRED'})).code,'WEBSITE_TLS');
  assert.equal(publicCollectionFailure(new Error('Website response exceeds the collection limit.')).code,'PAGE_TOO_LARGE');
  assert.doesNotMatch(publicCollectionFailure(new Error('api-token=private-value')).error,/private-value/);
  assert.match(new PublicWebError('COLLECTOR_AUTH').message,/credentials do not match/);
  assert.match(new PublicWebError('COLLECTOR_UNREACHABLE').message,/local:start/);
  assert.equal(new PublicWebError('unknown secret').code,'WEBSITE_UNAVAILABLE');
});
