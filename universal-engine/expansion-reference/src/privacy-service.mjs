import { fields, v, identifier, instant, revision, canonical, whole } from './validation.mjs';
import { WorkflowStore } from './workflow-store.mjs';
const scope = (a)=>[
        a.tenant,
        a.installationId,
        a.moduleId,
        a.recordId
    ];
function refs(rows) {
    return rows.map((r)=>({
            moduleId: r.module_id,
            recordId: r.record_id,
            revision: r.revision
        })).sort((a, b)=>a.moduleId.localeCompare(b.moduleId) || a.recordId.localeCompare(b.recordId));
}
export function eraseRecordData(w, a, { requestRef, erasedMs = w.now(), createTombstone = true } = {}) {
    const s = scope(a);
    w.db.prepare('DELETE FROM mw_links WHERE tenant=? AND installation=? AND ((from_module=? AND from_record=?) OR (to_module=? AND to_record=?))').run(a.tenant, a.installationId, a.moduleId, a.recordId, a.moduleId, a.recordId);
    w.db.prepare('DELETE FROM mw_monitor_events WHERE tenant=? AND installation=? AND monitor_id IN (SELECT monitor_id FROM mw_monitors WHERE tenant=? AND installation=? AND module_id=? AND record_id=?)').run(a.tenant, a.installationId, ...s);
    for (const table of [
        'mw_amendments',
        'mw_record_history',
        'mw_monitors',
        'mw_holds',
        'mw_subjects',
        'mw_workflow_events',
        'mw_evidence',
        'mw_workflows'
    ])w.db.prepare(`DELETE FROM ${table} WHERE tenant=? AND installation=? AND module_id=? AND record_id=?`).run(...s);
    if (a.moduleId === 'cash-flow') w.db.prepare('DELETE FROM mw_cashflows WHERE tenant=? AND installation=? AND scenario_id=?').run(a.tenant, a.installationId, a.recordId);
    const commands = w.db.prepare('SELECT command_key FROM mw_commands WHERE tenant=? AND ((installation=? AND entity_module=? AND entity_record=?) OR installation IS NULL OR command_key IN(SELECT command_key FROM mw_command_records WHERE tenant=? AND installation=? AND module_id=? AND record_id=?))').all(...s, ...s);
    for (const row of commands)w.db.prepare('UPDATE mw_commands SET replayable=0,response=? WHERE tenant=? AND command_key=?').run(w.encode('mw_commands', [
        a.tenant,
        row.command_key
    ], {
        status: 'erased-result'
    }), a.tenant, row.command_key);
    w.db.prepare('DELETE FROM mw_records WHERE tenant=? AND installation=? AND module_id=? AND record_id=?').run(...s);
    if (createTombstone) w.db.prepare('INSERT OR IGNORE INTO mw_tombstones(tenant,installation,module_id,record_id,erased_ms,request_ref) VALUES(?,?,?,?,?,?)').run(...s, erasedMs, identifier(requestRef));
    return {
        redactedCommandResults: commands.length
    };
}
export class PrivacyService {
    constructor(workspace, { ledger = null, requireDurable = false } = {}){
        this.w = workspace;
        this.ledger = ledger;
        this.requireDurable = requireDurable;
        this.f = new WorkflowStore(workspace);
    }
    registerSubject(a) {
        identifier(a.subjectRef, 'subjectRef');
        return this.w.command(a, 'privacy.subject.register', ()=>this.w.requireRecord(...scope(a)), ()=>{
            this.w.db.prepare('INSERT OR IGNORE INTO mw_subjects VALUES(?,?,?,?,?)').run(a.tenant, a.installationId, a.subjectRef, a.moduleId, a.recordId);
            this.w.event(a, 'privacy.subject-registered', a.moduleId, a.recordId, 1);
            return {
                registered: true
            };
        });
    }
    setRetentionHold(a) {
        revision(a.expectedRevision);
        identifier(a.reasonRef);
        const until = instant(a.until);
        if (until <= this.w.now()) throw new Error('retention hold must have a future end');
        return this.w.command(a, 'privacy.hold.set', ()=>{
            this.w.installation(a.tenant, a.installationId);
            if (!this.w.rawRecord(...scope(a))) throw new Error('record unavailable');
        }, ()=>{
            const row = this.w.db.prepare('SELECT revision FROM mw_holds WHERE tenant=? AND installation=? AND module_id=? AND record_id=?').get(...scope(a));
            if ((row?.revision ?? 0) !== a.expectedRevision) throw new Error('stale hold revision');
            this.w.db.prepare('INSERT INTO mw_holds VALUES(?,?,?,?,?,?,?) ON CONFLICT(tenant,installation,module_id,record_id) DO UPDATE SET until_ms=excluded.until_ms,reason_ref=excluded.reason_ref,revision=excluded.revision').run(...scope(a), until, a.reasonRef, a.expectedRevision + 1);
            this.w.event(a, 'privacy.hold-set', a.moduleId, a.recordId, a.expectedRevision + 1);
            return {
                until: a.until,
                reasonRef: a.reasonRef,
                revision: a.expectedRevision + 1
            };
        });
    }
    exportSubject(a) {
        identifier(a.subjectRef);
        const { limit = 20, after = '' } = a;
        whole(limit, 'limit', 1, 100);
        let lo = [
            '',
            ''
        ];
        if (after) {
            try {
                lo = JSON.parse(Buffer.from(after, 'base64url').toString('utf8'));
            } catch  {
                throw new Error('invalid export cursor');
            }
            if (!Array.isArray(lo) || lo.length !== 2) throw new Error('invalid export cursor');
            lo.forEach((x)=>identifier(x));
        }
        return this.w.readTx(()=>{
            this.w.installation(a.tenant, a.installationId);
            const rows = this.w.db.prepare('SELECT r.module_id,r.record_id,r.revision FROM mw_subjects s JOIN mw_records r ON r.tenant=s.tenant AND r.installation=s.installation AND r.module_id=s.module_id AND r.record_id=s.record_id WHERE s.tenant=? AND s.installation=? AND s.subject_ref=? AND (r.module_id,r.record_id)>(?,?) ORDER BY r.module_id,r.record_id LIMIT ?').all(a.tenant, a.installationId, a.subjectRef, ...lo, limit + 1), items = rows.slice(0, limit).map((r)=>({
                    moduleId: r.module_id,
                    recordId: r.record_id,
                    revision: r.revision
                }));
            return {
                subjectRef: a.subjectRef,
                items,
                next: rows.length > limit ? Buffer.from(JSON.stringify([
                    items.at(-1).moduleId,
                    items.at(-1).recordId
                ])).toString('base64url') : null,
                exportSections: [
                    'source',
                    'workflow',
                    'evidence',
                    'workflow-events',
                    'cash-flows',
                    'links',
                    'monitors',
                    'monitor-events',
                    'record-history',
                    'amendments'
                ],
                coverage: 'Registered module records only. Host systems, files and providers require their own exports.'
            };
        });
    }
    exportRecord(a) {
        const { section, after = 0, limit = 20 } = a;
        v.enum('source', 'workflow', 'evidence', 'workflow-events', 'cash-flows', 'links', 'monitors', 'monitor-events', 'record-history', 'amendments')(section, 'section');
        whole(after, 'after', 0, Number.MAX_SAFE_INTEGER);
        whole(limit, 'limit', 1, 20);
        return this.w.readTx(()=>{
            this.w.installation(a.tenant, a.installationId);
            const record = this.w.rawRecord(...scope(a));
            if (!record) throw new Error('record unavailable');
            let items = [], more = false;
            if (section === 'record-history') {
                const rows = this.w.db.prepare('SELECT * FROM mw_record_history WHERE tenant=? AND installation=? AND module_id=? AND record_id=? AND revision>? ORDER BY revision LIMIT ?').all(...scope(a), after, limit + 1);
                more = rows.length > limit;
                items = rows.slice(0, limit).map((r)=>({
                        cursor: r.revision,
                        ...this.w.decode('mw_record_history', [
                            ...scope(a),
                            String(r.revision)
                        ], r.body)
                    }));
            } else if (section === 'amendments') {
                const rows = this.w.db.prepare('SELECT rowid AS cursor,* FROM mw_amendments WHERE tenant=? AND installation=? AND module_id=? AND record_id=? AND rowid>? ORDER BY rowid LIMIT ?').all(...scope(a), after, limit + 1);
                more = rows.length > limit;
                items = rows.slice(0, limit).map((r)=>({
                        cursor: r.cursor,
                        amendmentId: r.amendment_id,
                        ...this.w.decode('mw_amendments', [
                            ...scope(a),
                            r.amendment_id
                        ], r.body)
                    }));
            } else if (section === 'source') items = after ? [] : [
                {
                    cursor: 1,
                    ...this.w.recordView(record)
                }
            ];
            else if (section === 'workflow') {
                const row = this.f.raw(a);
                items = after || !row ? [] : [
                    {
                        cursor: 1,
                        ...this.f.workflowView(a, row)
                    }
                ];
            } else if (section === 'evidence') {
                const rows = this.w.db.prepare('SELECT rowid AS cursor,* FROM mw_evidence WHERE tenant=? AND installation=? AND module_id=? AND record_id=? AND rowid>? ORDER BY rowid LIMIT ?').all(...scope(a), after, limit + 1);
                more = rows.length > limit;
                items = rows.slice(0, limit).map((r)=>({
                        cursor: r.cursor,
                        ...this.f.evidenceView(a, r)
                    }));
            } else if (section === 'workflow-events') {
                const rows = this.w.db.prepare('SELECT * FROM mw_workflow_events WHERE tenant=? AND installation=? AND module_id=? AND record_id=? AND seq>? ORDER BY seq LIMIT ?').all(...scope(a), after, limit + 1);
                more = rows.length > limit;
                items = rows.slice(0, limit).map((r)=>({
                        cursor: r.seq,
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
            } else if (section === 'cash-flows' && a.moduleId === 'cash-flow') {
                const rows = this.w.db.prepare('SELECT rowid AS cursor,* FROM mw_cashflows WHERE tenant=? AND installation=? AND scenario_id=? AND rowid>? ORDER BY rowid LIMIT ?').all(a.tenant, a.installationId, a.recordId, after, limit + 1);
                more = rows.length > limit;
                items = rows.slice(0, limit).map((r)=>({
                        cursor: r.cursor,
                        revision: r.revision,
                        voided: !!r.voided,
                        flow: this.w.decode('mw_cashflows', [
                            a.tenant,
                            a.installationId,
                            a.recordId,
                            r.flow_id
                        ], r.body)
                    }));
            } else if (section === 'links') {
                const rows = this.w.db.prepare('SELECT rowid AS cursor,from_module AS fromModule,from_record AS fromRecord,to_module AS toModule,to_record AS toRecord,relation FROM mw_links WHERE tenant=? AND installation=? AND rowid>? AND ((from_module=? AND from_record=?) OR (to_module=? AND to_record=?)) ORDER BY rowid LIMIT ?').all(a.tenant, a.installationId, after, a.moduleId, a.recordId, a.moduleId, a.recordId, limit + 1);
                more = rows.length > limit;
                items = rows.slice(0, limit).map((r)=>({
                        ...r
                    }));
            } else if (section === 'monitors') {
                const rows = this.w.db.prepare('SELECT rowid AS cursor,* FROM mw_monitors WHERE tenant=? AND installation=? AND module_id=? AND record_id=? AND rowid>? ORDER BY rowid LIMIT ?').all(...scope(a), after, limit + 1);
                more = rows.length > limit;
                items = rows.slice(0, limit).map((r)=>({
                        cursor: r.cursor,
                        monitorId: r.monitor_id,
                        revision: r.revision,
                        enabled: !!r.enabled,
                        rule: this.w.decode('mw_monitors', [
                            a.tenant,
                            a.installationId,
                            r.monitor_id
                        ], r.body),
                        lastResult: r.last_result ? this.w.decode('mw_monitors', [
                            a.tenant,
                            a.installationId,
                            r.monitor_id
                        ], r.last_result) : null
                    }));
            } else if (section === 'monitor-events') {
                const rows = this.w.db.prepare('SELECT * FROM mw_monitor_events WHERE tenant=? AND installation=? AND seq>? AND monitor_id IN(SELECT monitor_id FROM mw_monitors WHERE tenant=? AND installation=? AND module_id=? AND record_id=?) ORDER BY seq LIMIT ?').all(a.tenant, a.installationId, after, ...scope(a), limit + 1);
                more = rows.length > limit;
                items = rows.slice(0, limit).map((r)=>({
                        cursor: r.seq,
                        monitorId: r.monitor_id,
                        result: r.result,
                        findingState: r.finding_state,
                        atMs: r.at_ms,
                        detail: this.w.decode('mw_monitor_events', [
                            a.tenant,
                            a.installationId,
                            r.monitor_id,
                            String(r.seq)
                        ], r.detail)
                    }));
            }
            return {
                section,
                items,
                next: more ? items.at(-1).cursor : null
            };
        });
    }
    recoverPendingErasures({ deferReceiptFor = null } = {}) {
        if (!this.ledger) return {
            applied: 0
        };
        return this.w.tx(()=>{
            const { state } = this.ledger.assertNotBehind(), head = this.ledger.head();
            if (head.sequence === state.last_applied_seq) return {
                applied: 0,
                sequence: head.sequence
            };
            const snapshot = this.ledger.readSnapshot(), pending = snapshot.rows.filter((r)=>r.seq > state.last_applied_seq);
            for (const row of pending){
                eraseRecordData(this.w, {
                    tenant: row.tenant,
                    installationId: row.installation,
                    moduleId: row.module_id,
                    recordId: row.record_id
                }, {
                    requestRef: row.request_ref,
                    erasedMs: row.erased_ms,
                    createTombstone: false
                });
                const existing = this.w.db.prepare('SELECT seq FROM mw_tombstones WHERE tenant=? AND installation=? AND module_id=? AND record_id=?').get(row.tenant, row.installation, row.module_id, row.record_id);
                if (existing && existing.seq !== row.seq) throw new Error('erasure ledger/tombstone conflict');
                if (!existing) this.w.db.prepare('INSERT INTO mw_tombstones VALUES(?,?,?,?,?,?,?)').run(row.seq, row.tenant, row.installation, row.module_id, row.record_id, row.erased_ms, row.request_ref);
            }
            for (const batch of snapshot.batches){
                if (deferReceiptFor && batch.tenant === deferReceiptFor.tenant && batch.commandKey === deferReceiptFor.commandKey) continue;
                const prior = this.w.db.prepare('SELECT payload_hash FROM mw_commands WHERE tenant=? AND command_key=?').get(batch.tenant, batch.commandKey);
                if (prior && prior.payload_hash !== batch.payloadHash) throw new Error('recovered erasure command key conflict');
                if (!prior) this.w.db.prepare('INSERT INTO mw_commands(tenant,command_key,payload_hash,response,installation) VALUES(?,?,?,?,?)').run(batch.tenant, batch.commandKey, batch.payloadHash, this.w.encode('mw_commands', [
                    batch.tenant,
                    batch.commandKey
                ], batch.result), batch.installationId);
            }
            this.ledger.markApplied(snapshot.head);
            return {
                applied: pending.length,
                sequence: snapshot.head.sequence
            };
        });
    }
    eraseSubject(a) {
        if (this.requireDurable && !this.ledger) throw new Error('durable erasure ledger is required');
        identifier(a.subjectRef);
        identifier(a.requestRef);
        v.array(v.shape({
            moduleId: v.id,
            recordId: v.id,
            revision: v.positive
        }), 1, 100)(a.expectedRecords, 'expectedRecords');
        return this.w.command(a, 'privacy.subject.erase', ()=>this.w.installation(a.tenant, a.installationId), ()=>{
            const payloadHash = this.w.codec.fingerprint(canonical({
                kind: 'privacy.subject.erase',
                args: a
            }));
            const prior = this.ledger?.batch(a, payloadHash);
            if (prior) {
                this.recoverPendingErasures();
                return prior.result;
            }
            const rows = this.w.db.prepare('SELECT r.module_id,r.record_id,r.revision FROM mw_subjects s JOIN mw_records r ON r.tenant=s.tenant AND r.installation=s.installation AND r.module_id=s.module_id AND r.record_id=s.record_id WHERE s.tenant=? AND s.installation=? AND s.subject_ref=? ORDER BY r.module_id,r.record_id').all(a.tenant, a.installationId, a.subjectRef);
            if (canonical(refs(rows)) !== canonical(refs(a.expectedRecords.map((x)=>({
                    module_id: x.moduleId,
                    record_id: x.recordId,
                    revision: x.revision
                }))))) throw new Error('erasure review set changed');
            for (const row of rows){
                const hold = this.w.db.prepare('SELECT until_ms FROM mw_holds WHERE tenant=? AND installation=? AND module_id=? AND record_id=?').get(a.tenant, a.installationId, row.module_id, row.record_id);
                if (hold && hold.until_ms > this.w.now()) throw new Error('active retention hold blocks erasure');
            }
            if (this.ledger) {
                const batch = this.ledger.appendIntent(a, rows, payloadHash);
                this.recoverPendingErasures({
                    deferReceiptFor: a
                });
                this.w.event(a, 'privacy.subject-erased', 'privacy', a.requestRef, 1);
                return batch.result;
            }
            let redacted = 0;
            for (const row of rows)redacted += eraseRecordData(this.w, {
                tenant: a.tenant,
                installationId: a.installationId,
                moduleId: row.module_id,
                recordId: row.record_id
            }, {
                requestRef: a.requestRef
            }).redactedCommandResults;
            this.w.event(a, 'privacy.subject-erased', 'privacy', a.requestRef, 1);
            return {
                erasedRecords: rows.length,
                redactedCommandResults: redacted,
                requestRef: a.requestRef,
                scope: 'registered records and owned child rows; host/provider copies require coordinated erasure'
            };
        });
    }
    exportErasureJournal() {
        if (this.ledger) return this.ledger.exportJournal();
        return this.w.readTx(()=>{
            const instanceId = this.w.db.prepare('SELECT instance_id FROM mw_instance WHERE id=1').get().instance_id, rows = this.w.db.prepare('SELECT * FROM mw_tombstones ORDER BY seq').all().map((r)=>({
                    ...r
                })), body = {
                format: 'gf-erasure-journal-1',
                instanceId,
                exportedAtMs: this.w.now(),
                sequence: rows.at(-1)?.seq ?? 0,
                rows
            };
            return {
                body,
                signature: this.w.codec.fingerprint(canonical(body))
            };
        });
    }
    applyErasureJournal(journal, { minimumSequence }) {
        if (!journal?.body || journal.signature !== this.w.codec.fingerprint(canonical(journal.body))) throw new Error('invalid erasure journal signature');
        const b = journal.body, instanceId = this.w.db.prepare('SELECT instance_id FROM mw_instance WHERE id=1').get().instance_id;
        whole(minimumSequence, 'minimumSequence', 0, Number.MAX_SAFE_INTEGER);
        if (b.format !== 'gf-erasure-journal-1' || b.instanceId !== instanceId || b.sequence < minimumSequence) throw new Error('erasure journal instance or sequence mismatch');
        if (!Array.isArray(b.rows) || b.rows.length > 1000000) throw new Error('invalid erasure journal rows');
        whole(b.sequence, 'sequence', 0, Number.MAX_SAFE_INTEGER);
        let last = 0;
        for (const row of b.rows){
            whole(row.seq, 'journal row sequence', 1, Number.MAX_SAFE_INTEGER);
            if (row.seq <= last) throw new Error('unordered or duplicate erasure journal sequence');
            last = row.seq;
            for (const key of [
                'tenant',
                'installation',
                'module_id',
                'record_id',
                'request_ref'
            ])identifier(row[key]);
            whole(row.erased_ms, 'erasedAtMs', 0, Number.MAX_SAFE_INTEGER);
        }
        if (last !== b.sequence) throw new Error('incomplete erasure journal');
        const state = this.w.db.prepare('SELECT * FROM mw_privacy_journal_state WHERE id=1').get();
        if (b.journalId) {
            identifier(b.journalId);
            if (state.journal_id && state.journal_id !== b.journalId) throw new Error('erasure journal identity mismatch');
        }
        const existingMax = this.w.db.prepare('SELECT COALESCE(MAX(seq),0) AS n FROM mw_tombstones').get().n;
        if (b.sequence < existingMax) throw new Error('erasure journal is behind existing tombstones');
        return this.w.tx(()=>{
            if (b.journalId) this.w.db.prepare('UPDATE mw_privacy_journal_state SET journal_id=? WHERE id=1').run(b.journalId);
            for (const row of b.rows){
                eraseRecordData(this.w, {
                    tenant: row.tenant,
                    installationId: row.installation,
                    moduleId: row.module_id,
                    recordId: row.record_id
                }, {
                    requestRef: row.request_ref,
                    erasedMs: row.erased_ms,
                    createTombstone: false
                });
                const existing = this.w.db.prepare('SELECT seq FROM mw_tombstones WHERE tenant=? AND installation=? AND module_id=? AND record_id=?').get(row.tenant, row.installation, row.module_id, row.record_id);
                if (!existing) this.w.db.prepare('INSERT INTO mw_tombstones VALUES(?,?,?,?,?,?,?)').run(row.seq, row.tenant, row.installation, row.module_id, row.record_id, row.erased_ms, row.request_ref);
            }
            return {
                applied: b.rows.length,
                sequence: b.sequence
            };
        });
    }
}
