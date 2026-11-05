import test from 'node:test';
import assert from 'node:assert/strict';
import {bindManualCapability} from '../../../src/capability-port.mjs';
test('unknown modules and incomplete host bridges are rejected',()=>{
 assert.throws(()=>bindManualCapability({},'unknown'),/unknown/);
 assert.throws(()=>bindManualCapability({},'cash-flow'),/bridge required/);
});
