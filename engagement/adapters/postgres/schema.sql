-- Engagement ledger for PostgreSQL 15+ (hosted, many businesses in one database).
-- Every table carries tenant_id; row-level security is enabled and forced, and
-- the runtime role neither owns the tables nor bypasses RLS. A transaction
-- with no tenant set sees nothing and can write nothing.

create or replace function eng_current_tenant() returns uuid
  language sql stable as $$ select nullif(current_setting('app.tenant_id', true), '')::uuid $$;

create table if not exists eng_programs (
  id uuid primary key,
  tenant_id uuid not null,
  key text not null,
  config jsonb not null,
  status text not null check (status in ('draft','active','paused','retired')),
  created_at timestamptz not null default now(),
  unique (tenant_id, key),
  unique (tenant_id, id)
);

create table if not exists eng_accounts (
  id uuid primary key,
  tenant_id uuid not null,
  program_id uuid not null,
  subject_type text not null check (subject_type in ('contact','organization')),
  subject_id text not null,
  status text not null check (status in ('active','suspended','closed')),
  balance bigint not null,
  held bigint not null check (held >= 0),
  debt bigint not null check (debt >= 0),
  earned bigint not null, spent bigint not null, expired bigint not null, reversed bigint not null, adjusted bigint not null,
  last_activity_at timestamptz,
  consent_at timestamptz, consent_version text,
  opened_at timestamptz, adult_confirmed_at timestamptz, reminded_at timestamptz, pseudonymized_at timestamptz,
  revision bigint not null,
  unique (tenant_id, id),
  unique (tenant_id, program_id, subject_type, subject_id),
  foreign key (tenant_id, program_id) references eng_programs (tenant_id, id)
);

create table if not exists eng_entries (
  id uuid primary key,
  tenant_id uuid not null,
  account_id uuid not null,
  seq bigint not null,
  kind text not null check (kind in ('earn','spend','expire','reverse','adjust','opening')),
  delta bigint not null,
  balance_after bigint not null,
  held_after bigint not null,
  key text not null,
  source_type text, source_id text,
  undoes uuid,
  approval_id text,
  note text, actor text,
  lot_effects jsonb not null,
  at timestamptz not null,
  unique (tenant_id, id),
  unique (account_id, key),
  unique (account_id, seq),
  foreign key (tenant_id, account_id) references eng_accounts (tenant_id, id),
  foreign key (tenant_id, undoes) references eng_entries (tenant_id, id)
);
create index if not exists eng_entries_undoes on eng_entries (tenant_id, undoes);

create or replace function eng_refuse_change() returns trigger language plpgsql as $$
begin raise exception 'eng_entries is append-only'; end $$;
drop trigger if exists eng_entries_append_only on eng_entries;
create trigger eng_entries_append_only before update or delete on eng_entries
  for each row execute function eng_refuse_change();

create table if not exists eng_lots (
  id uuid primary key,
  tenant_id uuid not null,
  account_id uuid not null,
  entry_id uuid not null,
  original bigint not null check (original > 0),
  remaining bigint not null check (remaining >= 0 and remaining <= original),
  earned_at timestamptz not null,
  expires_at timestamptz,
  state text not null check (state in ('open','used','expired','withdrawn')),
  unique (tenant_id, id),
  foreign key (tenant_id, account_id) references eng_accounts (tenant_id, id),
  foreign key (tenant_id, entry_id) references eng_entries (tenant_id, id)
);
create index if not exists eng_lots_open on eng_lots (tenant_id, account_id, state, expires_at);

create table if not exists eng_holds (
  id uuid primary key,
  tenant_id uuid not null,
  account_id uuid not null,
  amount bigint not null check (amount > 0),
  state text not null check (state in ('held','captured','released','lapsed')),
  key text not null,
  created_at timestamptz not null, expires_at timestamptz not null, settled_at timestamptz,
  unique (tenant_id, id),
  unique (account_id, key),
  foreign key (tenant_id, account_id) references eng_accounts (tenant_id, id)
);

create table if not exists eng_approvals (
  id uuid primary key,
  tenant_id uuid not null,
  subject text not null,
  account_id uuid,
  amount bigint not null,
  reason text not null,
  requested_by text not null, requested_at timestamptz not null,
  state text not null check (state in ('pending','approved','declined','withdrawn','lapsed')),
  decided_by text, decided_at timestamptz, lapses_at timestamptz not null,
  mode text not null default 'team' check (mode in ('team','solo')),
  cool_off_until timestamptz,
  needs jsonb not null default '[]',
  grants jsonb not null default '[]',
  direct boolean not null default false,
  unique (tenant_id, id),
  foreign key (tenant_id, account_id) references eng_accounts (tenant_id, id),
  check (decided_by is null or state <> 'approved' or decided_by <> requested_by
         or (mode = 'solo' and subject not in ('balance_transfer','bulk_import') and cool_off_until is not null and decided_at >= cool_off_until)
         or jsonb_array_length(needs) >= 2),
  check (state <> 'approved' or decided_by is not null or direct)
);

create table if not exists eng_outbox (
  id text primary key,
  tenant_id uuid not null,
  type text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  attempts int not null default 0
);

do $$
declare t text;
begin
  foreach t in array array['eng_programs','eng_accounts','eng_entries','eng_lots','eng_holds','eng_approvals','eng_outbox'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('drop policy if exists tenant_only on %I', t);
    execute format('create policy tenant_only on %I using (tenant_id = eng_current_tenant()) with check (tenant_id = eng_current_tenant())', t);
  end loop;
end $$;
