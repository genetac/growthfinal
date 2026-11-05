import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, chmodSync, openSync, fsyncSync, closeSync, linkSync, unlinkSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { ModuleWorkspace } from './module-workspace.mjs';
import { PrivacyService } from './privacy-service.mjs';
import { validateProtectedStorage } from './storage-maintenance.mjs';
import { canonical, identifier, whole } from './validation.mjs';
const magic = Buffer.from('GFBK001\n');
const maxBytes = 256 * 1024 * 1024;
const sha = (b)=>createHash('sha256').update(b).digest('hex');
function key(k) {
    if (!Buffer.isBuffer(k) || k.length !== 32) throw new Error('32-byte independent backup key required');
    return k;
}
function atomicNew(path, data) {
    path = resolve(path);
    if (existsSync(path)) throw new Error('backup/restore destination already exists');
    const dir = mkdtempSync(join(dirname(path), '.gf-stage-'));
    try {
        const staged = join(dir, 'artifact');
        writeFileSync(staged, data, {
            mode: 0o600,
            flag: 'wx'
        });
        // Flushing needs a writable handle on Windows (FlushFileBuffers); read-write works on every platform.
        const fd = openSync(staged, 'r+');
        try {
            fsyncSync(fd);
        } finally{
            closeSync(fd);
        }
        linkSync(staged, path);
        // Windows has no directory sync (NTFS journals metadata); POSIX keeps the durable link guarantee. Repair 2026-11-05.
        if (process.platform !== 'win32') {
            const parent = openSync(dirname(path), 'r');
            try {
                fsyncSync(parent);
            } finally{
                closeSync(parent);
            }
        }
    } finally{
        rmSync(dir, {
            recursive: true,
            force: true
        });
    }
    return path;
}
export function backupWorkspace({ workspace, destination, backupKey, keyId }) {
    key(backupKey);
    identifier(keyId);
    if (!workspace.codec.encrypted) throw new Error('backup requires encrypted application storage');
    if (workspace.transactionMode) throw new Error('backup cannot run inside an application transaction');
    const temp = mkdtempSync(join(dirname(resolve(destination)), '.gf-snapshot-'));
    try {
        const snapshot = join(temp, 'snapshot.sqlite');
        workspace.db.prepare('VACUUM INTO ?').run(snapshot);
        chmodSync(snapshot, 0o600);
        if (statSync(snapshot).size > maxBytes) throw new Error('backup size limit exceeded; use a reviewed streaming backup adapter');
        const data = readFileSync(snapshot);
        const inspect = new ModuleWorkspace(snapshot, {
            codec: workspace.codec,
            clock: workspace.clock
        });
        let header;
        try {
            validateProtectedStorage(inspect);
            header = {
                format: 'gf-backup-1',
                keyId,
                createdAtMs: workspace.now(),
                snapshotSha256: sha(data),
                instanceId: inspect.db.prepare('SELECT instance_id FROM mw_instance WHERE id=1').get().instance_id,
                schemaVersion: inspect.db.prepare('SELECT version FROM mw_schema WHERE id=1').get().version,
                erasureSequence: inspect.db.prepare('SELECT COALESCE(MAX(seq),0) AS n FROM mw_tombstones').get().n
            };
        } finally{
            inspect.close();
        }
        const meta = Buffer.from(canonical(header)), length = Buffer.alloc(4);
        length.writeUInt32BE(meta.length);
        const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', backupKey, iv);
        cipher.setAAD(Buffer.concat([
            magic,
            length,
            meta
        ]));
        const encrypted = Buffer.concat([
            cipher.update(data),
            cipher.final()
        ]);
        const path = atomicNew(destination, Buffer.concat([
            magic,
            length,
            meta,
            iv,
            cipher.getAuthTag(),
            encrypted
        ]));
        return {
            path,
            ...header,
            encryptedBytes: encrypted.length
        };
    } finally{
        rmSync(temp, {
            recursive: true,
            force: true
        });
    }
}
export function restoreWorkspace({ source, destination, backupKey, codec, erasureJournal, minimumErasureSequence }) {
    key(backupKey);
    if (!codec?.encrypted) throw new Error('restore requires application encryption keyring');
    if (!erasureJournal) throw new Error('current signed erasure journal is required');
    whole(minimumErasureSequence, 'minimumErasureSequence', 0, Number.MAX_SAFE_INTEGER);
    if (existsSync(destination)) throw new Error('restore destination already exists');
    if (statSync(source).size > maxBytes + 8192) throw new Error('backup size limit exceeded');
    const raw = readFileSync(source);
    if (raw.length < 40 || !raw.subarray(0, 8).equals(magic)) throw new Error('invalid backup format');
    const n = raw.readUInt32BE(8);
    if (n < 2 || n > 4096 || raw.length < 12 + n + 29) throw new Error('invalid backup header');
    const header = JSON.parse(raw.subarray(12, 12 + n).toString('utf8'));
    if (header.format !== 'gf-backup-1' || ![
        2,
        3
    ].includes(header.schemaVersion) || minimumErasureSequence < header.erasureSequence) throw new Error('backup version or erasure sequence mismatch');
    const iv = raw.subarray(12 + n, 24 + n), tag = raw.subarray(24 + n, 40 + n), cipher = createDecipheriv('aes-256-gcm', backupKey, iv);
    cipher.setAAD(raw.subarray(0, 12 + n));
    cipher.setAuthTag(tag);
    const data = Buffer.concat([
        cipher.update(raw.subarray(40 + n)),
        cipher.final()
    ]);
    if (sha(data) !== header.snapshotSha256) throw new Error('backup digest mismatch');
    const dir = mkdtempSync(join(dirname(resolve(destination)), '.gf-restore-'));
    try {
        const path = join(dir, 'restored.sqlite');
        writeFileSync(path, data, {
            mode: 0o600,
            flag: 'wx'
        });
        const w = new ModuleWorkspace(path, {
            codec
        });
        let applied;
        try {
            if (w.db.prepare('SELECT instance_id FROM mw_instance WHERE id=1').get().instance_id !== header.instanceId) throw new Error('backup instance mismatch');
            if (w.db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' || w.db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('restored database integrity failed');
            validateProtectedStorage(w);
            applied = new PrivacyService(w).applyErasureJournal(erasureJournal, {
                minimumSequence: minimumErasureSequence
            });
            w.tx(()=>{
                w.db.exec('UPDATE mw_tokens SET revoked=1');
                for (const r of w.db.prepare('SELECT tenant,id FROM mw_installations').all())w.event({
                    tenant: r.tenant,
                    installationId: r.id,
                    actor: 'restore-operator'
                }, 'workspace.restored', 'workspace', 'restore', 1);
            });
            w.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
        } finally{
            w.close();
        }
        const result = atomicNew(destination, readFileSync(path));
        return {
            path: result,
            instanceId: header.instanceId,
            erasureSequence: applied.sequence,
            credentialsRevoked: true
        };
    } finally{
        rmSync(dir, {
            recursive: true,
            force: true
        });
    }
}
