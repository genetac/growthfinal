import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectPhpRuntime,requiredPhpExtensions,needsPhp} from '../../../scripts/check-php-runtime.cjs';

test('the complete PHP CLI reports its version and extensions before the suite starts',()=>{
  const report=inspectPhpRuntime();assert.equal(report.ok,true,report.message);assert.ok(report.runtime.versionId>=80100);
  assert.ok(requiredPhpExtensions.every(extension=>report.runtime.extensions.map(row=>row.toLowerCase()).includes(extension)));
});
test('PHP-dependent selections require runtime admission; read-only inventories and pure plans do not invoke it',()=>{
  assert.equal(needsPhp(['tests/pairs/intake-php/behavior.test.mjs']),true);
  assert.equal(needsPhp(['tests/pairs/client-operations/behavior.test.mjs']),true);
  assert.equal(needsPhp(['tests/pairs/business-growth-workflow/behavior.test.mjs']),false);
});
