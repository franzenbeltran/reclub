-- 0005_grants.sql
-- Table privileges for Supabase's anon / authenticated roles.
--
-- Recent Supabase projects do not always inherit the old default grants, which
-- makes every REST call fail with:
--   permission denied for table players
-- RLS policies decide WHICH rows are visible; grants decide whether the role may
-- touch the table at all. Both are required.

grant usage on schema public to anon, authenticated;

-- Anonymous visitors only read (and RLS still applies).
grant select on all tables in schema public to anon;

-- Signed-in users can read/write; RLS policies restrict the actual rows.
grant select, insert, update, delete on all tables in schema public to authenticated;

grant usage, select on all sequences in schema public to anon, authenticated;

-- Apply the same privileges to tables created later.
alter default privileges in schema public grant select on tables to anon;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to anon, authenticated;
