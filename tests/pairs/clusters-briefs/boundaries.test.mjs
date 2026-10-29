import '../../helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');
const kc = await import('../../../lib/keyword-clusters.ts');

test('clustering is deterministic and order-independent', () => {
  const ps = [['pica kaunas', 100, 'transactional'], ['picos kaune', 50, 'transactional'], ['pica su pristatymu', 30, 'transactional'], ['sushi kaunas', 80, 'transactional']].map(([keyword, searchVolume, mainIntent]) => ({ keyword, searchVolume, mainIntent, keywordDifficulty: null }));
  const a = kc.clusterPhrases(ps, ['Kaunas']), b = kc.clusterPhrases([...ps].reverse(), ['Kaunas']);
  assert.deepEqual(a, b);
  assert.deepEqual(kc.headTerms('Picos Kaune', ['Kaunas']), ['picos']);
});

test('cluster sets and briefs are kept, never overwritten; QA cannot approve; briefs cannot be added once execution started', () => {
  const c = read('lib/keyword-clusters.ts'), b = read('lib/decision-briefs.ts');
  assert.ok(!/UPDATE keyword_cluster_sets|DELETE FROM keyword_cluster_sets|UPDATE decision_briefs|DELETE FROM decision_briefs/.test(c + b));
  assert.ok(!/approveDecision|state='approved'/.test(b), 'the brief module never approves');
  assert.match(b, /if \(\["executing", "completed", "measuring", "cancelled"\]\.includes\(d0\.state\)\) throw/);
  assert.match(b, /if \(!\["approved", "executing", "completed", "measuring"\]\.includes\(d\.state\) \|\| d\.approvedVersion === null\) throw/);
  assert.match(read('app/api/keyword-clusters/route.ts'), /ownerFromRequest\(request, "operate"\)/);
});
