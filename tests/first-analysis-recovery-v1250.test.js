const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const bg = fs.readFileSync('background.js', 'utf8');
const ui = fs.readFileSync('sidepanel.js', 'utf8');

function extractFunction(name) {
  const start = bg.indexOf(`function ${name}(`);
  assert(start >= 0, `missing ${name}`);
  const sigEnd = bg.indexOf(') {', start);
  assert(sigEnd >= 0, `missing body for ${name}`);
  const brace = sigEnd + 2;
  let depth = 0;
  for (let i = brace; i < bg.length; i++) {
    if (bg[i] === '{') depth++;
    else if (bg[i] === '}') {
      depth--;
      if (depth === 0) return bg.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated ${name}`);
}

// 1. Current scan identity/cache contract is the strict First Analysis release.
assert(bg.includes("const BUSINESS_SCAN_REKVIZITAI_VERSION_V9171 = '1.25.0-strict-rekvizitai-first-analysis';"));
assert(bg.includes("registryMatchRole === 'selected'"));
assert(bg.includes("rekvizitaiCandidateLimit:analysisDepthV1250 === 'target-full' ? 3 : 1"));
assert(bg.includes("options?.rekvizitaiCandidateLimit || (persistLookup ? 3 : 1)"));

// 2. Target/peer depth must remain intentionally different for phone throughput.
const depthCtx = {};
vm.runInNewContext(`${extractFunction('scanAnalysisDepthV1250')}; this.fn = scanAnalysisDepthV1250;`, depthCtx);
assert.equal(depthCtx.fn({ targetMarketPrimary:true }), 'target-full');
assert.equal(depthCtx.fn({ selectedBusinessLookup:true }), 'target-full');
assert.equal(depthCtx.fn({ selectedMapsProfile:true }), 'target-full');
assert.equal(depthCtx.fn({}), 'peer-fast');

// 3. Strict registry bridge must reject name-only matches when Maps address exists.
const bridgeCtx = {
  businessLookupComparableV9160: (v='') => String(v).toLowerCase().trim(),
  businessLookupCityV9161: (v='') => String(v).split(',').map(s=>s.trim()).filter(Boolean).slice(-1)[0] || ''
};
vm.runInNewContext(`${extractFunction('strictRegistryBridgeV1250')}; this.fn = strictRegistryBridgeV1250;`, bridgeCtx);
let bridge = bridgeCtx.fn(
  { address:'Main 1, Kėdainiai' },
  { readStatus:'observed', anchors:{ registryExactName:40 } },
  { city:'Kėdainiai', otherCity:false, sameAddress:false, addressMatchScore:0 }
);
assert.equal(bridge.accepted, false, 'name-only registry result must not beat an unverified Maps address');
bridge = bridgeCtx.fn(
  { address:'Main 1, Kėdainiai' },
  { readStatus:'observed', anchors:{ address:40 } },
  { city:'Kėdainiai', otherCity:false, sameAddress:true, addressMatchScore:40 }
);
assert.equal(bridge.accepted, true);
assert.equal(bridge.address, true);
bridge = bridgeCtx.fn(
  { address:'Main 1, Kėdainiai' },
  { readStatus:'observed', anchors:{ phone:25 } },
  { city:'Kėdainiai', otherCity:false, sameAddress:false, addressMatchScore:0 }
);
assert.equal(bridge.accepted, true);
assert.equal(bridge.phone, true);

// 4. First Analysis is deterministic and carries useful pre-AI diagnostics without inventing paid metrics.
const faCtx = {};
vm.runInNewContext(`
const FIRST_ANALYSIS_VERSION_V1250='1.25.0';
${extractFunction('firstAnalysisActionListV1250')}
${extractFunction('buildDeterministicFirstAnalysisV1250')}
this.fn=buildDeterministicFirstAnalysisV1250;
`, faCtx);
const fa = faCtx.fn({
  mapsWebsite:'https://example.test',
  gbpAudit:{ score:4, missingFields:['hours'] },
  reviewAudit:{ flags:['Only 8 reviews — easy to improve'] },
  seoAudit:{ score:62, issues:['Missing canonical'], opportunities:['Improve title'] },
  pageSpeed:{ mobileScore:null },
  geoAudit:{ score:58 },
  localSeoAudit:{ score:71 },
  opportunityScore:{ score:68, coveragePercent:75 },
  registryEvidence:{ eligible:true, status:'observed', selectedCompany:{ title:'UAB Example', identityScore:92 }, alternateCompanies:[] }
}, 'target-full');
assert.equal(fa.generatedWithoutAi, true);
assert.equal(fa.scores.geoAnswerReadiness, 58);
assert.equal(fa.scores.localSearchReadiness, 71);
assert.equal(fa.scores.mobilePerformance, null);
assert(fa.truth.unmeasured.includes('current organic rank'));
assert(fa.truth.unmeasured.includes('backlink totals'));
assert(fa.actions.includes('Missing canonical'));

// 5. Core scan must run website/profile diagnostics before optional AI and keep peer scans shallow.
assert(bg.includes("'__growth_os_competitor_shallow__'"));
assert(bg.includes('merged.geoAudit = auditBuildersV1250.buildGeoAudit(merged, null)'));
assert(bg.includes('merged.localSeoAudit = auditBuildersV1250.buildLocalSeoAudit(merged, null)'));
assert(bg.includes('merged.firstAnalysis = buildDeterministicFirstAnalysisV1250(merged, analysisDepthV1250)'));
assert(bg.includes("'First Analysis complete · Maps + strict Rekvizitai identity + website/profile diagnostics saved · AI Review optional'"));

// 6. Phone UI must make First Analysis a visible pre-AI stage.
assert(ui.includes('Run First Analysis + local market'));
assert(ui.includes('Run First Analysis only'));
assert(ui.includes('First Analysis · deterministic · no AI'));
assert(ui.includes("metricTile('GEO readiness'"));
assert(ui.includes("metricTile('Local readiness'"));
assert(ui.includes("metricTile('Mobile PageSpeed', mobile ?? 'Not measured'"));

console.log('first-analysis-recovery-v1250: 6/6 PASS');
