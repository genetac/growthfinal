-- Maps SEO Scanner v8.21 — Cloud Foundation hardening
-- Safe additive migration. It does not delete existing client records, artifacts,
-- snapshots, or cloud vault data. Deploy after the v8.4 cloud-vault migration.

alter table public.workspace_snapshots
  add column if not exists retention_class text not null default 'rolling'
    check (retention_class in ('rolling', 'recovery-checkpoint')),
  add column if not exists checkpoint_label text,
  add column if not exists parent_snapshot_hash text,
  add column if not exists sync_manifest jsonb not null default '{}'::jsonb;

create table if not exists public.workspace_retention_policies (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  rolling_snapshot_keep_count integer not null default 30 check (rolling_snapshot_keep_count between 1 and 500),
  rolling_snapshot_keep_days integer not null default 30 check (rolling_snapshot_keep_days between 1 and 3650),
  audit_event_keep_days integer not null default 365 check (audit_event_keep_days between 30 and 3650),
  operational_record_policy text not null default 'keep-until-owner-deletes'
    check (operational_record_policy in ('keep-until-owner-deletes')),
  approved_artifact_policy text not null default 'keep-until-owner-deletes'
    check (approved_artifact_policy in ('keep-until-owner-deletes')),
  file_policy text not null default 'private-storage-ready'
    check (file_policy in ('private-storage-ready')),
  automatic_purge_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_audit_events (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  event_id uuid not null,
  actor_id uuid references auth.users(id) on delete set null,
  device_id uuid,
  event_type text not null check (char_length(event_type) between 1 and 100),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (workspace_id, event_id)
);

-- Metadata only for future private Supabase Storage / S3 adapters. This migration
-- deliberately does not create a public bucket or upload any files.
create table if not exists public.workspace_files (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  id uuid primary key default gen_random_uuid(),
  client_key text,
  artifact_key text,
  storage_provider text not null default 'supabase-storage'
    check (storage_provider in ('supabase-storage', 's3-compatible', 'self-hosted-s3')),
  bucket_name text not null default 'vault-private',
  object_path text not null,
  content_type text,
  byte_size bigint check (byte_size is null or byte_size >= 0),
  content_hash text,
  retention_class text not null default 'client-artifact'
    check (retention_class in ('client-artifact', 'evidence-attachment', 'recovery-export')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (workspace_id, bucket_name, object_path)
);

create index if not exists workspace_snapshots_retention_idx
  on public.workspace_snapshots (workspace_id, retention_class, created_at desc);
create index if not exists workspace_audit_events_recent_idx
  on public.workspace_audit_events (workspace_id, created_at desc);
create index if not exists workspace_files_client_idx
  on public.workspace_files (workspace_id, client_key, created_at desc);

create or replace function public.v821_touch_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists workspace_retention_policies_touch_updated_at on public.workspace_retention_policies;
create trigger workspace_retention_policies_touch_updated_at
before update on public.workspace_retention_policies
for each row execute function public.v821_touch_updated_at();

create or replace function public.v821_ensure_retention_policy(p_workspace_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_policy public.workspace_retention_policies;
begin
  if auth.uid() is null or not public.v84_is_workspace_member(p_workspace_id) then
    raise exception 'Workspace access denied.' using errcode = '42501';
  end if;
  insert into public.workspace_retention_policies (workspace_id)
  values (p_workspace_id)
  on conflict (workspace_id) do nothing;
  select * into v_policy from public.workspace_retention_policies where workspace_id = p_workspace_id;
  return jsonb_build_object(
    'rollingSnapshotKeepCount', v_policy.rolling_snapshot_keep_count,
    'rollingSnapshotKeepDays', v_policy.rolling_snapshot_keep_days,
    'auditEventKeepDays', v_policy.audit_event_keep_days,
    'operationalRecordPolicy', v_policy.operational_record_policy,
    'approvedArtifactPolicy', v_policy.approved_artifact_policy,
    'filePolicy', v_policy.file_policy,
    'automaticPurgeEnabled', v_policy.automatic_purge_enabled
  );
end;
$$;

create or replace function public.v821_sync_preflight(
  p_workspace_id uuid,
  p_parent_snapshot_hash text,
  p_device_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_latest public.workspace_snapshots;
  v_requires_pull boolean := false;
  v_conflict boolean := false;
begin
  if auth.uid() is null or not public.v84_is_workspace_member(p_workspace_id) then
    raise exception 'Workspace access denied.' using errcode = '42501';
  end if;
  perform public.v821_ensure_retention_policy(p_workspace_id);
  select * into v_latest
  from public.workspace_snapshots
  where workspace_id = p_workspace_id
  order by created_at desc
  limit 1;

  if found and coalesce(v_latest.device_id::text, '') <> coalesce(p_device_id::text, '') then
    v_requires_pull := coalesce(nullif(trim(p_parent_snapshot_hash), ''), '') = '';
    v_conflict := not v_requires_pull
      and coalesce(v_latest.payload_hash, '') <> coalesce(p_parent_snapshot_hash, '');
  end if;

  return jsonb_build_object(
    'ok', not (v_requires_pull or v_conflict),
    'requiresPull', v_requires_pull,
    'conflict', v_conflict,
    'latestSnapshotHash', case when found then v_latest.payload_hash else null end,
    'latestSnapshotAt', case when found then v_latest.created_at else null end,
    'latestDeviceId', case when found then v_latest.device_id else null end
  );
end;
$$;

create or replace function public.v821_record_sync_checkpoint(
  p_workspace_id uuid,
  p_event_id uuid,
  p_device_id uuid,
  p_parent_snapshot_hash text,
  p_sync_manifest jsonb default '{}'::jsonb,
  p_retention_class text default 'rolling',
  p_checkpoint_label text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_class text := case when p_retention_class = 'recovery-checkpoint' then 'recovery-checkpoint' else 'rolling' end;
  v_hash text;
  v_created_at timestamptz;
  v_event_type text;
begin
  if auth.uid() is null or not public.v84_is_workspace_member(p_workspace_id) then
    raise exception 'Workspace access denied.' using errcode = '42501';
  end if;
  perform public.v821_ensure_retention_policy(p_workspace_id);

  update public.workspace_snapshots
  set retention_class = v_class,
      checkpoint_label = case when v_class = 'recovery-checkpoint' then left(coalesce(nullif(trim(p_checkpoint_label), ''), 'Manual recovery checkpoint'), 160) else null end,
      parent_snapshot_hash = nullif(left(coalesce(p_parent_snapshot_hash, ''), 300), ''),
      sync_manifest = coalesce(p_sync_manifest, '{}'::jsonb)
  where workspace_id = p_workspace_id and event_id = p_event_id
  returning payload_hash, created_at into v_hash, v_created_at;

  if v_hash is null then
    raise exception 'Sync snapshot was not found.' using errcode = '22023';
  end if;

  v_event_type := case when v_class = 'recovery-checkpoint' then 'recovery-checkpoint-created' else 'workspace-sync' end;
  insert into public.workspace_audit_events (workspace_id, event_id, actor_id, device_id, event_type, metadata)
  values (
    p_workspace_id,
    p_event_id,
    auth.uid(),
    p_device_id,
    v_event_type,
    jsonb_build_object(
      'snapshotHash', v_hash,
      'parentSnapshotHash', nullif(left(coalesce(p_parent_snapshot_hash, ''), 300), ''),
      'retentionClass', v_class,
      'checkpointLabel', case when v_class = 'recovery-checkpoint' then left(coalesce(p_checkpoint_label, ''), 160) else null end
    )
  ) on conflict do nothing;

  return jsonb_build_object(
    'snapshotHash', v_hash,
    'createdAt', v_created_at,
    'retentionClass', v_class,
    'checkpointLabel', case when v_class = 'recovery-checkpoint' then left(coalesce(p_checkpoint_label, ''), 160) else null end
  );
end;
$$;

create or replace function public.v821_record_audit_event(
  p_workspace_id uuid,
  p_event_id uuid,
  p_device_id uuid,
  p_event_type text,
  p_metadata jsonb default '{}'::jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type text := left(coalesce(nullif(trim(p_event_type), ''), 'workspace-event'), 100);
begin
  if auth.uid() is null or not public.v84_is_workspace_member(p_workspace_id) then
    raise exception 'Workspace access denied.' using errcode = '42501';
  end if;
  insert into public.workspace_audit_events (workspace_id, event_id, actor_id, device_id, event_type, metadata)
  values (p_workspace_id, p_event_id, auth.uid(), p_device_id, v_type, coalesce(p_metadata, '{}'::jsonb))
  on conflict do nothing;
  return true;
end;
$$;

create or replace function public.v821_get_workspace_manifest(p_workspace_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_latest public.workspace_snapshots;
  v_policy jsonb;
  v_role text;
  v_has_latest boolean := false;
begin
  if auth.uid() is null or not public.v84_is_workspace_member(p_workspace_id) then
    raise exception 'Workspace access denied.' using errcode = '42501';
  end if;
  v_policy := public.v821_ensure_retention_policy(p_workspace_id);
  select * into v_latest from public.workspace_snapshots
  where workspace_id = p_workspace_id
  order by created_at desc limit 1;
  v_has_latest := found;
  select role into v_role from public.workspace_members where workspace_id = p_workspace_id and user_id = auth.uid();
  return jsonb_build_object(
    'workspaceId', p_workspace_id,
    'memberRole', v_role,
    'latestSnapshotHash', case when v_has_latest then v_latest.payload_hash else null end,
    'latestSnapshotAt', case when v_has_latest then v_latest.created_at else null end,
    'latestDeviceId', case when v_has_latest then v_latest.device_id else null end,
    'retention', v_policy,
    'inventory', jsonb_build_object(
      'leads', (select count(*) from public.client_records where workspace_id = p_workspace_id),
      'artifacts', (select count(*) from public.client_artifacts where workspace_id = p_workspace_id),
      'approvedFacts', (select count(*) from public.approved_facts where workspace_id = p_workspace_id),
      'snapshots', (select count(*) from public.workspace_snapshots where workspace_id = p_workspace_id),
      'recoveryCheckpoints', (select count(*) from public.workspace_snapshots where workspace_id = p_workspace_id and retention_class = 'recovery-checkpoint'),
      'auditEvents', (select count(*) from public.workspace_audit_events where workspace_id = p_workspace_id),
      'files', (select count(*) from public.workspace_files where workspace_id = p_workspace_id and deleted_at is null)
    )
  );
end;
$$;

create or replace function public.v821_cloud_health()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rls jsonb;
begin
  select jsonb_object_agg(relname, relrowsecurity)
  into v_rls
  from pg_class
  where relname = any(array[
    'workspaces','workspace_members','client_records','client_artifacts','approved_facts',
    'workspace_snapshots','sync_events','workspace_retention_policies','workspace_audit_events','workspace_files'
  ]) and relkind = 'r';
  return jsonb_build_object(
    'ok', auth.uid() is not null,
    'userId', auth.uid(),
    'workspaces', coalesce((select count(*) from public.workspace_members m where m.user_id = auth.uid()), 0),
    'rlsEnabled', coalesce(v_rls, '{}'::jsonb),
    'foundationVersion', '8.21.0'
  );
end;
$$;

create or replace function public.v821_cloud_diagnostics(p_workspace_id uuid)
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
    'manifest', public.v821_get_workspace_manifest(p_workspace_id),
    'recentAudit', coalesce((
      select jsonb_agg(jsonb_build_object(
        'eventType', e.event_type,
        'createdAt', e.created_at,
        'deviceId', e.device_id,
        'metadata', e.metadata
      ) order by e.created_at desc)
      from (
        select * from public.workspace_audit_events
        where workspace_id = p_workspace_id
        order by created_at desc
        limit 12
      ) e
    ), '[]'::jsonb)
  );
end;
$$;

alter table public.workspace_retention_policies enable row level security;
alter table public.workspace_audit_events enable row level security;
alter table public.workspace_files enable row level security;

drop policy if exists v821_retention_member on public.workspace_retention_policies;
create policy v821_retention_member on public.workspace_retention_policies for select to authenticated
using (public.v84_is_workspace_member(workspace_id));
drop policy if exists v821_audit_member on public.workspace_audit_events;
create policy v821_audit_member on public.workspace_audit_events for select to authenticated
using (public.v84_is_workspace_member(workspace_id));
drop policy if exists v821_files_member on public.workspace_files;
create policy v821_files_member on public.workspace_files for all to authenticated
using (public.v84_is_workspace_member(workspace_id))
with check (public.v84_is_workspace_member(workspace_id));

grant select on public.workspace_retention_policies, public.workspace_audit_events, public.workspace_files to authenticated;
grant execute on function public.v821_ensure_retention_policy(uuid) to authenticated;
grant execute on function public.v821_sync_preflight(uuid, text, uuid) to authenticated;
grant execute on function public.v821_record_sync_checkpoint(uuid, uuid, uuid, text, jsonb, text, text) to authenticated;
grant execute on function public.v821_record_audit_event(uuid, uuid, uuid, text, jsonb) to authenticated;
grant execute on function public.v821_get_workspace_manifest(uuid) to authenticated;
grant execute on function public.v821_cloud_health() to authenticated;
grant execute on function public.v821_cloud_diagnostics(uuid) to authenticated;
