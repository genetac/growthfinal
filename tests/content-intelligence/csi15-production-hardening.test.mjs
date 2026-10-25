import '../helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
const {buildContentBrief}=await import('../../lib/content-intelligence/brief-builder.ts');
test('CSI15: contradictory required and prohibited facts are rejected',()=>{assert.throws(()=>buildContentBrief({workspaceId:'a',businessId:'b',artifactType:'seo-plan',goal:'Useful page',audience:'Owner',language:'en',requestedBy:'owner',requiredFacts:['Traffic doubled'],prohibitedClaims:['Traffic doubled']}),/both required and prohibited/);});
