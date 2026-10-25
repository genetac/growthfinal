-- Maps SEO Scanner v9.5.7.1 — Research Dataset Catalog expansion
-- Additive follow-up to Phase A. Existing encrypted provider rows are preserved.
-- This only adds connection contracts. It does not enable live paid queries.

alter table public.provider_connections
  drop constraint if exists provider_connections_provider_check;
alter table public.provider_connections
  add constraint provider_connections_provider_check
  check (provider in ('dataforseo', 'ahrefs', 'semrush', 'moz', 'serpapi', 'valueserp'));

alter table public.provider_usage_events
  drop constraint if exists provider_usage_events_provider_check;
alter table public.provider_usage_events
  add constraint provider_usage_events_provider_check
  check (provider in ('dataforseo', 'ahrefs', 'semrush', 'moz', 'serpapi', 'valueserp'));

create or replace function public.v900_upsert_provider_connection_service(
  p_workspace_id uuid,
  p_actor_id uuid,
  p_provider text,
  p_label text,
  p_auth_kind text,
  p_secret_ciphertext text,
  p_secret_iv text,
  p_secret_key_version text,
  p_allowed_modules jsonb default '{}'::jsonb,
  p_monthly_budget_units integer default 0,
  p_per_run_budget_units integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_provider text := lower(trim(coalesce(p_provider, '')));
  v_auth_kind text := lower(trim(coalesce(p_auth_kind, '')));
  v_modules jsonb;
  v_connection public.provider_connections;
  v_backlinks boolean := false;
  v_serp boolean := false;
  v_keywords boolean := false;
  v_local boolean := false;
begin
  if not exists (select 1 from public.workspace_members where workspace_id = p_workspace_id and user_id = p_actor_id) then
    raise exception 'Workspace access denied.' using errcode = '42501';
  end if;
  if v_provider not in ('dataforseo','ahrefs','semrush','moz','serpapi','valueserp') then
    raise exception 'Unsupported research provider.' using errcode = '22023';
  end if;
  if (v_provider = 'dataforseo' and v_auth_kind <> 'basic') or (v_provider <> 'dataforseo' and v_auth_kind <> 'api-key') then
    raise exception 'Credential type does not match provider.' using errcode = '22023';
  end if;
  if char_length(coalesce(p_secret_ciphertext,'')) < 24 or char_length(coalesce(p_secret_iv,'')) < 8 then
    raise exception 'Protected credential payload is invalid.' using errcode = '22023';
  end if;
  v_backlinks := v_provider in ('dataforseo','ahrefs','semrush','moz') and coalesce((p_allowed_modules->>'backlinks')::boolean, false);
  v_serp := v_provider in ('dataforseo','ahrefs','semrush','serpapi','valueserp') and coalesce((p_allowed_modules->>'serp')::boolean, false);
  v_keywords := v_provider in ('dataforseo','ahrefs','semrush') and coalesce((p_allowed_modules->>'keywords')::boolean, false);
  v_local := v_provider = 'dataforseo' and coalesce((p_allowed_modules->>'localMarket')::boolean, false);
  v_modules := jsonb_build_object('backlinks',v_backlinks,'serp',v_serp,'keywords',v_keywords,'localMarket',v_local);
  insert into public.provider_connections (
    workspace_id, provider, label, auth_kind, secret_ciphertext, secret_iv, secret_key_version,
    enabled, status, allowed_modules, monthly_budget_units, per_run_budget_units, created_by,
    last_validation_message, last_error
  ) values (
    p_workspace_id, v_provider, nullif(left(trim(coalesce(p_label,'')), 80), ''), v_auth_kind,
    p_secret_ciphertext, p_secret_iv, left(coalesce(p_secret_key_version,'phase-a-v1'), 40),
    true, 'stored', v_modules, greatest(coalesce(p_monthly_budget_units,0),0), greatest(coalesce(p_per_run_budget_units,0),0), p_actor_id,
    'Credential encrypted and saved. No licensed provider request has been made.', null
  ) on conflict (workspace_id, provider) do update set
    label = excluded.label,
    auth_kind = excluded.auth_kind,
    secret_ciphertext = excluded.secret_ciphertext,
    secret_iv = excluded.secret_iv,
    secret_key_version = excluded.secret_key_version,
    enabled = true,
    status = 'stored',
    allowed_modules = excluded.allowed_modules,
    monthly_budget_units = excluded.monthly_budget_units,
    per_run_budget_units = excluded.per_run_budget_units,
    last_validation_message = 'Credential replaced and encrypted. No licensed provider request has been made.',
    last_error = null,
    updated_at = now()
  returning * into v_connection;
  insert into public.workspace_audit_events(workspace_id,event_id,actor_id,event_type,metadata)
  values (p_workspace_id,gen_random_uuid(),p_actor_id,'provider-connection-saved',jsonb_build_object('provider',v_provider,'modules',v_modules,'monthlyBudgetUnits',greatest(coalesce(p_monthly_budget_units,0),0),'liveProviderRequest',false))
  on conflict do nothing;
  return jsonb_build_object('id',v_connection.id,'provider',v_connection.provider,'status',v_connection.status);
end;
$$;

create or replace function public.v900_validate_provider_connection_service(p_workspace_id uuid, p_actor_id uuid, p_provider text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_connection public.provider_connections;
begin
  if not exists (select 1 from public.workspace_members where workspace_id = p_workspace_id and user_id = p_actor_id) then
    raise exception 'Workspace access denied.' using errcode = '42501';
  end if;
  update public.provider_connections
  set status='validated', last_validated_at=now(), last_error=null,
      last_validation_message='Protected credential envelope and workspace policy are valid. No licensed provider request was made; the provider credential has not been tested.',
      updated_at=now()
  where workspace_id=p_workspace_id and provider=lower(trim(p_provider))
  returning * into v_connection;
  if v_connection.id is null then raise exception 'No saved provider connection was found.' using errcode = '22023'; end if;
  insert into public.workspace_audit_events(workspace_id,event_id,actor_id,event_type,metadata)
  values (p_workspace_id,gen_random_uuid(),p_actor_id,'provider-connection-storage-checked',jsonb_build_object('provider',v_connection.provider,'liveProviderRequest',false)) on conflict do nothing;
  return jsonb_build_object('provider',v_connection.provider,'status',v_connection.status);
end;
$$;

comment on table public.provider_connections is 'Encrypted BYOK provider connections. DataForSEO/Ahrefs/Semrush/Moz/SerpAPI/ValueSERP contracts are connection-only until a later server-owned adapter writes research_runs.';
