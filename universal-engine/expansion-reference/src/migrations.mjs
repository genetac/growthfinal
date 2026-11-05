import { createHash } from 'node:crypto';
import { randomUUID } from 'node:crypto';
const v1 = `CREATE TABLE IF NOT EXISTS mw_installations(tenant TEXT NOT NULL,id TEXT NOT NULL,name TEXT NOT NULL,PRIMARY KEY(tenant,id));
   CREATE TABLE IF NOT EXISTS mw_modules(tenant TEXT NOT NULL,installation TEXT NOT NULL,module TEXT NOT NULL,enabled INTEGER NOT NULL CHECK(enabled IN(0,1)),revision INTEGER NOT NULL,PRIMARY KEY(tenant,installation,module),FOREIGN KEY(tenant,installation) REFERENCES mw_installations(tenant,id));
   CREATE TABLE IF NOT EXISTS mw_records(tenant TEXT NOT NULL,installation TEXT NOT NULL,module_id TEXT NOT NULL,record_id TEXT NOT NULL,body TEXT NOT NULL,revision INTEGER NOT NULL,archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN(0,1)),updated_ms INTEGER NOT NULL,PRIMARY KEY(tenant,installation,module_id,record_id),FOREIGN KEY(tenant,installation,module_id) REFERENCES mw_modules(tenant,installation,module));
   CREATE TABLE IF NOT EXISTS mw_connections(tenant TEXT NOT NULL,installation TEXT NOT NULL,module_a TEXT NOT NULL,module_b TEXT NOT NULL,enabled INTEGER NOT NULL CHECK(enabled IN(0,1)),revision INTEGER NOT NULL,PRIMARY KEY(tenant,installation,module_a,module_b),FOREIGN KEY(tenant,installation,module_a) REFERENCES mw_modules(tenant,installation,module),FOREIGN KEY(tenant,installation,module_b) REFERENCES mw_modules(tenant,installation,module));
   CREATE TABLE IF NOT EXISTS mw_links(tenant TEXT NOT NULL,installation TEXT NOT NULL,from_module TEXT NOT NULL,from_record TEXT NOT NULL,to_module TEXT NOT NULL,to_record TEXT NOT NULL,relation TEXT NOT NULL,PRIMARY KEY(tenant,installation,from_module,from_record,to_module,to_record,relation),FOREIGN KEY(tenant,installation,from_module,from_record) REFERENCES mw_records(tenant,installation,module_id,record_id),FOREIGN KEY(tenant,installation,to_module,to_record) REFERENCES mw_records(tenant,installation,module_id,record_id));
   CREATE TABLE IF NOT EXISTS mw_cashflows(tenant TEXT NOT NULL,installation TEXT NOT NULL,scenario_id TEXT NOT NULL,flow_id TEXT NOT NULL,economic_event_id TEXT NOT NULL,body TEXT NOT NULL,revision INTEGER NOT NULL,voided INTEGER NOT NULL DEFAULT 0 CHECK(voided IN(0,1)),PRIMARY KEY(tenant,installation,scenario_id,flow_id),UNIQUE(tenant,installation,scenario_id,economic_event_id));
   CREATE TABLE IF NOT EXISTS mw_commands(tenant TEXT NOT NULL,command_key TEXT NOT NULL,payload_hash TEXT NOT NULL,response TEXT NOT NULL,PRIMARY KEY(tenant,command_key));
   CREATE TABLE IF NOT EXISTS mw_events(seq INTEGER PRIMARY KEY AUTOINCREMENT,tenant TEXT NOT NULL,installation TEXT NOT NULL,kind TEXT NOT NULL,entity_type TEXT NOT NULL,entity_id TEXT NOT NULL,revision INTEGER NOT NULL,actor TEXT NOT NULL,at_ms INTEGER NOT NULL,FOREIGN KEY(tenant,installation) REFERENCES mw_installations(tenant,id));
   CREATE INDEX IF NOT EXISTS mw_events_scope ON mw_events(tenant,installation,seq);`;
const v2 = `
 ALTER TABLE mw_commands ADD COLUMN replayable INTEGER NOT NULL DEFAULT 1 CHECK(replayable IN(0,1));
 ALTER TABLE mw_commands ADD COLUMN installation TEXT;
 ALTER TABLE mw_commands ADD COLUMN entity_module TEXT;
 ALTER TABLE mw_commands ADD COLUMN entity_record TEXT;
 CREATE TABLE mw_command_records(tenant TEXT NOT NULL,command_key TEXT NOT NULL,installation TEXT NOT NULL,module_id TEXT NOT NULL,record_id TEXT NOT NULL,PRIMARY KEY(tenant,command_key,installation,module_id,record_id),FOREIGN KEY(tenant,command_key) REFERENCES mw_commands(tenant,command_key));
 CREATE INDEX mw_command_records_entity ON mw_command_records(tenant,installation,module_id,record_id);
 CREATE TABLE mw_storage(id INTEGER PRIMARY KEY CHECK(id=1),profile TEXT NOT NULL,key_id TEXT NOT NULL,fingerprint_check TEXT NOT NULL,key_check TEXT NOT NULL);
 CREATE TABLE mw_instance(id INTEGER PRIMARY KEY CHECK(id=1),instance_id TEXT NOT NULL);
 CREATE TABLE mw_workflows(tenant TEXT NOT NULL,installation TEXT NOT NULL,module_id TEXT NOT NULL,record_id TEXT NOT NULL,state TEXT NOT NULL,revision INTEGER NOT NULL,body TEXT NOT NULL,created_by TEXT NOT NULL,updated_ms INTEGER NOT NULL,PRIMARY KEY(tenant,installation,module_id,record_id),FOREIGN KEY(tenant,installation,module_id,record_id) REFERENCES mw_records(tenant,installation,module_id,record_id));
 CREATE TABLE mw_evidence(tenant TEXT NOT NULL,installation TEXT NOT NULL,module_id TEXT NOT NULL,record_id TEXT NOT NULL,evidence_id TEXT NOT NULL,kind TEXT NOT NULL,body TEXT NOT NULL,sha256 TEXT NOT NULL,submitted_by TEXT NOT NULL,verified_by TEXT,verified_ms INTEGER,revoked INTEGER NOT NULL DEFAULT 0 CHECK(revoked IN(0,1)),revision INTEGER NOT NULL,at_ms INTEGER NOT NULL,PRIMARY KEY(tenant,installation,module_id,record_id,evidence_id),FOREIGN KEY(tenant,installation,module_id,record_id) REFERENCES mw_records(tenant,installation,module_id,record_id));
 CREATE TABLE mw_workflow_events(seq INTEGER PRIMARY KEY AUTOINCREMENT,tenant TEXT NOT NULL,installation TEXT NOT NULL,module_id TEXT NOT NULL,record_id TEXT NOT NULL,action TEXT NOT NULL,from_state TEXT,to_state TEXT NOT NULL,revision INTEGER NOT NULL,actor TEXT NOT NULL,at_ms INTEGER NOT NULL,detail TEXT NOT NULL,FOREIGN KEY(tenant,installation,module_id,record_id) REFERENCES mw_records(tenant,installation,module_id,record_id));
 CREATE INDEX mw_workflow_events_scope ON mw_workflow_events(tenant,installation,module_id,record_id,seq);
 CREATE TABLE mw_tokens(token_id TEXT PRIMARY KEY,secret_hash TEXT NOT NULL,tenant TEXT NOT NULL,installation TEXT NOT NULL,actor TEXT NOT NULL,grants TEXT NOT NULL,expires_ms INTEGER NOT NULL,revoked INTEGER NOT NULL DEFAULT 0 CHECK(revoked IN(0,1)),created_ms INTEGER NOT NULL,FOREIGN KEY(tenant,installation) REFERENCES mw_installations(tenant,id));
 CREATE TABLE mw_subjects(tenant TEXT NOT NULL,installation TEXT NOT NULL,subject_ref TEXT NOT NULL,module_id TEXT NOT NULL,record_id TEXT NOT NULL,PRIMARY KEY(tenant,installation,subject_ref,module_id,record_id),FOREIGN KEY(tenant,installation,module_id,record_id) REFERENCES mw_records(tenant,installation,module_id,record_id));
 CREATE TABLE mw_holds(tenant TEXT NOT NULL,installation TEXT NOT NULL,module_id TEXT NOT NULL,record_id TEXT NOT NULL,until_ms INTEGER NOT NULL,reason_ref TEXT NOT NULL,revision INTEGER NOT NULL,PRIMARY KEY(tenant,installation,module_id,record_id),FOREIGN KEY(tenant,installation,module_id,record_id) REFERENCES mw_records(tenant,installation,module_id,record_id));
 CREATE TABLE mw_tombstones(seq INTEGER PRIMARY KEY AUTOINCREMENT,tenant TEXT NOT NULL,installation TEXT NOT NULL,module_id TEXT NOT NULL,record_id TEXT NOT NULL,erased_ms INTEGER NOT NULL,request_ref TEXT NOT NULL,UNIQUE(tenant,installation,module_id,record_id));
 CREATE TABLE mw_monitors(tenant TEXT NOT NULL,installation TEXT NOT NULL,monitor_id TEXT NOT NULL,module_id TEXT NOT NULL,record_id TEXT NOT NULL,body TEXT NOT NULL,revision INTEGER NOT NULL,enabled INTEGER NOT NULL CHECK(enabled IN(0,1)),due_ms INTEGER NOT NULL,last_result TEXT,last_ms INTEGER,finding_state TEXT NOT NULL DEFAULT 'none',finding_revision INTEGER NOT NULL DEFAULT 0,verification_after_ms INTEGER,verification_after_seq INTEGER,PRIMARY KEY(tenant,installation,monitor_id),FOREIGN KEY(tenant,installation,module_id,record_id) REFERENCES mw_records(tenant,installation,module_id,record_id));
 CREATE TABLE mw_monitor_events(seq INTEGER PRIMARY KEY AUTOINCREMENT,tenant TEXT NOT NULL,installation TEXT NOT NULL,monitor_id TEXT NOT NULL,result TEXT NOT NULL,finding_state TEXT NOT NULL,at_ms INTEGER NOT NULL,detail TEXT NOT NULL);
 CREATE INDEX mw_monitors_due ON mw_monitors(enabled,due_ms);
 CREATE TABLE mw_migrations(version INTEGER PRIMARY KEY,checksum TEXT NOT NULL,applied_ms INTEGER NOT NULL);
`;
const v3 = `
 ALTER TABLE mw_evidence ADD COLUMN created_event_seq INTEGER NOT NULL DEFAULT 0;
 ALTER TABLE mw_evidence ADD COLUMN verified_event_seq INTEGER NOT NULL DEFAULT 0;
 CREATE TABLE mw_record_history(tenant TEXT NOT NULL,installation TEXT NOT NULL,module_id TEXT NOT NULL,record_id TEXT NOT NULL,revision INTEGER NOT NULL,body TEXT NOT NULL,PRIMARY KEY(tenant,installation,module_id,record_id,revision),FOREIGN KEY(tenant,installation,module_id,record_id) REFERENCES mw_records(tenant,installation,module_id,record_id));
 CREATE TABLE mw_amendments(tenant TEXT NOT NULL,installation TEXT NOT NULL,module_id TEXT NOT NULL,record_id TEXT NOT NULL,amendment_id TEXT NOT NULL,state TEXT NOT NULL,revision INTEGER NOT NULL,body TEXT NOT NULL,proposed_by TEXT NOT NULL,at_ms INTEGER NOT NULL,PRIMARY KEY(tenant,installation,module_id,record_id,amendment_id),FOREIGN KEY(tenant,installation,module_id,record_id) REFERENCES mw_records(tenant,installation,module_id,record_id));
 CREATE TABLE mw_privacy_journal_state(id INTEGER PRIMARY KEY CHECK(id=1),journal_id TEXT,last_applied_seq INTEGER NOT NULL DEFAULT 0,last_applied_hash TEXT NOT NULL DEFAULT '');
 INSERT INTO mw_privacy_journal_state(id,last_applied_seq) VALUES(1,0);
`;
const hash = (s)=>createHash('sha256').update(s).digest('hex');
export const schemaVersion = 3;
export function initializeSchema(db, codec, now) {
    const row = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='mw_schema'").get();
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name GLOB 'mw_*' AND name<>'mw_schema'").all();
    if (!row && tables.length) throw new Error('unversioned module workspace requires a reviewed migration');
    let version = 0;
    if (row) {
        try {
            version = db.prepare('SELECT version FROM mw_schema WHERE id=1').get()?.version;
        } catch  {
            throw new Error('invalid module workspace schema metadata');
        }
        if (![
            1,
            2,
            3
        ].includes(version)) throw new Error('unsupported module workspace schema version');
    }
    db.exec('BEGIN IMMEDIATE');
    try {
        if (!version) {
            db.exec('CREATE TABLE mw_schema(id INTEGER PRIMARY KEY CHECK(id=1),version INTEGER NOT NULL); INSERT INTO mw_schema VALUES(1,1);');
            db.exec(v1);
            version = 1;
        }
        if (version === 1) {
            for (const table of [
                'mw_installations',
                'mw_modules',
                'mw_records',
                'mw_connections',
                'mw_links',
                'mw_cashflows',
                'mw_commands',
                'mw_events'
            ])if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table)) throw new Error('incomplete version 1 schema');
            const populated = db.prepare('SELECT COUNT(*) AS n FROM mw_records').get().n + db.prepare('SELECT COUNT(*) AS n FROM mw_commands').get().n;
            if (populated && codec.encrypted) throw new Error('legacy plaintext storage requires explicit conversion');
            db.exec(v2);
            for (const installation of db.prepare('SELECT tenant,id,name FROM mw_installations').all())db.prepare('UPDATE mw_installations SET name=? WHERE tenant=? AND id=?').run(codec.encode({
                name: installation.name
            }, [
                'mw_installations',
                installation.tenant,
                installation.id
            ]), installation.tenant, installation.id);
            db.prepare('INSERT INTO mw_migrations VALUES(?,?,?)').run(1, hash(v1), now);
            db.prepare('INSERT INTO mw_migrations VALUES(?,?,?)').run(2, hash(v2), now);
            db.prepare('INSERT INTO mw_storage VALUES(1,?,?,?,?)').run(codec.encrypted ? 'encrypted' : 'plain', codec.keyId, codec.fingerprint('growthfinal-storage-fingerprint-check'), codec.encode({
                check: 'growthfinal-storage-key-check'
            }, [
                'mw_storage',
                '1'
            ]));
            db.prepare('INSERT INTO mw_instance VALUES(1,?)').run(randomUUID());
            db.exec('UPDATE mw_schema SET version=2 WHERE id=1');
            version = 2;
        }
        if (version === 2) {
            const legacy = db.prepare('SELECT version,checksum FROM mw_migrations ORDER BY version').all();
            if (legacy.length !== 2 || legacy[0].version !== 1 || legacy[1].version !== 2 || legacy[0].checksum !== hash(v1) || legacy[1].checksum !== hash(v2)) throw new Error('migration checksum mismatch');
            db.exec(v3);
            db.prepare('INSERT INTO mw_migrations VALUES(?,?,?)').run(3, hash(v3), now);
            db.exec('UPDATE mw_schema SET version=3 WHERE id=1');
        }
        const applied = db.prepare('SELECT version,checksum FROM mw_migrations ORDER BY version').all();
        if (applied.length !== 3 || applied[0].version !== 1 || applied[1].version !== 2 || applied[2].version !== 3 || applied[0].checksum !== hash(v1) || applied[1].checksum !== hash(v2) || applied[2].checksum !== hash(v3)) throw new Error('migration checksum mismatch');
        const storage = db.prepare('SELECT * FROM mw_storage WHERE id=1').get();
        if (!storage || storage.profile !== (codec.encrypted ? 'encrypted' : 'plain') || storage.key_id !== codec.keyId || storage.fingerprint_check !== codec.fingerprint('growthfinal-storage-fingerprint-check')) throw new Error('storage profile or key configuration mismatch');
        if (codec.decode(storage.key_check, [
            'mw_storage',
            '1'
        ])?.check !== 'growthfinal-storage-key-check') throw new Error('storage encryption key check failed');
        db.exec('COMMIT');
    } catch (e) {
        db.exec('ROLLBACK');
        throw e;
    }
}
