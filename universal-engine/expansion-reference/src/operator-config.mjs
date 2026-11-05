import { readFileSync, lstatSync, writeFileSync } from 'node:fs';
import { resolve, isAbsolute } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createEncryptedCodec } from './storage-codec.mjs';
import { fields, v } from './validation.mjs';
function privateFile(path) {
    if (!isAbsolute(path)) throw new Error('absolute file path required');
    const s = lstatSync(path);
    if (!s.isFile() || s.isSymbolicLink()) throw new Error('regular private file required');
    if (process.platform !== 'win32' && s.mode & 0o077) throw new Error('secret file permissions must be 0600 or stricter');
    return readFileSync(path);
}
function decodeKey(s) {
    if (typeof s !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(s)) throw new Error('invalid base64 key');
    const b = Buffer.from(s, 'base64');
    if (b.length !== 32 || b.toString('base64') !== s) throw new Error('invalid key bytes');
    return b;
}
export function loadCodec(path) {
    const c = JSON.parse(privateFile(path).toString('utf8'));
    fields(c, {
        activeKeyId: v.id,
        keys: (x)=>{
            if (!x || Object.getPrototypeOf(x) !== Object.prototype) throw new Error('keyring required');
        },
        fingerprintKey: (x)=>decodeKey(x)
    });
    return createEncryptedCodec({
        keyId: c.activeKeyId,
        keys: Object.fromEntries(Object.entries(c.keys).map(([id, key])=>[
                id,
                decodeKey(key)
            ])),
        fingerprintKey: decodeKey(c.fingerprintKey)
    });
}
export function createKeyfile(path) {
    if (!isAbsolute(path)) throw new Error('absolute output path required');
    const c = {
        activeKeyId: 'key1',
        keys: {
            key1: randomBytes(32).toString('base64')
        },
        fingerprintKey: randomBytes(32).toString('base64')
    };
    writeFileSync(path, JSON.stringify(c, null, 2) + '\n', {
        flag: 'wx',
        mode: 0o600
    });
    return {
        keyFile: path
    };
}
export function createBackupKey(path) {
    if (!isAbsolute(path)) throw new Error('absolute output path required');
    writeFileSync(path, randomBytes(32), {
        flag: 'wx',
        mode: 0o600
    });
    return {
        backupKeyFile: path
    };
}
export function loadBackupKey(path) {
    const key = privateFile(path);
    if (key.length !== 32) throw new Error('backup key file must contain exactly 32 raw bytes');
    return key;
}
export function writePrivateJson(path, value) {
    if (!isAbsolute(path)) throw new Error('absolute output path required');
    writeFileSync(path, JSON.stringify(value, null, 2) + '\n', {
        flag: 'wx',
        mode: 0o600
    });
    return path;
}
