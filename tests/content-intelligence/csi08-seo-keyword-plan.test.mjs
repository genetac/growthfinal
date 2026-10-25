import '../helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
const {buildKeywordPlanDefinition}=await import('../../lib/content-intelligence/generators/keyword-plan.ts');
test('CSI08: keyword plan cannot borrow another tenant grounding',()=>{assert.throws(()=>buildKeywordPlanDefinition({workspaceId:'a',businessId:'b',businessName:'Synthetic',language:'en',keywords:[],groundingContext:{workspaceId:'foreign',businessId:'b'}}),/scope|tenant|business/i);});
