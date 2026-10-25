import '../helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
const {getCopyQualityPolicy}=await import('../../lib/content-intelligence/artifact-policy.ts');const {evaluateCopyQuality}=await import('../../lib/content-intelligence/copy-quality.ts');
test('CSI04: unsupported guarantees block commercial copy',()=>{assert.equal(getCopyQualityPolicy('cold-email').maxUnsupportedFactualClaims,0);const report=evaluateCopyQuality({text:'Guaranteed results. We will double your traffic.',context:{workspaceId:'a',businessId:'b',artifactId:'draft',artifactType:'cold-email',language:'en',protectedSpans:[],evidenceCoverage:0,unsupportedFactualClaims:2,claimCandidates:[]}});assert.equal(report.state,'block');});
