/** Offline operator maintenance. Stop application writers before converting or rotating storage. */
const descriptors = [
 ['mw_record_history',['tenant','installation','module_id','record_id','revision'],['body']],
 ['mw_amendments',['tenant','installation','module_id','record_id','amendment_id'],['body']],
    [
        'mw_storage',
        [
            'id'
        ],
        [
            'key_check'
        ]
    ],
    [
        'mw_installations',
        [
            'tenant',
            'id'
        ],
        [
            'name'
        ]
    ],
    [
        'mw_records',
        [
            'tenant',
            'installation',
            'module_id',
            'record_id'
        ],
        [
            'body'
        ]
    ],
    [
        'mw_cashflows',
        [
            'tenant',
            'installation',
            'scenario_id',
            'flow_id'
        ],
        [
            'body'
        ]
    ],
    [
        'mw_commands',
        [
            'tenant',
            'command_key'
        ],
        [
            'response'
        ]
    ],
    [
        'mw_workflows',
        [
            'tenant',
            'installation',
            'module_id',
            'record_id'
        ],
        [
            'body'
        ]
    ],
    [
        'mw_evidence',
        [
            'tenant',
            'installation',
            'module_id',
            'record_id',
            'evidence_id'
        ],
        [
            'body'
        ]
    ],
    [
        'mw_workflow_events',
        [
            'tenant',
            'installation',
            'module_id',
            'record_id',
            'seq'
        ],
        [
            'detail'
        ]
    ],
    [
        'mw_tokens',
        [
            'token_id',
            'tenant',
            'installation',
            'actor',
            'expires_ms'
        ],
        [
            'grants'
        ]
    ],
    [
        'mw_monitors',
        [
            'tenant',
            'installation',
            'monitor_id'
        ],
        [
            'body',
            'last_result'
        ]
    ],
    [
        'mw_monitor_events',
        [
            'tenant',
            'installation',
            'monitor_id',
            'seq'
        ],
        [
            'detail'
        ]
    ]
];
function decode(codec, table, ids, column, value) {
    try {
        return codec.decode(value, [
            table,
            ...ids
        ]);
    } catch (e) {
        if (table === 'mw_installations' && column === 'name' && !codec.encrypted) return {
            name: value
        };
        throw e;
    }
}
export function validateProtectedStorage(workspace) {
    let fields = 0;
    for (const [table, keys, columns] of descriptors)for (const row of workspace.db.prepare(`SELECT * FROM ${table}`).iterate()){
        const ids = keys.map((k)=>String(row[k]));
        for (const c of columns)if (row[c] !== null) {
            decode(workspace.codec, table, ids, c, row[c]);
            fields++;
        }
    }
    return {
        validatedFields: fields
    };
}
export function rotateStorageCodec(workspace, newCodec) {
    if (!newCodec?.encrypted) throw new Error('storage conversion must target encryption');
    if (workspace.transactionMode) throw new Error('offline maintenance cannot run inside an application transaction');
    const old = workspace.codec;
    if (old.encrypted && old.fingerprint('rotation-check') !== newCodec.fingerprint('rotation-check')) throw new Error('fingerprint key must remain stable across encryption rotations');
    let fields = 0;
    workspace.tx(()=>{
        for (const [table, keys, columns] of descriptors)for (const row of workspace.db.prepare(`SELECT * FROM ${table}`).all()){
            const ids = keys.map((k)=>String(row[k]));
            for (const c of columns)if (row[c] !== null) {
                const plain = decode(old, table, ids, c, row[c]);
                workspace.db.prepare(`UPDATE ${table} SET ${c}=? WHERE ${keys.map((k)=>k + '=?').join(' AND ')}`).run(newCodec.encode(plain, [
                    table,
                    ...ids
                ]), ...keys.map((k)=>row[k]));
                fields++;
            }
        }
        if (!old.encrypted) workspace.db.exec('UPDATE mw_commands SET replayable=0');
        workspace.db.prepare("UPDATE mw_storage SET profile='encrypted',key_id=?,fingerprint_check=? WHERE id=1").run(newCodec.keyId, newCodec.fingerprint('growthfinal-storage-fingerprint-check'));
    });
    workspace.codec = newCodec;
    workspace.db.exec('PRAGMA wal_checkpoint(TRUNCATE); VACUUM; PRAGMA wal_checkpoint(TRUNCATE);');
    return {
        convertedFields: fields,
        keyId: newCodec.keyId,
        legacyReplayDisabled: !old.encrypted
    };
}
