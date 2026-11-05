import { operations } from './operations.mjs';
import { getWorkflowDefinition } from './workflow-specs.mjs';
import { identifier, object } from './validation.mjs';
export function createGrowthfinalModuleApi({ moduleId, permission, runtime, tenant, installationId, credentialForActor, ownerOnly = true, errorFactory = null }) {
    identifier(moduleId);
    identifier(tenant);
    identifier(installationId);
    getWorkflowDefinition(moduleId);
    if (typeof permission !== 'string' || !permission || !runtime?.access || typeof credentialForActor !== 'function') throw new Error('trusted runtime, permission and per-actor credential resolver required');
    const allowed = [
        'importCsv',
        'putRecord',
        'listRecordHistory',
        'proposeAmendment',
        'approveAmendment',
        'rejectAmendment',
        'getAmendment',
        'listAmendments',
        'listMonitors',
        'archiveRecord',
        'getRecord',
        'listRecords',
        'preview',
        'createWorkflow',
        'actWorkflow',
        'getWorkflow',
        'listWorkflowEvents',
        'addEvidence',
        'verifyEvidence',
        'revokeEvidence',
        'getEvidence',
        'listEvidence',
        'configureMonitor'
    ];
    if (typeof ownerOnly !== 'boolean' || errorFactory !== null && typeof errorFactory !== 'function') throw new Error('invalid host adapter policy');
    if (moduleId === 'cash-flow') allowed.push('saveCashFlow', 'voidCashFlow', 'listCashFlows');
    async function call(ctx, operation, body) {
        const actor = identifier(ctx.actor, 'authenticated host actor');
        object(body);
        const def = operations[operation], input = structuredClone(body);
        delete input.action;
        if (operation === 'actWorkflow') {
            input.action = input.workflowAction;
            delete input.workflowAction;
        }
        const commandKey = def.write ? input.commandKey : null;
        delete input.commandKey;
        for (const k of Object.keys(input))if (!def.fields.includes(k)) throw new Error('unexpected adapter field');
        if (input.installationId !== undefined || input.moduleId !== undefined) throw new Error('host scope fields cannot be supplied');
        if (def.fields.includes('moduleId')) input.moduleId = moduleId;
        const credential = await credentialForActor({
            actor,
            tenant,
            installationId,
            moduleId
        });
        const principal = runtime.access.authenticate(credential);
        if (principal.actor !== actor || principal.tenant !== tenant || principal.installationId !== installationId) throw new Error('host credential scope mismatch');
        try {
            return runtime.handle(credential, {
                operation,
                commandKey,
                input
            });
        } catch (e) {
            if (!errorFactory) throw e;
            throw errorFactory(e.code === 'forbidden' ? 'forbidden' : e.code === 'invalid_credentials' ? 'forbidden' : 'invalid_state');
        }
    }
    const commands = {}, queries = {};
    for (const operation of allowed){
        const def = operations[operation], clientFields = def.fields.filter((k)=>![
                'installationId',
                'moduleId'
            ].includes(k)).map((k)=>operation === 'actWorkflow' && k === 'action' ? 'workflowAction' : k);
        if (def.write) commands[operation] = {
            owner: ownerOnly,
            fields: [
                'commandKey',
                ...clientFields
            ],
            run: (ctx, body)=>call(ctx, operation, body)
        };
        else queries[operation] = {
            owner: ownerOnly,
            run: (ctx, params)=>{
                const json = params.get('input'), input = json ? JSON.parse(json) : {};
                const result = call(ctx, operation, input);
                return result;
            }
        };
    }
    const field = (name, label, kind = 'text', hint = '')=>({
            name,
            label,
            kind,
            required: true,
            ...hint ? {
                hint
            } : {}
        });
    const key = field('commandKey', 'Unique command key', 'key'), recordId = field('recordId', 'Record reference'), expected = field('expectedRevision', 'Current revision', 'number');
    const forms = [
        {
            command: 'putRecord',
            title: 'Create a source record',
            owner: ownerOnly,
            fields: [
                key,
                field('record', 'Record fields', 'json', 'Use this module’s domain.blueprint.json. Amounts use integer minor-unit strings.'),
                expected
            ]
        },
        {
            command: 'createWorkflow',
            title: 'Start the selected workflow',
            owner: ownerOnly,
            fields: [
                key,
                recordId,
                field('config', 'Workflow configuration', 'json', 'See workflow.contract.json and the matching tested story.'),
                expected
            ]
        },
        {
            command: 'addEvidence',
            title: 'Add evidence for independent verification',
            owner: ownerOnly,
            fields: [
                key,
                recordId,
                field('evidenceId', 'Evidence reference'),
                field('evidence', 'Evidence document', 'json', 'kind, content, description, observedAt and validUntil are required.'),
                expected
            ]
        },
        {
            command: 'verifyEvidence',
            title: 'Verify another actor’s evidence',
            owner: ownerOnly,
            fields: [
                key,
                recordId,
                field('evidenceId', 'Evidence reference'),
                expected
            ]
        },
        {
            command: 'actWorkflow',
            title: 'Perform a workflow action',
            owner: ownerOnly,
            fields: [
                key,
                recordId,
                {
                    ...field('workflowAction', 'Workflow action', 'select'),
                    options: getWorkflowDefinition(moduleId).actions.map((x)=>x.action)
                },
                field('input', 'Action fields', 'json', 'Use {} when this action has no additional fields.'),
                field('evidenceIds', 'Verified evidence references', 'list'),
                expected
            ]
        }
    ];
    forms.push({
        command: 'proposeAmendment',
        title: 'Propose a source correction before business work starts',
        owner: ownerOnly,
        fields: [
            key,
            recordId,
            field('amendmentId', 'Correction reference'),
            field('record', 'Corrected source record', 'json'),
            field('config', 'Complete corrected workflow configuration', 'json'),
            field('reason', 'Reason'),
            expected,
            field('expectedSourceRevision', 'Current source revision', 'number'),
            field('expectedWorkflowRevision', 'Current workflow revision', 'number')
        ]
    }, {
        command: 'approveAmendment',
        title: 'Approve another actor’s source correction',
        owner: ownerOnly,
        fields: [
            key,
            recordId,
            field('amendmentId', 'Correction reference'),
            field('evidenceIds', 'Fresh approval evidence references', 'list'),
            expected
        ]
    });
    const queryInput = {
        name: 'input',
        label: 'Query fields',
        kind: 'json',
        hint: 'For one record, enter {"recordId":"your-reference"}; list queries accept {}.'
    };
    const views = [
        {
            query: 'listRecords',
            title: 'Source records',
            columns: [
                {
                    key: 'id',
                    label: 'Reference'
                },
                {
                    key: 'revision',
                    label: 'Revision'
                },
                {
                    key: 'record',
                    label: 'Source fields'
                }
            ],
            params: [
                queryInput
            ]
        },
        {
            query: 'getWorkflow',
            title: 'Selected workflow',
            columns: [
                {
                    key: 'state',
                    label: 'State'
                },
                {
                    key: 'revision',
                    label: 'Revision'
                },
                {
                    key: 'facts',
                    label: 'Recorded results'
                },
                {
                    key: 'assurance',
                    label: 'Evidence validity'
                }
            ],
            params: [
                queryInput
            ]
        }
    ];
    views.push({
        query: 'listMonitors',
        title: 'Care checks for this module',
        columns: [
            {
                key: 'monitorId',
                label: 'Check'
            },
            {
                key: 'recordId',
                label: 'Record'
            },
            {
                key: 'lastResult.result',
                label: 'Latest result'
            },
            {
                key: 'finding.state',
                label: 'Finding'
            },
            {
                key: 'dueAt',
                label: 'Next check'
            }
        ],
        params: [
            queryInput
        ]
    });
    const single = queries.getWorkflow.run;
    queries.getWorkflow.run = async (ctx, params)=>({
            items: [
                await single(ctx, params)
            ]
        });
    return Object.freeze({
        module: moduleId,
        permission,
        commands,
        queries,
        ui: {
            title: moduleId,
            intro: 'Manual evidence workflow. Source records lock when a workflow starts. Review the action contract before entering business data.',
            views,
            forms
        }
    });
}
