import { runtimeValue } from "./runtime";

/**
 * Credential vault: AES-256-GCM with a key ring.
 *
 * - `GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY` is the current key. New values are
 *   written as `v2.<key id>.<iv>.<ciphertext>`, with `v2.<key id>` bound as
 *   additional authenticated data so the header cannot be swapped.
 * - `GROWTH_OS_CREDENTIAL_ENCRYPTION_PREVIOUS_KEYS` (comma-separated, optional)
 *   holds retired keys that may still decrypt older values.
 * - Values written before key ids (`v1.<iv>.<ciphertext>`) are tried against
 *   the current key, then each previous key.
 *
 * Rotation: put the old key in PREVIOUS_KEYS, set a new current key, run the
 * re-encryption (`rotateCredential` per value, see lib/credential-rotation.ts),
 * then remove the old key once nothing reports it.
 */

type VaultKey = { id: string; key: CryptoKey };

function bytesToBase64Url(bytes: Uint8Array) {
  let value = "";
  for (const byte of bytes) value += String.fromCharCode(byte);
  return btoa(value)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/g, "");
}

function base64UrlToBytes(value: string) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const decoded = atob(padded);
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}

function keyBytes(encoded: string, label: string) {
  let bytes: Uint8Array;
  try {
    bytes = base64UrlToBytes(encoded);
  } catch {
    throw new Error(`The Growth OS ${label} must be a base64 or base64url-encoded 32-byte key.`);
  }
  if (bytes.byteLength !== 32) {
    throw new Error(`The Growth OS ${label} must decode to exactly 32 bytes.`);
  }
  return bytes;
}

/** A short public identifier for a key: never reveals key material. */
export async function vaultKeyId(bytes: Uint8Array) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new Uint8Array([...new TextEncoder().encode("growth-os-vault-key-id|"), ...bytes]),
  );
  return Array.from(new Uint8Array(digest).slice(0, 4))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function importKey(bytes: Uint8Array): Promise<VaultKey> {
  return {
    id: await vaultKeyId(bytes),
    key: await crypto.subtle.importKey("raw", Uint8Array.from(bytes).buffer, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]),
  };
}

async function currentKey(): Promise<VaultKey> {
  const encoded = runtimeValue("GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY");
  if (!encoded) {
    throw new Error(
      "Growth OS credential storage is not initialized. Restart the local launcher or configure the hosted credential-encryption key.",
    );
  }
  return importKey(keyBytes(encoded, "credential-encryption key"));
}

async function previousKeys(): Promise<VaultKey[]> {
  const list = runtimeValue("GROWTH_OS_CREDENTIAL_ENCRYPTION_PREVIOUS_KEYS")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  return Promise.all(list.map((encoded) => importKey(keyBytes(encoded, "previous credential-encryption key"))));
}

/** Ids of the current and retired keys, for status screens. No key material. */
export async function vaultKeyRing() {
  const [current, previous] = await Promise.all([currentKey(), previousKeys()]);
  return { current: current.id, previous: previous.map((key) => key.id).filter((id) => id !== current.id) };
}

export async function credentialFingerprint(value: string) {
  if (!value) return "";
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 24);
}

export async function encryptCredential(value: string) {
  if (!value) return "";
  const key = await currentKey();
  const header = `v2.${key.id}`;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(header) },
    key.key,
    new TextEncoder().encode(value),
  );
  return `${header}.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(encrypted))}`;
}

/** The key id a stored value was written with: `legacy` for v1 values, "" when unreadable. */
export function credentialKeyId(value: string) {
  if (/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) return "legacy";
  const match = /^v2\.([0-9a-f]{8})\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.exec(value);
  return match ? match[1] : "";
}

/** Matches any value this vault writes; for token-shaped inputs such as status links. */
export const VAULT_TOKEN_PATTERN = /^(?:v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|v2\.[0-9a-f]{8}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/;

async function tryDecrypt(key: CryptoKey, iv: string, encrypted: string, header?: string) {
  const clear = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64UrlToBytes(iv), ...(header ? { additionalData: new TextEncoder().encode(header) } : {}) },
    key,
    base64UrlToBytes(encrypted),
  );
  return new TextDecoder().decode(clear);
}

export async function decryptCredential(value: string) {
  if (!value) return "";
  const parts = value.split(".");
  const keys = [await currentKey(), ...(await previousKeys())];
  if (parts[0] === "v2" && parts.length === 4 && /^[0-9a-f]{8}$/.test(parts[1])) {
    const key = keys.find((candidate) => candidate.id === parts[1]);
    if (!key) {
      throw new Error(
        "The saved credential was encrypted with a key that is no longer configured. Add that key to the previous keys or save the connection again.",
      );
    }
    try {
      return await tryDecrypt(key.key, parts[2], parts[3], `v2.${parts[1]}`);
    } catch {
      throw new Error("The saved credential cannot be decrypted. It may have been altered; save the connection again.");
    }
  }
  if (parts[0] === "v1" && parts.length === 3 && parts[1] && parts[2]) {
    for (const key of keys) {
      try {
        return await tryDecrypt(key.key, parts[1], parts[2]);
      } catch {
        // try the next key
      }
    }
    throw new Error(
      "The saved AI credential cannot be decrypted. Restore the original Growth OS encryption key or save the connection again.",
    );
  }
  throw new Error("The saved AI credential is unreadable. Save the connection again.");
}

/** True when the value is not written with the current key. */
export async function credentialNeedsRotation(value: string) {
  if (!value) return false;
  return credentialKeyId(value) !== (await currentKey()).id;
}

/** Re-encrypt a stored value with the current key; unchanged when already current. */
export async function rotateCredential(value: string) {
  if (!(await credentialNeedsRotation(value))) return value;
  return encryptCredential(await decryptCredential(value));
}
