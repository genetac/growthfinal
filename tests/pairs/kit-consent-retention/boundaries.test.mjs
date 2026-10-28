import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertAll } from '../../helpers/engine.mjs';

test('no consent means no enrolment; under 18 is refused; a closed account cannot earn; amounts survive erasure', () => {
  assertAll(assert, 'enrolment needs the adult|members are adults|only a closed account|forfeit writes off|erasure: value|erasing a contact', 6);
});

test('consent rows cannot be edited or deleted', () => {
  assertAll(assert, 'withdrawing push is honoured|history cannot be edited', 2);
});

test('the marketing e-mail path stays blocked until KIT-CRM-2 has its own passing pair', () => {
  // Revised 28 October 2026: KIT-CRM-2 now has its own pair (marketing-email). The win-back campaign still never e-mails.
  const root = new URL('../../../', import.meta.url);
  const crm = readFileSync(new URL('client-runtime-adapters/overlays/node/src/lib/crm.ts', root), 'utf8');
  assert.match(crm, /Reklaminiai laiškai išjungti/);
  assert.match(crm, /if\(opts\.sendEmail!==false\)throw/);
  // Revised again 28 October 2026: the pair may sit in the current registry or in a finished, kept stage.
  const registry = JSON.parse(readFileSync(new URL('tests/pairs/registry.json', root), 'utf8'));
  const kept = ['stage-2.json', 'stage-3.json'].map((n) => { try { return JSON.parse(readFileSync(new URL('tests/archive/' + n, root), 'utf8')); } catch { return { files: [] }; } });
  assert.ok(registry.pairs.some((p) => p.id === 'marketing-email') || kept.some((l) => l.files.some((x) => x.origin?.pair === 'marketing-email' && x.state === 'run')), 'KIT-CRM-2 has its own pair');
  const units = readFileSync(new URL('lib/engagement-units.ts', root), 'utf8');
  assert.match(units, /id: 'KIT-CRM-2'[\s\S]*?status: 'built'/);
  const backbone = readFileSync(new URL('lib/client-backbone.ts', root), 'utf8');
  assert.match(backbone, /Marketing email is off until the owner switches it on/);
});

test('retention and erasure run only from the member\'s own session or the owner, and the crons need the shared secret', () => {
  const root = new URL('../../../client-runtime-adapters/overlays/node/src/app/api/', import.meta.url);
  const erase = readFileSync(new URL('me/erase/route.ts', root), 'utf8');
  assert.match(erase, /b\.confirm !== true/);
  for (const f of ['cron/retention/route.ts', 'cron/engagement-reconcile/route.ts']) {
    const text = readFileSync(new URL(f, root), 'utf8');
    assert.match(text, /expected\.length < 24/);
    assert.match(text, /timingSafeEqual/);
  }
});
