-- Maps SEO Scanner v8.4 — opt-in cloud sync + client vault
-- Run this file in the Supabase SQL Editor before deploying the sync-vault Edge Function.
-- The extension uses only a publishable/anon key plus a signed-in user session.
-- Never put a service-role or secret API key in the extension.

create extension if not exists pgcrypto;

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 120),
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','admin','member')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table if not exists public.client_records (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  client_key text not null,
  business_name text not null default 'Unnamed business',
  category text,
  address text,
  website_url text,
  maps_url text,
  current_stage text,
  opportunity_score integer,
  source_updated_at timestamptz not null default now(),
  latest_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, client_key)
);

create table if not exists public.client_artifacts (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  artifact_key text not null,
  client_key text,
  artifact_type text not null default 'artifact',
  status text,
  content_hash text,
  source_updated_at timestamptz not null default now(),
  payload jsonb not null default '{}'::jsonb,
  provenance jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, artifact_key)
);

create table if not exists public.approved_facts (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  fact_key text not null,
  client_key text,
  statement text not null default '',
  source_url text,
  confidence text,
  approval_state text not null default 'approved',
  source_updated_at timestamptz not null default now(),
  payload jsonb not null default '{}'::jsonb,
  provenance jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, fact_key)
);

create table if not exists public.workspace_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  event_id uuid not null,
  device_id uuid not null,
  schema_version integer not null default 1,
  payload_hash text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (workspace_id, event_id)
);

create table if not exists public.sync_events (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  event_id uuid not null,
  device_id uuid not null,
  event_type text not null default 'workspace-snapshot',
  payload_hash text,
  created_at timestamptz not null default now(),
  primary key (workspace_id, event_id)
);

create index if not exists client_records_workspace_updated_idx on public.client_records (workspace_id, source_updated_at desc);
create index if not exists client_artifacts_workspace_updated_idx on public.client_artifacts (workspace_id, source_updated_at desc);
create index if not exists approved_facts_workspace_updated_idx on public.approved_facts (workspace_id, source_updated_at desc);
create index if not exists workspace_snapshots_workspace_created_idx on public.workspace_snapshots (workspace_id, created_at desc);

create or replace function public.v84_touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists workspaces_touch_updated_at on public.workspaces;
create trigger workspaces_touch_updated_at before update on public.workspaces for each row execute function public.v84_touch_updated_at();
drop trigger if exists client_records_touch_updated_at on public.client_records;
create trigger client_records_touch_updated_at before update on public.client_records for each row execute function public.v84_touch_updated_at();
drop trigger if exists client_artifacts_touch_updated_at on public.client_artifacts;
create trigger client_artifacts_touch_updated_at before update on public.client_artifacts for each row execute function public.v84_touch_updated_at();
drop trigger if exists approved_facts_touch_updated_at on public.approved_facts;
create trigger approved_facts_touch_updated_at before update on public.approved_facts for each row execute function public.v84_touch_updated_at();

create or replace function public.v84_is_workspace_member(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = p_workspace_id
      and m.user_id = auth.uid()
  );
$$;

create or replace function public.v84_create_workspace(p_name text default 'Client vault')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_workspace_id uuid;
  v_name text := coalesce(nullif(trim(p_name), ''), 'Client vault');
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  insert into public.workspaces (name, owner_id)
  values (left(v_name, 120), auth.uid())
  returning id into v_workspace_id;
  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_workspace_id, auth.uid(), 'owner');
  return v_workspace_id;
end;
$$;

create or replace function public.v84_ensure_workspace(p_workspace_id uuid, p_workspace_name text default 'Client vault')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing_workspace_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;
  if p_workspace_id is not null and public.v84_is_workspace_member(p_workspace_id) then
    return p_workspace_id;
  end if;
  -- v8.4 has one default vault per signed-in operator. This lets a second
  -- Chrome profile re-open the same vault without copying an internal ID.
  select m.workspace_id into v_existing_workspace_id
  from public.workspace_members m
  where m.user_id = auth.uid()
  order by case when m.role = 'owner' then 0 else 1 end, m.created_at asc
  limit 1;
  if v_existing_workspace_id is not null then
    return v_existing_workspace_id;
  end if;
  return public.v84_create_workspace(p_workspace_name);
end;
$$;

create or replace function public.v84_apply_workspace_sync(
  p_workspace_id uuid,
  p_event_id uuid,
  p_device_id uuid,
  p_snapshot jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows integer := 0;
  v_schema_version integer := coalesce((p_snapshot ->> 'schemaVersion')::integer, 1);
  v_hash text := coalesce(p_snapshot ->> 'snapshotHash', '');
begin
  if auth.uid() is null or not public.v84_is_workspace_member(p_workspace_id) then
    raise exception 'Workspace access denied.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_snapshot) <> 'object' then
    raise exception 'Snapshot must be a JSON object.' using errcode = '22023';
  end if;

  insert into public.sync_events (workspace_id, event_id, device_id, event_type, payload_hash)
  values (p_workspace_id, p_event_id, p_device_id, 'workspace-snapshot', v_hash)
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('ok', true, 'idempotent', true, 'workspaceId', p_workspace_id);
  end if;

  insert into public.workspace_snapshots (workspace_id, event_id, device_id, schema_version, payload_hash, payload)
  values (p_workspace_id, p_event_id, p_device_id, v_schema_version, v_hash, p_snapshot);

  insert into public.client_records (
    workspace_id, client_key, business_name, category, address, website_url, maps_url,
    current_stage, opportunity_score, source_updated_at, latest_payload
  )
  select
    p_workspace_id,
    r.client_key,
    coalesce(nullif(r.business_name, ''), 'Unnamed business'),
    r.category,
    r.address,
    r.website_url,
    r.maps_url,
    r.current_stage,
    r.opportunity_score,
    coalesce(r.source_updated_at, now()),
    coalesce(r.payload, '{}'::jsonb)
  from jsonb_to_recordset(coalesce(p_snapshot -> 'leads', '[]'::jsonb)) as r(
    client_key text,
    business_name text,
    category text,
    address text,
    website_url text,
    maps_url text,
    current_stage text,
    opportunity_score integer,
    source_updated_at timestamptz,
    payload jsonb
  )
  where nullif(r.client_key, '') is not null
  on conflict (workspace_id, client_key) do update set
    business_name = excluded.business_name,
    category = excluded.category,
    address = excluded.address,
    website_url = excluded.website_url,
    maps_url = excluded.maps_url,
    current_stage = excluded.current_stage,
    opportunity_score = excluded.opportunity_score,
    source_updated_at = excluded.source_updated_at,
    latest_payload = excluded.latest_payload
  where excluded.source_updated_at >= public.client_records.source_updated_at;

  insert into public.client_artifacts (
    workspace_id, artifact_key, client_key, artifact_type, status, content_hash,
    source_updated_at, payload, provenance
  )
  select
    p_workspace_id,
    r.artifact_key,
    nullif(r.client_key, ''),
    coalesce(nullif(r.artifact_type, ''), 'artifact'),
    r.status,
    r.content_hash,
    coalesce(r.source_updated_at, now()),
    coalesce(r.payload, '{}'::jsonb),
    coalesce(r.provenance, '{}'::jsonb)
  from jsonb_to_recordset(coalesce(p_snapshot -> 'artifacts', '[]'::jsonb)) as r(
    artifact_key text,
    client_key text,
    artifact_type text,
    status text,
    content_hash text,
    source_updated_at timestamptz,
    payload jsonb,
    provenance jsonb
  )
  where nullif(r.artifact_key, '') is not null
  on conflict (workspace_id, artifact_key) do update set
    client_key = excluded.client_key,
    artifact_type = excluded.artifact_type,
    status = excluded.status,
    content_hash = excluded.content_hash,
    source_updated_at = excluded.source_updated_at,
    payload = excluded.payload,
    provenance = excluded.provenance
  where excluded.source_updated_at >= public.client_artifacts.source_updated_at;

  insert into public.approved_facts (
    workspace_id, fact_key, client_key, statement, source_url, confidence,
    approval_state, source_updated_at, payload, provenance
  )
  select
    p_workspace_id,
    r.fact_key,
    nullif(r.client_key, ''),
    coalesce(r.statement, ''),
    r.source_url,
    r.confidence,
    coalesce(nullif(r.approval_state, ''), 'approved'),
    coalesce(r.source_updated_at, now()),
    coalesce(r.payload, '{}'::jsonb),
    coalesce(r.provenance, '{}'::jsonb)
  from jsonb_to_recordset(coalesce(p_snapshot -> 'facts', '[]'::jsonb)) as r(
    fact_key text,
    client_key text,
    statement text,
    source_url text,
    confidence text,
    approval_state text,
    source_updated_at timestamptz,
    payload jsonb,
    provenance jsonb
  )
  where nullif(r.fact_key, '') is not null
  on conflict (workspace_id, fact_key) do update set
    client_key = excluded.client_key,
    statement = excluded.statement,
    source_url = excluded.source_url,
    confidence = excluded.confidence,
    approval_state = excluded.approval_state,
    source_updated_at = excluded.source_updated_at,
    payload = excluded.payload,
    provenance = excluded.provenance
  where excluded.source_updated_at >= public.approved_facts.source_updated_at;

  return jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'workspaceId', p_workspace_id,
    'serverTime', now()
  );
end;
$$;

create or replace function public.v84_pull_workspace(p_workspace_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.v84_is_workspace_member(p_workspace_id) then
    raise exception 'Workspace access denied.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'workspace', (select jsonb_build_object('id', w.id, 'name', w.name, 'updatedAt', w.updated_at) from public.workspaces w where w.id = p_workspace_id),
    'leads', coalesce((
      select jsonb_agg(jsonb_build_object(
        'clientKey', c.client_key,
        'sourceUpdatedAt', c.source_updated_at,
        'payload', c.latest_payload
      ) order by c.source_updated_at desc)
      from public.client_records c where c.workspace_id = p_workspace_id
    ), '[]'::jsonb),
    'artifacts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'artifactKey', a.artifact_key,
        'clientKey', a.client_key,
        'sourceUpdatedAt', a.source_updated_at,
        'payload', a.payload,
        'provenance', a.provenance
      ) order by a.source_updated_at desc)
      from public.client_artifacts a where a.workspace_id = p_workspace_id
    ), '[]'::jsonb),
    'facts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'factKey', f.fact_key,
        'clientKey', f.client_key,
        'sourceUpdatedAt', f.source_updated_at,
        'payload', f.payload,
        'provenance', f.provenance
      ) order by f.source_updated_at desc)
      from public.approved_facts f where f.workspace_id = p_workspace_id
    ), '[]'::jsonb),
    'latestSnapshotAt', (select max(s.created_at) from public.workspace_snapshots s where s.workspace_id = p_workspace_id),
    'serverTime', now()
  );
end;
$$;

create or replace function public.v84_cloud_health()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'ok', auth.uid() is not null,
    'userId', auth.uid(),
    'workspaces', coalesce((select count(*) from public.workspace_members m where m.user_id = auth.uid()), 0)
  );
$$;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.client_records enable row level security;
alter table public.client_artifacts enable row level security;
alter table public.approved_facts enable row level security;
alter table public.workspace_snapshots enable row level security;
alter table public.sync_events enable row level security;

-- Re-runnable policies.
drop policy if exists v84_workspaces_member on public.workspaces;
create policy v84_workspaces_member on public.workspaces for select to authenticated
using (public.v84_is_workspace_member(id));
drop policy if exists v84_members_member on public.workspace_members;
create policy v84_members_member on public.workspace_members for select to authenticated
using (public.v84_is_workspace_member(workspace_id));

-- The extension writes through security-definer RPCs. These read policies are
-- intentionally still present for future team UI and server-side adapters.
drop policy if exists v84_clients_member on public.client_records;
create policy v84_clients_member on public.client_records for all to authenticated
using (public.v84_is_workspace_member(workspace_id))
with check (public.v84_is_workspace_member(workspace_id));
drop policy if exists v84_artifacts_member on public.client_artifacts;
create policy v84_artifacts_member on public.client_artifacts for all to authenticated
using (public.v84_is_workspace_member(workspace_id))
with check (public.v84_is_workspace_member(workspace_id));
drop policy if exists v84_facts_member on public.approved_facts;
create policy v84_facts_member on public.approved_facts for all to authenticated
using (public.v84_is_workspace_member(workspace_id))
with check (public.v84_is_workspace_member(workspace_id));
drop policy if exists v84_snapshots_member on public.workspace_snapshots;
create policy v84_snapshots_member on public.workspace_snapshots for select to authenticated
using (public.v84_is_workspace_member(workspace_id));
drop policy if exists v84_events_member on public.sync_events;
create policy v84_events_member on public.sync_events for select to authenticated
using (public.v84_is_workspace_member(workspace_id));

grant usage on schema public to authenticated;
grant select on public.workspaces, public.workspace_members, public.client_records, public.client_artifacts, public.approved_facts, public.workspace_snapshots, public.sync_events to authenticated;
grant execute on function public.v84_create_workspace(text) to authenticated;
grant execute on function public.v84_ensure_workspace(uuid, text) to authenticated;
grant execute on function public.v84_apply_workspace_sync(uuid, uuid, uuid, jsonb) to authenticated;
grant execute on function public.v84_pull_workspace(uuid) to authenticated;
grant execute on function public.v84_cloud_health() to authenticated;
