import { runtimeValue } from "./runtime";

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

async function vaultKey() {
  const encoded = runtimeValue("GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY");
  if (!encoded) {
    throw new Error(
      "Growth OS credential storage is not initialized. Restart the local launcher or configure the hosted credential-encryption key.",
    );
  }
  let bytes: Uint8Array;
  try {
    bytes = base64UrlToBytes(encoded);
  } catch {
    throw new Error(
      "The Growth OS credential-encryption key must be a base64 or base64url-encoded 32-byte key.",
    );
  }
  if (bytes.byteLength !== 32) {
    throw new Error(
      "The Growth OS credential-encryption key must decode to exactly 32 bytes.",
    );
  }
  return crypto.subtle.importKey(
    "raw",
    Uint8Array.from(bytes).buffer,
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"],
  );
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
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await vaultKey(),
    new TextEncoder().encode(value),
  );
  return `v1.${bytesToBase64Url(iv)}.${bytesToBase64Url(
    new Uint8Array(encrypted),
  )}`;
}

export async function decryptCredential(value: string) {
  if (!value) return "";
  const [version, iv, encrypted] = value.split(".");
  if (version !== "v1" || !iv || !encrypted) {
    throw new Error("The saved AI credential is unreadable. Save the connection again.");
  }
  try {
    const clear = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64UrlToBytes(iv) },
      await vaultKey(),
      base64UrlToBytes(encrypted),
    );
    return new TextDecoder().decode(clear);
  } catch {
    throw new Error(
      "The saved AI credential cannot be decrypted. Restore the original Growth OS encryption key or save the connection again.",
    );
  }
}
