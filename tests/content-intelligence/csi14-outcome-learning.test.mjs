import '../helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
const {classifyContentOutcome}=await import('../../lib/content-intelligence/outcome-learning.ts');
test('CSI14: unverified observations cannot become successful learning outcomes',()=>{assert.equal(classifyContentOutcome({measured:false,verified:false,outcomeType:'reply-positive'}),'unknown');assert.equal(classifyContentOutcome({measured:true,verified:false,outcomeType:'reply-positive'}),'unknown');assert.equal(classifyContentOutcome({measured:true,verified:true,outcomeType:'invented-metric'}),'unknown');});
