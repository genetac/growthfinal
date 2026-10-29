import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('outcomes are append-only and measuring never calls a provider', () => {
  const src = read('lib/decision-outcomes.ts');
  assert.ok(!/UPDATE decision_outcomes|DELETE FROM decision_outcomes/.test(src));
  assert.ok(!/fetch\(|dataForSeo|archivedRequest/.test(src), 'outcomes read stored data only');
  assert.match(src, /Observed change, not attributed/);
});

test('scoring versions: approval needs the approve permission and a reason; versions are retired, never edited', () => {
  assert.match(read('app/api/decision-outcomes/route.ts'), /ownerFromRequest\(request, action === "decide-version" \? "approve" : "operate"\)/);
  const src = read('lib/decision-outcomes.ts');
  assert.ok(!/UPDATE scoring_versions SET weights_json/.test(src));
  assert.match(src, /if \(r\.status !== "proposed"\) throw/);
  assert.match(src, /if \(!reason\) throw new DecisionError\("Give the reason\."\)/);
  assert.match(read('lib/growth-decisions.ts'), /scoreDecision\(inputs, await activeVersionFor\(ctx\.workspaceId\)\)/);
});
