-- 0004_auth_profiles.sql
-- Auto-create a fresh player profile when a new auth user signs up.
--
-- This migration is safe to re-run. It also repairs common problems that make
-- Supabase Auth return "Database error saving new user" (HTTP 500):
--   * missing players.sports column
--   * a stale trigger on auth.users pointing at a table that no longer exists
--   * the trigger function being unable to insert into public.players
--   * seeded placeholder emails colliding with a real signup email

-- ---------------------------------------------------------------------------
-- 1) Required column
-- ---------------------------------------------------------------------------
alter table public.players
  add column if not exists sports text not null default 'Pickleball';

-- ---------------------------------------------------------------------------
-- 2) Remove stale signup triggers (keep only the one this migration owns)
-- ---------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select t.tgname
    from pg_trigger t
    join pg_proc p on p.oid = t.tgfoid
    where t.tgrelid = 'auth.users'::regclass
      and not t.tgisinternal
      and p.proname <> 'handle_new_auth_user'
  loop
    execute format('drop trigger %I on auth.users', r.tgname);
    raise notice 'Dropped stale auth trigger %', r.tgname;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3) Trigger function
--    security definer + exception guard: a profile problem must never block
--    account creation. Failures are logged as warnings in Postgres logs.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_player_id text;
  display_name text;
  initials text;
  club_name text;
  location text;
  sports text;
  parts text[];
begin
  if exists (select 1 from public.players p where p.auth_user_id = new.id) then
    return new;
  end if;

  display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    split_part(coalesce(new.email, 'user'), '@', 1),
    'Player'
  );
  club_name := coalesce(nullif(trim(new.raw_user_meta_data ->> 'club_name'), ''), '');
  location := coalesce(nullif(trim(new.raw_user_meta_data ->> 'location'), ''), '');
  sports := coalesce(nullif(trim(new.raw_user_meta_data ->> 'sports'), ''), 'Pickleball');

  parts := regexp_split_to_array(trim(display_name), '\s+');
  initials := upper(
    coalesce(left(parts[1], 1), '') || coalesce(left(parts[2], 1), '')
  );
  if length(initials) = 0 then initials := 'U'; end if;

  new_player_id := 'u-' || replace(new.id::text, '-', '');

  insert into public.players (
    id, auth_user_id, email, display_name, initials, avatar_color,
    club_name, location, dupr, kudos_base, sports
  ) values (
    new_player_id,
    new.id,
    lower(new.email),
    display_name,
    initials,
    '#3b38f2',
    club_name,
    location,
    0,
    '{"driving":0,"serve":0,"dinking":0,"volley":0,"dropShot":0,"sportsmanship":0}'::jsonb,
    sports
  )
  on conflict (auth_user_id) do nothing;

  return new;
exception
  when others then
    -- Never break auth signup. The client also creates the profile after login.
    raise warning 'handle_new_auth_user failed for %: %', new.id, sqlerrm;
    return new;
end;
$$;

-- Make sure the function runs as a role that can write to public.players.
alter function public.handle_new_auth_user() owner to postgres;
grant select, insert, update, delete on public.players to postgres;

-- ---------------------------------------------------------------------------
-- 4) Trigger
-- ---------------------------------------------------------------------------
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ---------------------------------------------------------------------------
-- 5) RLS fallback: a signed-in user can create their own player row
-- ---------------------------------------------------------------------------
drop policy if exists players_insert_self on public.players;
create policy players_insert_self on public.players for insert to authenticated
  with check (auth_user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 6) Seeded placeholder emails must not block real signups
-- ---------------------------------------------------------------------------
alter table public.players drop constraint if exists players_email_key;
