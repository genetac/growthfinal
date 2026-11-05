/** Independent Node/SQLite manual-record runtime for review. No network or production authentication. */
import { chmodSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { plainCodec, storageScope } from './storage-codec.mjs';
import { initializeSchema } from './migrations.mjs';
import { spendLedgerPosition } from './spend-ledger.mjs';
import { parseModuleCsv } from './csv-import.mjs';
import { getBlueprint, validateBlueprintInput } from './blueprints.mjs';
import { getCatalog } from './catalog.mjs';
import { budgetAvailability, cashScenario, convertFx, forecastAccuracy } from './calculations.mjs';
const capabilities = new Map(getCatalog().candidateCapabilities.map((c)=>[
        c.id,
        c
    ]));
const identity = {
    'cash-flow': 'scenarioId',
    'tax-workspace': 'obligationId',
    'fx-exposure': 'exposureId',
    'spend-control': 'budgetId',
    'order-operations': 'sourceOrderId',
    'delivery-quality': 'jobId',
    'process-insights': 'caseId',
    'supplier-management': 'offerId',
    'logistics': 'shipmentId',
    'demand-planning': 'seriesId',
    'recruiting': 'vacancyId',
    'staff-feedback': 'surveyId',
    'goals-feedback': 'goalId',
    'security-events': 'findingId',
    'compliance-workspace': 'obligationId',
    'contract-lifecycle': 'contractId',
    'dispute-casework': 'caseId',
    'policy-register': 'policyId',
    'sustainability-records': 'measurementId',
    'risk-register': 'riskId',
    'continuity': 'processId',
    'trade-watch': 'observationId'
};
function id(v, n = 'id') {
    if (typeof v !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/.test(v)) throw new Error(`${n}: invalid identifier`);
    return v;
}
function checkRevision(v) {
    if (!Number.isSafeInteger(v) || v < 0 || v > 1e9) throw new Error('invalid expected revision');
    return v;
}
function basic(args) {
    if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('object required');
    id(args.tenant, 'tenant');
    id(args.installationId, 'installationId');
    id(args.actor, 'actor');
    id(args.commandKey, 'commandKey');
}
function canonical(v) {
    if (v === null || typeof v === 'boolean' || typeof v === 'string') return JSON.stringify(v);
    if (typeof v === 'number' && Number.isSafeInteger(v)) return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) return '{' + Object.keys(v).sort().map((k)=>JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
    throw new Error('unsupported command value');
}
function ensureCapability(moduleId) {
    id(moduleId, 'moduleId');
    if (!capabilities.has(moduleId)) throw new Error('unknown candidate capability');
    return capabilities.get(moduleId);
}
function ensureRecord(moduleId, record) {
    const result = validateBlueprintInput(moduleId, record);
    if (!result.valid) throw new Error(`invalid record: ${result.errors.join('; ')}`);
    if (moduleId === 'delivery-quality' && record.status === 'complete') throw new Error('completion requires a verified checkpoint workflow');
    return id(record[identity[moduleId]], 'record identity');
}
export function recordIdentity(moduleId, record) {
    return ensureRecord(moduleId, record);
}
function pair(a, b) {
    ensureCapability(a);
    ensureCapability(b);
    if (a === b) throw new Error('different modules required');
    const ca = capabilities.get(a), cb = capabilities.get(b);
    if (!ca.optionalBusinessPartners.includes(b) && !cb.optionalBusinessPartners.includes(a)) throw new Error('module connection not declared');
    return [
        a,
        b
    ].sort();
}
export class ModuleWorkspace {
    constructor(path = ':memory:', { clock = ()=>Date.now(), codec = plainCodec } = {}){
        this.path = path;
        this.clock = clock;
        this.db = new DatabaseSync(path);
        if (typeof path === 'string' && path !== ':memory:') chmodSync(path, 0o600);
        this.db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON; PRAGMA temp_store=MEMORY;');
        this.codec = codec;
        this.transactionMode = null;
        try {
            initializeSchema(this.db, codec, this.now());
        } catch (e) {
            this.db.close();
            throw e;
        }
    }
    close() {
        this.db.close();
    }
    now() {
        const n = this.clock();
        if (!Number.isSafeInteger(n) || n < 0) throw new Error('invalid clock');
        return n;
    }
    encode(table, ids, value) {
        return this.codec.encode(value, storageScope(table, ...ids));
    }
    decode(table, ids, value) {
        return this.codec.decode(value, storageScope(table, ...ids));
    }
    recordView(row) {
        return row ? {
            id: row.record_id,
            moduleId: row.module_id,
            record: this.decode('mw_records', [
                row.tenant,
                row.installation,
                row.module_id,
                row.record_id
            ], row.body),
            revision: row.revision,
            archived: !!row.archived,
            updatedAtMs: row.updated_ms
        } : null;
    }
    transaction(mode, fn) {
        if (this.transactionMode) {
            if (mode === 'write' && this.transactionMode !== 'write') throw new Error('cannot upgrade a read transaction');
            return fn();
        }
        this.db.exec(mode === 'write' ? 'BEGIN IMMEDIATE' : 'BEGIN');
        this.transactionMode = mode;
        try {
            const result = fn();
            if (result && typeof result.then === 'function') throw new Error('SQLite transaction callback must be synchronous');
            this.db.exec('COMMIT');
            return result;
        } catch (e) {
            this.db.exec('ROLLBACK');
            throw e;
        } finally{
            this.transactionMode = null;
        }
    }
    tx(fn) {
        return this.transaction('write', fn);
    }
    readTx(fn) {
        return this.transaction('read', fn);
    }
    assertRecordMutable(tenant, installationId, moduleId, recordId) {
        if (this.db.prepare('SELECT 1 FROM mw_workflows WHERE tenant=? AND installation=? AND module_id=? AND record_id=?').get(tenant, installationId, moduleId, recordId)) throw new Error('workflow source record is immutable; create a new revision record');
        if (this.db.prepare('SELECT 1 FROM mw_tombstones WHERE tenant=? AND installation=? AND module_id=? AND record_id=?').get(tenant, installationId, moduleId, recordId)) throw new Error('record identity was erased and cannot be reused');
    }
    assertCashMutable(a) {
        const w = this.db.prepare("SELECT state FROM mw_workflows WHERE tenant=? AND installation=? AND module_id='cash-flow' AND record_id=?").get(a.tenant, a.installationId, a.scenarioId);
        if (w && w.state !== 'draft') throw new Error('reviewed cash scenario inputs are immutable');
    }
    command(args, kind, guard, action) {
        basic(args);
        const payload = canonical({
            kind,
            args
        });
        if (Buffer.byteLength(payload) > 50000) throw new Error('command too large');
        const hash = this.codec.fingerprint(payload);
        return this.tx(()=>{
            guard();
            const prior = this.db.prepare('SELECT payload_hash,response,replayable FROM mw_commands WHERE tenant=? AND command_key=?').get(args.tenant, args.commandKey);
            if (prior) {
                if (prior.payload_hash !== hash) throw new Error('command key reused with different payload');
                if (!prior.replayable) throw new Error('command result is no longer replayable');
                return this.decode('mw_commands', [
                    args.tenant,
                    args.commandKey
                ], prior.response);
            }
            const result = action();
            const monitor = args.monitorId ? this.db.prepare('SELECT module_id,record_id FROM mw_monitors WHERE tenant=? AND installation=? AND monitor_id=?').get(args.tenant, args.installationId, args.monitorId) : null;
            const moduleId = args.moduleId ?? monitor?.module_id ?? (args.scenarioId ? 'cash-flow' : null), recordId = args.recordId ?? (args.record && moduleId ? args.record[identity[moduleId]] : null) ?? args.scenarioId ?? monitor?.record_id ?? null;
            this.db.prepare('INSERT INTO mw_commands(tenant,command_key,payload_hash,response,installation,entity_module,entity_record) VALUES(?,?,?,?,?,?,?)').run(args.tenant, args.commandKey, hash, this.encode('mw_commands', [
                args.tenant,
                args.commandKey
            ], result), args.installationId, moduleId, recordId);
            const recordRefs = recordId && moduleId ? [
                {
                    moduleId,
                    recordId
                }
            ] : kind === 'record.import-csv' ? result.items.map((x)=>({
                    moduleId: args.moduleId,
                    recordId: x.recordId
                })) : [];
            for (const ref of recordRefs)this.db.prepare('INSERT OR IGNORE INTO mw_command_records VALUES(?,?,?,?,?)').run(args.tenant, args.commandKey, args.installationId, ref.moduleId, ref.recordId);
            return result;
        });
    }
    installation(tenant, installationId) {
        id(tenant, 'tenant');
        id(installationId, 'installationId');
        if (!this.db.prepare('SELECT 1 FROM mw_installations WHERE tenant=? AND id=?').get(tenant, installationId)) throw new Error('installation unavailable');
    }
    active(tenant, installationId, moduleId) {
        this.installation(tenant, installationId);
        ensureCapability(moduleId);
        const m = this.db.prepare('SELECT * FROM mw_modules WHERE tenant=? AND installation=? AND module=?').get(tenant, installationId, moduleId);
        if (!m || !m.enabled) throw new Error('module disabled or unavailable');
        return m;
    }
    event(a, kind, entityType, entityId, revision) {
        return Number(this.db.prepare('INSERT INTO mw_events(tenant,installation,kind,entity_type,entity_id,revision,actor,at_ms) VALUES(?,?,?,?,?,?,?,?)').run(a.tenant, a.installationId, kind, entityType, entityId, revision, a.actor, this.now()).lastInsertRowid);
    }
    createInstallation(a) {
        basic(a);
        if (typeof a.name !== 'string' || !a.name.trim() || a.name.length > 120 || /[\u0000-\u001f\u007f]/.test(a.name)) throw new Error('invalid installation name');
        return this.command(a, 'installation.create', ()=>{}, ()=>{
            this.db.prepare('INSERT INTO mw_installations VALUES(?,?,?)').run(a.tenant, a.installationId, this.encode('mw_installations', [
                a.tenant,
                a.installationId
            ], {
                name: a.name.trim()
            }));
            return {
                installationId: a.installationId,
                name: a.name.trim()
            };
        });
    }
    configureModule(a) {
        basic(a);
        ensureCapability(a.moduleId);
        checkRevision(a.expectedRevision);
        if (typeof a.enabled !== 'boolean') throw new Error('enabled must be boolean');
        return this.command(a, 'module.configure', ()=>this.installation(a.tenant, a.installationId), ()=>{
            const old = this.db.prepare('SELECT * FROM mw_modules WHERE tenant=? AND installation=? AND module=?').get(a.tenant, a.installationId, a.moduleId);
            if ((old?.revision ?? 0) !== a.expectedRevision) throw new Error('stale module revision');
            const rev = a.expectedRevision + 1;
            if (old) this.db.prepare('UPDATE mw_modules SET enabled=?,revision=? WHERE tenant=? AND installation=? AND module=?').run(+a.enabled, rev, a.tenant, a.installationId, a.moduleId);
            else this.db.prepare('INSERT INTO mw_modules VALUES(?,?,?,?,?)').run(a.tenant, a.installationId, a.moduleId, +a.enabled, rev);
            let disabledConnections = 0;
            if (!a.enabled) disabledConnections = this.db.prepare('UPDATE mw_connections SET enabled=0,revision=revision+1 WHERE tenant=? AND installation=? AND enabled=1 AND (module_a=? OR module_b=?)').run(a.tenant, a.installationId, a.moduleId, a.moduleId).changes;
            this.event(a, a.enabled ? 'module.enabled' : 'module.disabled', 'module', a.moduleId, rev);
            return {
                moduleId: a.moduleId,
                enabled: a.enabled,
                revision: rev,
                disabledConnections
            };
        });
    }
    listModules({ tenant, installationId }) {
        return this.readTx(()=>{
            this.installation(tenant, installationId);
            return this.db.prepare('SELECT module AS moduleId,enabled,revision FROM mw_modules WHERE tenant=? AND installation=? ORDER BY module').all(tenant, installationId).map((x)=>({
                    ...x,
                    enabled: !!x.enabled
                }));
        });
    }
    rawRecord(tenant, installationId, moduleId, recordId) {
        id(recordId, 'recordId');
        return this.db.prepare('SELECT * FROM mw_records WHERE tenant=? AND installation=? AND module_id=? AND record_id=?').get(tenant, installationId, moduleId, recordId);
    }
    requireRecord(tenant, installationId, moduleId, recordId) {
        this.active(tenant, installationId, moduleId);
        const r = this.rawRecord(tenant, installationId, moduleId, recordId);
        if (!r || r.archived) throw new Error('record unavailable');
        return r;
    }
    importCsv(a) {
        basic(a);
        ensureCapability(a.moduleId);
        const parsed = parseModuleCsv(a), recordIds = parsed.records.map((r)=>ensureRecord(a.moduleId, r));
        if (new Set(recordIds).size !== recordIds.length) throw new Error('duplicate CSV record identity');
        return this.command(a, 'record.import-csv', ()=>this.active(a.tenant, a.installationId, a.moduleId), ()=>{
            const items = parsed.records.map((record, index)=>{
                const childKey = 'csv-' + this.codec.fingerprint(a.commandKey + ':' + String(index));
                const row = this.putRecord({
                    tenant: a.tenant,
                    installationId: a.installationId,
                    actor: a.actor,
                    commandKey: childKey,
                    moduleId: a.moduleId,
                    record,
                    expectedRevision: 0
                });
                return {
                    recordId: row.id,
                    revision: row.revision
                };
            });
            return {
                sourceSha256: parsed.sourceSha256,
                imported: items.length,
                items,
                providerVerified: false
            };
        });
    }
    rememberRevision(a, row, { reason, workflow = null, amendmentId = null }) {
        const ids = [
            a.tenant,
            a.installationId,
            a.moduleId,
            row.record_id,
            String(row.revision)
        ];
        this.db.prepare('INSERT OR IGNORE INTO mw_record_history VALUES(?,?,?,?,?,?)').run(...ids.slice(0, 4), row.revision, this.encode('mw_record_history', ids, {
            record: this.recordView(row),
            workflow,
            reason,
            amendmentId,
            changedBy: a.actor,
            recordedAtMs: this.now()
        }));
    }
    listRecordHistory(a) {
        return this.readTx(()=>{
            this.requireRecord(a.tenant, a.installationId, a.moduleId, a.recordId);
            const { after = 0, limit = 50 } = a;
            checkRevision(after);
            if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('invalid pagination');
            const rows = this.db.prepare('SELECT * FROM mw_record_history WHERE tenant=? AND installation=? AND module_id=? AND record_id=? AND revision>? ORDER BY revision LIMIT ?').all(a.tenant, a.installationId, a.moduleId, a.recordId, after, limit + 1), items = rows.slice(0, limit).map((r)=>({
                    revision: r.revision,
                    ...this.decode('mw_record_history', [
                        a.tenant,
                        a.installationId,
                        a.moduleId,
                        a.recordId,
                        String(r.revision)
                    ], r.body)
                }));
            return {
                items,
                next: rows.length > limit ? items.at(-1).revision : null
            };
        });
    }
    putRecord(a) {
        basic(a);
        ensureCapability(a.moduleId);
        checkRevision(a.expectedRevision);
        const recordId = ensureRecord(a.moduleId, a.record);
        return this.command(a, 'record.put', ()=>this.active(a.tenant, a.installationId, a.moduleId), ()=>{
            this.assertRecordMutable(a.tenant, a.installationId, a.moduleId, recordId);
            const old = this.rawRecord(a.tenant, a.installationId, a.moduleId, recordId);
            if ((old?.revision ?? 0) !== a.expectedRevision) throw new Error('stale record revision');
            if (old?.archived) throw new Error('archived record cannot be edited');
            if (old && a.moduleId === 'cash-flow' && this.recordView(old).record.currency !== a.record.currency && this.db.prepare('SELECT 1 FROM mw_cashflows WHERE tenant=? AND installation=? AND scenario_id=? LIMIT 1').get(a.tenant, a.installationId, recordId)) throw new Error('scenario currency cannot change while flows exist');
            if (old && a.moduleId === 'order-operations' && a.record.sourceSystem !== this.recordView(old).record.sourceSystem) throw new Error('source system cannot change');
            if (old && a.moduleId === 'order-operations' && a.record.sourceRevision <= this.recordView(old).record.sourceRevision) throw new Error('source revision must advance');
            if (old && a.moduleId === 'policy-register' && a.record.revision <= this.recordView(old).record.revision) throw new Error('policy revision must advance');
            const rev = a.expectedRevision + 1, body = this.encode('mw_records', [
                a.tenant,
                a.installationId,
                a.moduleId,
                recordId
            ], a.record), now = this.now();
            if (Buffer.byteLength(JSON.stringify(a.record)) > 30000) throw new Error('record too large');
            if (old) this.rememberRevision(a, old, {
                reason: 'record-update',
                workflow: null
            });
            if (old) this.db.prepare('UPDATE mw_records SET body=?,revision=?,updated_ms=? WHERE tenant=? AND installation=? AND module_id=? AND record_id=?').run(body, rev, now, a.tenant, a.installationId, a.moduleId, recordId);
            else this.db.prepare('INSERT INTO mw_records VALUES(?,?,?,?,?,?,0,?)').run(a.tenant, a.installationId, a.moduleId, recordId, body, rev, now);
            this.event(a, 'record.saved', a.moduleId, recordId, rev);
            return this.recordView(this.rawRecord(a.tenant, a.installationId, a.moduleId, recordId));
        });
    }
    archiveRecord(a) {
        basic(a);
        ensureCapability(a.moduleId);
        id(a.recordId, 'recordId');
        checkRevision(a.expectedRevision);
        return this.command(a, 'record.archive', ()=>this.active(a.tenant, a.installationId, a.moduleId), ()=>{
            this.assertRecordMutable(a.tenant, a.installationId, a.moduleId, a.recordId);
            const old = this.rawRecord(a.tenant, a.installationId, a.moduleId, a.recordId);
            if (!old || old.archived) throw new Error('record unavailable');
            if (old.revision !== a.expectedRevision) throw new Error('stale record revision');
            const rev = old.revision + 1;
            this.db.prepare('UPDATE mw_records SET archived=1,revision=?,updated_ms=? WHERE tenant=? AND installation=? AND module_id=? AND record_id=?').run(rev, this.now(), a.tenant, a.installationId, a.moduleId, a.recordId);
            this.event(a, 'record.archived', a.moduleId, a.recordId, rev);
            return {
                moduleId: a.moduleId,
                id: a.recordId,
                revision: rev,
                archived: true
            };
        });
    }
    getRecord({ tenant, installationId, moduleId, recordId }) {
        return this.readTx(()=>this.recordView(this.requireRecord(tenant, installationId, moduleId, recordId)));
    }
    listRecords({ tenant, installationId, moduleId, after = '', limit = 50 }) {
        return this.readTx(()=>{
            this.active(tenant, installationId, moduleId);
            if (after !== '') id(after, 'after');
            if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('limit must be 1 to 100');
            const rows = this.db.prepare('SELECT * FROM mw_records WHERE tenant=? AND installation=? AND module_id=? AND archived=0 AND record_id>? ORDER BY record_id LIMIT ?').all(tenant, installationId, moduleId, after, limit + 1);
            const hasMore = rows.length > limit, items = rows.slice(0, limit).map((r)=>this.recordView(r));
            return {
                items,
                next: hasMore ? items.at(-1).id : null
            };
        });
    }
    configureConnection(a) {
        basic(a);
        const [lo, hi] = pair(a.moduleA, a.moduleB);
        checkRevision(a.expectedRevision);
        if (typeof a.enabled !== 'boolean') throw new Error('enabled must be boolean');
        return this.command(a, 'connection.configure', ()=>{
            this.active(a.tenant, a.installationId, lo);
            this.active(a.tenant, a.installationId, hi);
        }, ()=>{
            const old = this.db.prepare('SELECT * FROM mw_connections WHERE tenant=? AND installation=? AND module_a=? AND module_b=?').get(a.tenant, a.installationId, lo, hi);
            if ((old?.revision ?? 0) !== a.expectedRevision) throw new Error('stale connection revision');
            const rev = a.expectedRevision + 1;
            if (old) this.db.prepare('UPDATE mw_connections SET enabled=?,revision=? WHERE tenant=? AND installation=? AND module_a=? AND module_b=?').run(+a.enabled, rev, a.tenant, a.installationId, lo, hi);
            else this.db.prepare('INSERT INTO mw_connections VALUES(?,?,?,?,?,?)').run(a.tenant, a.installationId, lo, hi, +a.enabled, rev);
            this.event(a, a.enabled ? 'connection.enabled' : 'connection.disabled', 'connection', `${lo}:${hi}`, rev);
            return {
                moduleA: lo,
                moduleB: hi,
                enabled: a.enabled,
                revision: rev
            };
        });
    }
    requireConnection(tenant, installationId, a, b) {
        const [lo, hi] = pair(a, b);
        this.active(tenant, installationId, lo);
        this.active(tenant, installationId, hi);
        const c = this.db.prepare('SELECT * FROM mw_connections WHERE tenant=? AND installation=? AND module_a=? AND module_b=?').get(tenant, installationId, lo, hi);
        if (!c || !c.enabled) throw new Error('connection disabled or unavailable');
        return c;
    }
    getConnection({ tenant, installationId, moduleA, moduleB }) {
        return this.readTx(()=>{
            this.installation(tenant, installationId);
            const [lo, hi] = pair(moduleA, moduleB);
            const c = this.db.prepare('SELECT * FROM mw_connections WHERE tenant=? AND installation=? AND module_a=? AND module_b=?').get(tenant, installationId, lo, hi);
            return c ? {
                moduleA: lo,
                moduleB: hi,
                enabled: !!c.enabled,
                revision: c.revision
            } : null;
        });
    }
    linkRecords(a) {
        basic(a);
        id(a.fromRecord, 'fromRecord');
        id(a.toRecord, 'toRecord');
        if (![
            'related',
            'supports',
            'impacts',
            'evidence-for'
        ].includes(a.relation)) throw new Error('invalid relation');
        return this.command(a, 'link.create', ()=>{
            this.requireConnection(a.tenant, a.installationId, a.fromModule, a.toModule);
            this.requireRecord(a.tenant, a.installationId, a.fromModule, a.fromRecord);
            this.requireRecord(a.tenant, a.installationId, a.toModule, a.toRecord);
        }, ()=>{
            this.db.prepare('INSERT INTO mw_links VALUES(?,?,?,?,?,?,?)').run(a.tenant, a.installationId, a.fromModule, a.fromRecord, a.toModule, a.toRecord, a.relation);
            this.event(a, 'link.created', 'link', `${a.fromModule}:${a.fromRecord}`, 1);
            return {
                fromModule: a.fromModule,
                fromRecord: a.fromRecord,
                toModule: a.toModule,
                toRecord: a.toRecord,
                relation: a.relation
            };
        });
    }
    getLinked({ tenant, installationId, fromModule, fromRecord, toModule, toRecord, relation }) {
        return this.readTx(()=>{
            this.requireConnection(tenant, installationId, fromModule, toModule);
            const from = this.recordView(this.requireRecord(tenant, installationId, fromModule, fromRecord));
            const to = this.recordView(this.requireRecord(tenant, installationId, toModule, toRecord));
            const link = this.db.prepare('SELECT 1 FROM mw_links WHERE tenant=? AND installation=? AND from_module=? AND from_record=? AND to_module=? AND to_record=? AND relation=?').get(tenant, installationId, fromModule, fromRecord, toModule, toRecord, relation);
            if (!link) throw new Error('link unavailable');
            return {
                from,
                to,
                relation,
                authority: 'Each module retains its own record; no automatic synchronization.'
            };
        });
    }
    unlinkRecords(a) {
        basic(a);
        id(a.fromRecord, 'fromRecord');
        id(a.toRecord, 'toRecord');
        pair(a.fromModule, a.toModule);
        if (![
            'related',
            'supports',
            'impacts',
            'evidence-for'
        ].includes(a.relation)) throw new Error('invalid relation');
        return this.command(a, 'link.remove', ()=>this.installation(a.tenant, a.installationId), ()=>{
            const changed = this.db.prepare('DELETE FROM mw_links WHERE tenant=? AND installation=? AND from_module=? AND from_record=? AND to_module=? AND to_record=? AND relation=?').run(a.tenant, a.installationId, a.fromModule, a.fromRecord, a.toModule, a.toRecord, a.relation).changes;
            if (!changed) throw new Error('link unavailable');
            this.event(a, 'link.removed', 'link', `${a.fromModule}:${a.fromRecord}`, 1);
            return {
                removed: true
            };
        });
    }
    listLinks({ tenant, installationId, moduleA, moduleB, after = 0, limit = 50 }) {
        return this.readTx(()=>{
            this.installation(tenant, installationId);
            const [a, b] = pair(moduleA, moduleB);
            if (!Number.isSafeInteger(after) || after < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('invalid pagination');
            const rows = this.db.prepare('SELECT rowid AS cursor,from_module AS fromModule,from_record AS fromRecord,to_module AS toModule,to_record AS toRecord,relation FROM mw_links WHERE tenant=? AND installation=? AND rowid>? AND ((from_module=? AND to_module=?) OR (from_module=? AND to_module=?)) ORDER BY rowid LIMIT ?').all(tenant, installationId, after, a, b, b, a, limit + 1);
            const more = rows.length > limit, items = rows.slice(0, limit).map((x)=>({
                    ...x
                }));
            return {
                items,
                next: more ? items.at(-1).cursor : null
            };
        });
    }
    saveCashFlow(a) {
        basic(a);
        id(a.scenarioId, 'scenarioId');
        checkRevision(a.expectedRevision);
        const f = a.flow;
        if (!f || typeof f !== 'object' || Array.isArray(f)) throw new Error('flow required');
        id(f.id, 'flow.id');
        id(f.economicEventId, 'flow.economicEventId');
        const allowed = [
            'id',
            'economicEventId',
            'date',
            'currency',
            'direction',
            'kind',
            'quality',
            'amountMinor'
        ];
        if (Object.keys(f).some((k)=>!allowed.includes(k))) throw new Error('unexpected flow field');
        cashScenario({
            currency: f.currency,
            openingMinor: '0',
            asOf: '0001-01-01',
            horizon: '9999-12-31',
            flows: [
                f
            ]
        });
        return this.command(a, 'cash-flow.input.save', ()=>this.active(a.tenant, a.installationId, 'cash-flow'), ()=>{
            this.assertCashMutable(a);
            const scenario = this.requireRecord(a.tenant, a.installationId, 'cash-flow', a.scenarioId);
            if (this.recordView(scenario).record.currency !== f.currency) throw new Error('mixed currency');
            const old = this.db.prepare('SELECT * FROM mw_cashflows WHERE tenant=? AND installation=? AND scenario_id=? AND flow_id=?').get(a.tenant, a.installationId, a.scenarioId, f.id);
            if ((old?.revision ?? 0) !== a.expectedRevision) throw new Error('stale flow revision');
            if (old?.voided) throw new Error('voided flow cannot be edited');
            const count = this.db.prepare('SELECT COUNT(*) AS n FROM mw_cashflows WHERE tenant=? AND installation=? AND scenario_id=?').get(a.tenant, a.installationId, a.scenarioId).n;
            if (!old && count >= 10000) throw new Error('flow limit reached');
            const rev = a.expectedRevision + 1;
            if (old) this.db.prepare('UPDATE mw_cashflows SET economic_event_id=?,body=?,revision=? WHERE tenant=? AND installation=? AND scenario_id=? AND flow_id=?').run(f.economicEventId, this.encode('mw_cashflows', [
                a.tenant,
                a.installationId,
                a.scenarioId,
                f.id
            ], f), rev, a.tenant, a.installationId, a.scenarioId, f.id);
            else this.db.prepare('INSERT INTO mw_cashflows VALUES(?,?,?,?,?,?,?,0)').run(a.tenant, a.installationId, a.scenarioId, f.id, f.economicEventId, this.encode('mw_cashflows', [
                a.tenant,
                a.installationId,
                a.scenarioId,
                f.id
            ], f), rev);
            this.event(a, 'cash-flow.input-saved', 'cash-flow', `${a.scenarioId}:${f.id}`, rev);
            return {
                scenarioId: a.scenarioId,
                flowId: f.id,
                revision: rev
            };
        });
    }
    voidCashFlow(a) {
        basic(a);
        id(a.scenarioId, 'scenarioId');
        id(a.flowId, 'flowId');
        checkRevision(a.expectedRevision);
        return this.command(a, 'cash-flow.input.void', ()=>{
            this.active(a.tenant, a.installationId, 'cash-flow');
            this.requireRecord(a.tenant, a.installationId, 'cash-flow', a.scenarioId);
        }, ()=>{
            this.assertCashMutable(a);
            const f = this.db.prepare('SELECT * FROM mw_cashflows WHERE tenant=? AND installation=? AND scenario_id=? AND flow_id=?').get(a.tenant, a.installationId, a.scenarioId, a.flowId);
            if (!f || f.voided) throw new Error('active flow unavailable');
            if (f.revision !== a.expectedRevision) throw new Error('stale flow revision');
            const rev = f.revision + 1;
            this.db.prepare('UPDATE mw_cashflows SET voided=1,revision=? WHERE tenant=? AND installation=? AND scenario_id=? AND flow_id=?').run(rev, a.tenant, a.installationId, a.scenarioId, a.flowId);
            this.event(a, 'cash-flow.input-voided', 'cash-flow', `${a.scenarioId}:${a.flowId}`, rev);
            return {
                scenarioId: a.scenarioId,
                flowId: a.flowId,
                revision: rev,
                voided: true
            };
        });
    }
    listCashFlows({ tenant, installationId, scenarioId, after = '', limit = 50, includeVoided = false }) {
        return this.readTx(()=>{
            this.requireRecord(tenant, installationId, 'cash-flow', scenarioId);
            if (after !== '') id(after, 'after');
            if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || typeof includeVoided !== 'boolean') throw new Error('invalid pagination');
            const rows = this.db.prepare('SELECT flow_id,body,revision,voided FROM mw_cashflows WHERE tenant=? AND installation=? AND scenario_id=? AND flow_id>? AND (?=1 OR voided=0) ORDER BY flow_id LIMIT ?').all(tenant, installationId, scenarioId, after, +includeVoided, limit + 1);
            const more = rows.length > limit, items = rows.slice(0, limit).map((r)=>({
                    flow: this.decode('mw_cashflows', [
                        tenant,
                        installationId,
                        scenarioId,
                        r.flow_id
                    ], r.body),
                    revision: r.revision,
                    voided: !!r.voided
                }));
            return {
                items,
                next: more ? items.at(-1).flow.id : null
            };
        });
    }
    preview({ tenant, installationId, moduleId, recordId, options = {} }) {
        return this.readTx(()=>{
            const record = this.recordView(this.requireRecord(tenant, installationId, moduleId, recordId)).record;
            if (moduleId === 'cash-flow') {
                const rows = this.db.prepare('SELECT flow_id,body FROM mw_cashflows WHERE tenant=? AND installation=? AND scenario_id=? AND voided=0 ORDER BY flow_id').all(tenant, installationId, recordId);
                return cashScenario({
                    currency: record.currency,
                    openingMinor: record.openingMinor,
                    asOf: record.asOf,
                    horizon: record.horizon,
                    flows: rows.map((r)=>this.decode('mw_cashflows', [
                            tenant,
                            installationId,
                            recordId,
                            r.flow_id
                        ], r.body))
                });
            }
            if (moduleId === 'spend-control') {
                const workflow = this.db.prepare('SELECT body FROM mw_workflows WHERE tenant=? AND installation=? AND module_id=? AND record_id=?').get(tenant, installationId, moduleId, recordId);
                return {
                    ...workflow ? spendLedgerPosition(record, this.decode('mw_workflows', [
                        tenant,
                        installationId,
                        moduleId,
                        recordId
                    ], workflow.body).facts) : budgetAvailability(record),
                    classification: 'manual-record-preview'
                };
            }
            if (moduleId === 'fx-exposure') return convertFx({
                ...record,
                sourceExponent: options.sourceExponent,
                targetExponent: options.targetExponent,
                sourcePerTargetNumerator: record.rateNumerator,
                sourcePerTargetDenominator: record.rateDenominator
            });
            if (moduleId === 'risk-register') return {
                ordinalScore: String(record.likelihood * record.impact),
                classification: 'ordinal-review-aid'
            };
            if (moduleId === 'demand-planning') {
                const h = record.history;
                if (h.length < 2) return {
                    status: 'insufficient-history',
                    nextPeriodEstimate: null
                };
                return {
                    status: 'naive-baseline-review',
                    nextPeriodEstimate: h.at(-1),
                    lastPeriodBacktest: forecastAccuracy({
                        actual: [
                            h.at(-1)
                        ],
                        forecast: [
                            h.at(-2)
                        ]
                    })
                };
            }
            return {
                status: 'no-domain-calculation',
                message: 'Manual record only; full domain logic remains planned.'
            };
        });
    }
    listEvents({ tenant, installationId, after = 0, limit = 50 }) {
        return this.readTx(()=>{
            this.installation(tenant, installationId);
            if (!Number.isSafeInteger(after) || after < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('invalid pagination');
            const rows = this.db.prepare('SELECT seq,kind,entity_type,entity_id,revision,actor,at_ms FROM mw_events WHERE tenant=? AND installation=? AND seq>? ORDER BY seq LIMIT ?').all(tenant, installationId, after, limit + 1);
            const more = rows.length > limit, items = rows.slice(0, limit).map((x)=>({
                    ...x
                }));
            return {
                items,
                next: more ? items.at(-1).seq : null
            };
        });
    }
}
