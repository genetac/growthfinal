// What to do with value programs when two customer records turn out to be the
// same person. Balances are never combined automatically.

import type { Account, Id } from './types.ts';

export type MergeStep =
  | { program: Id; action: 'nothing' }
  | { program: Id; action: 'repoint'; account: Id }
  | { program: Id; action: 'decide'; survivor: Id; merged: Id; reason: 'both_have_value' | 'both_have_history' };

export function planMerge(survivor: Account[], merged: Account[]): MergeStep[] {
  const programs = new Set([...survivor, ...merged].map((a) => a.programId));
  const steps: MergeStep[] = [];
  for (const p of programs) {
    const s = survivor.find((a) => a.programId === p);
    const m = merged.find((a) => a.programId === p);
    if (!m) { steps.push({ program: p, action: 'nothing' }); continue; }
    if (!s) { steps.push({ program: p, action: 'repoint', account: m.id }); continue; }
    const value = (a: Account) => a.balance !== 0 || a.held !== 0 || a.debt !== 0;
    const history = (a: Account) => a.totals.earned + a.totals.spent + a.totals.expired + Math.abs(a.totals.adjusted) > 0;
    if (value(s) && value(m)) steps.push({ program: p, action: 'decide', survivor: s.id, merged: m.id, reason: 'both_have_value' });
    else if (history(s) && history(m)) steps.push({ program: p, action: 'decide', survivor: s.id, merged: m.id, reason: 'both_have_history' });
    else steps.push({ program: p, action: 'repoint', account: value(m) || history(m) ? m.id : s.id });
  }
  return steps;
}
