// Maps SEO Scanner v9.5.9.0 — Supabase Edge Function
// Deploy with: supabase functions deploy sync-vault
// Uses the caller's JWT and RLS-scoped RPCs. No service-role/secret key is
// accepted from or stored in the Chrome extension.
//
// B0 fix §C.2.11 applied: CORS `*` replaced with extension-origin pinning.
// Reads `EXTENSION_ID` and optional `ALLOWED_DEV_ORIGINS` from env.

import { createClient } from 'npm:@supabase/supabase-js@2';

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

const MAX_BODY_BYTES = 4_000_000;

function json(status: number, body: unknown, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } });
}
function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
const sensitiveKey = /(?:api|gemini|openai|anthropic|deepseek|groq|openrouter|mistral|ollama|publishable|supabase|private|secret|service|crm|webhook|access|refresh)[_-]?(?:key|token)|authorization|password|bearer/i;
function scrub(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined || typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.length > 24_000 ? `${value.slice(0, 24_000)}\n[truncated by cloud vault]` : value;
  if (depth > 14) return '[depth limited by cloud vault]';
  if (Array.isArray(value)) return value.slice(0, 240).map((entry) => scrub(entry, depth + 1));
  if (typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (sensitiveKey.test(key)) continue;
      clean[key] = scrub(entry, depth + 1);
    }
    return clean;
  }
  return String(value);
}
function text(value: unknown, max = 160) { return String(value ?? '').trim().slice(0, max); }

Deno.serve(async (req) => {
  const corsHeaders = corsHeadersFor(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { ok: false, error: 'Use POST.' }, corsHeaders);
  try {
    const contentLength = Number(req.headers.get('content-length') || 0);
    if (contentLength > MAX_BODY_BYTES) return json(413, { ok: false, error: 'Sync payload is too large.' }, corsHeaders);
    const authorization = req.headers.get('authorization') || '';
    if (!authorization.toLowerCase().startsWith('bearer ')) return json(401, { ok: false, error: 'Sign in before syncing.' }, corsHeaders);

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const publishableKey = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY');
    if (!supabaseUrl || !publishableKey) return json(500, { ok: false, error: 'Supabase function environment is incomplete.' }, corsHeaders);

    const client = createClient(supabaseUrl, publishableKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data: userData, error: userError } = await client.auth.getUser();
    if (userError || !userData.user) return json(401, { ok: false, error: 'Session is not valid. Sign in again.' }, corsHeaders);

    const body = await req.json();
    const action = String(body?.action || '');
    const workspaceName = text(body?.workspaceName || 'Client vault', 120) || 'Client vault';
    const requestedWorkspaceId = isUuid(body?.workspaceId) ? body.workspaceId : null;
    const deviceId = isUuid(body?.deviceId) ? body.deviceId : null;

    if (action === 'health') {
      const { data, error } = await client.rpc('v821_cloud_health');
      if (error) return json(400, { ok: false, error: error.message, code: 'cloud_foundation_migration_required' }, corsHeaders);
      return json(200, { ok: true, health: data }, corsHeaders);
    }

    if (action === 'push') {
      if (!isUuid(body?.eventId) || !deviceId || !body?.snapshot || typeof body.snapshot !== 'object') {
        return json(400, { ok: false, error: 'Invalid sync event.' }, corsHeaders);
      }
      const { data: workspaceId, error: workspaceError } = await client.rpc('v84_ensure_workspace', {
        p_workspace_id: requestedWorkspaceId,
        p_workspace_name: workspaceName,
      });
      if (workspaceError || !workspaceId) return json(400, { ok: false, error: workspaceError?.message || 'Could not open the client vault.' }, corsHeaders);

      const rawManifest = body?.snapshot?.syncManifest && typeof body.snapshot.syncManifest === 'object' ? body.snapshot.syncManifest : {};
      const parentSnapshotHash = text((rawManifest as Record<string, unknown>)?.parentCloudSnapshotHash, 300);
      const { data: preflight, error: preflightError } = await client.rpc('v821_sync_preflight', {
        p_workspace_id: workspaceId,
        p_parent_snapshot_hash: parentSnapshotHash || null,
        p_device_id: deviceId,
      });
      if (preflightError) return json(400, { ok: false, error: preflightError.message, code: 'cloud_foundation_migration_required' }, corsHeaders);
      if (preflight?.requiresPull || preflight?.conflict) {
        return json(409, { ok: false, code: 'pull_required', error: 'Cloud changes were detected from another device. Pull latest vault to merge them before backing up again.', preflight }, corsHeaders);
      }

      const safeSnapshot = scrub(body.snapshot);
      const safeBytes = new TextEncoder().encode(JSON.stringify(safeSnapshot)).length;
      if (safeBytes > MAX_BODY_BYTES) return json(413, { ok: false, error: 'Sync payload is too large after validation.' }, corsHeaders);
      const { data: result, error } = await client.rpc('v84_apply_workspace_sync', {
        p_workspace_id: workspaceId,
        p_event_id: body.eventId,
        p_device_id: deviceId,
        p_snapshot: safeSnapshot,
      });
      if (error) return json(400, { ok: false, error: error.message }, corsHeaders);

      const eventMeta = body?.eventMeta && typeof body.eventMeta === 'object' ? body.eventMeta as Record<string, unknown> : {};
      const { data: checkpoint, error: checkpointError } = await client.rpc('v821_record_sync_checkpoint', {
        p_workspace_id: workspaceId,
        p_event_id: body.eventId,
        p_device_id: deviceId,
        p_parent_snapshot_hash: parentSnapshotHash || null,
        p_sync_manifest: scrub(rawManifest),
        p_retention_class: text(eventMeta.retentionClass || 'rolling', 40),
        p_checkpoint_label: text(eventMeta.checkpointLabel || '', 160) || null,
      });
      if (checkpointError) return json(400, { ok: false, error: checkpointError.message, code: 'cloud_foundation_migration_required' }, corsHeaders);
      const { data: manifest, error: manifestError } = await client.rpc('v821_get_workspace_manifest', { p_workspace_id: workspaceId });
      if (manifestError) return json(400, { ok: false, error: manifestError.message }, corsHeaders);
      return json(200, { ok: true, workspaceId, result, preflight, checkpoint, manifest }, corsHeaders);
    }

    if (action === 'pull') {
      if (!requestedWorkspaceId || !deviceId) return json(400, { ok: false, error: 'Choose a client vault first.' }, corsHeaders);
      const { data: workspace, error } = await client.rpc('v84_pull_workspace', { p_workspace_id: requestedWorkspaceId });
      if (error) return json(400, { ok: false, error: error.message }, corsHeaders);
      const { data: manifest, error: manifestError } = await client.rpc('v821_get_workspace_manifest', { p_workspace_id: requestedWorkspaceId });
      if (manifestError) return json(400, { ok: false, error: manifestError.message, code: 'cloud_foundation_migration_required' }, corsHeaders);
      const auditId = crypto.randomUUID();
      await client.rpc('v821_record_audit_event', {
        p_workspace_id: requestedWorkspaceId,
        p_event_id: auditId,
        p_device_id: deviceId,
        p_event_type: 'vault-pulled',
        p_metadata: { latestSnapshotHash: manifest?.latestSnapshotHash || null },
      });
      return json(200, { ok: true, workspace, manifest }, corsHeaders);
    }

    if (action === 'diagnostics') {
      if (!requestedWorkspaceId) return json(400, { ok: false, error: 'Back up once first so the cloud workspace exists.' }, corsHeaders);
      const { data, error } = await client.rpc('v821_cloud_diagnostics', { p_workspace_id: requestedWorkspaceId });
      if (error) return json(400, { ok: false, error: error.message, code: 'cloud_foundation_migration_required' }, corsHeaders);
      // Phase A is additive. Keep legacy diagnostics working if a pre-v9.0
      // database has not yet applied the newest migration, but surface that fact.
      const phaseA = await client.rpc('v900_phase_a_diagnostics', { p_workspace_id: requestedWorkspaceId });
      const diagnostics = { ...(data as Record<string, unknown> || {}), phaseA: phaseA.error ? { migrationPending:true, error:phaseA.error.message } : phaseA.data };
      return json(200, { ok: true, diagnostics }, corsHeaders);
    }

    return json(400, { ok: false, error: 'Unknown sync action.' }, corsHeaders);
  } catch (error) {
    return json(500, { ok: false, error: error instanceof Error ? error.message : 'Cloud sync failed.' }, corsHeadersFor(req));
  }
});
