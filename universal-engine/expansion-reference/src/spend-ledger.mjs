/** One financial projection shared by workflow decisions, previews and care monitors. */
import { budgetAvailability } from './calculations.mjs';
export function spendLedgerPosition(record, facts) {
    const commitments = Object.values(facts.commitments ?? {}).filter((x)=>x.state === 'active').reduce((n, x)=>n + BigInt(x.remainingMinor ?? x.amountMinor), BigInt(record.commitmentsMinor));
    const expenses = Object.values(facts.expenses ?? {}).reduce((n, x)=>n + BigInt(x.amountMinor), BigInt(record.actualMinor));
    const credits = Object.values(facts.creditNotes ?? {}).reduce((n, x)=>n + BigInt(x.amountMinor), 0n);
    if (credits > expenses) throw new Error('credits exceed recorded expenses');
    return {
        ...budgetAvailability({
            ...record,
            commitmentsMinor: String(commitments),
            actualMinor: String(expenses - credits)
        }),
        actualMinor: String(expenses - credits),
        commitmentsMinor: String(commitments),
        creditMinor: String(credits)
    };
}
