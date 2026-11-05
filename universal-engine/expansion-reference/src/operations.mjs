/** The only application operations exposed by the authenticated service. No raw SQL or provider execution. */
const op = (target, write, fields, modules = [], extra = {})=>({
        target,
        write,
        fields: [
            'installationId',
            ...fields
        ],
        modules,
        ...extra
    });
const record = [
    'moduleId',
    'recordId'
];
export const operations = Object.freeze({
    listRecordHistory: op('workspace', false, [
        ...record,
        'after',
        'limit'
    ], [
        'moduleId'
    ]),
    proposeAmendment: op('amendments', true, [
        ...record,
        'amendmentId',
        'record',
        'config',
        'reason',
        'expectedRevision',
        'expectedSourceRevision',
        'expectedWorkflowRevision'
    ], [
        'moduleId'
    ]),
    approveAmendment: op('amendments', true, [
        ...record,
        'amendmentId',
        'evidenceIds',
        'expectedRevision'
    ], [
        'moduleId'
    ]),
    rejectAmendment: op('amendments', true, [
        ...record,
        'amendmentId',
        'reason',
        'expectedRevision'
    ], [
        'moduleId'
    ]),
    getAmendment: op('amendments', false, [
        ...record,
        'amendmentId'
    ], [
        'moduleId'
    ]),
    listAmendments: op('amendments', false, [
        ...record,
        'after',
        'limit'
    ], [
        'moduleId'
    ]),
    configureModule: op('workspace', true, [
        'moduleId',
        'enabled',
        'expectedRevision'
    ], [
        'moduleId'
    ], {
        admin: true
    }),
    listModules: op('workspace', false, [], [], {
        admin: true
    }),
    importCsv: op('workspace', true, [
        'moduleId',
        'csv',
        'delimiter'
    ], [
        'moduleId'
    ], {
        collection: true
    }),
    putRecord: op('workspace', true, [
        'moduleId',
        'record',
        'expectedRevision'
    ], [
        'moduleId'
    ], {
        recordBody: true
    }),
    archiveRecord: op('workspace', true, [
        ...record,
        'expectedRevision'
    ], [
        'moduleId'
    ]),
    getRecord: op('workspace', false, record, [
        'moduleId'
    ]),
    listRecords: op('workspace', false, [
        'moduleId',
        'after',
        'limit'
    ], [
        'moduleId'
    ], {
        collection: true
    }),
    configureConnection: op('workspace', true, [
        'moduleA',
        'moduleB',
        'enabled',
        'expectedRevision'
    ], [
        'moduleA',
        'moduleB'
    ], {
        collection: true
    }),
    getConnection: op('workspace', false, [
        'moduleA',
        'moduleB'
    ], [
        'moduleA',
        'moduleB'
    ], {
        collection: true
    }),
    linkRecords: op('workspace', true, [
        'fromModule',
        'fromRecord',
        'toModule',
        'toRecord',
        'relation'
    ], [
        'fromModule',
        'toModule'
    ]),
    getLinked: op('workspace', false, [
        'fromModule',
        'fromRecord',
        'toModule',
        'toRecord',
        'relation'
    ], [
        'fromModule',
        'toModule'
    ]),
    unlinkRecords: op('workspace', true, [
        'fromModule',
        'fromRecord',
        'toModule',
        'toRecord',
        'relation'
    ], [
        'fromModule',
        'toModule'
    ]),
    listLinks: op('workspace', false, [
        'moduleA',
        'moduleB',
        'after',
        'limit'
    ], [
        'moduleA',
        'moduleB'
    ], {
        collection: true
    }),
    saveCashFlow: op('workspace', true, [
        'scenarioId',
        'flow',
        'expectedRevision'
    ], [], {
        fixedModule: 'cash-flow'
    }),
    voidCashFlow: op('workspace', true, [
        'scenarioId',
        'flowId',
        'expectedRevision'
    ], [], {
        fixedModule: 'cash-flow'
    }),
    listCashFlows: op('workspace', false, [
        'scenarioId',
        'after',
        'limit',
        'includeVoided'
    ], [], {
        fixedModule: 'cash-flow'
    }),
    preview: op('workspace', false, [
        ...record,
        'options'
    ], [
        'moduleId'
    ]),
    listEvents: op('workspace', false, [
        'after',
        'limit'
    ], [], {
        admin: true
    }),
    createWorkflow: op('workflows', true, [
        ...record,
        'config',
        'expectedRevision'
    ], [
        'moduleId'
    ]),
    actWorkflow: op('workflows', true, [
        ...record,
        'action',
        'input',
        'evidenceIds',
        'expectedRevision'
    ], [
        'moduleId'
    ]),
    getWorkflow: op('workflows', false, record, [
        'moduleId'
    ]),
    listWorkflowEvents: op('workflows', false, [
        ...record,
        'after',
        'limit'
    ], [
        'moduleId'
    ]),
    addEvidence: op('workflows', true, [
        ...record,
        'evidenceId',
        'evidence',
        'expectedRevision'
    ], [
        'moduleId'
    ]),
    verifyEvidence: op('workflows', true, [
        ...record,
        'evidenceId',
        'expectedRevision'
    ], [
        'moduleId'
    ]),
    revokeEvidence: op('workflows', true, [
        ...record,
        'evidenceId',
        'expectedRevision',
        'reason'
    ], [
        'moduleId'
    ]),
    getEvidence: op('workflows', false, [
        ...record,
        'evidenceId'
    ], [
        'moduleId'
    ]),
    listEvidence: op('workflows', false, [
        ...record,
        'after',
        'limit'
    ], [
        'moduleId'
    ]),
    registerSubject: op('privacy', true, [
        ...record,
        'subjectRef'
    ], [
        'moduleId'
    ], {
        privacy: true
    }),
    setRetentionHold: op('privacy', true, [
        ...record,
        'until',
        'reasonRef',
        'expectedRevision'
    ], [
        'moduleId'
    ], {
        privacy: true
    }),
    exportSubject: op('privacy', false, [
        'subjectRef',
        'after',
        'limit'
    ], [], {
        privacy: true
    }),
    exportRecord: op('privacy', false, [
        ...record,
        'section',
        'after',
        'limit'
    ], [
        'moduleId'
    ], {
        privacy: true
    }),
    eraseSubject: op('privacy', true, [
        'subjectRef',
        'requestRef',
        'expectedRecords'
    ], [], {
        privacy: true
    }),
    listMonitors: op('monitors', false, [
        'moduleId',
        'recordId',
        'after',
        'limit',
        'findingState'
    ], [
        'moduleId'
    ], {
        collectionIfNoRecord: true
    }),
    configureMonitor: op('monitors', true, [
        ...record,
        'monitorId',
        'enabled',
        'rule',
        'intervalMinutes',
        'freshnessMinutes',
        'dueAt',
        'expectedRevision'
    ], [
        'moduleId'
    ]),
    getMonitor: op('monitors', false, [
        'monitorId'
    ], [], {
        monitorLookup: true
    }),
    requestFindingVerification: op('monitors', true, [
        'monitorId',
        'expectedRevision'
    ], [], {
        monitorLookup: true
    }),
    verifyFinding: op('monitors', true, [
        'monitorId',
        'expectedRevision'
    ], [], {
        monitorLookup: true
    }),
    listMonitorEvents: op('monitors', false, [
        'monitorId',
        'after',
        'limit'
    ], [], {
        monitorLookup: true
    })
});
