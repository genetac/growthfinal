-- Maps SEO Scanner v9.5.9.0 — B0 security hardening (plan §C.2.12, §C.3.10, §C.3.13, §C.3.15)
--
-- This migration bundles four B0 security/doc fixes that all touch existing
-- tables. Bundling them in one file reduces migration churn.
--
-- §C.2.12  Restrict direct-write hole on client_records / client_artifacts /
--          approved_facts. The `for all` policies are dropped and recreated
--          as `for select`. All writes must go through v84_apply_workspace_sync
--          (the last-writer-wins RPC) — this prevents a misbehaving client
--          from bypassing the source_updated_at guard.
--
-- §C.3.10  Add CHECK constraint on workspace_audit_events.metadata that
--          rejects rows whose metadata::text matches a secret-detection
--          regex. Belt-and-suspenders: the v9590_record_ai_review_event
--          function already refuses secret-shaped metadata, but a future
--          RPC could be careless. This guardrail catches it at the table.
--
-- §C.3.13  Add comments to intake_events, outreach_threads, research_runs
--          clarifying "Phase A contract only; populated in Phase B+". The
--          tables are kept (they are referenced by indices and the
--          v900_phase_a_diagnostics function) but the comments make the
--          contract status unambiguous.
--
-- §C.3.15  Restrict the workspace_files policy from `for all` to `for select`
--          and add a comment "no writes until storage adapter ships". This
--          closes the dead-schema risk where a row could be inserted pointing
--          to a non-existent storage object. The vault-private bucket is NOT
--          created in B0 — that's a B1+ decision when the storage adapter
--          actually ships.
--
-- Safe additive migration. All statements are idempotent. Re-runnable.

-- ============================================================================
-- §C.2.12 — Close direct-write hole on sync tables
-- ============================================================================
-- The extension writes through security-definer RPCs (v84_apply_workspace_sync).
-- These `for select` policies keep read access for future team UI and
-- server-side adapters but block direct INSERT/UPDATE/DELETE from authenticated
-- clients. A client that wants to write must call v84_apply_workspace_sync,
-- which enforces the source_updated_at last-writer-wins guard.

drop policy if exists v84_clients_member on public.client_records;
create policy v84_clients_member on public.client_records
  for select to authenticated
  using (public.v84_is_workspace_member(workspace_id));

drop policy if exists v84_artifacts_member on public.client_artifacts;
create policy v84_artifacts_member on public.client_artifacts
  for select to authenticated
  using (public.v84_is_workspace_member(workspace_id));

drop policy if exists v84_facts_member on public.approved_facts;
create policy v84_facts_member on public.approved_facts
  for select to authenticated
  using (public.v84_is_workspace_member(workspace_id));

-- Sanity-assert: no `for all` policy remains on these three tables.
do $$
declare
  v_for_all_count integer;
begin
  select count(*) into v_for_all_count
  from pg_policies
  where tablename in ('client_records', 'client_artifacts', 'approved_facts')
    and cmd = 'ALL';
  if v_for_all_count > 0 then
    raise exception 'v9.5.9.0 B0 §C.2.12: expected zero for-all policies on sync tables, found %.', v_for_all_count;
  end if;
end $$;

-- ============================================================================
-- §C.3.10 — Guardrail on workspace_audit_events.metadata
-- ============================================================================
-- The CHECK constraint rejects rows whose metadata::text matches a
-- secret-detection regex. This is defense-in-depth on top of the
-- v9590_record_ai_review_event function's own check. The regex covers the
-- common secret shapes (api_key, secret, token, password, authorization,
-- credential, bearer, OpenAI sk-..., Google AIza..., Supabase sb_publishable_...).
--
-- The constraint is added with `not valid` so existing rows are NOT
-- re-validated (there shouldn't be any non-conforming rows, but `not valid`
-- avoids a full-table scan on a large audit_events table). New rows ARE
-- validated.

drop constraint if exists no_secrets_in_metadata on public.workspace_audit_events;
alter table public.workspace_audit_events
  add constraint no_secrets_in_metadata
  check (not metadata::text ~* '(?:api[_-]?key|secret|token|password|authorization|credential|bearer|sk-[a-z0-9]{8,}|AIza[a-z0-9_-]{12,}|sb_publishable_)') not valid;

-- Sanity-assert: the constraint exists.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'no_secrets_in_metadata'
      and conrelid = 'public.workspace_audit_events'::regclass
  ) then
    raise exception 'v9.5.9.0 B0 §C.3.10: no_secrets_in_metadata constraint was not created.';
  end if;
end $$;

-- ============================================================================
-- §C.3.13 — Comments on empty contract tables
-- ============================================================================
-- These tables ship in v9.0.0 but no edge function populates them. The
-- comments make the "Phase A contract only; populated in Phase B+" status
-- unambiguous to anyone reading the schema.

comment on table public.intake_events is
  'Phase A contract only; populated in Phase B+ when email/SMS/WhatsApp/voice/web intake adapters ship. v9.5.9.0 B0 §C.3.13.';

comment on table public.outreach_threads is
  'Phase A contract only; populated in Phase B+ when outbound outreach adapters ship. v9.5.9.0 B0 §C.3.13.';

comment on table public.research_runs is
  'Phase A contract only; populated in Phase B1 when the first provider execution-plane adapter ships (DataForSEO SERP recommended). v9.5.9.0 B0 §C.3.13.';

-- ============================================================================
-- §C.3.15 — Lock down workspace_files policy
-- ============================================================================
-- The v821 migration created workspace_files with a `for all` policy and a
-- default bucket_name of 'vault-private' — but no such bucket exists. A
-- client could insert a row pointing to a non-existent object_path. We
-- restrict the policy to `for select` and add a comment so no writes happen
-- until the storage adapter actually ships in B1+.

drop policy if exists v821_files_member on public.workspace_files;
create policy v821_files_member on public.workspace_files
  for select to authenticated
  using (public.v84_is_workspace_member(workspace_id));

comment on table public.workspace_files is
  'Phase A contract only; NO WRITES until the storage adapter ships in B1+. The vault-private bucket is intentionally NOT created in B0. v9.5.9.0 B0 §C.3.15.';

-- Sanity-assert: no `for all` policy remains on workspace_files.
do $$
declare
  v_for_all_count integer;
begin
  select count(*) into v_for_all_count
  from pg_policies
  where tablename = 'workspace_files'
    and cmd = 'ALL';
  if v_for_all_count > 0 then
    raise exception 'v9.5.9.0 B0 §C.3.15: expected zero for-all policies on workspace_files, found %.', v_for_all_count;
  end if;
end $$;

-- ============================================================================
-- Done.
-- ============================================================================
do $$
begin
  raise notice 'v9.5.9.0 B0 security hardening migration applied: §C.2.12 (sync tables select-only), §C.3.10 (audit metadata guardrail), §C.3.13 (contract-table comments), §C.3.15 (workspace_files select-only).';
end $$;
