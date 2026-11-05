import { createHash } from 'node:crypto';
import { identifier, fields, v, instant, revision, unique, page } from './validation.mjs';
import { getWorkflowDefinition, workflowDefinition, initializeWorkflow, executeWorkflowAction } from './workflow-specs.mjs';
const kinds = [
    'document',
    'measurement',
    'checklist',
    'execution',
    'receipt',
    'approval',
    'recovery-test'
];
const scope = (a)=>[
        a.tenant,
        a.installationId,
        a.moduleId,
        a.recordId
    ];
const evidenceScope = (a, id = a.evidenceId)=>[
        ...scope(a),
        id
    ];
const hash = (s)=>createHash('sha256').update(s, 'utf8').digest('hex');
function ids(a) {
    for (const k of [
        'tenant',
        'installationId',
        'moduleId',
        'recordId'
    ])identifier(a[k], k);
}
function actionIds(xs) {
    v.array(v.id, 0, 20)(xs, 'evidenceIds');
    return unique(xs);
}
function content(value) {
    if (typeof value !== 'string' || !value.trim() || value.length > 16000 || !value.isWellFormed()) throw new Error('evidence content: 1 to 16000 well-formed characters required');
}
export class WorkflowStore {
    constructor(workspace){
        if (!workspace?.db) throw new Error('module workspace required');
        this.w = workspace;
    }
    raw(a) {
        return this.w.db.prepare('SELECT * FROM mw_workflows WHERE tenant=? AND installation=? AND module_id=? AND record_id=?').get(...scope(a));
    }
    evidenceRaw(a, evidenceId) {
        identifier(evidenceId, 'evidenceId');
        return this.w.db.prepare('SELECT * FROM mw_evidence WHERE tenant=? AND installation=? AND module_id=? AND record_id=? AND evidence_id=?').get(...scope(a), evidenceId);
    }
    evidenceView(a, row, withContent = true) {
        if (!row) throw new Error('evidence unavailable');
        const b = this.w.decode('mw_evidence', evidenceScope(a, row.evidence_id), row.body);
        return {
            evidenceId: row.evidence_id,
            kind: row.kind,
            sha256: row.sha256,
            submittedBy: row.submitted_by,
            verifiedBy: row.verified_by,
            verifiedAtMs: row.verified_ms,
            createdEventSequence: row.created_event_seq,
            verifiedEventSequence: row.verified_event_seq,
            revision: row.revision,
            revoked: !!row.revoked,
            observedAt: b.observedAt,
            validUntil: b.validUntil,
            description: b.description,
            ...withContent ? {
                content: b.content
            } : {},
            integrityValid: hash(b.content) === row.sha256 && b.kind === row.kind && b.submittedBy === row.submitted_by && b.verifiedBy === row.verified_by && b.verifiedAtMs === row.verified_ms && b.revoked === !!row.revoked && (b.createdEventSequence ?? 0) === row.created_event_seq && (b.verifiedEventSequence ?? 0) === row.verified_event_seq
        };
    }
    evidenceCurrent(a, id) {
        const row = this.evidenceRaw(a, id);
        if (!row) return false;
        const e = this.evidenceView(a, row, false), now = this.w.now();
        return e.integrityValid && !e.revoked && !!e.verifiedBy && e.verifiedBy !== e.submittedBy && instant(e.observedAt) <= now && instant(e.validUntil) >= now;
    }
    requireEvidence(a, evidenceIds) {
        return actionIds(evidenceIds).map((id)=>{
            if (!this.evidenceCurrent(a, id)) throw new Error('verified current evidence required');
            return this.evidenceView(a, this.evidenceRaw(a, id), false);
        });
    }
    addEvidence(a) {
        ids(a);
        identifier(a.evidenceId);
        revision(a.expectedRevision);
        if (a.expectedRevision !== 0) throw new Error('new evidence requires revision zero');
        fields(a.evidence, {
            kind: v.enum(...kinds),
            content,
            description: v.text,
            observedAt: v.instant,
            validUntil: v.instant
        });
        const now = this.w.now();
        if (instant(a.evidence.observedAt) > now || instant(a.evidence.validUntil) < now || instant(a.evidence.validUntil) <= instant(a.evidence.observedAt)) throw new Error('invalid evidence observation or validity window');
        return this.w.command(a, 'workflow.evidence.add', ()=>this.w.requireRecord(...scope(a)), ()=>{
            const createdSequence = this.w.event(a, 'evidence.added', a.moduleId, a.recordId, 1);
            const body = {
                ...a.evidence,
                createdEventSequence: createdSequence,
                verifiedEventSequence: 0,
                submittedBy: a.actor,
                verifiedBy: null,
                verifiedAtMs: null,
                revoked: false
            }, sha = hash(body.content);
            this.w.db.prepare('INSERT INTO mw_evidence(tenant,installation,module_id,record_id,evidence_id,kind,body,sha256,submitted_by,verified_by,verified_ms,revoked,revision,at_ms,created_event_seq,verified_event_seq) VALUES(?,?,?,?,?,?,?,?,?,NULL,NULL,0,1,?,?,0)').run(...scope(a), a.evidenceId, body.kind, this.w.encode('mw_evidence', evidenceScope(a), body), sha, a.actor, now, createdSequence);
            return this.evidenceView(a, this.evidenceRaw(a, a.evidenceId), false);
        });
    }
    verifyEvidence(a) {
        ids(a);
        identifier(a.evidenceId);
        revision(a.expectedRevision);
        return this.w.command(a, 'workflow.evidence.verify', ()=>this.w.requireRecord(...scope(a)), ()=>{
            const row = this.evidenceRaw(a, a.evidenceId);
            if (!row || row.revoked || row.verified_by) throw new Error('unverified evidence required');
            if (row.revision !== a.expectedRevision) throw new Error('stale evidence revision');
            if (row.submitted_by === a.actor) throw new Error('evidence verifier must be independent');
            const b = this.w.decode('mw_evidence', evidenceScope(a), row.body), now = this.w.now();
            if (hash(b.content) !== row.sha256 || instant(b.validUntil) < now || instant(b.observedAt) > now) throw new Error('evidence integrity or validity failure');
            const verifiedSequence = this.w.event(a, 'evidence.verified', a.moduleId, a.recordId, row.revision + 1);
            b.verifiedEventSequence = verifiedSequence;
            b.verifiedBy = a.actor;
            b.verifiedAtMs = now;
            this.w.db.prepare('UPDATE mw_evidence SET verified_by=?,verified_ms=?,verified_event_seq=?,body=?,revision=revision+1 WHERE tenant=? AND installation=? AND module_id=? AND record_id=? AND evidence_id=?').run(a.actor, now, verifiedSequence, this.w.encode('mw_evidence', evidenceScope(a), b), ...scope(a), a.evidenceId);
            return this.evidenceView(a, this.evidenceRaw(a, a.evidenceId), false);
        });
    }
    revokeEvidence(a) {
        ids(a);
        identifier(a.evidenceId);
        revision(a.expectedRevision);
        v.text(a.reason, 'reason');
        return this.w.command(a, 'workflow.evidence.revoke', ()=>this.w.requireRecord(...scope(a)), ()=>{
            const row = this.evidenceRaw(a, a.evidenceId);
            if (!row || row.revoked) throw new Error('active evidence required');
            if (row.revision !== a.expectedRevision) throw new Error('stale evidence revision');
            const b = this.w.decode('mw_evidence', evidenceScope(a), row.body);
            b.revoked = true;
            b.revocationReason = a.reason;
            this.w.db.prepare('UPDATE mw_evidence SET revoked=1,body=?,revision=revision+1 WHERE tenant=? AND installation=? AND module_id=? AND record_id=? AND evidence_id=?').run(this.w.encode('mw_evidence', evidenceScope(a), b), ...scope(a), a.evidenceId);
            this.w.event(a, 'evidence.revoked', a.moduleId, a.recordId, row.revision + 1);
            return this.evidenceView(a, this.evidenceRaw(a, a.evidenceId), false);
        });
    }
    getEvidence(a) {
        ids(a);
        return this.w.readTx(()=>{
            this.w.requireRecord(...scope(a));
            return this.evidenceView(a, this.evidenceRaw(a, a.evidenceId));
        });
    }
    listEvidence(a) {
        ids(a);
        const { after = '', limit = 50 } = a;
        if (after) identifier(after, 'after');
        page(0, limit);
        return this.w.readTx(()=>{
            this.w.requireRecord(...scope(a));
            const rows = this.w.db.prepare('SELECT * FROM mw_evidence WHERE tenant=? AND installation=? AND module_id=? AND record_id=? AND evidence_id>? ORDER BY evidence_id LIMIT ?').all(...scope(a), after, limit + 1), items = rows.slice(0, limit).map((r)=>this.evidenceView(a, r, false));
            return {
                items,
                next: rows.length > limit ? items.at(-1).evidenceId : null
            };
        });
    }
    workflowView(a, row) {
        if (!row) throw new Error('workflow unavailable');
        const b = this.w.decode('mw_workflows', scope(a), row.body);
        if (b.state !== row.state || b.revision !== row.revision || b.createdBy !== row.created_by) throw new Error('workflow integrity mismatch');
        const invalidEvidenceIds = b.appliedEvidence.filter((id)=>!this.evidenceCurrent(a, id));
        return {
            moduleId: a.moduleId,
            recordId: a.recordId,
            state: row.state,
            revision: row.revision,
            createdBy: row.created_by,
            updatedAtMs: row.updated_ms,
            ...b,
            assurance: {
                evidenceCurrent: invalidEvidenceIds.length === 0,
                invalidEvidenceIds,
                assessedAtMs: this.w.now(),
                providerVerified: false,
                classification: 'manual-human-attestation'
            }
        };
    }
    getWorkflow(a) {
        ids(a);
        return this.w.readTx(()=>{
            this.w.requireRecord(...scope(a));
            return this.workflowView(a, this.raw(a));
        });
    }
    history(a, action, from, to, revision, detail) {
        const at = this.w.now();
        const result = this.w.db.prepare('INSERT INTO mw_workflow_events(tenant,installation,module_id,record_id,action,from_state,to_state,revision,actor,at_ms,detail) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(...scope(a), action, from, to, revision, a.actor, at, 'pending');
        const seq = Number(result.lastInsertRowid);
        this.w.db.prepare('UPDATE mw_workflow_events SET detail=? WHERE seq=?').run(this.w.encode('mw_workflow_events', [
            ...scope(a),
            String(seq)
        ], detail), seq);
        this.w.event(a, 'workflow.' + action, a.moduleId, a.recordId, revision);
    }
    createWorkflow(a) {
        ids(a);
        revision(a.expectedRevision);
        if (a.expectedRevision !== 0) throw new Error('new workflow requires revision zero');
        const definition = getWorkflowDefinition(a.moduleId);
        return this.w.command(a, 'workflow.create', ()=>this.w.requireRecord(...scope(a)), ()=>{
            const source = this.w.getRecord(a);
            if (this.raw(a)) throw new Error('workflow already exists');
            const config = structuredClone(a.config), now = this.w.now(), facts = initializeWorkflow(a.moduleId, {
                record: source.record,
                config,
                now,
                actor: a.actor
            });
            const body = {
                version: 1,
                createdBy: a.actor,
                state: definition.initialState,
                revision: 1,
                sourceRecordRevision: source.revision,
                generationActionCount: 0,
                config,
                facts,
                appliedEvidence: []
            };
            this.w.db.prepare('INSERT INTO mw_workflows VALUES(?,?,?,?,?,?,?,?,?)').run(...scope(a), definition.initialState, 1, this.w.encode('mw_workflows', scope(a), body), a.actor, now);
            this.history(a, 'created', null, definition.initialState, 1, {
                config,
                sourceRecordRevision: source.revision
            });
            return this.workflowView(a, this.raw(a));
        });
    }
    actWorkflow(a) {
        ids(a);
        identifier(a.action, 'action');
        revision(a.expectedRevision);
        actionIds(a.evidenceIds);
        return this.w.command(a, 'workflow.act', ()=>this.w.requireRecord(...scope(a)), ()=>{
            const row = this.raw(a);
            if (!row) throw new Error('workflow unavailable');
            if (row.revision !== a.expectedRevision) throw new Error('stale workflow revision');
            const current = this.workflowView(a, row), source = this.w.getRecord(a);
            if (current.sourceRecordRevision !== source.revision) throw new Error('workflow source revision changed');
            const es = this.requireEvidence(a, a.evidenceIds);
            let next;
            if (a.action === 'replace-evidence') {
                fields(a.input, {
                    replacedEvidenceId: v.id,
                    replacementEvidenceId: v.id
                });
                const { replacedEvidenceId: old, replacementEvidenceId: replacement } = a.input;
                if (!getWorkflowDefinition(a.moduleId).evidenceReplacementStates.includes(current.state)) throw new Error('approved or executed workflow evidence is immutable');
                if (a.actor === row.created_by) throw new Error('independent evidence replacement reviewer required');
                if (!current.appliedEvidence.includes(old) || current.appliedEvidence.includes(replacement) || !a.evidenceIds.includes(replacement)) throw new Error('invalid evidence replacement');
                const oldRow = this.evidenceRaw(a, old), newRow = this.evidenceRaw(a, replacement);
                if (!oldRow || oldRow.kind !== newRow?.kind) throw new Error('replacement evidence kind differs');
                current.appliedEvidence = current.appliedEvidence.map((id)=>id === old ? replacement : id);
                next = {
                    state: current.state,
                    facts: current.facts
                };
            } else {
                const definition = workflowDefinition(a.moduleId).actions[a.action];
                if (definition?.peer && !definition.newEvidenceCycle && current.assurance.invalidEvidenceIds.length) throw new Error('prior evidence must be current before independent approval');
                next = executeWorkflowAction(a.moduleId, a.action, {
                    state: current.state,
                    actor: a.actor,
                    author: row.created_by,
                    record: source.record,
                    config: current.config,
                    facts: current.facts,
                    input: structuredClone(a.input),
                    now: this.w.now(),
                    evidenceIds: a.evidenceIds,
                    activeEvidenceIds: [
                        ...current.appliedEvidence
                    ],
                    evidenceKinds: es.map((x)=>x.kind),
                    evidence: es,
                    transitionedAtMs: row.updated_ms,
                    transitionEventSequence: this.w.db.prepare("SELECT COALESCE(MAX(seq),0) AS n FROM mw_events WHERE tenant=? AND installation=? AND entity_type=? AND entity_id=? AND revision=? AND kind LIKE 'workflow.%'").get(...scope(a), row.revision).n,
                    preview: ()=>this.w.preview(a)
                });
            }
            const startsCycle = !!workflowDefinition(a.moduleId).actions[a.action]?.newEvidenceCycle;
            const retired = [
                ...current.retiredEvidenceCycles ?? []
            ];
            if (startsCycle) retired.push({
                revision: row.revision,
                state: row.state,
                evidenceIds: [
                    ...current.appliedEvidence
                ]
            });
            const body = {
                version: 1,
                retiredEvidenceCycles: retired,
                createdBy: row.created_by,
                state: next.state,
                revision: row.revision + 1,
                sourceRecordRevision: current.sourceRecordRevision,
                generationActionCount: (current.generationActionCount ?? current.revision - 1) + 1,
                config: current.config,
                facts: next.facts,
                appliedEvidence: [
                    ...new Set([
                        ...next.restoreEvidenceIds ?? (startsCycle ? [] : current.appliedEvidence),
                        ...a.evidenceIds
                    ])
                ]
            };
            if (Buffer.byteLength(JSON.stringify(body)) > 250000) throw new Error('workflow history capacity reached; split into a new reviewed record');
            this.w.db.prepare('UPDATE mw_workflows SET state=?,revision=?,body=?,updated_ms=? WHERE tenant=? AND installation=? AND module_id=? AND record_id=?').run(next.state, body.revision, this.w.encode('mw_workflows', scope(a), body), this.w.now(), ...scope(a));
            this.history(a, a.action, row.state, next.state, body.revision, {
                input: a.input,
                evidenceIds: a.evidenceIds
            });
            return this.workflowView(a, this.raw(a));
        });
    }
    listWorkflowEvents(a) {
        ids(a);
        const { after = 0, limit = 50 } = a;
        page(after, limit);
        return this.w.readTx(()=>{
            this.w.requireRecord(...scope(a));
            const rows = this.w.db.prepare('SELECT * FROM mw_workflow_events WHERE tenant=? AND installation=? AND module_id=? AND record_id=? AND seq>? ORDER BY seq LIMIT ?').all(...scope(a), after, limit + 1), items = rows.slice(0, limit).map((r)=>({
                    seq: r.seq,
                    action: r.action,
                    from: r.from_state,
                    to: r.to_state,
                    revision: r.revision,
                    actor: r.actor,
                    atMs: r.at_ms,
                    detail: this.w.decode('mw_workflow_events', [
                        ...scope(a),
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
