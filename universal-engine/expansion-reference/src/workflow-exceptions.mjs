/** Explicit manual exception paths. These never transmit a refund, purchase or stock movement. */
export function extendExceptionWorkflows(specs, { a, v, ensure, positiveMinor, spendPosition, instant, observed, future }) {
    const spend = specs['spend-control'].actions;
    spend['invoice-part'] = a('open', 'open', {
        commitmentId: v.id,
        expenseId: v.id,
        amountMinor: positiveMinor
    }, [
        'receipt'
    ], false, (c)=>{
        const p = c.facts.commitments[c.input.commitmentId];
        ensure(p?.state === 'active', 'active commitment required');
        ensure(!Object.hasOwn(c.facts.expenses, c.input.expenseId), 'duplicate expense');
        ensure(Object.keys(c.facts.expenses).length < 1000, 'expense limit reached');
        const remaining = BigInt(p.remainingMinor ?? p.amountMinor), amount = BigInt(c.input.amountMinor);
        ensure(amount <= remaining, 'invoice exceeds remaining commitment');
        p.remainingMinor = String(remaining - amount);
        if (remaining === amount) p.state = 'invoiced';
        c.facts.expenses[c.input.expenseId] = {
            amountMinor: c.input.amountMinor,
            commitmentId: c.input.commitmentId
        };
    });
    spend['increase-reservation'] = a('open', 'open', {
        commitmentId: v.id,
        amountMinor: positiveMinor
    }, [
        'approval'
    ], true, (c)=>{
        const p = c.facts.commitments[c.input.commitmentId];
        ensure(p?.state === 'active', 'active commitment required');
        ensure(BigInt(c.input.amountMinor) <= BigInt(spendPosition(c).availableMinor), 'budget exceeded');
        p.remainingMinor = String(BigInt(p.remainingMinor ?? p.amountMinor) + BigInt(c.input.amountMinor));
        p.amountMinor = String(BigInt(p.amountMinor) + BigInt(c.input.amountMinor));
    });
    spend['record-credit'] = a('open', 'open', {
        creditId: v.id,
        expenseId: v.id,
        amountMinor: positiveMinor
    }, [
        'receipt'
    ], false, (c)=>{
        const expense = c.facts.expenses[c.input.expenseId];
        ensure(expense, 'expense unavailable');
        const credits = c.facts.creditNotes ??= {};
        ensure(!Object.hasOwn(credits, c.input.creditId), 'duplicate credit');
        ensure(Object.keys(credits).length < 1000, 'credit limit reached');
        const previous = Object.values(credits).filter((x)=>x.expenseId === c.input.expenseId).reduce((n, x)=>n + BigInt(x.amountMinor), 0n);
        ensure(previous + BigInt(c.input.amountMinor) <= BigInt(expense.amountMinor), 'credits exceed invoice');
        credits[c.input.creditId] = {
            expenseId: c.input.expenseId,
            amountMinor: c.input.amountMinor
        };
    });
    spend.reopen = Object.assign(a('closed', 'open', {
        reason: v.text
    }, [
        'approval'
    ], true, (c)=>{
        (c.facts.closedPeriods ??= []).push({
            atMs: c.now,
            position: c.facts.position,
            reason: c.input.reason
        });
        delete c.facts.position;
    }), {
        newEvidenceCycle: true
    });
    const orders = specs['order-operations'].actions;
    orders['request-return'] = Object.assign(a([
        'partial',
        'fulfilled',
        'complete'
    ], 'return_pending', {
        returnId: v.id,
        fulfillmentId: v.id,
        units: v.positive,
        reason: v.text
    }, [
        'checklist'
    ], false, (c)=>{
        const f = c.facts.fulfillments[c.input.fulfillmentId];
        ensure(f, 'fulfillment unavailable');
        const requests = c.facts.returnRequests ??= {};
        ensure(!Object.hasOwn(requests, c.input.returnId), 'duplicate return request');
        ensure(Object.keys(requests).length < 1000, 'return request limit reached');
        const returned = Object.values(c.facts.returnReceipts ?? {}).filter((x)=>x.fulfillmentId === c.input.fulfillmentId).reduce((n, x)=>n + x.units, 0);
        ensure(c.input.units <= f.units - returned, 'return exceeds fulfilled units');
        requests[c.input.returnId] = {
            ...c.input,
            originalState: c.state,
            originalEvidenceIds: c.activeEvidenceIds,
            state: 'pending',
            receivedUnits: 0
        };
        c.facts.pendingReturnId = c.input.returnId;
    }), {
        newEvidenceCycle: true
    });
    orders['approve-return'] = a('return_pending', 'return_authorized', {}, [
        'approval'
    ], true, (c)=>{
        c.facts.returnRequests[c.facts.pendingReturnId].state = 'authorized';
    });
    orders['deny-return'] = a('return_pending', 'complete', {
        reason: v.text
    }, [
        'checklist'
    ], true, (c)=>{
        const r = c.facts.returnRequests[c.facts.pendingReturnId];
        r.state = 'denied';
        r.denialReason = c.input.reason;
        c.restoreEvidenceIds = r.originalEvidenceIds;
        delete c.facts.pendingReturnId;
        return r.originalState;
    });
    orders['record-return'] = a('return_authorized', 'return_authorized', {
        receiptId: v.id,
        units: v.positive,
        returnedAt: v.instant
    }, [
        'receipt'
    ], false, (c)=>{
        observed(c.input.returnedAt, c.now);
        const r = c.facts.returnRequests[c.facts.pendingReturnId], receipts = c.facts.returnReceipts ??= {};
        ensure(!Object.hasOwn(receipts, c.input.receiptId), 'duplicate return receipt');
        ensure(Object.keys(receipts).length < 1000, 'return receipt limit reached');
        ensure(r.receivedUnits + c.input.units <= r.units, 'return receipt exceeds authorized units');
        const line = c.facts.fulfillments[r.fulfillmentId].lineId;
        ensure(c.facts.fulfilled[line] >= c.input.units, 'return would make fulfillment negative');
        r.receivedUnits += c.input.units;
        c.facts.fulfilled[line] -= c.input.units;
        receipts[c.input.receiptId] = {
            returnId: r.returnId,
            fulfillmentId: r.fulfillmentId,
            lineId: line,
            units: c.input.units,
            returnedAt: c.input.returnedAt
        };
        if (r.receivedUnits === r.units) {
            r.state = 'received';
            delete c.facts.pendingReturnId;
            return Object.values(c.facts.fulfilled).some((x)=>x > 0) ? 'partial' : 'accepted';
        }
    });
    const quality = specs['delivery-quality'].actions;
    quality.reopen = Object.assign(a('complete', 'in_progress', {
        reworkId: v.id,
        reason: v.text
    }, [
        'approval',
        'execution'
    ], true, (c)=>{
        const runs = c.facts.rework ??= {};
        ensure(!Object.hasOwn(runs, c.input.reworkId), 'duplicate rework reference');
        ensure(Object.keys(runs).length < 100, 'rework limit reached');
        runs[c.input.reworkId] = {
            reason: c.input.reason,
            openedAtMs: c.now,
            previousCheckpoints: structuredClone(c.facts.verified),
            openedBy: c.actor
        };
        c.facts.verified = {};
    }), {
        newEvidenceCycle: true
    });
    specs['security-events'].actions.dismiss = a('triaged', 'dismissed', {
        reason: v.text
    }, [
        'checklist',
        'approval'
    ], true, (c)=>{
        ensure(c.facts.triage?.confirmedIncident === false, 'confirmed incident cannot be dismissed as a false positive');
        c.facts.disposition = {
            reason: c.input.reason,
            reviewedBy: c.actor,
            atMs: c.now,
            classification: 'manual-false-positive-review'
        };
    });
    specs.continuity.actions['plan-retest'] = Object.assign(a('tested', 'scheduled', {
        plannedAt: v.instant,
        reason: v.text
    }, [
        'checklist'
    ], false, (c)=>{
        future(c.input.plannedAt, c.now);
        (c.facts.priorDrills ??= []).push({
            ...c.facts.drill,
            targetsMet: c.facts.targetsMet,
            retestReason: c.input.reason
        });
        ensure(c.facts.priorDrills.length <= 100, 'drill history limit reached');
        c.facts.plannedAt = c.input.plannedAt;
        delete c.facts.drill;
        delete c.facts.targetsMet;
    }), {
        newEvidenceCycle: true
    });
    specs['goals-feedback'].actions['revise-target'] = a('active', 'active', {
        milestoneId: v.id,
        target: v.positive,
        reason: v.text
    }, [
        'approval'
    ], true, (c)=>{
        const milestone = c.config.milestones.find((x)=>x.milestoneId === c.input.milestoneId);
        ensure(milestone, 'unknown milestone');
        const history = c.facts.targetRevisions ??= [];
        ensure(history.length < 1000, 'target revision limit reached');
        history.push({
            milestoneId: milestone.milestoneId,
            oldTarget: milestone.target,
            newTarget: c.input.target,
            reason: c.input.reason,
            reviewedBy: c.actor,
            atMs: c.now
        });
        milestone.target = c.input.target;
    });
}
