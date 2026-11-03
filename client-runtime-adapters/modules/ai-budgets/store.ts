/** AI and messaging budgets: the owner's view over the shared budget ledger that costly packs reserve against. */
import type {DatabaseSync} from 'node:sqlite';
import {BudgetLedger} from '../../kernel/node/budget.ts';

export class AiBudgetsStore extends BudgetLedger {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
}
