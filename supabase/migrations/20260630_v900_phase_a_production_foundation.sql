-- Maps SEO Scanner v9.0.0 — Phase A Production Foundation
-- Additive migration. It preserves existing vault records and does not import
-- extension credentials. Provider secrets are ciphertext only; plaintext is
-- handled solely by the provider-connections Edge Function.

alter table public.workspace_retention_policies
  add column if not exists raw_evidence_keep_days integer not null default 90 check (raw_evidence_keep_days between 1 and 3650),
  add column if not exists incomplete_generation_keep_days integer not null default 7 check (incomplete_generation_keep_days between 1 and 3650),
  add column if not exists contact_enrichment_keep_days integer not null default 30 check (contact_enrichment_keep_days between 1 and 3650),
  add column if not exists portable_export_policy text not null default 'owner-managed-offline-copy'
    check (portable_export_policy in ('owner-managed-offline-copy'));

-- One protected connection per provider per workspace. No plaintext credential
-- column exists. Browser roles receive no table access whatsoever.
create table if not exists public.provider_connections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  provider text not null check (provider in ('dataforseo', 'ahrefs', 'semrush')),
  label text,
  auth_kind text not null check (auth_kind in ('basic', 'api-key')),
  secret_ciphertext text not null,
  secret_iv text not null,
  secret_key_version text not null default 'phase-a-v1',
  enabled boolean not null default true,
  status text not null default 'stored' check (status in ('stored', 'validated', 'disabled', 'error')),
  allowed_modules jsonb not null default '{"backlinks":true,"serp":true,"keywords":true,"localMarket":true}'::jsonb,
  monthly_budget_units integer not null default 0 check (monthly_budget_units between 0 and 100000000),
  per_run_budget_units integer not null default 0 check (per_run_budget_units between 0 and 100000000),
  last_validated_at timestamptz,
  last_validation_message text,
  last_error text,
  last_used_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id, provider)
);

create table if not exists public.provider_usage_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  provider_connection_id uuid references public.provider_connections(id) on delete set null,
  research_run_id uuid,
  provider text not null check (provider in ('dataforseo', 'ahrefs', 'semrush')),
  adapter text not null,
  request_purpose text not null,
  estimated_units integer not null default 0 check (estimated_units >= 0),
  actual_units integer check (actual_units is null or actual_units >= 0),
  status text not null default 'planned' check (status in ('planned','complete','blocked','error')),
  source_url text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Shared future contract for email, SMS, WhatsApp, voice, and web intake. It
-- does not ingest any current messages and never receives passwords/tokens.
create table if not exists public.intake_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  source text not null check (source in ('email','sms','whatsapp','voice','web','manual')),
  event_type text not null check (char_length(event_type) between 1 and 100),
  idempotency_key text not null,
  client_key text,
  thread_key text,
  external_message_id text,
  content_summary text,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'received' check (status in ('received','processed','ignored','error')),
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  unique(workspace_id, source, idempotency_key)
);

create table if not exists public.outreach_threads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  client_key text not null,
  channel text not null check (channel in ('email','sms','whatsapp','voice')),
  external_thread_id text,
  last_message_id text,
  thread_status text not null default 'not-started' check (thread_status in ('not-started','draft','sent','replied','closed','suppressed')),
  replied_at timestamptz,
  suppression_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id, client_key, channel)
);

-- Normalized research run ledger. Phase A creates the contract only; later
-- licensed adapters write actual source-backed runs here.
create table if not exists public.research_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  client_key text,
  adapter text not null,
  provider_connection_id uuid references public.provider_connections(id) on delete set null,
  status text not null default 'planned' check (status in ('planned','running','complete','blocked','error')),
  evidence_tier text not null default 'unmeasured' check (evidence_tier in ('observed','measured','inferred','suggested','unmeasured')),
  request_fingerprint text,
  source_summary jsonb not null default '{}'::jsonb,
  output_summary jsonb not null default '{}'::jsonb,
  error_summary text,
  started_at timestamptz,
  completed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists provider_connections_workspace_idx on public.provider_connections(workspace_id, provider, updated_at desc);
create index if not exists provider_usage_events_workspace_idx on public.provider_usage_events(workspace_id, created_at desc);
create index if not exists intake_events_workspace_thread_idx on public.intake_events(workspace_id, client_key, thread_key, received_at desc);
create index if not exists outreach_threads_workspace_client_idx on public.outreach_threads(workspace_id, client_key, updated_at desc);
create index if not exists research_runs_workspace_client_idx on public.research_runs(workspace_id, client_key, created_at desc);

-- Reuse the v8.21 update timestamp contract.
drop trigger if exists provider_connections_touch_updated_at on public.provider_connections;
create trigger provider_connections_touch_updated_at before update on public.provider_connections
for each row execute function public.v821_touch_updated_at();
drop trigger if exists outreach_threads_touch_updated_at on public.outreach_threads;
create trigger outreach_threads_touch_updated_at before update on public.outreach_threads
for each row execute function public.v821_touch_updated_at();

-- Browser-safe sanitized connection inventory. It intentionally excludes all
-- ciphertext, IV, secret version, and provider billing credentials.
create or replace function public.v900_list_provider_connections(p_workspace_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.v84_is_workspace_member(p_workspace_id) then
    raise exception 'Workspace access denied.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id,
      'provider', c.provider,
      'label', c.label,
      'authKind', c.auth_kind,
      'enabled', c.enabled,
      'status', c.status,
      'allowedModules', c.allowed_modules,
      'monthlyBudgetUnits', c.monthly_budget_units,
      'perRunBudgetUnits', c.per_run_budget_units,
      'lastValidatedAt', c.last_validated_at,
      'lastValidationMessage', c.last_validation_message,
      'lastError', c.last_error,
      'lastUsedAt', c.last_used_at,
      'updatedAt', c.updated_at
    ) order by c.updated_at desc)
    from public.provider_connections c
    where c.workspace_id = p_workspace_id
  ), '[]'::jsonb);
end;
$$;

-- Service-role-only routines. The Edge Function verifies the caller's JWT and
-- workspace membership before invoking them. Browser roles cannot execute these
-- functions or select the provider_connections table.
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
begin
  if not exists (select 1 from public.workspace_members where workspace_id = p_workspace_id and user_id = p_actor_id) then
    raise exception 'Workspace access denied.' using errcode = '42501';
  end if;
  if v_provider not in ('dataforseo','ahrefs','semrush') then raise exception 'Unsupported provider.' using errcode = '22023'; end if;
  if (v_provider = 'dataforseo' and v_auth_kind <> 'basic') or (v_provider <> 'dataforseo' and v_auth_kind <> 'api-key') then
    raise exception 'Credential type does not match provider.' using errcode = '22023';
  end if;
  if char_length(coalesce(p_secret_ciphertext,'')) < 24 or char_length(coalesce(p_secret_iv,'')) < 8 then
    raise exception 'Protected credential payload is invalid.' using errcode = '22023';
  end if;
  v_modules := jsonb_build_object(
    'backlinks', coalesce((p_allowed_modules->>'backlinks')::boolean, false),
    'serp', coalesce((p_allowed_modules->>'serp')::boolean, false),
    'keywords', coalesce((p_allowed_modules->>'keywords')::boolean, false),
    'localMarket', coalesce((p_allowed_modules->>'localMarket')::boolean, false)
  );
  insert into public.provider_connections (
    workspace_id, provider, label, auth_kind, secret_ciphertext, secret_iv, secret_key_version,
    enabled, status, allowed_modules, monthly_budget_units, per_run_budget_units, created_by,
    last_validation_message, last_error
  ) values (
    p_workspace_id, v_provider, nullif(left(trim(coalesce(p_label,'')), 80), ''), v_auth_kind,
    p_secret_ciphertext, p_secret_iv, left(coalesce(p_secret_key_version,'phase-a-v1'), 40),
    true, 'stored', v_modules, greatest(coalesce(p_monthly_budget_units,0),0), greatest(coalesce(p_per_run_budget_units,0),0), p_actor_id,
    'Credential encrypted and saved. Phase A has not made a licensed provider request.', null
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
    last_validation_message = 'Credential replaced and encrypted. Phase A has not made a licensed provider request.',
    last_error = null,
    updated_at = now()
  returning * into v_connection;

  insert into public.workspace_audit_events(workspace_id,event_id,actor_id,event_type,metadata)
  values (p_workspace_id,gen_random_uuid(),p_actor_id,'provider-connection-saved',jsonb_build_object('provider',v_provider,'modules',v_modules,'monthlyBudgetUnits',greatest(coalesce(p_monthly_budget_units,0),0)))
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
      last_validation_message='Protected credential envelope and workspace policy are valid. Phase A deliberately did not call the licensed provider.',
      updated_at=now()
  where workspace_id=p_workspace_id and provider=lower(trim(p_provider))
  returning * into v_connection;
  if v_connection.id is null then raise exception 'No saved provider connection was found.' using errcode = '22023'; end if;
  insert into public.workspace_audit_events(workspace_id,event_id,actor_id,event_type,metadata)
  values (p_workspace_id,gen_random_uuid(),p_actor_id,'provider-connection-validated',jsonb_build_object('provider',v_connection.provider,'liveProviderRequest',false)) on conflict do nothing;
  return jsonb_build_object('provider',v_connection.provider,'status',v_connection.status);
end;
$$;

create or replace function public.v900_delete_provider_connection_service(p_workspace_id uuid, p_actor_id uuid, p_provider text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare v_provider text := lower(trim(coalesce(p_provider,'')));
begin
  if not exists (select 1 from public.workspace_members where workspace_id=p_workspace_id and user_id=p_actor_id) then
    raise exception 'Workspace access denied.' using errcode='42501';
  end if;
  delete from public.provider_connections where workspace_id=p_workspace_id and provider=v_provider;
  insert into public.workspace_audit_events(workspace_id,event_id,actor_id,event_type,metadata)
  values(p_workspace_id,gen_random_uuid(),p_actor_id,'provider-connection-removed',jsonb_build_object('provider',v_provider)) on conflict do nothing;
  return true;
end;
$$;

create or replace function public.v900_get_provider_connection_service(p_workspace_id uuid, p_provider text)
returns public.provider_connections
language plpgsql
security definer
set search_path = public
as $$
declare v_connection public.provider_connections;
begin
  select * into v_connection from public.provider_connections
  where workspace_id=p_workspace_id and provider=lower(trim(p_provider)) and enabled=true;
  if v_connection.id is null then raise exception 'No enabled provider connection found.' using errcode='22023'; end if;
  return v_connection;
end;
$$;

create or replace function public.v900_record_provider_usage_service(
  p_workspace_id uuid, p_connection_id uuid, p_provider text, p_adapter text, p_purpose text,
  p_estimated_units integer default 0, p_actual_units integer default null, p_status text default 'planned',
  p_source_url text default null, p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare v_id uuid;
begin
  insert into public.provider_usage_events(workspace_id,provider_connection_id,provider,adapter,request_purpose,estimated_units,actual_units,status,source_url,metadata)
  values(p_workspace_id,p_connection_id,lower(trim(p_provider)),left(coalesce(p_adapter,'unknown'),100),left(coalesce(p_purpose,'research'),160),greatest(coalesce(p_estimated_units,0),0),case when p_actual_units is null then null else greatest(p_actual_units,0) end,case when p_status in ('planned','complete','blocked','error') then p_status else 'planned' end,nullif(left(coalesce(p_source_url,''),2000),''),coalesce(p_metadata,'{}'::jsonb))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.v900_phase_a_diagnostics(p_workspace_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.v84_is_workspace_member(p_workspace_id) then
    raise exception 'Workspace access denied.' using errcode='42501';
  end if;
  return jsonb_build_object(
    'phase','A — Production Foundation',
    'version','9.0.0',
    'retention', public.v821_ensure_retention_policy(p_workspace_id),
    'providerConnections',(select count(*) from public.provider_connections where workspace_id=p_workspace_id),
    'providerUsageEvents',(select count(*) from public.provider_usage_events where workspace_id=p_workspace_id),
    'intakeEvents',(select count(*) from public.intake_events where workspace_id=p_workspace_id),
    'outreachThreads',(select count(*) from public.outreach_threads where workspace_id=p_workspace_id),
    'researchRuns',(select count(*) from public.research_runs where workspace_id=p_workspace_id),
    'credentialBoundary','Provider credentials are ciphertext only and are unavailable to browser roles, snapshots, exports, and dossier HTML.'
  );
end;
$$;

alter table public.provider_connections enable row level security;
alter table public.provider_usage_events enable row level security;
alter table public.intake_events enable row level security;
alter table public.outreach_threads enable row level security;
alter table public.research_runs enable row level security;

-- No provider connection or usage table policy is granted to browser roles.
-- Users can access a sanitized inventory only via v900_list_provider_connections.
drop policy if exists v900_intake_member on public.intake_events;
create policy v900_intake_member on public.intake_events for select to authenticated using (public.v84_is_workspace_member(workspace_id));
drop policy if exists v900_threads_member on public.outreach_threads;
create policy v900_threads_member on public.outreach_threads for select to authenticated using (public.v84_is_workspace_member(workspace_id));
drop policy if exists v900_research_member on public.research_runs;
create policy v900_research_member on public.research_runs for select to authenticated using (public.v84_is_workspace_member(workspace_id));

revoke all on table public.provider_connections, public.provider_usage_events from public, anon, authenticated;
revoke all on table public.intake_events, public.outreach_threads, public.research_runs from public, anon;
grant select on public.intake_events, public.outreach_threads, public.research_runs to authenticated;

grant execute on function public.v900_list_provider_connections(uuid) to authenticated;
grant execute on function public.v900_phase_a_diagnostics(uuid) to authenticated;
revoke all on function public.v900_upsert_provider_connection_service(uuid,uuid,text,text,text,text,text,text,jsonb,integer,integer) from public, anon, authenticated;
revoke all on function public.v900_validate_provider_connection_service(uuid,uuid,text) from public, anon, authenticated;
revoke all on function public.v900_delete_provider_connection_service(uuid,uuid,text) from public, anon, authenticated;
revoke all on function public.v900_get_provider_connection_service(uuid,text) from public, anon, authenticated;
revoke all on function public.v900_record_provider_usage_service(uuid,uuid,text,text,text,integer,integer,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.v900_upsert_provider_connection_service(uuid,uuid,text,text,text,text,text,text,jsonb,integer,integer) to service_role;
grant execute on function public.v900_validate_provider_connection_service(uuid,uuid,text) to service_role;
grant execute on function public.v900_delete_provider_connection_service(uuid,uuid,text) to service_role;
grant execute on function public.v900_get_provider_connection_service(uuid,text) to service_role;
grant execute on function public.v900_record_provider_usage_service(uuid,uuid,text,text,text,integer,integer,text,text,jsonb) to service_role;
