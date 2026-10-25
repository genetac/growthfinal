import '../helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
const {assertAuthorityTargetEligibleForOutreach}=await import('../../lib/content-intelligence/adapters/authority-model-adapter.ts');
test('CSI09: an unqualified backlink target cannot authorize outreach',()=>{assert.throws(()=>assertAuthorityTargetEligibleForOutreach({id:'target',workspaceId:'a',businessId:'b',status:'candidate',qualificationJson:'{}'},{workspaceId:'a',businessId:'b'}),/qualif|approved|contact|eligible/i);});
