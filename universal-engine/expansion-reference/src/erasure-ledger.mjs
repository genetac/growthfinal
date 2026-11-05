/** Separate durable write-ahead erasure intents. This is not an offsite replication service. */
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { existsSync, chmodSync, lstatSync, statSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { canonical, identifier, whole } from './validation.mjs';
const tombstone = (r)=>({
        seq: r.seq,
        tenant: r.tenant,
        installation: r.installation,
        module_id: r.module_id,
        record_id: r.record_id,
        erased_ms: r.erased_ms,
        request_ref: r.request_ref
    });
export class ErasureLedger {
    constructor(workspace, path){
        if (!workspace?.codec.encrypted || !isAbsolute(path) || workspace.path !== ':memory:' && resolve(path) === resolve(workspace.path)) throw new Error('separate absolute encrypted erasure ledger path required');
        if (existsSync(path)) {
            if (lstatSync(path).isSymbolicLink()) throw new Error('erasure ledger symlink refused');
            if (workspace.path !== ':memory:' && existsSync(workspace.path)) {
                const a = statSync(path), b = statSync(workspace.path);
                if (a.dev === b.dev && a.ino === b.ino) throw new Error('erasure ledger cannot alias the application database');
            }
        }
        this.w = workspace;
        this.codec = workspace.codec;
        this.path = path;
        this.instanceId = workspace.db.prepare('SELECT instance_id FROM mw_instance WHERE id=1').get().instance_id;
        const expected = workspace.db.prepare('SELECT * FROM mw_privacy_journal_state WHERE id=1').get();
        if (expected.journal_id && !existsSync(path)) throw new Error('registered erasure ledger is missing; restore the current ledger');
        this.db = new DatabaseSync(path);
        chmodSync(path, 0o600);
        this.db.exec('PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;PRAGMA secure_delete=ON;PRAGMA temp_store=MEMORY;');
        try {
            this.transaction(()=>{
                const prior = !!this.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ej_metadata'").get();
                if (!prior && this.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name GLOB 'ej_*'").get()) throw new Error('incomplete erasure ledger schema');
                this.db.exec(`CREATE TABLE IF NOT EXISTS ej_metadata(id INTEGER PRIMARY KEY CHECK(id=1),version INTEGER NOT NULL,instance_id TEXT NOT NULL,journal_id TEXT NOT NULL,fingerprint_check TEXT NOT NULL,key_check TEXT NOT NULL,tip_seq INTEGER NOT NULL DEFAULT 0,tip_hash TEXT NOT NULL DEFAULT '');
     CREATE TABLE IF NOT EXISTS ej_batches(batch_key TEXT PRIMARY KEY,body TEXT NOT NULL);
     CREATE TABLE IF NOT EXISTS ej_entries(seq INTEGER PRIMARY KEY AUTOINCREMENT,batch_key TEXT NOT NULL,target_key TEXT NOT NULL UNIQUE,previous_hash TEXT NOT NULL,entry_hash TEXT NOT NULL,body TEXT NOT NULL,FOREIGN KEY(batch_key) REFERENCES ej_batches(batch_key));`);
                if (!prior) {
                    const id = randomUUID();
                    this.db.prepare('INSERT INTO ej_metadata(id,version,instance_id,journal_id,fingerprint_check,key_check) VALUES(1,1,?,?,?,?)').run(this.instanceId, id, this.codec.fingerprint('erasure-ledger-fingerprint-1'), this.codec.encode({
                        check: 'erasure-ledger-key-check'
                    }, [
                        'ej_metadata',
                        id
                    ]));
                }
                const m = this.metadata();
                if (m.version !== 1 || m.instance_id !== this.instanceId || m.fingerprint_check !== this.codec.fingerprint('erasure-ledger-fingerprint-1') || this.codec.decode(m.key_check, [
                    'ej_metadata',
                    m.journal_id
                ]).check !== 'erasure-ledger-key-check') throw new Error('erasure ledger identity, version or key mismatch');
                this.journalId = m.journal_id;
                if (expected.journal_id && expected.journal_id !== this.journalId) throw new Error('erasure ledger identity mismatch');
            });
            workspace.tx(()=>{
                const state = workspace.db.prepare('SELECT * FROM mw_privacy_journal_state WHERE id=1').get();
                if (!state.journal_id) {
                    this.transaction(()=>{
                        for (const row of workspace.db.prepare('SELECT * FROM mw_tombstones ORDER BY seq').all())if (!this.db.prepare('SELECT 1 FROM ej_entries WHERE target_key=?').get(this.targetKey(row))) {
                            const batchKey = this.codec.fingerprint(canonical([
                                'legacy-erasure',
                                row.seq,
                                row.tenant,
                                row.installation
                            ]));
                            this.db.prepare('INSERT INTO ej_batches VALUES(?,?)').run(batchKey, this.codec.encode({
                                legacy: true
                            }, [
                                'ej_batches',
                                this.journalId,
                                batchKey
                            ]));
                            this.insertEntry(batchKey, row, row.seq);
                        }
                    });
                    workspace.db.prepare('UPDATE mw_privacy_journal_state SET journal_id=? WHERE id=1').run(this.journalId);
                }
                this.entries();
                this.assertNotBehind();
            });
            this.entries();
        } catch (e) {
            this.db.close();
            throw e;
        }
    }
    close() {
        this.db.close();
    }
    transaction(fn) {
        this.db.exec('BEGIN IMMEDIATE');
        try {
            const r = fn();
            this.db.exec('COMMIT');
            return r;
        } catch (e) {
            this.db.exec('ROLLBACK');
            throw e;
        }
    }
    metadata() {
        return this.db.prepare('SELECT * FROM ej_metadata WHERE id=1').get();
    }
    head() {
        const m = this.metadata();
        return {
            sequence: m.tip_seq,
            hash: m.tip_hash,
            journalId: m.journal_id
        };
    }
    assertNotBehind() {
        const state = this.w.db.prepare('SELECT * FROM mw_privacy_journal_state WHERE id=1').get(), head = this.head();
        if (state.journal_id !== head.journalId || head.sequence < state.last_applied_seq || head.sequence === state.last_applied_seq && head.hash !== state.last_applied_hash) throw new Error('erasure ledger is behind or differs from the application watermark');
        if (state.last_applied_seq > 0) {
            const prior = this.db.prepare('SELECT entry_hash FROM ej_entries WHERE seq=?').get(state.last_applied_seq);
            if (!prior || prior.entry_hash !== state.last_applied_hash) throw new Error('erasure ledger prefix differs from application watermark');
        }
        return {
            state,
            head
        };
    }
    targetKey(r) {
        return this.codec.fingerprint(canonical([
            'erasure-target',
            r.tenant,
            r.installation,
            r.module_id,
            r.record_id
        ]));
    }
    batchKey(a) {
        return this.codec.fingerprint(canonical([
            'erasure-batch',
            a.tenant,
            a.commandKey
        ]));
    }
    batch(a, payloadHash) {
        const key = this.batchKey(a), row = this.db.prepare('SELECT body FROM ej_batches WHERE batch_key=?').get(key);
        if (!row) return null;
        const b = this.codec.decode(row.body, [
            'ej_batches',
            this.journalId,
            key
        ]);
        if (b.payloadHash !== payloadHash) throw new Error('erasure command key conflict');
        return b;
    }
    insertEntry(batchKey, row, forcedSequence = null) {
        const before = this.head(), target = this.targetKey(row);
        const seq = forcedSequence ?? Number(this.db.prepare("INSERT INTO ej_entries(batch_key,target_key,previous_hash,entry_hash,body) VALUES(?,?,?,'','pending')").run(batchKey, target, before.hash).lastInsertRowid);
        const data = {
            ...tombstone({
                ...row,
                seq
            }),
            reviewedRevision: row.revision ?? 0,
            batchKey
        };
        const signature = this.codec.fingerprint(canonical([
            'erasure-entry-1',
            before.hash,
            data
        ]));
        const body = this.codec.encode(data, [
            'ej_entries',
            this.journalId,
            String(seq)
        ]);
        if (forcedSequence !== null) this.db.prepare('INSERT INTO ej_entries VALUES(?,?,?,?,?,?)').run(seq, batchKey, target, before.hash, signature, body);
        else this.db.prepare('UPDATE ej_entries SET entry_hash=?,body=? WHERE seq=?').run(signature, body, seq);
        this.db.prepare('UPDATE ej_metadata SET tip_seq=?,tip_hash=? WHERE id=1').run(seq, signature);
        return data;
    }
    appendIntent(a, records, payloadHash) {
        if (this.w.transactionMode !== 'write') throw new Error('erasure intent requires the application write lock');
        this.assertNotBehind();
        return this.transaction(()=>{
            const prior = this.batch(a, payloadHash);
            if (prior) return prior;
            const key = this.batchKey(a);
            this.db.prepare('INSERT INTO ej_batches VALUES(?,?)').run(key, this.codec.encode({
                pending: true
            }, [
                'ej_batches',
                this.journalId,
                key
            ]));
            const rows = records.map((r)=>this.insertEntry(key, {
                    ...r,
                    tenant: a.tenant,
                    installation: a.installationId,
                    erased_ms: this.w.now(),
                    request_ref: a.requestRef
                }));
            const result = {
                erasedRecords: rows.length,
                requestRef: a.requestRef,
                durableJournalSequence: this.head().sequence,
                scope: 'registered records and owned child data; external copies require coordinated erasure'
            }, batch = {
                payloadHash,
                tenant: a.tenant,
                installationId: a.installationId,
                commandKey: a.commandKey,
                actor: a.actor,
                result,
                rows
            };
            this.db.prepare('UPDATE ej_batches SET body=? WHERE batch_key=?').run(this.codec.encode(batch, [
                'ej_batches',
                this.journalId,
                key
            ]), key);
            return batch;
        });
    }
    entries() {
        let previous = '', sequence = 0;
        const items = [];
        for (const row of this.db.prepare('SELECT * FROM ej_entries ORDER BY seq').iterate()){
            const b = this.codec.decode(row.body, [
                'ej_entries',
                this.journalId,
                String(row.seq)
            ]);
            if (b.seq !== row.seq || b.batchKey !== row.batch_key || row.previous_hash !== previous || this.targetKey(b) !== row.target_key || row.entry_hash !== this.codec.fingerprint(canonical([
                'erasure-entry-1',
                previous,
                b
            ]))) throw new Error('erasure ledger chain integrity failure');
            items.push(b);
            previous = row.entry_hash;
            sequence = row.seq;
        }
        const head = this.head();
        if (head.sequence !== sequence || head.hash !== previous) throw new Error('erasure ledger watermark integrity failure');
        return items;
    }
    readSnapshot() {
        return this.transaction(()=>{
            this.assertNotBehind();
            const rows = this.entries(), head = this.head();
            const batches = this.db.prepare('SELECT * FROM ej_batches ORDER BY batch_key').all().map((r)=>this.codec.decode(r.body, [
                    'ej_batches',
                    this.journalId,
                    r.batch_key
                ])).filter((b)=>!b.legacy);
            return {
                rows,
                head,
                batches
            };
        });
    }
    exportJournal() {
        const snapshot = this.readSnapshot(), rows = snapshot.rows.map(tombstone), body = {
            format: 'gf-erasure-journal-1',
            instanceId: this.instanceId,
            journalId: this.journalId,
            exportedAtMs: this.w.now(),
            sequence: snapshot.head.sequence,
            rows
        };
        return {
            body,
            signature: this.codec.fingerprint(canonical(body))
        };
    }
    markApplied(h) {
        if (this.w.transactionMode !== 'write') throw new Error('journal watermark requires application transaction');
        this.w.db.prepare('UPDATE mw_privacy_journal_state SET journal_id=?,last_applied_seq=?,last_applied_hash=? WHERE id=1').run(this.journalId, h.sequence, h.hash);
    }
    rotateCodec(next) {
        if (!next?.encrypted || next.fingerprint('erasure-key-rotation') !== this.codec.fingerprint('erasure-key-rotation')) throw new Error('stable encrypted fingerprint key required');
        const old = this.codec;
        this.transaction(()=>{
            for (const row of this.db.prepare('SELECT seq,body FROM ej_entries').all())this.db.prepare('UPDATE ej_entries SET body=? WHERE seq=?').run(next.encode(old.decode(row.body, [
                'ej_entries',
                this.journalId,
                String(row.seq)
            ]), [
                'ej_entries',
                this.journalId,
                String(row.seq)
            ]), row.seq);
            for (const row of this.db.prepare('SELECT * FROM ej_batches').all())this.db.prepare('UPDATE ej_batches SET body=? WHERE batch_key=?').run(next.encode(old.decode(row.body, [
                'ej_batches',
                this.journalId,
                row.batch_key
            ]), [
                'ej_batches',
                this.journalId,
                row.batch_key
            ]), row.batch_key);
            this.db.prepare('UPDATE ej_metadata SET key_check=? WHERE id=1').run(next.encode({
                check: 'erasure-ledger-key-check'
            }, [
                'ej_metadata',
                this.journalId
            ]));
        });
        this.codec = next;
        this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);VACUUM;PRAGMA wal_checkpoint(TRUNCATE);');
        return {
            journalId: this.journalId,
            sequence: this.head().sequence,
            keyId: next.keyId
        };
    }
}
