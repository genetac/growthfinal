import { sourceDimensions } from './source-dimensions.mjs';
import { fields, v, identifier, instant, revision, page, whole, canonical } from './validation.mjs';
import { WorkflowStore } from './workflow-store.mjs';
const s = (a)=>[
        a.tenant,
        a.installationId,
        a.monitorId
    ];
const rules = {
    workflow_state: {
        kind: v.enum('workflow_state'),
        expectedState: v.id
    },
    workflow_evidence: {
        kind: v.enum('workflow_evidence')
    },
    cash_reserve: {
        kind: v.enum('cash_reserve'),
        floorMinor: v.signedMinor
    },
    spend_available: {
        kind: v.enum('spend_available'),
        floorMinor: v.signedMinor
    },
    review_due: {
        kind: v.enum('review_due'),
        reviewAt: v.instant
    }
};
export class MonitorService {
    constructor(workspace){
        this.w = workspace;
        this.f = new WorkflowStore(workspace);
    }
    raw(a) {
        identifier(a.monitorId);
        return this.w.db.prepare('SELECT * FROM mw_monitors WHERE tenant=? AND installation=? AND monitor_id=?').get(...s(a));
    }
    body(a, row) {
        return this.w.decode('mw_monitors', s(a), row.body);
    }
    view(a, row) {
        if (!row) throw new Error('monitor unavailable');
        return {
            monitorId: row.monitor_id,
            moduleId: row.module_id,
            recordId: row.record_id,
            revision: row.revision,
            enabled: !!row.enabled,
            dueAtMs: row.due_ms,
            dueAt: new Date(row.due_ms).toISOString(),
            ...this.body(a, row),
            lastResult: row.last_result ? this.w.decode('mw_monitors', s(a), row.last_result) : null,
            lastObservedAtMs: row.last_ms,
            finding: {
                state: row.finding_state,
                revision: row.finding_revision,
                verificationAfterMs: row.verification_after_ms,
                verificationAfterSequence: row.verification_after_seq
            }
        };
    }
    getMonitor(a) {
        return this.w.readTx(()=>{
            this.w.installation(a.tenant, a.installationId);
            const r = this.raw(a);
            if (r) this.w.active(a.tenant, a.installationId, r.module_id);
            return this.view(a, r);
        });
    }
    listMonitors(a) {
        const { after = '', limit = 50, findingState = 'all', recordId = null } = a;
        if (after) identifier(after);
        page(0, limit);
        v.enum('all', 'open', 'closed')(findingState, 'findingState');
        return this.w.readTx(()=>{
            this.w.active(a.tenant, a.installationId, a.moduleId);
            if (recordId) this.w.requireRecord(a.tenant, a.installationId, a.moduleId, recordId);
            const rows = this.w.db.prepare("SELECT * FROM mw_monitors WHERE tenant=? AND installation=? AND module_id=? AND monitor_id>? AND (? IS NULL OR record_id=?) AND (?='all' OR (?='closed' AND finding_state='closed') OR (?='open' AND finding_state IN('new','reopened','verification_pending'))) ORDER BY monitor_id LIMIT ?").all(a.tenant, a.installationId, a.moduleId, after, recordId, recordId, findingState, findingState, findingState, limit + 1), items = rows.slice(0, limit).map((row)=>this.view({
                    ...a,
                    monitorId: row.monitor_id
                }, row));
            return {
                items,
                next: rows.length > limit ? items.at(-1).monitorId : null
            };
        });
    }
    configureMonitor(a) {
        identifier(a.monitorId);
        revision(a.expectedRevision);
        if (!a.rule || !Object.hasOwn(rules, a.rule.kind)) throw new Error('unknown monitor rule');
        fields(a.rule, rules[a.rule.kind]);
        if (a.rule.kind === 'cash_reserve' && a.moduleId !== 'cash-flow' || a.rule.kind === 'spend_available' && a.moduleId !== 'spend-control') throw new Error('monitor rule and module differ');
        v.boolean(a.enabled, 'enabled');
        whole(a.intervalMinutes, 'intervalMinutes', 1, 1440);
        whole(a.freshnessMinutes, 'freshnessMinutes', 1, 525600);
        const due = instant(a.dueAt);
        return this.w.command(a, 'monitor.configure', ()=>this.w.requireRecord(a.tenant, a.installationId, a.moduleId, a.recordId), ()=>{
            const old = this.raw(a);
            if ((old?.revision ?? 0) !== a.expectedRevision) throw new Error('stale monitor revision');
            if (old && (old.module_id !== a.moduleId || old.record_id !== a.recordId)) throw new Error('monitor identity cannot move between records');
            if (!old && this.w.db.prepare('SELECT COUNT(*) AS n FROM mw_monitors WHERE tenant=? AND installation=?').get(a.tenant, a.installationId).n >= 1000) throw new Error('installation monitor limit reached');
            const dimensions = sourceDimensions(this.w.recordView(this.w.requireRecord(a.tenant, a.installationId, a.moduleId, a.recordId)).record);
            const prior = old ? this.body(a, old) : {};
            if (old && prior.sourceDimensions && canonical(prior.sourceDimensions) !== canonical(dimensions)) throw new Error('monitor source dimensions changed; create a new reviewed monitor');
            if (old && canonical({
                rule: prior.rule,
                intervalMinutes: prior.intervalMinutes,
                freshnessMinutes: prior.freshnessMinutes
            }) !== canonical({
                rule: a.rule,
                sourceDimensions: dimensions,
                intervalMinutes: a.intervalMinutes,
                freshnessMinutes: a.freshnessMinutes
            })) throw new Error('monitor definition is immutable; create a new monitor');
            const body = {
                rule: a.rule,
                sourceDimensions: dimensions,
                intervalMinutes: a.intervalMinutes,
                freshnessMinutes: a.freshnessMinutes,
                verificationRequestedBy: prior.verificationRequestedBy ?? null
            };
            if (old) this.w.db.prepare('UPDATE mw_monitors SET body=?,revision=revision+1,enabled=?,due_ms=?,last_result=NULL,last_ms=NULL WHERE tenant=? AND installation=? AND monitor_id=?').run(this.w.encode('mw_monitors', s(a), body), +a.enabled, due, ...s(a));
            else this.w.db.prepare('INSERT INTO mw_monitors(tenant,installation,monitor_id,module_id,record_id,body,revision,enabled,due_ms) VALUES(?,?,?,?,?,?,1,?,?)').run(...s(a), a.moduleId, a.recordId, this.w.encode('mw_monitors', s(a), body), +a.enabled, due);
            this.w.event(a, 'monitor.configured', a.moduleId, a.recordId, a.expectedRevision + 1);
            return this.view(a, this.raw(a));
        });
    }
    evaluate(a, row) {
        const now = this.w.now(), body = this.body(a, row), record = this.w.rawRecord(a.tenant, a.installationId, row.module_id, row.record_id), module = this.w.db.prepare('SELECT enabled FROM mw_modules WHERE tenant=? AND installation=? AND module=?').get(a.tenant, a.installationId, row.module_id);
        if (!row.enabled || !module?.enabled) return {
            result: 'paused',
            reason: 'module_or_monitor_disabled',
            observedAtMs: now
        };
        if (!record || record.archived) return {
            result: 'unknown',
            reason: 'record_unavailable',
            observedAtMs: now
        };
        if (!body.sourceDimensions || canonical(body.sourceDimensions) !== canonical(sourceDimensions(this.w.recordView(record).record))) return {
            result: 'unknown',
            reason: 'source_dimensions_require_review',
            observedAtMs: now
        };
        const scope = {
            tenant: a.tenant,
            installationId: a.installationId,
            moduleId: row.module_id,
            recordId: row.record_id
        }, workflow = this.f.raw(scope), rule = body.rule;
        if (rule.kind === 'review_due') return {
            result: now > instant(rule.reviewAt) ? 'fail' : 'pass',
            reason: 'explicit_review_deadline',
            observedAtMs: now
        };
        if (rule.kind === 'workflow_evidence') {
            if (!workflow) return {
                result: 'unknown',
                reason: 'workflow_missing',
                observedAtMs: now
            };
            const view = this.f.workflowView(scope, workflow);
            if (!view.appliedEvidence.length) return {
                result: 'unknown',
                reason: 'no_workflow_evidence',
                observedAtMs: now
            };
            return {
                result: view.assurance.evidenceCurrent ? 'pass' : 'fail',
                reason: 'manual_evidence_validity',
                invalidEvidenceIds: view.assurance.invalidEvidenceIds,
                observedAtMs: now
            };
        }
        const sourceAt = workflow?.updated_ms ?? record.updated_ms;
        if (now - sourceAt > body.freshnessMinutes * 60000) return {
            result: 'unknown',
            reason: 'manual_source_stale',
            sourceAtMs: sourceAt,
            observedAtMs: now
        };
        if (rule.kind === 'workflow_state') return workflow ? {
            result: workflow.state === rule.expectedState ? 'pass' : 'fail',
            reason: 'workflow_state',
            state: workflow.state,
            observedAtMs: now
        } : {
            result: 'unknown',
            reason: 'workflow_missing',
            observedAtMs: now
        };
        const p = this.w.preview(scope);
        if (p.status === 'incomplete') return {
            result: 'unknown',
            reason: 'cash_inputs_incomplete',
            observedAtMs: now
        };
        const value = rule.kind === 'cash_reserve' ? p.endingMinor : p.availableMinor;
        if (value === undefined) throw new Error('monitor calculation unavailable');
        return {
            result: BigInt(value) < BigInt(rule.floorMinor) ? 'fail' : 'pass',
            reason: 'manual_amount_threshold',
            valueMinor: value,
            currency: p.currency,
            observedAtMs: now
        };
    }
    history(a, result, findingState, detail) {
        const seq = Number(this.w.db.prepare('INSERT INTO mw_monitor_events(tenant,installation,monitor_id,result,finding_state,at_ms,detail) VALUES(?,?,?,?,?,?,?)').run(...s(a), result, findingState, this.w.now(), 'pending').lastInsertRowid);
        this.w.db.prepare('UPDATE mw_monitor_events SET detail=? WHERE seq=?').run(this.w.encode('mw_monitor_events', [
            ...s(a),
            String(seq)
        ], detail), seq);
    }
    runDue({ limit = 20 } = {}) {
        whole(limit, 'limit', 1, 100);
        return this.w.tx(()=>{
            const rows = this.w.db.prepare('SELECT * FROM mw_monitors WHERE enabled=1 AND due_ms<=? ORDER BY due_ms,tenant,installation,monitor_id LIMIT ?').all(this.w.now(), limit), results = [];
            for (const row of rows){
                const a = {
                    tenant: row.tenant,
                    installationId: row.installation,
                    monitorId: row.monitor_id
                }, body = this.body(a, row), result = this.evaluate(a, row);
                let state = row.finding_state, rev = row.finding_revision;
                if (result.result === 'fail' && [
                    'none',
                    'closed'
                ].includes(state)) {
                    state = state === 'none' ? 'new' : 'reopened';
                    rev++;
                }
                const due = this.w.now() + body.intervalMinutes * 60000;
                this.w.db.prepare('UPDATE mw_monitors SET due_ms=?,last_result=?,last_ms=?,finding_state=?,finding_revision=? WHERE tenant=? AND installation=? AND monitor_id=?').run(due, this.w.encode('mw_monitors', s(a), result), this.w.now(), state, rev, ...s(a));
                this.history(a, result.result, state, result);
                results.push({
                    tenant: a.tenant,
                    installationId: a.installationId,
                    monitorId: a.monitorId,
                    ...result,
                    findingState: state
                });
            }
            return {
                evaluated: results.length,
                results
            };
        });
    }
    requestFindingVerification(a) {
        revision(a.expectedRevision);
        return this.w.command(a, 'monitor.verification.request', ()=>{
            this.w.installation(a.tenant, a.installationId);
            const row = this.raw(a);
            if (!row) throw new Error('monitor unavailable');
            this.w.active(a.tenant, a.installationId, row.module_id);
        }, ()=>{
            const row = this.raw(a);
            if (row.finding_revision !== a.expectedRevision) throw new Error('stale finding revision');
            if (![
                'new',
                'reopened'
            ].includes(row.finding_state)) throw new Error('open finding required');
            const body = this.body(a, row);
            body.verificationRequestedBy = a.actor;
            this.w.db.prepare("UPDATE mw_monitors SET body=?,finding_state='verification_pending',finding_revision=finding_revision+1,verification_after_ms=?,verification_after_seq=? WHERE tenant=? AND installation=? AND monitor_id=?").run(this.w.encode('mw_monitors', s(a), body), this.w.now(), this.w.db.prepare('SELECT COALESCE(MAX(seq),0) AS n FROM mw_monitor_events').get().n, ...s(a));
            this.history(a, 'verification_requested', 'verification_pending', {
                actor: a.actor
            });
            return this.view(a, this.raw(a));
        });
    }
    verifyFinding(a) {
        revision(a.expectedRevision);
        return this.w.command(a, 'monitor.verification.complete', ()=>{
            this.w.installation(a.tenant, a.installationId);
            const row = this.raw(a);
            if (!row) throw new Error('monitor unavailable');
            this.w.active(a.tenant, a.installationId, row.module_id);
        }, ()=>{
            const row = this.raw(a), body = this.body(a, row);
            if (row.finding_revision !== a.expectedRevision) throw new Error('stale finding revision');
            if (row.finding_state !== 'verification_pending') throw new Error('verification pending required');
            if (body.verificationRequestedBy === a.actor) throw new Error('independent finding verifier required');
            const last = row.last_result ? this.w.decode('mw_monitors', s(a), row.last_result) : null;
            const observation = this.w.db.prepare("SELECT seq FROM mw_monitor_events WHERE tenant=? AND installation=? AND monitor_id=? AND result IN('pass','fail','unknown','paused') ORDER BY seq DESC LIMIT 1").get(...s(a));
            if (!observation || observation.seq <= row.verification_after_seq || !last || last.result !== 'pass' || row.last_ms < row.verification_after_ms || this.w.now() - row.last_ms > body.freshnessMinutes * 60000) throw new Error('fresh post-remediation pass required');
            const current = this.evaluate(a, row);
            if (current.result !== 'pass') throw new Error('current verification did not pass');
            this.w.db.prepare("UPDATE mw_monitors SET finding_state='closed',finding_revision=finding_revision+1 WHERE tenant=? AND installation=? AND monitor_id=?").run(...s(a));
            this.history(a, 'verified', 'closed', {
                actor: a.actor,
                ...current
            });
            return this.view(a, this.raw(a));
        });
    }
    listMonitorEvents(a) {
        const { after = 0, limit = 50 } = a;
        page(after, limit);
        return this.w.readTx(()=>{
            this.w.installation(a.tenant, a.installationId);
            const row = this.raw(a);
            if (!row) throw new Error('monitor unavailable');
            this.w.active(a.tenant, a.installationId, row.module_id);
            const rows = this.w.db.prepare('SELECT * FROM mw_monitor_events WHERE tenant=? AND installation=? AND monitor_id=? AND seq>? ORDER BY seq LIMIT ?').all(...s(a), after, limit + 1), items = rows.slice(0, limit).map((r)=>({
                    seq: r.seq,
                    result: r.result,
                    findingState: r.finding_state,
                    atMs: r.at_ms,
                    detail: this.w.decode('mw_monitor_events', [
                        ...s(a),
                        String(r.seq)
                    ], r.detail)
                }));
            return {
                items,
                next: rows.length > limit ? items.at(-1).seq : null
            };
        });
    }
}
