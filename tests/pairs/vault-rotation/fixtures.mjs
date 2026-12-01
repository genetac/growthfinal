import {migratedD1,testBindings} from '../../helpers/migrated-d1.mjs';
import {randomBytes} from 'node:crypto';

export {migratedD1,testBindings};
export const newKey=()=>randomBytes(32).toString('base64url');
export function useKeys(current,previous=[]){
  testBindings.GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY=current;
  testBindings.GROWTH_OS_CREDENTIAL_ENCRYPTION_PREVIOUS_KEYS=previous.join(',');
}

const b64u=bytes=>Buffer.from(bytes).toString('base64url');
/** A value as the vault wrote it before key ids existed (v1, no bound header). */
export async function legacyValue(key,clear){
  const raw=Buffer.from(key,'base64url');
  const cryptoKey=await crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['encrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const sealed=await crypto.subtle.encrypt({name:'AES-GCM',iv},cryptoKey,new TextEncoder().encode(clear));
  return `v1.${b64u(iv)}.${b64u(new Uint8Array(sealed))}`;
}

const at='2026-12-01T10:00:00.000Z';
/** One stored value in each of three different vault tables. */
export function storeValues(shim,{integration,ai,webhook}){
  shim.sqlite.prepare("INSERT INTO workspace_integration_credentials (id,workspace_id,provider_id,secret_encrypted,status,updated_by,updated_at) VALUES ('ic1','ws','google-places',?,'saved','owner',?)").run(integration,at);
  shim.sqlite.prepare("INSERT INTO ai_provider_connections (id,workspace_id,provider_id,model,secret_encrypted,created_at,updated_at) VALUES ('ai1','ws','openai','m',?,?,?)").run(ai,at,at);
  shim.sqlite.prepare("INSERT INTO webhook_subscriptions (id,workspace_id,name,endpoint_url,secret_encrypted,secret_fingerprint,created_by,created_at,updated_at) VALUES ('wh1','ws','Hook','https://hooks.example/x',?,'fp','owner',?,?)").run(webhook,at,at);
}
export const stored=(shim,table,id)=>shim.sqlite.prepare(`SELECT secret_encrypted AS v FROM ${table} WHERE id=?`).get(id).v;
