import '../helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
const {classifyClaimCandidate,containsFactualPromise,hasExplicitInferenceLanguage}=await import('../../lib/content-intelligence/claim-grounding.ts');
test('CSI03: inference language and factual promises are distinguished from grounded measurements',()=>{assert.equal(containsFactualPromise('We guarantee results.'),true);assert.equal(hasExplicitInferenceLanguage('This may improve clarity.'),true);assert.equal(classifyClaimCandidate({text:'We recommend testing the contact flow.'}),'recommendation');assert.equal(classifyClaimCandidate({text:'Rating is 4.5'}),'measured');});
