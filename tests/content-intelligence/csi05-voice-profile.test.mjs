import '../helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
const {createPresetVoiceProfile,evaluateVoiceMatch}=await import('../../lib/content-intelligence/voice-profile.ts');
test('CSI05: language mismatch remains reviewable',()=>{const profile=createPresetVoiceProfile('warm-local-business','lt');assert.equal(profile.language,'lt');const result=evaluateVoiceMatch('A clear restaurant menu and booking flow.',profile,'en');assert.equal(result.state,'review');assert.ok(result.findings.some(row=>row.code==='LANGUAGE_MISMATCH'));});
