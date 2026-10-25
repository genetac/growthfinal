import '../helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
const {buildColdEmailDefinition}=await import('../../lib/content-intelligence/generators/cold-email.ts');
test('CSI07: cold email refuses ungrounded observations',()=>{const input={workspaceId:'a',businessId:'b',businessName:'Synthetic',language:'en',audience:'Owner',requestedBy:'owner',observations:[],opportunity:{},suggestedFirstStep:{}};assert.throws(()=>buildColdEmailDefinition(input),/grounded/);assert.throws(()=>buildColdEmailDefinition({...input,observations:[{id:'fake',text:'Traffic doubled'}]}),/Evidence/);});
