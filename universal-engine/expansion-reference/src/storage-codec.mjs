import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { canonical, identifier, object } from './validation.mjs';
export const plainCodec = Object.freeze({
    encrypted: false,
    keyId: 'plain',
    encode: (v)=>JSON.stringify(v),
    decode: (s)=>{
        const v = JSON.parse(s);
        if (v?.format === 'gf-envelope-1') throw new Error('encrypted storage requires its keyring');
        return v;
    },
    fingerprint: (s)=>createHash('sha256').update(s).digest('hex')
});
function keyBytes(key) {
    if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('32-byte key required');
    return Buffer.from(key);
}
function bytes(s, length) {
    if (typeof s !== 'string' || !s || !/^[A-Za-z0-9_-]+$/.test(s)) throw new Error('invalid envelope');
    const b = Buffer.from(s, 'base64url');
    if (b.toString('base64url') !== s || length && b.length !== length) throw new Error('invalid envelope');
    return b;
}
export function createEncryptedCodec({ keyId, keys, fingerprintKey }) {
    identifier(keyId, 'keyId');
    object(keys, 'keys');
    const ring = new Map(Object.entries(keys).map(([id, key])=>[
            identifier(id),
            keyBytes(key)
        ]));
    if (!ring.has(keyId)) throw new Error('active encryption key absent');
    const fp = keyBytes(fingerprintKey);
    return Object.freeze({
        encrypted: true,
        keyId,
        encode (value, scope) {
            const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', ring.get(keyId), iv);
            cipher.setAAD(Buffer.from(canonical(scope)));
            const ciphertext = Buffer.concat([
                cipher.update(JSON.stringify(value), 'utf8'),
                cipher.final()
            ]);
            return JSON.stringify({
                format: 'gf-envelope-1',
                keyId,
                iv: iv.toString('base64url'),
                tag: cipher.getAuthTag().toString('base64url'),
                data: ciphertext.toString('base64url')
            });
        },
        decode (value, scope) {
            const e = JSON.parse(value);
            if (!e || e.format !== 'gf-envelope-1' || !ring.has(e.keyId)) throw new Error('encrypted storage key unavailable');
            const cipher = createDecipheriv('aes-256-gcm', ring.get(e.keyId), bytes(e.iv, 12));
            cipher.setAAD(Buffer.from(canonical(scope)));
            cipher.setAuthTag(bytes(e.tag, 16));
            return JSON.parse(Buffer.concat([
                cipher.update(bytes(e.data)),
                cipher.final()
            ]).toString('utf8'));
        },
        fingerprint: (s)=>createHmac('sha256', fp).update(s).digest('hex')
    });
}
export function storageScope(table, ...identities) {
    return [
        table,
        ...identities
    ];
}
