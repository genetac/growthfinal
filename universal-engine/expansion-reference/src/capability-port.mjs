/** Bind one selected candidate to a host-authorized manual-record bridge. */
import { getBlueprint } from './blueprints.mjs';
import { getWorkflowDefinition } from './workflow-specs.mjs';
export function bindManualCapability(bridge, moduleId) {
    getBlueprint(moduleId);
    if (!bridge || typeof bridge.putRecord !== 'function' || typeof bridge.configureModule !== 'function') throw new Error('host-authorized module bridge required');
    const port = {
        id: moduleId,
        readiness: 'manual-workflow-candidate',
        workflowDefinition: getWorkflowDefinition(moduleId),
        history: (ctx, input)=>bridge.listRecordHistory(ctx, {
                ...input,
                moduleId
            }),
        proposeAmendment: (ctx, key, input)=>bridge.proposeAmendment(ctx, key, {
                ...input,
                moduleId
            }),
        approveAmendment: (ctx, key, input)=>bridge.approveAmendment(ctx, key, {
                ...input,
                moduleId
            }),
        rejectAmendment: (ctx, key, input)=>bridge.rejectAmendment(ctx, key, {
                ...input,
                moduleId
            }),
        getAmendment: (ctx, input)=>bridge.getAmendment(ctx, {
                ...input,
                moduleId
            }),
        listAmendments: (ctx, input)=>bridge.listAmendments(ctx, {
                ...input,
                moduleId
            }),
        configureMonitor: (ctx, key, input)=>bridge.configureMonitor(ctx, key, {
                ...input,
                moduleId
            }),
        listMonitors: (ctx, input)=>bridge.listMonitors(ctx, {
                ...input,
                moduleId
            }),
        configure: (ctx, key, input)=>bridge.configureModule(ctx, key, {
                ...input,
                moduleId
            }),
        importCsv: (ctx, key, input)=>bridge.importCsv(ctx, key, {
                ...input,
                moduleId
            }),
        put: (ctx, key, input)=>bridge.putRecord(ctx, key, {
                ...input,
                moduleId
            }),
        archive: (ctx, key, input)=>bridge.archiveRecord(ctx, key, {
                ...input,
                moduleId
            }),
        get: (ctx, input)=>bridge.getRecord(ctx, {
                ...input,
                moduleId
            }),
        list: (ctx, input)=>bridge.listRecords(ctx, {
                ...input,
                moduleId
            }),
        preview: (ctx, input)=>bridge.preview(ctx, {
                ...input,
                moduleId
            }),
        startWorkflow: (ctx, key, input)=>bridge.createWorkflow(ctx, key, {
                ...input,
                moduleId
            }),
        act: (ctx, key, input)=>bridge.actWorkflow(ctx, key, {
                ...input,
                moduleId
            }),
        getWorkflow: (ctx, input)=>bridge.getWorkflow(ctx, {
                ...input,
                moduleId
            }),
        workflowEvents: (ctx, input)=>bridge.listWorkflowEvents(ctx, {
                ...input,
                moduleId
            }),
        addEvidence: (ctx, key, input)=>bridge.addEvidence(ctx, key, {
                ...input,
                moduleId
            }),
        verifyEvidence: (ctx, key, input)=>bridge.verifyEvidence(ctx, key, {
                ...input,
                moduleId
            }),
        revokeEvidence: (ctx, key, input)=>bridge.revokeEvidence(ctx, key, {
                ...input,
                moduleId
            }),
        getEvidence: (ctx, input)=>bridge.getEvidence(ctx, {
                ...input,
                moduleId
            }),
        listEvidence: (ctx, input)=>bridge.listEvidence(ctx, {
                ...input,
                moduleId
            })
    };
    if (moduleId === 'cash-flow') Object.assign(port, {
        saveFlow: (ctx, key, input)=>bridge.saveCashFlow(ctx, key, input),
        voidFlow: (ctx, key, input)=>bridge.voidCashFlow(ctx, key, input),
        listFlows: (ctx, input)=>bridge.listCashFlows(ctx, input)
    });
    return Object.freeze(port);
}
