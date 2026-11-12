import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectPhpRuntime,requiredPhpExtensions} from '../../../scripts/check-php-runtime.cjs';

test('an absent binary, bad output or unsupported PHP produces one actionable prerequisite failure',()=>{
  const missing=inspectPhpRuntime(()=>({error:{code:'ENOENT'},status:null}));assert.equal(missing.code,'php-unavailable');assert.match(missing.message,/PATH/);
  assert.equal(inspectPhpRuntime(()=>({status:0,stdout:'Warning: startup failure'})).code,'php-invalid-output');
  const old=inspectPhpRuntime(()=>({status:0,stdout:JSON.stringify({version:'8.0.30',versionId:80030,extensions:requiredPhpExtensions})}));assert.equal(old.ok,false);assert.equal(old.code,'php-version');
});
test('one missing extension is identified instead of misreported as many broken modules',()=>{
  const report=inspectPhpRuntime(()=>({status:0,stdout:JSON.stringify({version:'8.3.6',versionId:80306,extensions:requiredPhpExtensions.filter(row=>row!=='mbstring'),ini:'/example/php.ini'})}));
  assert.equal(report.ok,false);assert.deepEqual(report.missing,['mbstring']);assert.match(report.message,/php --ini/);assert.equal(report.runtime.ini,'/example/php.ini');
});
