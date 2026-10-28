// A signed program configuration. Growth OS (the agency side) writes it, the client kit imports it
// offline. The signature is Ed25519: the kit holds only the public key, so a stolen kit cannot forge
// a configuration. Canonical JSON (sorted keys, no whitespace) is what is hashed and signed.

import { validateProgram, type ProgramConfig } from './program.ts';
import { validateThresholds, type SegmentThresholds } from './segments.ts';
import type { RegulatedConfirmation } from './program.ts';
import { COVERAGE_STATUSES, type ProviderTask } from './coverage.ts';

export const CONFIG_SCHEMA = 1;

export interface EngagementConfigPayload {
  schema: 1;
  kind: 'engagement-config';
  issuedAt: string;
  /** Ids only. No customer or contact data ever travels in a configuration. */
  source: { intakeId: string; blueprintId: string; version: number };
  businessType: string;
  programs: ProgramConfig[];
  segments: SegmentThresholds;
  /** Extra words, added to the built-in list, that mark a menu item or reward as alcohol or tobacco. */
  restrictedKeywords: string[];
  regulatedConfirmation: RegulatedConfirmation | null;
  /**
   * Optional (added with coverage map v1): the map version the file was written against and provider tasks the operator
   * recorded for this client. Files without it stay valid; the kit then computes coverage from the business type alone.
   */
  coverage?: { version: number; providerTasks: ProviderTask[] };
}

export interface SignedEnvelope {
  alg: 'Ed25519';
  /** First 16 hex characters of SHA-256 over the raw public key: tells a kit which key signed it. */
  keyId: string;
  payload: EngagementConfigPayload;
  /** SHA-256 over canonicalJson(payload), hex. */
  payloadSha256: string;
  /** Base64url Ed25519 signature over the canonical payload bytes. */
  signature: string;
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('canonicalJson: non-finite number');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj).filter((k) => obj[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const b64url = (b: ArrayBuffer | Uint8Array) => {
  const bytes = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = '';
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const fromB64url = (s: string): Uint8Array => {
  const pad = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
export const sha256Hex = async (text: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));

/** PKCS#8 wrapper for a 32-byte Ed25519 seed. */
const PKCS8_PREFIX = Uint8Array.from([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20]);
export async function keypairFromSeed(seed: Uint8Array): Promise<{ privateKey: CryptoKey; publicKeyRaw: Uint8Array; keyId: string }> {
  if (seed.length !== 32) throw new Error('seed must be 32 bytes');
  const pkcs8 = new Uint8Array(new ArrayBuffer(PKCS8_PREFIX.length + 32));
  pkcs8.set(PKCS8_PREFIX);
  pkcs8.set(seed, PKCS8_PREFIX.length);
  const privateKey = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'Ed25519' }, true, ['sign']);
  const jwk = await crypto.subtle.exportKey('jwk', privateKey);
  const publicKeyRaw = fromB64url(String(jwk.x));
  return { privateKey, publicKeyRaw, keyId: await keyIdOf(publicKeyRaw) };
}

export async function keyIdOf(publicKeyRaw: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new Uint8Array(publicKeyRaw));
  return hex(d).slice(0, 16);
}

export async function signEnvelope(payload: EngagementConfigPayload, seed: Uint8Array): Promise<SignedEnvelope> {
  const { privateKey, publicKeyRaw } = await keypairFromSeed(seed);
  const canonical = canonicalJson(payload);
  const sig = await crypto.subtle.sign({ name: 'Ed25519' }, privateKey, enc.encode(canonical));
  return { alg: 'Ed25519', keyId: await keyIdOf(publicKeyRaw), payload, payloadSha256: await sha256Hex(canonical), signature: b64url(sig) };
}

export type VerifyFailure = 'bad_shape' | 'unknown_key' | 'hash_mismatch' | 'bad_signature' | 'invalid_config';

/** Check an envelope against the kit's public key, then validate what it carries. Errors are paths, never the payload. */
export async function verifyEnvelope(env: unknown, publicKeyRaw: Uint8Array): Promise<{ ok: true; payload: EngagementConfigPayload } | { ok: false; failure: VerifyFailure; errors: string[] }> {
  const e = env as Partial<SignedEnvelope> | null;
  if (!e || typeof e !== 'object' || e.alg !== 'Ed25519' || typeof e.signature !== 'string' || typeof e.payloadSha256 !== 'string' || typeof e.keyId !== 'string' || !e.payload || typeof e.payload !== 'object')
    return { ok: false, failure: 'bad_shape', errors: ['envelope: expected alg, keyId, payload, payloadSha256, signature'] };
  if (e.keyId !== (await keyIdOf(publicKeyRaw))) return { ok: false, failure: 'unknown_key', errors: ['keyId: this configuration was not signed by the key this site trusts'] };
  const canonical = canonicalJson(e.payload);
  if ((await sha256Hex(canonical)) !== e.payloadSha256) return { ok: false, failure: 'hash_mismatch', errors: ['payloadSha256: the content differs from what was signed'] };
  let good = false;
  try {
    const key = await crypto.subtle.importKey('raw', new Uint8Array(publicKeyRaw), { name: 'Ed25519' }, false, ['verify']);
    good = await crypto.subtle.verify({ name: 'Ed25519' }, key, new Uint8Array(fromB64url(e.signature)), enc.encode(canonical));
  } catch { good = false; }
  if (!good) return { ok: false, failure: 'bad_signature', errors: ['signature: does not match'] };
  const errors = validateConfigPayload(e.payload);
  return errors.length ? { ok: false, failure: 'invalid_config', errors } : { ok: true, payload: e.payload };
}

/** Everything wrong with a configuration payload, as "path: message". */
export function validateConfigPayload(p: EngagementConfigPayload): string[] {
  const out: string[] = [];
  if (p.schema !== CONFIG_SCHEMA) out.push('schema: must be 1');
  if (p.kind !== 'engagement-config') out.push('kind: must be engagement-config');
  if (Number.isNaN(Date.parse(p.issuedAt))) out.push('issuedAt: not a date');
  if (!p.source || !p.source.blueprintId || !Number.isInteger(p.source.version) || p.source.version < 1) out.push('source: blueprintId and a version ≥ 1 are required');
  if (!Array.isArray(p.programs) || p.programs.length === 0 || p.programs.length > 4) out.push('programs: 1 to 4 programs');
  else p.programs.forEach((prog, i) => { for (const m of validateProgram(prog)) out.push(`programs[${i}].${m}`); });
  if (new Set((p.programs ?? []).map((x) => x.key)).size !== (p.programs ?? []).length) out.push('programs: keys must be unique');
  if (!p.segments) out.push('segments: required'); else for (const m of validateThresholds(p.segments)) out.push(`segments: ${m}`);
  if (!Array.isArray(p.restrictedKeywords) || p.restrictedKeywords.length > 100 || p.restrictedKeywords.some((k) => typeof k !== 'string' || k.length < 2 || k.length > 40)) out.push('restrictedKeywords: up to 100 words of 2-40 characters');
  const health = (p.programs ?? []).some((x) => x.businessType === 'health' && x.status === 'active');
  if (health && !p.regulatedConfirmation) out.push('regulatedConfirmation: required for an active health program');
  if (p.coverage !== undefined) {
    const c = p.coverage;
    if (!c || !Number.isInteger(c.version) || c.version < 1) out.push('coverage.version: whole number ≥ 1');
    if (!c || !Array.isArray(c.providerTasks) || c.providerTasks.length > 100 || c.providerTasks.some((t) => !t || typeof t.feature !== 'string' || !t.feature || typeof t.task !== 'string' || t.task.length < 3 || t.task.length > 500 || (t.price !== null && typeof t.price !== 'string')))
      out.push('coverage.providerTasks: up to 100 tasks with a feature, a task of 3-500 characters and a price or null');
  }
  void COVERAGE_STATUSES;
  return out;
}
