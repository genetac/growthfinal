import test from 'node:test';import assert from 'node:assert/strict';
import {normalizeModuleLayerCheck,moduleLayerEvidenceState} from '../../../lib/module-layer-evidence.ts';import {sample,now} from './helpers.mjs';

test('scope, version, runtime and source cannot be forged or silently omitted',()=>{
 for(const [override,pattern] of [[{businessId:'another'},/unsupported fields/],[{moduleId:'other'},/Unknown module/],[{layerId:'other'},/known module layer/],[{scopeVersion:'old'},/plan changed/],[{layerId:'php',runtime:'node'},/runtime must match/],[{sourceReference:''},/Source or execution receipt/]])assert.throws(()=>normalizeModuleLayerCheck(sample(override),now),pattern);
 assert.throws(()=>moduleLayerEvidenceState([],'crm','',now),/business scope/);
});
test('provider and failure results need honest references and dispositions',()=>{
 assert.throws(()=>normalizeModuleLayerCheck(sample({kind:'provider'}),now),/Provider receipt/);
 assert.throws(()=>normalizeModuleLayerCheck(sample({result:'blocked'}),now),/Failure \/ blocked disposition/);
 assert.throws(()=>normalizeModuleLayerCheck(sample({observedAt:'2026-11-04T00:00:00.000Z'}),now),/future/);
 assert.throws(()=>normalizeModuleLayerCheck(sample({recheckAfter:'2026-11-03T09:00:00.000Z'}),now),/recheck/);
});
