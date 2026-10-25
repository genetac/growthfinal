import '../helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
const {ContentArtifactEngine}=await import('../../lib/content-intelligence/artifact-engine.ts');const {buildContentBrief}=await import('../../lib/content-intelligence/brief-builder.ts');
test('CSI06: cross-tenant grounding is rejected before any model runs',async()=>{let calls=0;const engine=new ContentArtifactEngine({repositories:{},generator:{generate:async()=>{calls++;}}});const brief=buildContentBrief({workspaceId:'a',businessId:'one',artifactType:'seo-plan',goal:'Useful page',audience:'Owner',language:'en',requestedBy:'owner'});await assert.rejects(engine.generate({brief,groundingContext:{workspaceId:'b',businessId:'two'}}),/scope/);assert.equal(calls,0);});
