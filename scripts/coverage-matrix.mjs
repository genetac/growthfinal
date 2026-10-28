#!/usr/bin/env node
// Capability matrix by business type and client kit, generated from the coverage map (engine coverage.ts) and the kits'
// declared capabilities (client-runtime-adapters/kit-capabilities.json), for the handover. Never edited by hand:
//   node scripts/coverage-matrix.mjs            prints the markdown table
//   node scripts/coverage-matrix.mjs --check    exits 1 when docs/current/CRM-LOYALTY-HANDOVER.md holds another table
import { readFileSync } from 'node:fs';
import { BUSINESS_TYPES, blueprintFor, FEATURES } from '../engagement/packages/engagement-core/src/index.ts';
import { coverageByKit } from '../lib/engagement-coverage.ts';

const SHORT = { ready: 'R', owner_setup: 'O', provider_work: 'P', not_offered: '–' };
const LABEL = { customers: 'Customers', points: 'Points', stamps: 'Stamps', tiers: 'Tiers', tier_boost: 'Tier boost', tier_rewards: 'Tier rewards', tier_thank_you: 'Tier thank-you', referrals: 'Referrals', newsletters: 'Newsletters', member_page: 'Member page' };
const label = (f) => LABEL[f] ?? f.replace(/^activity:(\w+):(\w+)$/, (_m, k, w) => `${k} (${w === 'manual' ? 'staff' : 'auto'})`);

export function matrix() {
  const rows = BUSINESS_TYPES.map((t) => ({ t, c: coverageByKit({ businessType: t, programs: blueprintFor(t).programs, regulatedConfirmation: null }) }));
  const head = `| Feature | ${BUSINESS_TYPES.join(' | ')} |\n|---|${BUSINESS_TYPES.map(() => '---').join('|')}|`;
  const lines = FEATURES.map((f) => `| ${label(f)} | ${rows.map(({ c }) => ['node', 'php'].map((k) => SHORT[c.kits[k].entries.find((e) => e.feature === f)?.status ?? 'provider_work']).join('/')).join(' | ')} |`);
  return `${head}\n${lines.join('\n')}\n`;
}

const BEGIN = '<!-- coverage-matrix:begin -->', END = '<!-- coverage-matrix:end -->';
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const table = matrix();
  if (process.argv.includes('--check')) {
    const doc = readFileSync(new URL('../docs/current/CRM-LOYALTY-HANDOVER.md', import.meta.url), 'utf8');
    const inDoc = doc.slice(doc.indexOf(BEGIN) + BEGIN.length, doc.indexOf(END)).trim();
    if (inDoc !== table.trim()) { console.error('The handover capability matrix is out of date: node scripts/coverage-matrix.mjs'); process.exit(1); }
    console.log(JSON.stringify({ status: 'CURRENT' }));
  } else process.stdout.write(table);
}
