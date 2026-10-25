import '../helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
const {createProtectedSpanSet,maskProtectedText,validateProtectedRewrite,restoreProtectedText}=await import('../../lib/content-intelligence/protected-spans.ts');
test('CSI02: protected business literals survive rewrite and missing tokens block release',()=>{const spans=createProtectedSpanSet([{kind:'business-name',value:'Synthetic Restaurant'}]),env=maskProtectedText('Call Synthetic Restaurant today.',spans);assert.equal(validateProtectedRewrite(env.maskedText,env).ok,true);assert.equal(restoreProtectedText(env.maskedText,env).text,'Call Synthetic Restaurant today.');assert.equal(validateProtectedRewrite('Call another business.',env).ok,false);});
