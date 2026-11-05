/** Host must supply trusted authenticated context and authorize each object/operation. */
import { recordIdentity } from './module-workspace.mjs';
import { AmendmentStore } from './amendment-store.mjs';
import { MonitorService } from './monitor-service.mjs';
import { WorkflowStore } from './workflow-store.mjs';
export function createModuleBridge({ workspace, authorize, isEnabled, workflows = workspace?.db ? new WorkflowStore(workspace) : null, amendments = workspace?.db ? new AmendmentStore(workspace) : null, monitors = workspace?.db ? new MonitorService(workspace) : null }) {
    if (!workspace || typeof authorize !== 'function' || typeof isEnabled !== 'function') throw new Error('workspace, authorization and module enablement required');
    function snapshot(ctx, payload, allowed) {
        if (!ctx || typeof ctx.tenantId !== 'string' || typeof ctx.actorId !== 'string') throw new Error('trusted context required');
        if (!payload || Object.getPrototypeOf(payload) !== Object.prototype) throw new Error('plain payload required');
        for (const k of Object.keys(payload))if (!allowed.includes(k)) throw new Error(`unexpected or untrusted field: ${k}`);
        return {
            ctx: Object.freeze({
                ...ctx
            }),
            data: structuredClone(payload),
            tenant: ctx.tenantId,
            actor: ctx.actorId
        };
    }
    async function permit(s, action, modules = [], collection = false) {
        const d = s.data, recordRefs = [];
        if (d.moduleId && d.recordId) recordRefs.push({
            moduleId: d.moduleId,
            recordId: d.recordId
        });
        if (d.moduleId && d.record) recordRefs.push({
            moduleId: d.moduleId,
            recordId: recordIdentity(d.moduleId, d.record)
        });
        if (d.scenarioId) recordRefs.push({
            moduleId: 'cash-flow',
            recordId: d.scenarioId
        });
        if (d.fromModule && d.fromRecord) recordRefs.push({
            moduleId: d.fromModule,
            recordId: d.fromRecord
        });
        if (d.toModule && d.toRecord) recordRefs.push({
            moduleId: d.toModule,
            recordId: d.toRecord
        });
        const resourceModules = [
            ...new Set([
                ...modules,
                ...[
                    d.moduleId,
                    d.moduleA,
                    d.moduleB,
                    d.fromModule,
                    d.toModule
                ].filter((x)=>typeof x === 'string')
            ])
        ];
        const resource = Object.freeze({
            installationId: d.installationId,
            moduleIds: Object.freeze(resourceModules),
            recordRefs: Object.freeze(recordRefs.map(Object.freeze)),
            collection
        });
        if (await authorize(s.ctx, action, resource) !== true) throw new Error('forbidden');
        for (const m of modules)if (await isEnabled(s.ctx, m, s.data.installationId) !== true) throw new Error('module disabled');
    }
    async function write(ctx, commandKey, payload, fields, action, method, modules) {
        const s = snapshot(ctx, payload, fields);
        await permit(s, action, modules ? modules(s.data) : [], method === 'importCsv');
        return target(method)[method]({
            ...s.data,
            tenant: s.tenant,
            actor: s.actor,
            commandKey
        });
    }
    async function read(ctx, payload, fields, action, method, modules) {
        const s = snapshot(ctx, payload, fields);
        const collection = method === 'listMonitors' && !s.data.recordId || [
            'importCsv',
            'listModules',
            'listRecords',
            'listLinks',
            'listCashFlows',
            'listEvents',
            'listEvidence',
            'listWorkflowEvents'
        ].includes(method);
        await permit(s, action, modules ? modules(s.data) : [], collection);
        return target(method)[method]({
            ...s.data,
            tenant: s.tenant
        });
    }
    const target = (method)=>{
        if (typeof workspace[method] === 'function') return workspace;
        if (workflows && typeof workflows[method] === 'function') return workflows;
        if (amendments && typeof amendments[method] === 'function') return amendments;
        if (monitors && typeof monitors[method] === 'function') return monitors;
        throw new Error('operation unavailable');
    };
    const install = [
        'installationId'
    ];
    const record = [
        ...install,
        'moduleId',
        'recordId'
    ];
    return Object.freeze({
        createInstallation: (c, k, p)=>write(c, k, p, [
                ...install,
                'name'
            ], 'workspace.manage', 'createInstallation'),
        configureModule: (c, k, p)=>write(c, k, p, [
                ...install,
                'moduleId',
                'enabled',
                'expectedRevision'
            ], 'workspace.manage', 'configureModule'),
        listModules: (c, p)=>read(c, p, install, 'workspace.read', 'listModules'),
        importCsv: (c, k, p)=>write(c, k, p, [
                ...install,
                'moduleId',
                'csv',
                'delimiter'
            ], 'module.record.import', 'importCsv', (x)=>[
                    x.moduleId
                ]),
        putRecord: (c, k, p)=>write(c, k, p, [
                ...install,
                'moduleId',
                'record',
                'expectedRevision'
            ], 'module.record.write', 'putRecord', (x)=>[
                    x.moduleId
                ]),
        archiveRecord: (c, k, p)=>write(c, k, p, [
                ...install,
                'moduleId',
                'recordId',
                'expectedRevision'
            ], 'module.record.archive', 'archiveRecord', (x)=>[
                    x.moduleId
                ]),
        getRecord: (c, p)=>read(c, p, [
                ...install,
                'moduleId',
                'recordId'
            ], 'module.record.read', 'getRecord', (x)=>[
                    x.moduleId
                ]),
        listRecords: (c, p)=>read(c, p, [
                ...install,
                'moduleId',
                'after',
                'limit'
            ], 'module.record.read', 'listRecords', (x)=>[
                    x.moduleId
                ]),
        configureConnection: (c, k, p)=>write(c, k, p, [
                ...install,
                'moduleA',
                'moduleB',
                'enabled',
                'expectedRevision'
            ], 'module.connection.manage', 'configureConnection', (x)=>[
                    x.moduleA,
                    x.moduleB
                ]),
        getConnection: (c, p)=>read(c, p, [
                ...install,
                'moduleA',
                'moduleB'
            ], 'module.connection.read', 'getConnection'),
        linkRecords: (c, k, p)=>write(c, k, p, [
                ...install,
                'fromModule',
                'fromRecord',
                'toModule',
                'toRecord',
                'relation'
            ], 'module.link.write', 'linkRecords', (x)=>[
                    x.fromModule,
                    x.toModule
                ]),
        getLinked: (c, p)=>read(c, p, [
                ...install,
                'fromModule',
                'fromRecord',
                'toModule',
                'toRecord',
                'relation'
            ], 'module.link.read', 'getLinked', (x)=>[
                    x.fromModule,
                    x.toModule
                ]),
        unlinkRecords: (c, k, p)=>write(c, k, p, [
                ...install,
                'fromModule',
                'fromRecord',
                'toModule',
                'toRecord',
                'relation'
            ], 'module.link.manage', 'unlinkRecords'),
        listLinks: (c, p)=>read(c, p, [
                ...install,
                'moduleA',
                'moduleB',
                'after',
                'limit'
            ], 'module.connection.read', 'listLinks'),
        saveCashFlow: (c, k, p)=>write(c, k, p, [
                ...install,
                'scenarioId',
                'flow',
                'expectedRevision'
            ], 'module.record.write', 'saveCashFlow', ()=>[
                    'cash-flow'
                ]),
        voidCashFlow: (c, k, p)=>write(c, k, p, [
                ...install,
                'scenarioId',
                'flowId',
                'expectedRevision'
            ], 'module.record.write', 'voidCashFlow', ()=>[
                    'cash-flow'
                ]),
        listCashFlows: (c, p)=>read(c, p, [
                ...install,
                'scenarioId',
                'after',
                'limit',
                'includeVoided'
            ], 'module.record.read', 'listCashFlows', ()=>[
                    'cash-flow'
                ]),
        preview: (c, p)=>read(c, p, [
                ...install,
                'moduleId',
                'recordId',
                'options'
            ], 'module.record.read', 'preview', (x)=>[
                    x.moduleId
                ]),
        listEvents: (c, p)=>read(c, p, [
                ...install,
                'after',
                'limit'
            ], 'workspace.events.read', 'listEvents'),
        createWorkflow: (c, k, p)=>write(c, k, p, [
                ...record,
                'config',
                'expectedRevision'
            ], 'module.workflow.write', 'createWorkflow', (x)=>[
                    x.moduleId
                ]),
        actWorkflow: (c, k, p)=>write(c, k, p, [
                ...record,
                'action',
                'input',
                'evidenceIds',
                'expectedRevision'
            ], 'module.workflow.write', 'actWorkflow', (x)=>[
                    x.moduleId
                ]),
        getWorkflow: (c, p)=>read(c, p, record, 'module.workflow.read', 'getWorkflow', (x)=>[
                    x.moduleId
                ]),
        listWorkflowEvents: (c, p)=>read(c, p, [
                ...record,
                'after',
                'limit'
            ], 'module.workflow.read', 'listWorkflowEvents', (x)=>[
                    x.moduleId
                ]),
        addEvidence: (c, k, p)=>write(c, k, p, [
                ...record,
                'evidenceId',
                'evidence',
                'expectedRevision'
            ], 'module.evidence.write', 'addEvidence', (x)=>[
                    x.moduleId
                ]),
        verifyEvidence: (c, k, p)=>write(c, k, p, [
                ...record,
                'evidenceId',
                'expectedRevision'
            ], 'module.evidence.verify', 'verifyEvidence', (x)=>[
                    x.moduleId
                ]),
        revokeEvidence: (c, k, p)=>write(c, k, p, [
                ...record,
                'evidenceId',
                'expectedRevision',
                'reason'
            ], 'module.evidence.revoke', 'revokeEvidence', (x)=>[
                    x.moduleId
                ]),
        getEvidence: (c, p)=>read(c, p, [
                ...record,
                'evidenceId'
            ], 'module.evidence.read', 'getEvidence', (x)=>[
                    x.moduleId
                ]),
        listEvidence: (c, p)=>read(c, p, [
                ...record,
                'after',
                'limit'
            ], 'module.evidence.read', 'listEvidence', (x)=>[
                    x.moduleId
                ]),
        listRecordHistory: (c, p)=>read(c, p, [
                ...record,
                'after',
                'limit'
            ], 'module.history.read', 'listRecordHistory', (x)=>[
                    x.moduleId
                ]),
        proposeAmendment: (c, k, p)=>write(c, k, p, [
                ...record,
                'amendmentId',
                'record',
                'config',
                'reason',
                'expectedRevision',
                'expectedSourceRevision',
                'expectedWorkflowRevision'
            ], 'module.amendment.propose', 'proposeAmendment', (x)=>[
                    x.moduleId
                ]),
        approveAmendment: (c, k, p)=>write(c, k, p, [
                ...record,
                'amendmentId',
                'evidenceIds',
                'expectedRevision'
            ], 'module.amendment.approve', 'approveAmendment', (x)=>[
                    x.moduleId
                ]),
        rejectAmendment: (c, k, p)=>write(c, k, p, [
                ...record,
                'amendmentId',
                'reason',
                'expectedRevision'
            ], 'module.amendment.reject', 'rejectAmendment', (x)=>[
                    x.moduleId
                ]),
        getAmendment: (c, p)=>read(c, p, [
                ...record,
                'amendmentId'
            ], 'module.amendment.read', 'getAmendment', (x)=>[
                    x.moduleId
                ]),
        listAmendments: (c, p)=>read(c, p, [
                ...record,
                'after',
                'limit'
            ], 'module.amendment.read', 'listAmendments', (x)=>[
                    x.moduleId
                ]),
        configureMonitor: (c, k, p)=>write(c, k, p, [
                ...record,
                'monitorId',
                'enabled',
                'rule',
                'intervalMinutes',
                'freshnessMinutes',
                'dueAt',
                'expectedRevision'
            ], 'module.monitor.manage', 'configureMonitor', (x)=>[
                    x.moduleId
                ]),
        listMonitors: (c, p)=>read(c, p, [
                ...record,
                'after',
                'limit',
                'findingState'
            ], 'module.monitor.read', 'listMonitors', (x)=>[
                    x.moduleId
                ]),
        executeExternalEffect: async ()=>{
            throw new Error('external effects are not implemented');
        }
    });
}
