import test from 'node:test';
import assert from 'node:assert/strict';
import {clientEngagementOverlay} from '../../../lib/client-engagement-overlay.generated.ts';
import {build} from '../../helpers/standalone-crm.mjs';

test('a missing or unexpected engine source refuses generation instead of silently shipping stale privacy',()=>{
 for(const runtime of ['node','php']){
  const path=Object.keys(clientEngagementOverlay[runtime])[0];
  assert.throws(()=>build(runtime,['crm'],[],{[path]:'unexpected source'}),/source has changed/);
  assert.throws(()=>build(runtime,['crm'],[path]),/missing/);
 }
});
