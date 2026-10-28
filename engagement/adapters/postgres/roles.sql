-- Run once per database by the owner role. Role names are deployment choices.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'eng_app') then create role eng_app nologin nobypassrls; end if;
end $$;
grant select, insert, update on eng_programs, eng_accounts, eng_lots, eng_holds, eng_approvals, eng_outbox to eng_app;
grant select, insert on eng_entries to eng_app;          -- never update or delete
grant execute on function eng_current_tenant() to eng_app;
