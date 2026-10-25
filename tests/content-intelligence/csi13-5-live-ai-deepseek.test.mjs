import '../helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
const {validateApplicationCommercialRewriteJson}=await import('../../lib/content-intelligence/adapters/application-commercial-copy-executor-core.ts');
test('CSI13.5 controlled provider contract: rewrite cannot add, remove or duplicate segment IDs',()=>{assert.deepEqual(validateApplicationCommercialRewriteJson('{"segments":[{"id":"one","text":"Clear draft"}]}',['one']).segments,[{id:'one',text:'Clear draft'}]);assert.throws(()=>validateApplicationCommercialRewriteJson('{"segments":[]}', ['one']));assert.throws(()=>validateApplicationCommercialRewriteJson('{"segments":[{"id":"foreign","text":"New fact"}]}',['one']));});
