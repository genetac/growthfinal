import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('versions, scores and events are append-only; receipts change only from started to their end state', () => {
  const src = read('lib/growth-decisions.ts');
  assert.ok(!/UPDATE growth_decision_(versions|scores|events)|DELETE FROM growth_decision/.test(src));
  assert.match(src, /UPDATE growth_decision_receipts SET status=\?, external_ref=\?, error=\?, completed_at=\? WHERE id=\?/);
  assert.match(src, /if \(receipt\.status !== "started"\) return getDecision/);
});

test('approval needs the approve permission, the current version, a reason, a permitted action and no blocking risk; execution checks it again', () => {
  assert.match(read('app/api/growth-decisions/route.ts'), /ownerFromRequest\(request, action === "approve" \? "approve" : "operate"\)/);
  const src = read('lib/growth-decisions.ts');
  for (const s of ['if (r.state !== "in_review") throw', 'if (Number(input.version) !== Number(r.version)) throw', 'if (!reason) throw', 'if (!action) throw', 'if (s.risk === "blocked") throw new DecisionError("A blocking risk is recorded.", 409)', 'if (Number(r.approved_version) !== Number(r.version)) throw new DecisionError("The approval does not cover the current version."']) assert.ok(src.includes(s), s);
});

test('the scoring version list is extended, never edited in place, and every score stores its weights and inputs', () => {
  const sc = read('lib/decision-scoring.ts');
  assert.match(sc, /\{ id: "growth-score-v1", status: "active", weights: \{ demand: 25, commercialFit: 20, achievability: 20, margin: 15, trend: 10, strategicFit: 10 \}/);
  assert.match(read('lib/growth-decisions.ts'), /JSON\.stringify\(result\.weights\), JSON\.stringify\(\{ \.\.\.inputs, observationIds: archive\.observationIds, market: archive\.market \}\)/);
});
