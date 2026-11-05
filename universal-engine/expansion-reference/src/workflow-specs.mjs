/** Executable manual workflows. Evidence is a human attestation, never an inferred provider result. */
import { extendExceptionWorkflows } from './workflow-exceptions.mjs';
import { spendLedgerPosition } from './spend-ledger.mjs';
import { v, fields, whole, minor, instant, unique } from './validation.mjs';
import { budgetAvailability, convertFx, forecastAccuracy, recovery } from './calculations.mjs';
const ids = v.array(v.id, 1, 100), zeroIds = v.array(v.id, 0, 100);
const positiveMinor = (x, k)=>{
    minor(x, k);
    if (BigInt(x) <= 0n) throw new Error(`${k}: positive amount required`);
};
const minorInt = (x, k)=>{
    minor(x, k);
    if (BigInt(x) === 0n) throw new Error(`${k}: positive denominator required`);
};
const score25 = (x, k)=>whole(x, k, 1, 25);
const minutes = (x, k)=>whole(x, k, 1, 525600);
const bounded = (max)=>(x, k)=>whole(x, k, 1, max);
const a = (from, to, input = {}, proof = [], peer = false, run = ()=>{})=>({
        from: Array.isArray(from) ? from : [
            from
        ],
        to,
        input,
        proof,
        peer,
        run
    });
const ensure = (ok, message)=>{
    if (!ok) throw new Error(message);
};
const future = (s, now)=>ensure(instant(s) > now, 'future date required');
const observed = (s, now)=>{
    const t = instant(s);
    ensure(t <= now, 'future observation rejected');
    return t;
};
const listUnique = (xs, key)=>unique(xs, key);
const specs = {
    'cash-flow': {
        initial: 'draft',
        config: {
            minimumReserveMinor: v.signedMinor
        },
        init: ()=>({}),
        actions: {
            review: a('draft', 'reviewed', {}, [
                'measurement'
            ], false, (c)=>{
                const p = c.preview();
                ensure(p.status === 'scenario', 'cash inputs are incomplete');
                c.facts.projection = p;
                c.facts.reserveBreached = BigInt(p.endingMinor) < BigInt(c.config.minimumReserveMinor);
            }),
            approve: a('reviewed', 'approved', {}, [
                'approval'
            ], true),
            close: a('approved', 'closed', {
                actualClosingMinor: v.signedMinor,
                closingDate: v.text
            }, [
                'receipt'
            ], false, (c)=>{
                ensure(c.input.closingDate === c.record.horizon, 'actual closing date must match scenario horizon');
                ensure(Date.parse(c.record.horizon + 'T00:00:00Z') <= c.now, 'cannot close a future horizon');
                c.facts.actualClosingMinor = c.input.actualClosingMinor;
                c.facts.varianceMinor = String(BigInt(c.input.actualClosingMinor) - BigInt(c.facts.projection.endingMinor));
            })
        }
    },
    'tax-workspace': {
        initial: 'draft',
        config: {
            ruleVersionRef: v.id,
            qualifiedReviewerRef: v.id
        },
        init: (c)=>{
            ensure(c.config.qualifiedReviewerRef === c.record.reviewerId, 'reviewer must match obligation');
            return {};
        },
        actions: {
            prepare: a('draft', 'prepared', {}, [
                'document',
                'checklist'
            ]),
            review: a('prepared', 'reviewed', {}, [
                'approval'
            ], true, (c)=>ensure(c.actor === c.record.reviewerId, 'assigned qualified reviewer required')),
            'record-filing': a('reviewed', 'filed', {
                filingReference: v.id,
                filedAt: v.instant
            }, [
                'receipt'
            ], false, (c)=>{
                observed(c.input.filedAt, c.now);
                c.facts.filing = {
                    ...c.input
                };
            }),
            reconcile: a('filed', 'closed', {}, [
                'checklist'
            ], true)
        }
    },
    'fx-exposure': {
        initial: 'draft',
        config: {
            rateObservedAt: v.instant,
            maxRateAgeMinutes: minutes,
            sourceExponent: (x, k)=>whole(x, k, 0, 3),
            targetExponent: (x, k)=>whole(x, k, 0, 3)
        },
        actions: {
            review: a('draft', 'reviewed', {}, [
                'measurement'
            ], false, (c)=>{
                const age = c.now - observed(c.config.rateObservedAt, c.now);
                ensure(age <= c.config.maxRateAgeMinutes * 60000, 'stale exchange rate');
                c.facts.estimate = convertFx({
                    ...c.record,
                    sourceExponent: c.config.sourceExponent,
                    targetExponent: c.config.targetExponent,
                    sourcePerTargetNumerator: c.record.rateNumerator,
                    sourcePerTargetDenominator: c.record.rateDenominator
                });
            }),
            'approve-plan': a('reviewed', 'approved', {}, [
                'approval'
            ], true, (c)=>ensure(c.now - instant(c.config.rateObservedAt) <= c.config.maxRateAgeMinutes * 60000, 'stale exchange rate')),
            'record-outcome': a('approved', 'closed', {
                actualTargetMinor: v.signedMinor
            }, [
                'receipt'
            ], false, (c)=>{
                c.facts.actualTargetMinor = c.input.actualTargetMinor;
                c.facts.varianceMinor = String(BigInt(c.input.actualTargetMinor) - BigInt(c.facts.estimate.targetMinor));
            })
        }
    },
    'spend-control': {
        initial: 'open',
        config: {},
        init: ()=>({
                commitments: {},
                expenses: {}
            }),
        actions: {
            reserve: a('open', 'open', {
                commitmentId: v.id,
                amountMinor: positiveMinor
            }, [
                'approval'
            ], false, (c)=>{
                ensure(!Object.hasOwn(c.facts.commitments, c.input.commitmentId), 'duplicate commitment');
                ensure(Object.keys(c.facts.commitments).length < 1000, 'commitment limit reached');
                const x = spendPosition(c);
                ensure(BigInt(x.availableMinor) >= BigInt(c.input.amountMinor), 'budget exceeded');
                c.facts.commitments[c.input.commitmentId] = {
                    amountMinor: c.input.amountMinor,
                    state: 'active'
                };
            }),
            release: a('open', 'open', {
                commitmentId: v.id
            }, [
                'checklist'
            ], false, (c)=>{
                const p = c.facts.commitments[c.input.commitmentId];
                ensure(p?.state === 'active', 'active commitment required');
                p.state = 'released';
            }),
            'record-expense': a('open', 'open', {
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
                const remaining = BigInt(p.remainingMinor ?? p.amountMinor);
                ensure(BigInt(c.input.amountMinor) <= remaining, 'invoice exceeds remaining commitment');
                const available = BigInt(spendPosition(c).availableMinor) + remaining;
                ensure(BigInt(c.input.amountMinor) <= available, 'budget exceeded');
                p.state = 'invoiced';
                c.facts.expenses[c.input.expenseId] = {
                    amountMinor: c.input.amountMinor,
                    commitmentId: c.input.commitmentId
                };
            }),
            'submit-close': a('open', 'reviewed', {}, [
                'checklist'
            ], false, (c)=>{
                ensure(!Object.values(c.facts.commitments).some((x)=>x.state === 'active'), 'unresolved commitments');
                ensure(BigInt(c.record.commitmentsMinor) === 0n, 'opening commitments must be reconciled in a new budget revision');
                c.facts.position = spendPosition(c);
            }),
            'approve-close': a('reviewed', 'closed', {}, [
                'approval'
            ], true, (c)=>ensure(BigInt(c.facts.position.availableMinor) >= 0n, 'over-budget close requires a reviewed budget revision'))
        }
    },
    'order-operations': {
        initial: 'draft',
        config: {
            lines: v.array(v.shape({
                lineId: v.id,
                orderedUnits: v.positive
            }), 1, 100)
        },
        init: (c)=>{
            ensure(c.record.status === 'pending', 'workflow requires a pending source order');
            listUnique(c.config.lines, (x)=>x.lineId);
            return {
                fulfilled: Object.fromEntries(c.config.lines.map((x)=>[
                        x.lineId,
                        0
                    ])),
                fulfillments: {}
            };
        },
        actions: {
            accept: a('draft', 'accepted', {}, [
                'checklist'
            ]),
            fulfill: a([
                'accepted',
                'partial'
            ], 'partial', {
                fulfillmentId: v.id,
                lineId: v.id,
                units: v.positive
            }, [
                'receipt'
            ], false, (c)=>{
                const line = c.config.lines.find((x)=>x.lineId === c.input.lineId);
                ensure(line, 'unknown order line');
                ensure(!Object.hasOwn(c.facts.fulfillments, c.input.fulfillmentId), 'duplicate fulfillment');
                ensure(Object.keys(c.facts.fulfillments).length < 1000, 'fulfillment limit reached');
                const total = c.facts.fulfilled[line.lineId] + c.input.units;
                ensure(total <= line.orderedUnits, 'over-fulfillment rejected');
                c.facts.fulfilled[line.lineId] = total;
                c.facts.fulfillments[c.input.fulfillmentId] = {
                    lineId: line.lineId,
                    units: c.input.units
                };
                return c.config.lines.every((x)=>c.facts.fulfilled[x.lineId] === x.orderedUnits) ? 'fulfilled' : 'partial';
            }),
            complete: a('fulfilled', 'complete', {}, [
                'approval'
            ], true),
            cancel: a([
                'draft',
                'accepted'
            ], 'cancelled', {
                reason: v.text
            }, [
                'approval'
            ], true, (c)=>{
                c.facts.cancellationReason = c.input.reason;
            })
        }
    },
    'delivery-quality': {
        initial: 'draft',
        config: {
            checkpoints: v.array(v.shape({
                checkpointId: v.id,
                title: v.text
            }), 1, 100)
        },
        init: (c)=>{
            ensure(c.record.status === 'draft', 'workflow requires a draft service job');
            listUnique(c.config.checkpoints, (x)=>x.checkpointId);
            return {
                verified: {}
            };
        },
        actions: {
            assign: a('draft', 'assigned', {
                assigneeId: v.id
            }, [], false, (c)=>{
                c.facts.assigneeId = c.input.assigneeId;
            }),
            start: a('assigned', 'in_progress'),
            'verify-checkpoint': a('in_progress', 'in_progress', {
                checkpointId: v.id
            }, [
                'execution'
            ], true, (c)=>{
                ensure(c.config.checkpoints.some((x)=>x.checkpointId === c.input.checkpointId), 'unknown checkpoint');
                ensure(!Object.hasOwn(c.facts.verified, c.input.checkpointId), 'checkpoint already verified');
                c.facts.verified[c.input.checkpointId] = {
                    actor: c.actor,
                    atMs: c.now,
                    evidenceIds: c.evidenceIds
                };
            }),
            finish: a('in_progress', 'awaiting_review', {}, [
                'checklist'
            ], false, (c)=>ensure(c.config.checkpoints.every((x)=>Object.hasOwn(c.facts.verified, x.checkpointId)), 'unverified quality checkpoints')),
            accept: a('awaiting_review', 'complete', {}, [
                'approval'
            ], true)
        }
    },
    'process-insights': {
        initial: 'open',
        config: {
            stages: ids
        },
        init: (c)=>{
            unique(c.config.stages);
            ensure(c.config.stages.length >= 2, 'at least two stages required');
            ensure(c.record.stage === c.config.stages[0], 'source stage must match first configured stage');
            return {
                events: []
            };
        },
        actions: {
            'record-stage': a('open', 'open', {
                stage: v.id,
                occurredAt: v.instant,
                eventId: v.id
            }, [
                'execution'
            ], false, (c)=>{
                const t = observed(c.input.occurredAt, c.now), es = c.facts.events;
                ensure(c.input.stage === c.config.stages[es.length], 'stage sequence violated');
                ensure(!es.some((x)=>x.eventId === c.input.eventId), 'duplicate process event');
                if (es.length) ensure(t >= instant(es.at(-1).occurredAt), 'out-of-order process event');
                es.push({
                    ...c.input
                });
                if (es.length === c.config.stages.length) {
                    c.facts.elapsedMs = t - instant(es[0].occurredAt);
                    return 'complete';
                }
            })
        }
    },
    'supplier-management': {
        initial: 'draft',
        config: {
            requestedUnits: v.positive,
            quoteExpiresAt: v.instant,
            comparableUnit: v.text
        },
        init: (c)=>{
            ensure(c.config.comparableUnit === c.record.unit, 'incomparable offer unit');
            return {
                receivedUnits: 0,
                receipts: {}
            };
        },
        actions: {
            'review-offer': a('draft', 'reviewed', {}, [
                'document',
                'checklist'
            ], false, (c)=>{
                future(c.config.quoteExpiresAt, c.now);
                c.facts.quotedTotalMinor = String(BigInt(c.record.unitPriceMinor) * BigInt(c.config.requestedUnits));
            }),
            'approve-proposal': a('reviewed', 'approved', {}, [
                'approval'
            ], true, (c)=>future(c.config.quoteExpiresAt, c.now)),
            'record-purchase': a('approved', 'ordered', {
                purchaseReference: v.id
            }, [
                'receipt'
            ], false, (c)=>{
                future(c.config.quoteExpiresAt, c.now);
                c.facts.purchaseReference = c.input.purchaseReference;
            }),
            'record-receipt': a([
                'ordered',
                'partial'
            ], 'partial', {
                receiptId: v.id,
                receivedUnits: v.positive
            }, [
                'receipt'
            ], false, (c)=>{
                ensure(!Object.hasOwn(c.facts.receipts, c.input.receiptId), 'duplicate supplier receipt');
                ensure(Object.keys(c.facts.receipts).length < 1000, 'receipt limit reached');
                ensure(c.facts.receivedUnits + c.input.receivedUnits <= c.config.requestedUnits, 'receipt exceeds approved quantity');
                c.facts.receivedUnits += c.input.receivedUnits;
                c.facts.receipts[c.input.receiptId] = c.input.receivedUnits;
                return c.facts.receivedUnits === c.config.requestedUnits ? 'received' : 'partial';
            }),
            close: a('received', 'closed', {}, [
                'approval'
            ], true)
        }
    },
    'logistics': {
        initial: 'draft',
        config: {
            promisedAt: v.instant,
            expectedUnits: v.positive
        },
        init: (c)=>{
            ensure(c.record.status === 'draft', 'workflow requires a draft shipment');
            return {};
        },
        actions: {
            book: a('draft', 'booked', {
                carrierReference: v.id
            }, [
                'receipt'
            ], false, (c)=>{
                c.facts.carrierReference = c.input.carrierReference;
            }),
            dispatch: a('booked', 'in_transit', {
                dispatchedAt: v.instant
            }, [
                'execution'
            ], false, (c)=>{
                observed(c.input.dispatchedAt, c.now);
                c.facts.dispatchedAt = c.input.dispatchedAt;
            }),
            exception: a('in_transit', 'exception', {
                reason: v.text
            }, [
                'execution'
            ], false, (c)=>{
                c.facts.exceptionReason = c.input.reason;
            }),
            resume: a('exception', 'in_transit', {}, [
                'execution'
            ]),
            deliver: a('in_transit', 'delivered', {
                deliveredAt: v.instant,
                deliveredUnits: v.whole
            }, [
                'receipt'
            ], false, (c)=>{
                const t = observed(c.input.deliveredAt, c.now);
                ensure(t >= instant(c.facts.dispatchedAt), 'delivery precedes dispatch');
                ensure(c.input.deliveredUnits <= c.config.expectedUnits, 'unexpected delivery units');
                c.facts.delivery = {
                    ...c.input
                };
                c.facts.onTimeInFull = t <= instant(c.config.promisedAt) && c.input.deliveredUnits === c.config.expectedUnits;
            }),
            close: a('delivered', 'closed', {}, [
                'approval'
            ], true)
        }
    },
    'demand-planning': {
        initial: 'draft',
        config: {
            holdoutPeriods: bounded(1000),
            seasonLength: bounded(52),
            movingWindow: bounded(52)
        },
        init: (c)=>{
            ensure(c.record.history.length > c.config.holdoutPeriods, 'training history required');
            ensure(c.record.history.length - c.config.holdoutPeriods >= Math.max(c.config.seasonLength, c.config.movingWindow), 'insufficient baseline training history');
            return {};
        },
        actions: {
            backtest: a('draft', 'tested', {}, [
                'measurement'
            ], false, (c)=>{
                const h = c.record.history, n = h.length - c.config.holdoutPeriods, models = {};
                for (const model of [
                    'naive',
                    'moving_average',
                    'seasonal'
                ]){
                    const forecasts = [];
                    for(let i = n; i < h.length; i++)forecasts.push(predict(model, h.slice(0, i), c.config));
                    models[model] = {
                        nextPeriodUnits: predict(model, h, c.config),
                        backtest: forecastAccuracy({
                            actual: h.slice(n),
                            forecast: forecasts
                        })
                    };
                }
                c.facts.models = models;
                c.facts.assumptions = 'Caller must attest complete periods, units, stockouts and promotions; sales are not automatically demand.';
            }),
            'review-forecast': a('tested', 'reviewed', {
                model: v.enum('naive', 'moving_average', 'seasonal'),
                forecastUnits: v.whole,
                justification: v.text
            }, [
                'checklist'
            ], true, (c)=>{
                ensure(c.input.forecastUnits === c.facts.models[c.input.model].nextPeriodUnits, 'forecast must match selected tested baseline');
                c.facts.selected = {
                    ...c.input
                };
            }),
            approve: a('reviewed', 'approved', {}, [
                'approval'
            ], true),
            close: a('approved', 'closed', {
                actualUnits: v.whole
            }, [
                'measurement'
            ], false, (c)=>{
                c.facts.outcome = forecastAccuracy({
                    actual: [
                        c.input.actualUnits
                    ],
                    forecast: [
                        c.facts.selected.forecastUnits
                    ]
                });
            })
        }
    },
    'recruiting': {
        initial: 'open',
        config: {
            candidateRefs: ids,
            positions: bounded(100)
        },
        init: (c)=>{
            unique(c.config.candidateRefs);
            whole(c.record.retentionDays, 'retentionDays', 1, 3650);
            return {
                candidates: Object.fromEntries(c.config.candidateRefs.map((id)=>[
                        id,
                        'applied'
                    ])),
                retentionReviewAtMs: c.now + c.record.retentionDays * 86400000
            };
        },
        actions: {
            advance: a('open', 'open', {
                candidateRef: v.id,
                stage: v.enum('screened', 'interviewed')
            }, [
                'checklist'
            ], false, (c)=>{
                const old = c.facts.candidates[c.input.candidateRef];
                ensure(old === 'applied' && c.input.stage === 'screened' || old === 'screened' && c.input.stage === 'interviewed', 'invalid candidate stage');
                c.facts.candidates[c.input.candidateRef] = c.input.stage;
            }),
            offer: a('open', 'open', {
                candidateRef: v.id
            }, [
                'approval'
            ], true, (c)=>{
                ensure(c.facts.candidates[c.input.candidateRef] === 'interviewed', 'interviewed candidate required');
                c.facts.candidates[c.input.candidateRef] = 'offered';
            }),
            hire: a('open', 'open', {
                candidateRef: v.id
            }, [
                'receipt'
            ], true, (c)=>{
                ensure(c.facts.candidates[c.input.candidateRef] === 'offered', 'offered candidate required');
                ensure(Object.values(c.facts.candidates).filter((x)=>x === 'hired').length < c.config.positions, 'vacancy capacity exceeded');
                c.facts.candidates[c.input.candidateRef] = 'hired';
            }),
            reject: a('open', 'open', {
                candidateRef: v.id,
                reason: v.text
            }, [
                'checklist'
            ], false, (c)=>{
                const old = c.facts.candidates[c.input.candidateRef];
                ensure(old && ![
                    'hired',
                    'rejected'
                ].includes(old), 'active candidate required');
                c.facts.candidates[c.input.candidateRef] = 'rejected';
            }),
            close: a('open', 'closed', {}, [
                'approval'
            ], true, (c)=>ensure(Object.values(c.facts.candidates).every((x)=>[
                        'hired',
                        'rejected'
                    ].includes(x)), 'active candidates remain'))
        }
    },
    'staff-feedback': {
        initial: 'draft',
        config: {
            questionRefs: ids
        },
        init: (c)=>{
            unique(c.config.questionRefs);
            whole(c.record.minimumGroupSize, 'minimumGroupSize', 5, 1000000);
            return {
                collectionMode: 'aggregate-only',
                anonymityClaim: 'No individual responses are accepted; upstream collection must be reviewed separately.'
            };
        },
        actions: {
            open: a('draft', 'open', {}, [
                'document'
            ]),
            'record-aggregate': a('open', 'collected', {
                participants: v.positive,
                totals: v.array(v.shape({
                    questionId: v.id,
                    sum: v.whole,
                    respondents: v.positive
                }), 1, 100)
            }, [
                'measurement'
            ], false, (c)=>{
                ensure(c.input.participants >= c.record.minimumGroupSize, 'small group suppressed');
                unique(c.input.totals, (x)=>x.questionId);
                ensure(c.input.totals.length === c.config.questionRefs.length, 'all configured questions required');
                for (const t of c.input.totals){
                    ensure(c.config.questionRefs.includes(t.questionId), 'unknown survey question');
                    ensure(t.respondents >= c.record.minimumGroupSize && t.respondents <= c.input.participants, 'small subgroup suppressed');
                    ensure(t.sum >= t.respondents && t.sum <= 5 * t.respondents, 'rating aggregate out of range');
                }
                c.facts.aggregate = {
                    ...c.input
                };
            }),
            review: a('collected', 'reviewed', {}, [
                'checklist'
            ], true),
            close: a('reviewed', 'closed', {}, [
                'approval'
            ], true)
        }
    },
    'goals-feedback': {
        initial: 'draft',
        config: {
            milestones: v.array(v.shape({
                milestoneId: v.id,
                target: v.positive,
                unit: v.text
            }), 1, 100)
        },
        init: (c)=>{
            unique(c.config.milestones, (x)=>x.milestoneId);
            return {
                progress: {},
                observations: {}
            };
        },
        actions: {
            start: a('draft', 'active', {}, [
                'checklist'
            ]),
            'record-progress': a('active', 'active', {
                milestoneId: v.id,
                observationId: v.id,
                actual: v.whole,
                observedAt: v.instant
            }, [
                'measurement'
            ], false, (c)=>{
                ensure(c.config.milestones.some((x)=>x.milestoneId === c.input.milestoneId), 'unknown milestone');
                ensure(!Object.hasOwn(c.facts.observations, c.input.observationId), 'duplicate goal observation');
                ensure(Object.keys(c.facts.observations).length < 1000, 'observation limit reached');
                const t = observed(c.input.observedAt, c.now), old = c.facts.progress[c.input.milestoneId];
                if (old) ensure(t > instant(old.observedAt), 'out-of-order goal observation');
                c.facts.progress[c.input.milestoneId] = {
                    actual: c.input.actual,
                    observedAt: c.input.observedAt
                };
                c.facts.observations[c.input.observationId] = c.input.milestoneId;
            }),
            'request-review': a('active', 'reviewed', {}, [
                'checklist'
            ], false, (c)=>ensure(c.config.milestones.every((x)=>(c.facts.progress[x.milestoneId]?.actual ?? -1) >= x.target), 'milestone targets not achieved')),
            approve: a('reviewed', 'complete', {}, [
                'approval'
            ], true)
        }
    },
    'security-events': {
        initial: 'new',
        config: {
            assetCriticality: v.enum('critical', 'high', 'medium', 'low')
        },
        actions: {
            triage: a('new', 'triaged', {
                confirmedSeverity: v.enum('critical', 'high', 'medium', 'low'),
                confirmedIncident: v.boolean
            }, [
                'measurement'
            ], false, (c)=>{
                c.facts.triage = {
                    ...c.input
                };
            }),
            'propose-containment': a('triaged', 'containment_proposed', {}, [
                'checklist'
            ]),
            'approve-containment': a('containment_proposed', 'authorized', {}, [
                'approval'
            ], true),
            'record-containment': a('authorized', 'contained', {}, [
                'execution'
            ]),
            'request-recovery': a('contained', 'recovery_pending', {}, [
                'execution'
            ]),
            'verify-recovery': a('recovery_pending', 'closed', {}, [
                'recovery-test'
            ], true, (c)=>ensure(c.evidence.some((e)=>e.kind === 'recovery-test' && instant(e.observedAt) >= c.transitionedAtMs && e.createdEventSequence > c.transitionEventSequence && e.verifiedEventSequence > c.transitionEventSequence), 'recovery test must follow the recovery request'))
        }
    },
    'compliance-workspace': {
        initial: 'draft',
        config: {
            requiredEvidenceKinds: v.array(v.enum('document', 'measurement', 'checklist', 'execution', 'recovery-test'), 1, 5),
            expiresAt: v.instant,
            ruleVersionRef: v.id
        },
        init: (c)=>{
            unique(c.config.requiredEvidenceKinds);
            future(c.config.expiresAt, c.now);
            return {};
        },
        actions: {
            'submit-evidence': a('draft', 'submitted', {}, [], false, (c)=>ensure(c.config.requiredEvidenceKinds.every((k)=>c.evidenceKinds.includes(k)), 'required obligation evidence missing')),
            review: a('submitted', 'reviewed', {}, [
                'checklist'
            ], true),
            accept: a('reviewed', 'active', {}, [
                'approval'
            ], true, (c)=>future(c.config.expiresAt, c.now)),
            expire: a('active', 'expired', {}, [], false, (c)=>ensure(c.now >= instant(c.config.expiresAt), 'obligation evidence has not expired')),
            revoke: a('active', 'revoked', {
                reason: v.text
            }, [
                'checklist'
            ], true)
        }
    },
    'contract-lifecycle': {
        initial: 'draft',
        config: {
            requiredSignatories: ids
        },
        init: (c)=>{
            unique(c.config.requiredSignatories);
            return {
                signatures: {}
            };
        },
        actions: {
            prepare: a('draft', 'prepared', {}, [
                'document'
            ]),
            'record-signature': a([
                'prepared',
                'signing'
            ], 'signing', {
                partyRef: v.id,
                signedAt: v.instant
            }, [
                'receipt'
            ], false, (c)=>{
                ensure(c.config.requiredSignatories.includes(c.input.partyRef), 'unknown signatory');
                ensure(!Object.hasOwn(c.facts.signatures, c.input.partyRef), 'signature already recorded');
                observed(c.input.signedAt, c.now);
                c.facts.signatures[c.input.partyRef] = {
                    signedAt: c.input.signedAt,
                    evidenceIds: c.evidenceIds
                };
                return c.config.requiredSignatories.every((x)=>Object.hasOwn(c.facts.signatures, x)) ? 'executed' : 'signing';
            }),
            'review-execution': a('executed', 'active', {}, [
                'approval'
            ], true, (c)=>{
                const today = new Date(c.now).toISOString().slice(0, 10);
                ensure(today >= c.record.effectiveDate && today <= c.record.expiryDate, 'contract outside effective dates');
            }),
            'record-renewal': a('active', 'renewal_recorded', {
                newContractId: v.id
            }, [
                'document'
            ], true, (c)=>{
                ensure(c.input.newContractId !== c.record.contractId, 'renewal requires a new immutable contract record');
                c.facts.renewalRef = c.input.newContractId;
            }),
            expire: a('active', 'expired', {}, [], false, (c)=>ensure(new Date(c.now).toISOString().slice(0, 10) > c.record.expiryDate, 'contract has not expired'))
        }
    },
    'dispute-casework': {
        initial: 'draft',
        config: {
            deadlineAt: v.instant,
            schemeRef: v.id
        },
        init: (c)=>{
            ensure(c.config.deadlineAt.slice(0, 10) === c.record.deadline, 'explicit UTC deadline must match recorded date');
            return {};
        },
        actions: {
            compile: a('draft', 'compiled', {}, [
                'document',
                'checklist'
            ]),
            review: a('compiled', 'reviewed', {}, [
                'approval'
            ], true),
            'record-submission': a('reviewed', 'submitted', {
                submissionReference: v.id,
                submittedAt: v.instant
            }, [
                'receipt'
            ], false, (c)=>{
                const t = observed(c.input.submittedAt, c.now);
                ensure(t <= instant(c.config.deadlineAt), 'submission after configured deadline');
                c.facts.submission = {
                    ...c.input
                };
            }),
            'record-decision': a('submitted', 'resolved', {
                outcome: v.enum('accepted', 'rejected', 'partial'),
                recoveredMinor: v.minor
            }, [
                'receipt'
            ], false, (c)=>{
                const amount = BigInt(c.record.amountMinor), recovered = BigInt(c.input.recoveredMinor);
                ensure(recovered <= amount, 'recovery exceeds claim');
                ensure(c.input.outcome === 'accepted' ? recovered === amount : c.input.outcome === 'rejected' ? recovered === 0n : recovered > 0n && recovered < amount, 'decision amount inconsistent');
                c.facts.decision = {
                    ...c.input
                };
            })
        }
    },
    'policy-register': {
        initial: 'draft',
        config: {
            acknowledgementScope: ids
        },
        init: (c)=>{
            unique(c.config.acknowledgementScope);
            return {
                acknowledgements: {}
            };
        },
        actions: {
            review: a('draft', 'reviewed', {}, [
                'document'
            ], true),
            publish: a('reviewed', 'published', {}, [
                'approval'
            ], true, (c)=>ensure(new Date(c.now).toISOString().slice(0, 10) >= c.record.effectiveDate, 'policy is not effective yet')),
            acknowledge: a('published', 'published', {
                subjectRef: v.id
            }, [
                'receipt'
            ], false, (c)=>{
                ensure(c.actor === c.input.subjectRef, 'acknowledgement must be made by the subject');
                ensure(c.config.acknowledgementScope.includes(c.input.subjectRef), 'subject outside policy scope');
                ensure(!Object.hasOwn(c.facts.acknowledgements, c.input.subjectRef), 'duplicate acknowledgement');
                c.facts.acknowledgements[c.input.subjectRef] = {
                    revision: c.record.revision,
                    atMs: c.now
                };
                return c.config.acknowledgementScope.every((x)=>Object.hasOwn(c.facts.acknowledgements, x)) ? 'acknowledged' : 'published';
            }),
            retire: a([
                'published',
                'acknowledged'
            ], 'retired', {}, [
                'approval'
            ], true)
        }
    },
    'sustainability-records': {
        initial: 'draft',
        config: {
            factorSource: v.id,
            factorVersion: v.id,
            inputUnit: v.text,
            outputUnit: v.text,
            factorNumerator: v.minor,
            factorDenominator: minorInt,
            boundaryRef: v.id,
            factorValidUntil: v.instant
        },
        init: (c)=>{
            ensure(c.record.unit === c.config.inputUnit, 'measurement and factor units differ');
            ensure(c.record.methodRef === c.config.factorSource, 'factor source differs from measurement method');
            ensure(BigInt(c.record.quantity) >= 0n, 'negative adjustments require a separate reviewed correction workflow');
            return {};
        },
        actions: {
            calculate: a('draft', 'calculated', {}, [
                'measurement'
            ], false, (c)=>{
                future(c.config.factorValidUntil, c.now);
                const n = BigInt(c.record.quantity) * BigInt(c.config.factorNumerator), d = BigInt(c.config.factorDenominator);
                c.facts.result = {
                    numerator: String(n),
                    denominator: String(d),
                    roundedUnits: String((n + d / 2n) / d),
                    unit: c.config.outputUnit,
                    policy: 'nonnegative; round half up; no certification implied'
                };
            }),
            review: a('calculated', 'reviewed', {}, [
                'checklist'
            ], true, (c)=>future(c.config.factorValidUntil, c.now)),
            approve: a('reviewed', 'approved', {}, [
                'approval'
            ], true, (c)=>future(c.config.factorValidUntil, c.now))
        }
    },
    'risk-register': {
        initial: 'draft',
        config: {
            appetiteScore: score25
        },
        actions: {
            assess: a('draft', 'assessed', {}, [
                'measurement'
            ], false, (c)=>{
                c.facts.initialScore = c.record.likelihood * c.record.impact;
            }),
            'plan-mitigation': a('assessed', 'planned', {}, [
                'checklist'
            ]),
            'verify-controls': a('planned', 'verified', {
                residualLikelihood: v.score,
                residualImpact: v.score
            }, [
                'recovery-test'
            ], true, (c)=>{
                ensure(c.evidence.some((e)=>e.kind === 'recovery-test' && instant(e.observedAt) >= c.transitionedAtMs && e.createdEventSequence > c.transitionEventSequence && e.verifiedEventSequence > c.transitionEventSequence), 'control test must follow the mitigation plan');
                c.facts.residualScore = c.input.residualLikelihood * c.input.residualImpact;
                c.facts.residual = {
                    ...c.input
                };
            }),
            accept: a('verified', 'accepted', {
                acceptedUntil: v.instant
            }, [
                'approval'
            ], true, (c)=>{
                ensure(c.facts.residualScore <= c.config.appetiteScore, 'residual risk exceeds appetite');
                future(c.input.acceptedUntil, c.now);
                ensure(instant(c.input.acceptedUntil) <= Date.parse(c.record.reviewDate + 'T23:59:59.999Z'), 'acceptance exceeds required review date');
                c.facts.acceptedUntil = c.input.acceptedUntil;
            }),
            escalate: a([
                'assessed',
                'verified'
            ], 'escalated', {
                reason: v.text
            }, [
                'checklist'
            ], false, (c)=>{
                c.facts.escalationReason = c.input.reason;
            })
        }
    },
    'continuity': {
        initial: 'draft',
        config: {
            targetRtoMinutes: minutes,
            targetRpoMinutes: v.whole,
            dependencyRefs: zeroIds
        },
        init: (c)=>{
            unique(c.config.dependencyRefs);
            ensure(!c.config.dependencyRefs.includes(c.record.processId), 'self dependency rejected');
            return {};
        },
        actions: {
            document: a('draft', 'documented', {}, [
                'document',
                'checklist'
            ]),
            'schedule-drill': a('documented', 'scheduled', {
                plannedAt: v.instant
            }, [], false, (c)=>{
                future(c.input.plannedAt, c.now);
                c.facts.plannedAt = c.input.plannedAt;
            }),
            'record-drill': a('scheduled', 'tested', {
                outageAt: v.instant,
                recoveredAt: v.instant,
                lastGoodAt: v.instant
            }, [
                'recovery-test'
            ], false, (c)=>{
                observed(c.input.recoveredAt, c.now);
                ensure(instant(c.input.outageAt) >= instant(c.facts.plannedAt), 'drill precedes scheduled time');
                ensure(c.evidence.some((e)=>e.kind === 'recovery-test' && instant(e.observedAt) >= instant(c.input.recoveredAt)), 'test evidence precedes recovery');
                const r = recovery({
                    incident: c.input.outageAt,
                    checkpoint: c.input.lastGoodAt,
                    verified: c.input.recoveredAt
                });
                c.facts.drill = {
                    ...c.input,
                    ...r
                };
                c.facts.targetsMet = r.recoveryMilliseconds <= c.config.targetRtoMinutes * 60000 && r.dataGapMilliseconds <= c.config.targetRpoMinutes * 60000;
            }),
            approve: a('tested', 'approved', {}, [
                'approval'
            ], true, (c)=>ensure(c.facts.targetsMet, 'recovery drill did not meet RTO/RPO targets'))
        }
    },
    'trade-watch': {
        initial: 'draft',
        config: {
            observedAt: v.instant,
            freshnessMinutes: minutes,
            sourceUrl: v.text,
            jurisdiction: v.text
        },
        init: (c)=>{
            ensure(c.config.jurisdiction === c.record.jurisdiction, 'jurisdiction differs from observation');
            ensure(c.config.observedAt.slice(0, 10) === c.record.observedDate, 'observation dates differ');
            let u;
            try {
                u = new URL(c.config.sourceUrl);
            } catch  {}
            ensure(u?.protocol === 'https:' && !u.username && !u.password, 'public HTTPS source reference required');
            return {};
        },
        actions: {
            'verify-source': a('draft', 'verified', {}, [
                'document'
            ], false, (c)=>ensure(c.now - observed(c.config.observedAt, c.now) <= c.config.freshnessMinutes * 60000, 'stale external observation')),
            'assess-applicability': a('verified', 'reviewed', {
                applicable: v.boolean,
                reason: v.text
            }, [
                'checklist'
            ], true, (c)=>{
                ensure(c.actor === c.record.reviewerId, 'assigned jurisdiction reviewer required');
                ensure(c.now - instant(c.config.observedAt) <= c.config.freshnessMinutes * 60000, 'stale external observation');
                c.facts.applicability = {
                    ...c.input
                };
            }),
            'accept-watch': a('reviewed', 'watching', {}, [
                'approval'
            ], true, (c)=>ensure(c.now - instant(c.config.observedAt) <= c.config.freshnessMinutes * 60000, 'stale external observation')),
            expire: a([
                'verified',
                'reviewed',
                'watching'
            ], 'expired', {}, [], false, (c)=>ensure(c.now - instant(c.config.observedAt) > c.config.freshnessMinutes * 60000, 'observation is still fresh'))
        }
    }
};
extendExceptionWorkflows(specs, {
    a,
    v,
    ensure,
    positiveMinor,
    spendPosition,
    instant,
    observed,
    future
});
const evidenceMutableStates = {
    'cash-flow': [
        'draft',
        'reviewed'
    ],
    'tax-workspace': [
        'draft',
        'prepared'
    ],
    'fx-exposure': [
        'draft',
        'reviewed'
    ],
    'spend-control': [
        'open',
        'reviewed'
    ],
    'order-operations': [
        'draft',
        'accepted'
    ],
    'delivery-quality': [
        'draft',
        'assigned',
        'in_progress',
        'awaiting_review'
    ],
    'process-insights': [
        'open'
    ],
    'supplier-management': [
        'draft',
        'reviewed'
    ],
    logistics: [
        'draft'
    ],
    'demand-planning': [
        'draft',
        'tested',
        'reviewed'
    ],
    recruiting: [
        'open'
    ],
    'staff-feedback': [
        'draft',
        'open',
        'collected',
        'reviewed'
    ],
    'goals-feedback': [
        'draft',
        'active',
        'reviewed'
    ],
    'security-events': [
        'new',
        'triaged',
        'containment_proposed'
    ],
    'compliance-workspace': [
        'draft',
        'submitted',
        'reviewed'
    ],
    'contract-lifecycle': [
        'draft',
        'prepared'
    ],
    'dispute-casework': [
        'draft',
        'compiled',
        'reviewed'
    ],
    'policy-register': [
        'draft',
        'reviewed'
    ],
    'sustainability-records': [
        'draft',
        'calculated',
        'reviewed'
    ],
    'risk-register': [
        'draft',
        'assessed',
        'planned',
        'verified'
    ],
    continuity: [
        'draft',
        'documented',
        'scheduled',
        'tested'
    ],
    'trade-watch': [
        'draft',
        'verified',
        'reviewed'
    ]
};
function predict(model, h, c) {
    if (model === 'naive') return h.at(-1);
    if (model === 'seasonal') return h.at(-c.seasonLength);
    const xs = h.slice(-c.movingWindow), sum = xs.reduce((a, b)=>a + BigInt(b), 0n), n = BigInt(xs.length);
    return Number((sum + n / 2n) / n);
}
function spendPosition(c) {
    return spendLedgerPosition(c.record, c.facts);
}
export function workflowDefinition(id) {
    if (!Object.hasOwn(specs, id)) throw new Error('unknown workflow module');
    return specs[id];
}
export function listWorkflowDefinitions() {
    return Object.keys(specs).map(getWorkflowDefinition);
}
export function getWorkflowDefinition(id) {
    const s = workflowDefinition(id);
    return {
        id,
        version: 1,
        mode: 'manual-evidence-workflow',
        initialState: s.initial,
        sourceAmendments: {
            supported: true,
            scope: 'initial workflow with no business actions',
            independentApproval: true,
            historyRetained: true
        },
        evidenceReplacementStates: [
            ...evidenceMutableStates[id]
        ],
        configFields: Object.keys(s.config),
        actions: Object.entries(s.actions).map(([action, d])=>({
                action,
                from: [
                    ...d.from
                ],
                to: d.to,
                inputFields: Object.keys(d.input),
                requiredEvidenceKinds: [
                    ...d.proof
                ],
                independentActor: d.peer,
                startsEvidenceCycle: !!d.newEvidenceCycle
            })),
        externalEffectsEnabled: false,
        providerVerified: false
    };
}
export function initializeWorkflow(id, context) {
    const spec = workflowDefinition(id);
    fields(context.config, spec.config);
    const c = {
        ...context,
        facts: {}
    };
    return spec.init ? spec.init(c) : {};
}
export function executeWorkflowAction(id, action, context) {
    const actions = workflowDefinition(id).actions;
    if (!Object.hasOwn(actions, action)) throw new Error('unknown workflow action');
    const def = actions[action];
    ensure(def.from.includes(context.state), 'invalid workflow state transition');
    fields(context.input, def.input);
    if (def.peer) ensure(context.actor !== context.author, 'independent approver required');
    ensure(def.proof.every((k)=>context.evidenceKinds.includes(k)), 'required verified evidence missing');
    const dynamic = def.run(context);
    return {
        state: dynamic ?? def.to,
        facts: context.facts,
        restoreEvidenceIds: context.restoreEvidenceIds ?? null
    };
}
