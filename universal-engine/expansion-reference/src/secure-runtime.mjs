import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { object, fields, v, identifier, canonical, whole } from './validation.mjs';
import { recordIdentity } from './module-workspace.mjs';
import { listBlueprints } from './blueprints.mjs';
import { WorkflowStore } from './workflow-store.mjs';
import { AmendmentStore } from './amendment-store.mjs';
import { operations } from './operations.mjs';
import { PrivacyService } from './privacy-service.mjs';
import { MonitorService } from './monitor-service.mjs';
import { getWorkflowDefinition } from './workflow-specs.mjs';
const moduleIds = listBlueprints().map((x)=>x.id);
const digest = (s)=>createHash('sha256').update(s).digest();
export class AccessError extends Error {
    constructor(code, status){
        super(code);
        this.code = code;
        this.status = status;
    }
}
function denied() {
    throw new AccessError('forbidden', 403);
}
function invalidAuth() {
    throw new AccessError('invalid_credentials', 401);
}
function validateGrants(grants) {
    fields(grants, {
        operations: v.array(v.id, 1, 100),
        modules: v.array(v.id, 1, 22),
        records: (x)=>{
            if (x !== 'all') object(x, 'record grants');
        },
        installationAdmin: v.boolean,
        workflowActions: (x)=>object(x, 'workflow action grants')
    });
    if (new Set(grants.operations).size !== grants.operations.length || grants.operations.some((x)=>!Object.hasOwn(operations, x))) throw new Error('invalid operation grant');
    if (new Set(grants.modules).size !== grants.modules.length || grants.modules.some((x)=>!moduleIds.includes(x))) throw new Error('invalid module grant');
    if (grants.records !== 'all') for (const [id, records] of Object.entries(grants.records)){
        if (!grants.modules.includes(id)) throw new Error('record grant outside module scope');
        v.array(v.id, 0, 1000)(records, 'record grants');
        if (new Set(records).size !== records.length) throw new Error('duplicate record grant');
    }
    for (const [id, actions] of Object.entries(grants.workflowActions)){
        if (!grants.modules.includes(id)) throw new Error('workflow grant outside module scope');
        const allowed = [
            ...getWorkflowDefinition(id).actions.map((x)=>x.action),
            'replace-evidence'
        ];
        v.array(v.id, 0, 100)(actions, 'workflow action grants');
        if (new Set(actions).size !== actions.length || actions.some((a)=>!allowed.includes(a))) throw new Error('invalid workflow action grant');
    }
    return grants;
}
export class AccessController {
    constructor(workspace){
        this.w = workspace;
    }
    issueToken({ tenant, installationId, actor, grants, expiresAtMs }) {
        identifier(tenant);
        identifier(installationId);
        identifier(actor);
        const copy = structuredClone(validateGrants(grants)), now = this.w.now();
        whole(expiresAtMs, 'expiresAtMs', now + 1000, now + 90 * 86400000);
        return this.w.tx(()=>{
            this.w.installation(tenant, installationId);
            const tokenId = randomBytes(16).toString('hex'), secret = randomBytes(32).toString('base64url');
            this.w.db.prepare('INSERT INTO mw_tokens VALUES(?,?,?,?,?,?,?,0,?)').run(tokenId, digest(secret).toString('hex'), tenant, installationId, actor, this.w.encode('mw_tokens', [
                tokenId,
                tenant,
                installationId,
                actor,
                String(expiresAtMs)
            ], copy), expiresAtMs, now);
            return {
                token: `gf1.${tokenId}.${secret}`,
                tokenId,
                expiresAtMs
            };
        });
    }
    authenticate(token) {
        if (typeof token !== 'string' || !/^gf1\.[a-f0-9]{32}\.[A-Za-z0-9_-]{43}$/.test(token)) invalidAuth();
        const [, id, secret] = token.split('.'), row = this.w.db.prepare('SELECT * FROM mw_tokens WHERE token_id=?').get(id);
        const actual = digest(secret), expected = Buffer.from(row?.secret_hash ?? '0'.repeat(64), 'hex');
        if (expected.length !== 32 || !timingSafeEqual(actual, expected) || !row || row.revoked || row.expires_ms <= this.w.now()) invalidAuth();
        const grants = validateGrants(this.w.decode('mw_tokens', [
            id,
            row.tenant,
            row.installation,
            row.actor,
            String(row.expires_ms)
        ], row.grants));
        return {
            tenant: row.tenant,
            installationId: row.installation,
            actor: row.actor,
            grants,
            tokenId: id
        };
    }
    revokeToken(tokenId) {
        if (typeof tokenId !== 'string' || !/^[a-f0-9]{32}$/.test(tokenId)) throw new Error('invalid token identifier');
        return this.w.tx(()=>({
                revoked: this.w.db.prepare('UPDATE mw_tokens SET revoked=1 WHERE token_id=?').run(tokenId).changes === 1
            }));
    }
}
export class SecureRuntime {
    constructor({ workspace, ledger = null, privacy = new PrivacyService(workspace, {
        ledger,
        requireDurable: true
    }), monitors = new MonitorService(workspace) }){
        if (!workspace?.codec.encrypted) throw new Error('authenticated runtime requires encrypted storage');
        this.w = workspace;
        this.access = new AccessController(workspace);
        this.targets = {
            workspace,
            amendments: new AmendmentStore(workspace),
            workflows: new WorkflowStore(workspace),
            privacy,
            monitors
        };
        const journalState = workspace.db.prepare('SELECT journal_id FROM mw_privacy_journal_state WHERE id=1').get();
        if (journalState.journal_id && !privacy.ledger) throw new Error('registered erasure ledger is required for this workspace');
        this.reconcile();
    }
    reconcile() {
        try {
            return this.targets.privacy.recoverPendingErasures();
        } catch  {
            throw new AccessError('recovery_unavailable', 503);
        }
    }
    handle(token, request) {
        const r = structuredClone(request);
        fields(r, {
            operation: v.id,
            commandKey: (x)=>{
                if (x !== null) identifier(x, 'commandKey');
            },
            input: object
        });
        if (Buffer.byteLength(canonical(r)) > 50000) throw new Error('request too large');
        const def = Object.hasOwn(operations, r.operation) ? operations[r.operation] : null;
        if (!def) throw new Error('unknown operation');
        for (const k of Object.keys(r.input))if (!def.fields.includes(k)) throw new Error('unexpected or untrusted input field');
        if (def.write && r.commandKey === null) throw new Error('write command key required');
        if (!def.write && r.commandKey !== null) throw new Error('read command key must be null');
        this.reconcile();
        return this.w.tx(()=>{
            this.reconcile();
            const c = this.access.authenticate(token), g = c.grants, d = {
                ...r.input,
                tenant: c.tenant,
                actor: c.actor,
                installationId: c.installationId,
                ...def.write ? {
                    commandKey: r.commandKey
                } : {}
            };
            if (r.input.installationId !== undefined && r.input.installationId !== c.installationId) denied();
            if (!g.operations.includes(r.operation)) denied();
            if (def.admin && !g.installationAdmin) denied();
            if (r.operation === 'actWorkflow' && !g.workflowActions[d.moduleId]?.includes(d.action)) denied();
            if (def.privacy && (!g.installationAdmin || g.records !== 'all' || moduleIds.some((id)=>!g.modules.includes(id)))) denied();
            let modules = def.modules.map((k)=>d[k]);
            if (def.fixedModule) modules.push(def.fixedModule);
            const refs = [];
            if (d.moduleId && d.recordId) refs.push([
                d.moduleId,
                d.recordId
            ]);
            if (def.recordBody) refs.push([
                d.moduleId,
                recordIdentity(d.moduleId, d.record)
            ]);
            if (d.scenarioId) refs.push([
                'cash-flow',
                d.scenarioId
            ]);
            if (d.fromModule) refs.push([
                d.fromModule,
                d.fromRecord
            ], [
                d.toModule,
                d.toRecord
            ]);
            if (def.monitorLookup) {
                const row = this.w.db.prepare('SELECT module_id,record_id FROM mw_monitors WHERE tenant=? AND installation=? AND monitor_id=?').get(c.tenant, c.installationId, identifier(d.monitorId));
                if (!row) denied();
                modules.push(row.module_id);
                refs.push([
                    row.module_id,
                    row.record_id
                ]);
            }
            if (modules.some((id)=>!g.modules.includes(id))) denied();
            if ((def.collection || def.collectionIfNoRecord && !d.recordId) && g.records !== 'all') denied();
            if (g.records !== 'all' && refs.some(([id, record])=>!g.records[id]?.includes(record))) denied();
            const target = this.targets[def.target];
            if (r.operation === 'eraseSubject' && !target?.ledger) throw new Error('durable erasure ledger is required');
            if (!target || typeof target[r.operation] !== 'function') throw new Error('operation service unavailable');
            return target[r.operation](d);
        });
    }
}
export function allOperatorGrants() {
    return {
        operations: Object.keys(operations),
        modules: [
            ...moduleIds
        ],
        records: 'all',
        installationAdmin: true,
        workflowActions: Object.fromEntries(moduleIds.map((id)=>[
                id,
                [
                    ...getWorkflowDefinition(id).actions.map((x)=>x.action),
                    'replace-evidence'
                ]
            ]))
    };
}
