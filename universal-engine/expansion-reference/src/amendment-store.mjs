/** Reviewable corrections before business actions; executed facts require their own reversal/amendment workflow. */
import { recordIdentity } from './module-workspace.mjs';
import { WorkflowStore } from './workflow-store.mjs';
import { getWorkflowDefinition, initializeWorkflow } from './workflow-specs.mjs';
import { identifier, revision, canonical, v, page } from './validation.mjs';
const scope = (a)=>[
        a.tenant,
        a.installationId,
        a.moduleId,
        a.recordId
    ];
const amendmentScope = (a)=>[
        ...scope(a),
        a.amendmentId
    ];
export class AmendmentStore {
    constructor(workspace){
        this.w = workspace;
        this.f = new WorkflowStore(workspace);
    }
    raw(a) {
        identifier(a.amendmentId);
        return this.w.db.prepare('SELECT * FROM mw_amendments WHERE tenant=? AND installation=? AND module_id=? AND record_id=? AND amendment_id=?').get(...amendmentScope(a));
    }
    view(a, row) {
        if (!row) throw new Error('amendment unavailable');
        const b = this.w.decode('mw_amendments', [
            ...scope(a),
            row.amendment_id
        ], row.body);
        if (b.state !== row.state || b.proposedBy !== row.proposed_by || b.revision !== row.revision) throw new Error('amendment integrity mismatch');
        return {
            amendmentId: row.amendment_id,
            ...b
        };
    }
    source(a) {
        const source = this.w.requireRecord(...scope(a)), flow = this.f.raw(a);
        if (!flow) throw new Error('started workflow required');
        const state = this.f.workflowView(a, flow), definition = getWorkflowDefinition(a.moduleId);
        if (flow.state !== definition.initialState || (state.generationActionCount ?? flow.revision - 1) !== 0) throw new Error('business actions already started; use a module-specific reversal or amendment');
        return {
            source,
            flow,
            state
        };
    }
    fingerprint(a) {
        const { source, flow } = this.source(a), flows = a.moduleId === 'cash-flow' ? this.w.db.prepare('SELECT flow_id,revision,voided,body FROM mw_cashflows WHERE tenant=? AND installation=? AND scenario_id=? ORDER BY flow_id').all(a.tenant, a.installationId, a.recordId).map((r)=>({
                flow: this.w.decode('mw_cashflows', [
                    a.tenant,
                    a.installationId,
                    a.recordId,
                    r.flow_id
                ], r.body),
                revision: r.revision,
                voided: r.voided
            })) : [];
        return this.w.codec.fingerprint(canonical({
            record: this.w.recordView(source),
            workflow: this.w.decode('mw_workflows', scope(a), flow.body),
            flows
        }));
    }
    validateReplacement(a, old, newRecord, config) {
        if (recordIdentity(a.moduleId, newRecord) !== a.recordId) throw new Error('source identity cannot change');
        if (a.moduleId === 'order-operations' && (newRecord.sourceSystem !== old.sourceSystem || newRecord.sourceRevision <= old.sourceRevision)) throw new Error('authoritative source system and increasing source revision required');
        if (a.moduleId === 'policy-register' && newRecord.revision <= old.revision) throw new Error('policy revision must advance');
        if (a.moduleId === 'cash-flow' && newRecord.currency !== old.currency && this.w.db.prepare('SELECT 1 FROM mw_cashflows WHERE tenant=? AND installation=? AND scenario_id=? LIMIT 1').get(a.tenant, a.installationId, a.recordId)) throw new Error('scenario currency cannot change while flows exist');
        return initializeWorkflow(a.moduleId, {
            record: newRecord,
            config,
            now: this.w.now(),
            actor: a.actor
        });
    }
    proposeAmendment(a) {
        identifier(a.amendmentId);
        revision(a.expectedRevision);
        revision(a.expectedSourceRevision);
        revision(a.expectedWorkflowRevision);
        if (a.expectedRevision !== 0) throw new Error('new amendment requires revision zero');
        v.text(a.reason, 'reason');
        return this.w.command(a, 'amendment.propose', ()=>this.w.requireRecord(...scope(a)), ()=>{
            const { source, flow } = this.source(a);
            if (source.revision !== a.expectedSourceRevision || flow.revision !== a.expectedWorkflowRevision) throw new Error('stale source or workflow revision');
            this.validateReplacement(a, this.w.recordView(source).record, a.record, a.config);
            const pending = this.w.db.prepare("SELECT COUNT(*) AS n FROM mw_amendments WHERE tenant=? AND installation=? AND module_id=? AND record_id=? AND state='pending'").get(...scope(a)).n;
            if (pending >= 20) throw new Error('pending amendment limit reached');
            const seq = this.w.event(a, 'amendment.proposed', a.moduleId, a.recordId, 1), body = {
                state: 'pending',
                revision: 1,
                proposedBy: a.actor,
                proposedAtMs: this.w.now(),
                proposedEventSequence: seq,
                reason: a.reason,
                record: a.record,
                config: a.config,
                baseSourceRevision: source.revision,
                baseWorkflowRevision: flow.revision,
                baseFingerprint: this.fingerprint(a)
            };
            this.w.db.prepare('INSERT INTO mw_amendments VALUES(?,?,?,?,?,?,?,?,?,?)').run(...amendmentScope(a), 'pending', 1, this.w.encode('mw_amendments', amendmentScope(a), body), a.actor, this.w.now());
            return this.view(a, this.raw(a));
        });
    }
    approveAmendment(a) {
        identifier(a.amendmentId);
        revision(a.expectedRevision);
        return this.w.command(a, 'amendment.approve', ()=>this.w.requireRecord(...scope(a)), ()=>{
            const old = this.raw(a), proposal = this.view(a, old);
            if (old.revision !== a.expectedRevision || old.state !== 'pending') throw new Error('pending amendment and current revision required');
            if (a.actor === old.proposed_by) throw new Error('independent amendment approver required');
            const { source, flow } = this.source(a);
            if (this.fingerprint(a) !== proposal.baseFingerprint) throw new Error('amendment source changed after proposal');
            const evidence = this.f.requireEvidence(a, a.evidenceIds);
            if (!evidence.some((e)=>e.kind === 'approval' && e.createdEventSequence > proposal.proposedEventSequence && e.verifiedEventSequence > proposal.proposedEventSequence)) throw new Error('fresh post-proposal approval evidence required');
            const facts = this.validateReplacement(a, this.w.recordView(source).record, proposal.record, proposal.config);
            this.w.rememberRevision(a, source, {
                reason: proposal.reason,
                workflow: this.w.decode('mw_workflows', scope(a), flow.body),
                amendmentId: a.amendmentId
            });
            const revision = source.revision + 1, workflowRevision = flow.revision + 1, body = {
                version: 1,
                createdBy: flow.created_by,
                state: getWorkflowDefinition(a.moduleId).initialState,
                revision: workflowRevision,
                sourceRecordRevision: revision,
                generationActionCount: 0,
                config: proposal.config,
                facts,
                appliedEvidence: []
            };
            this.w.db.prepare('UPDATE mw_records SET body=?,revision=?,updated_ms=? WHERE tenant=? AND installation=? AND module_id=? AND record_id=?').run(this.w.encode('mw_records', scope(a), proposal.record), revision, this.w.now(), ...scope(a));
            this.w.db.prepare('UPDATE mw_workflows SET state=?,body=?,revision=?,updated_ms=? WHERE tenant=? AND installation=? AND module_id=? AND record_id=?').run(body.state, this.w.encode('mw_workflows', scope(a), body), workflowRevision, this.w.now(), ...scope(a));
            const applied = {
                ...proposal,
                state: 'applied',
                revision: old.revision + 1,
                approvedBy: a.actor,
                approvedAtMs: this.w.now(),
                approvalEvidenceIds: a.evidenceIds,
                resultingSourceRevision: revision,
                resultingWorkflowRevision: workflowRevision
            };
            delete applied.amendmentId;
            this.w.db.prepare("UPDATE mw_amendments SET state='applied',revision=?,body=? WHERE tenant=? AND installation=? AND module_id=? AND record_id=? AND amendment_id=?").run(applied.revision, this.w.encode('mw_amendments', amendmentScope(a), applied), ...amendmentScope(a));
            this.f.history(a, 'source-amended', flow.state, body.state, workflowRevision, {
                amendmentId: a.amendmentId,
                sourceRevision: revision,
                approvalEvidenceIds: a.evidenceIds,
                approver: a.actor
            });
            return {
                amendment: this.view(a, this.raw(a)),
                record: this.w.getRecord(a),
                workflow: this.f.getWorkflow(a)
            };
        });
    }
    rejectAmendment(a) {
        identifier(a.amendmentId);
        revision(a.expectedRevision);
        v.text(a.reason, 'reason');
        return this.w.command(a, 'amendment.reject', ()=>this.w.requireRecord(...scope(a)), ()=>{
            const row = this.raw(a), current = this.view(a, row);
            if (row.revision !== a.expectedRevision || row.state !== 'pending') throw new Error('pending amendment and current revision required');
            const body = {
                ...current,
                state: 'rejected',
                revision: row.revision + 1,
                rejectedBy: a.actor,
                rejectionReason: a.reason
            };
            delete body.amendmentId;
            this.w.db.prepare("UPDATE mw_amendments SET state='rejected',revision=?,body=? WHERE tenant=? AND installation=? AND module_id=? AND record_id=? AND amendment_id=?").run(body.revision, this.w.encode('mw_amendments', amendmentScope(a), body), ...amendmentScope(a));
            this.w.event(a, 'amendment.rejected', a.moduleId, a.recordId, body.revision);
            return this.view(a, this.raw(a));
        });
    }
    getAmendment(a) {
        return this.w.readTx(()=>{
            this.w.requireRecord(...scope(a));
            return this.view(a, this.raw(a));
        });
    }
    listAmendments(a) {
        const { after = '', limit = 50 } = a;
        if (after) identifier(after);
        page(0, limit);
        return this.w.readTx(()=>{
            this.w.requireRecord(...scope(a));
            const rows = this.w.db.prepare('SELECT * FROM mw_amendments WHERE tenant=? AND installation=? AND module_id=? AND record_id=? AND amendment_id>? ORDER BY amendment_id LIMIT ?').all(...scope(a), after, limit + 1), items = rows.slice(0, limit).map((r)=>this.view(a, r));
            return {
                items,
                next: rows.length > limit ? items.at(-1).amendmentId : null
            };
        });
    }
}
