// Maps SEO Scanner v9.5.9.0 — protected BYOK provider connection route.
// Plaintext provider credentials exist only for this request, are encrypted with
// an Edge Function secret, then persisted as ciphertext. Browser roles never
// read the provider_connections table and Chrome storage is never used.
//
// B0 fixes applied:
//   §C.2.9  `validate` action renamed to `verify-storage-envelope`. The old
//           name is accepted as a deprecated alias so the existing UI does not
//           break before the side panel ships the new label. The response
//           message explicitly says no licensed provider request was made.
//   §C.2.11 CORS `*` replaced with extension-origin pinning. Reads
//           `EXTENSION_ID` and optional `ALLOWED_DEV_ORIGINS` from env.

import { createClient } from 'npm:@supabase/supabase-js@2';

// --- CORS hardening (B0 §C.2.11) ---------------------------------------
// The extension ID is pinned via the `key` field in manifest.json, so it's
// stable across installs. We read it from env so the same function can serve
// staging and production. ALLOWED_DEV_ORIGINS is a comma-separated list of
// additional origins for local development with unpacked extensions.
const EXTENSION_ID = Deno.env.get('EXTENSION_ID') || '';
const ALLOWED_DEV_ORIGINS = (Deno.env.get('ALLOWED_DEV_ORIGINS') || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

function corsHeadersFor(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') || '';
  const allowed = new Set<string>([
    ...(EXTENSION_ID ? [`chrome-extension://${EXTENSION_ID}`] : []),
    ...ALLOWED_DEV_ORIGINS,
  ]);
  const allow = allowed.has(origin) ? origin : '';
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Vary': 'Origin',
  };
  if (allow) headers['Access-Control-Allow-Origin'] = allow;
  return headers;
}

const MAX_BODY_BYTES = 48_000;
const providerCapabilities: Record<string, readonly string[]> = {
  dataforseo: ['backlinks', 'serp', 'keywords', 'localMarket', 'aiVisibility'],
  ahrefs: ['backlinks', 'serp', 'keywords'],
  semrush: ['backlinks', 'serp', 'keywords'],
  moz: ['backlinks'],
  serpapi: ['serp'],
  valueserp: ['serp'],
};
const supportedProviders = new Set(Object.keys(providerCapabilities));
const providerLabel = (provider: string) => ({ dataforseo:'DataForSEO', ahrefs:'Ahrefs', semrush:'Semrush', moz:'Moz', serpapi:'SerpAPI', valueserp:'ValueSERP' }[provider] || provider);

function json(status: number, body: unknown, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type':'application/json; charset=utf-8' } });
}
function text(value: unknown, max = 200) { return String(value ?? '').trim().slice(0, max); }
function uuid(value: unknown) { return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); }
function number(value: unknown, fallback = 0) { const parsed = Math.floor(Number(value)); return Number.isFinite(parsed) ? Math.min(Math.max(parsed, 0), 100_000_000) : fallback; }
function base64(bytes: Uint8Array) { let out = ''; for (const part of bytes) out += String.fromCharCode(part); return btoa(out); }

async function encryptPayload(secret: string, payload: Record<string, unknown>) {
  const raw = new TextEncoder().encode(secret);
  const digest = await crypto.subtle.digest('SHA-256', raw);
  const key = await crypto.subtle.importKey('raw', digest, { name:'AES-GCM' }, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(payload));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name:'AES-GCM', iv }, key, data));
  return { ciphertext:base64(ciphertext), iv:base64(iv) };
}
function normalizeModules(provider: string, value: unknown) {
  const source = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const allowed = new Set(providerCapabilities[provider] || []);
  return {
    backlinks: allowed.has('backlinks') && Boolean(source.backlinks),
    serp: allowed.has('serp') && Boolean(source.serp),
    keywords: allowed.has('keywords') && Boolean(source.keywords),
    localMarket: allowed.has('localMarket') && Boolean(source.localMarket),
    aiVisibility: allowed.has('aiVisibility') && Boolean(source.aiVisibility)
  };
}
function sanitizeConnection(entry: Record<string, unknown>) {
  const provider = String(entry?.provider || '').toLowerCase();
  return { ...entry, capabilities:providerCapabilities[provider] || [] };
}

Deno.serve(async (req) => {
  const corsHeaders = corsHeadersFor(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { ok:false, error:'Use POST.' }, corsHeaders);
  try {
    if (Number(req.headers.get('content-length') || 0) > MAX_BODY_BYTES) return json(413, { ok:false, error:'Provider connection payload is too large.' }, corsHeaders);
    const authorization = req.headers.get('authorization') || '';
    if (!authorization.toLowerCase().startsWith('bearer ')) return json(401, { ok:false, error:'Sign in to the Cloud Vault first.' }, corsHeaders);
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const publishableKey = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_SECRET_KEY');
    if (!supabaseUrl || !publishableKey || !serviceRoleKey) return json(500, { ok:false, error:'Server configuration is incomplete. Deploy from a Supabase project with Edge Function service credentials.' }, corsHeaders);

    const userClient = createClient(supabaseUrl, publishableKey, { global:{ headers:{ Authorization:authorization } }, auth:{ persistSession:false, autoRefreshToken:false, detectSessionInUrl:false } });
    const adminClient = createClient(supabaseUrl, serviceRoleKey, { auth:{ persistSession:false, autoRefreshToken:false, detectSessionInUrl:false } });
    const { data:userData, error:userError } = await userClient.auth.getUser();
    if (userError || !userData.user) return json(401, { ok:false, error:'Session is not valid. Sign in again.' }, corsHeaders);

    const body = await req.json();
    const action = text(body?.action, 40).toLowerCase();
    const workspaceId = uuid(body?.workspaceId) ? body.workspaceId : null;
    if (!workspaceId) return json(400, { ok:false, error:'Back up once first so the Cloud Vault workspace exists.' }, corsHeaders);

    // User-JWT RPC enforces workspace membership before service-role helpers run.
    const { error:membershipError } = await userClient.rpc('v821_get_workspace_manifest', { p_workspace_id:workspaceId });
    if (membershipError) return json(403, { ok:false, error:'Workspace membership could not be verified.' }, corsHeaders);
    const list = async () => {
      const { data, error } = await userClient.rpc('v900_list_provider_connections', { p_workspace_id:workspaceId });
      if (error) throw new Error(error.message);
      return (Array.isArray(data) ? data : []).map((entry) => sanitizeConnection(entry as Record<string, unknown>));
    };

    if (action === 'list') return json(200, { ok:true, connections:await list() }, corsHeaders);
    if (action === 'health') return json(200, { ok:true, protectedStorageConfigured:Boolean(Deno.env.get('PROVIDER_CONNECTION_ENCRYPTION_KEY')), liveAdaptersEnabled:true, liveAdapters:['dataforseo'] }, corsHeaders);

    const provider = text(body?.provider || body?.connection?.provider, 40).toLowerCase();
    if (!supportedProviders.has(provider)) return json(400, { ok:false, error:'Choose DataForSEO, Ahrefs, Semrush, Moz, SerpAPI, or ValueSERP.' }, corsHeaders);

    if (action === 'save') {
      const connection = body?.connection && typeof body.connection === 'object' ? body.connection as Record<string, unknown> : {};
      const credential = text(connection.secret, 4_000);
      if (!credential) return json(400, { ok:false, error:'Provider credential is required.' }, corsHeaders);
      const login = text(connection.login, 240);
      if (provider === 'dataforseo' && !login) return json(400, { ok:false, error:'DataForSEO API login is required.' }, corsHeaders);
      const encryptionSecret = Deno.env.get('PROVIDER_CONNECTION_ENCRYPTION_KEY');
      if (!encryptionSecret || encryptionSecret.length < 24) return json(503, { ok:false, error:'Protected provider storage is not configured. Run the Phase A Cloud Setup Helper again and enable the provider-encryption secret.' }, corsHeaders);
      const envelope = await encryptPayload(encryptionSecret, provider === 'dataforseo' ? { login, password:credential } : { apiKey:credential });
      const { error } = await adminClient.rpc('v900_upsert_provider_connection_service', {
        p_workspace_id:workspaceId,
        p_actor_id:userData.user.id,
        p_provider:provider,
        p_label:text(connection.label, 80) || null,
        p_auth_kind:provider === 'dataforseo' ? 'basic' : 'api-key',
        p_secret_ciphertext:envelope.ciphertext,
        p_secret_iv:envelope.iv,
        p_secret_key_version:'phase-a-v1',
        p_allowed_modules:normalizeModules(provider, connection.allowedModules),
        p_monthly_budget_units:number(connection.monthlyBudgetUnits, 0),
        p_per_run_budget_units:0
      });
      if (error) return json(400, { ok:false, error:error.message }, corsHeaders);
      return json(200, { ok:true, connections:await list() }, corsHeaders);
    }

    // --- C.2.9 fix -------------------------------------------------------
    // The new canonical action name is `verify-storage-envelope`. The old
    // name `validate` is accepted as a deprecated alias so the existing UI
    // does not break before the side panel ships the new label. When the
    // caller uses the alias, the response includes a `deprecationNotice`
    // field so the UI can surface it.
    if (action === 'verify-storage-envelope' || action === 'validate') {
      const deprecated = action === 'validate';
      const { error } = await adminClient.rpc('v900_validate_provider_connection_service', { p_workspace_id:workspaceId, p_actor_id:userData.user.id, p_provider:provider });
      if (error) return json(400, { ok:false, error:error.message }, corsHeaders);
      return json(200, {
        ok:true,
        connections:await list(),
        action:'verify-storage-envelope',
        liveProviderRequest:false,
        message:`Protected ${providerLabel(provider)} storage and workspace policy are valid. No licensed provider request was made, so this does not confirm the credential with ${providerLabel(provider)}.`,
        ...(deprecated ? { deprecationNotice:'The "validate" action name is deprecated. Use "verify-storage-envelope" instead. The next UI release will update the button label to "Check storage envelope (does not test against provider)".' } : {})
      }, corsHeaders);
    }

    if (action === 'remove') {
      const { error } = await adminClient.rpc('v900_delete_provider_connection_service', { p_workspace_id:workspaceId, p_actor_id:userData.user.id, p_provider:provider });
      if (error) return json(400, { ok:false, error:error.message }, corsHeaders);
      return json(200, { ok:true, connections:await list() }, corsHeaders);
    }

    return json(400, { ok:false, error:'Unknown provider connection action.' }, corsHeaders);
  } catch (error) {
    return json(500, { ok:false, error:error instanceof Error ? error.message : 'Protected provider operation failed.' }, corsHeaders);
  }
});
