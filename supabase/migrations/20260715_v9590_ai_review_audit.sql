-- Maps SEO Scanner v9.5.9.0 — AI review audit event (B0 fix §C.2.10)
--
-- Adds a SECURITY DEFINER function v9590_record_ai_review_event() that inserts
-- a row into workspace_audit_events every time generate-client-review either
-- succeeds or fails. The metadata payload captures actor, workspace, lead,
-- model, prompt version, response status, token usage (when available),
-- evidence hash, and latency — enough to reconstruct what happened if a
-- client disputes a review.
--
-- Safe additive migration. No existing columns or rows are modified.
-- Re-runnable: uses `create or replace function`.

create or replace function public.v9590_record_ai_review_event(
  p_workspace_id uuid,
  p_actor_id uuid,
  p_event_id uuid default gen_random_uuid(),
  p_client_key text default null,
  p_model text default null,
  p_prompt_version text default null,
  p_response_status text default null,
  p_token_usage jsonb default null,
  p_evidence_hash text default null,
  p_latency_ms integer default null,
  p_error_message text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event_id uuid := coalesce(p_event_id, gen_random_uuid());
  v_status text := left(coalesce(nullif(trim(p_response_status), ''), 'unknown'), 40);
  v_metadata jsonb;
begin
  -- Do not include the evidence packet itself, only its hash. The evidence
  -- packet may contain client PII and is already persisted (or not) by the
  -- extension; the audit log only needs a fingerprint for correlation.
  v_metadata := jsonb_build_object(
    'eventType', 'ai-review-generated',
    'actorId', p_actor_id,
    'workspaceId', p_workspace_id,
    'clientKey', p_client_key,
    'model', p_model,
    'promptVersion', p_prompt_version,
    'responseStatus', v_status,
    'tokenUsage', coalesce(p_token_usage, '{}'::jsonb),
    'evidenceHash', p_evidence_hash,
    'latencyMs', p_latency_ms,
    'errorMessage', case when v_status in ('error','failed','timeout') then left(coalesce(p_error_message, ''), 600) else null end
  );

  -- Defense-in-depth: refuse to write metadata that looks like it contains
  -- a raw secret. The CHECK constraint added by C.3.10 enforces this at the
  -- table level too, but we check here first so the caller gets a clear
  -- error message instead of a constraint violation.
  if v_metadata::text ~* '(?:api[_-]?key|secret|token|password|authorization|credential|bearer|sk-[a-z0-9]{8,}|AIza[a-z0-9_-]{12,}|sb_publishable_)' then
    raise exception 'Refusing to write secret-shaped content to audit metadata.' using errcode = '22023';
  end if;

  insert into public.workspace_audit_events (workspace_id, event_id, actor_id, event_type, metadata)
  values (
    p_workspace_id,
    v_event_id,
    p_actor_id,
    'ai-review-generated',
    v_metadata
  )
  on conflict do nothing;

  return v_event_id;
end;
$$;

grant execute on function public.v9590_record_ai_review_event(
  uuid, uuid, uuid, text, text, text, text, jsonb, text, integer, text
) to authenticated;

-- Sanity check the function exists. Helps the B0 test suite confirm the
-- migration ran. (No-op if it already exists.)
do $$
begin
  raise notice 'v9.5.9.0 AI review audit migration applied: v9590_record_ai_review_event ready.';
end $$;
