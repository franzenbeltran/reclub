-- 0015_player_profiles.sql
-- Player profile view data. Safe to re-run.
--
-- The profile page reads public.players for identity, public.player_sports for
-- the sport cards, and public.club_members (0013) for the clubs grid. Clubs are
-- not duplicated here on purpose: membership has a single source of truth.

-- ---------------------------------------------------------------------------
-- 1) Profile fields on the existing players table.
-- ---------------------------------------------------------------------------
alter table public.players
  add column if not exists username text,
  add column if not exists gender text,
  add column if not exists age_group text,
  add column if not exists avatar_url text,
  add column if not exists last_active_at timestamptz;

-- Backfill display handles for existing players. Usernames are display-only
-- here, so they are intentionally not unique: the client also derives a
-- fallback handle from display_name when this column is empty.
update public.players p
set username = left(s.slug, 20) || '_' || right(replace(p.id, '-', ''), 4)
from (
  select
    id,
    nullif(
      trim(both '_' from regexp_replace(lower(coalesce(display_name, '')), '[^a-z0-9]+', '_', 'g')),
      ''
    ) as slug
  from public.players
  where coalesce(trim(username), '') = ''
) s
where p.id = s.id
  and s.slug is not null;

-- Keep new players populated too (signup inserts, seeds, client upserts).
create or replace function public.set_player_username()
returns trigger
language plpgsql
as $$
declare
  slug text;
begin
  if coalesce(trim(new.username), '') = '' then
    slug := nullif(
      trim(both '_' from regexp_replace(lower(coalesce(new.display_name, '')), '[^a-z0-9]+', '_', 'g')),
      ''
    );
    new.username := coalesce(slug, 'player') || '_' || right(replace(coalesce(new.id, ''), '-', ''), 4);
  end if;
  return new;
end;
$$;

drop trigger if exists set_player_username_before on public.players;
create trigger set_player_username_before
  before insert on public.players
  for each row execute function public.set_player_username();

-- ---------------------------------------------------------------------------
-- 2) Per-sport profile rows.
-- ---------------------------------------------------------------------------
create table if not exists public.player_sports (
  player_id text not null references public.players(id) on delete cascade,
  sport_name text not null,
  dupr_status text not null default 'not_connected',
  skill_level text not null default '',
  created_at timestamptz not null default now(),
  primary key (player_id, sport_name)
);

create index if not exists idx_player_sports_player
  on public.player_sports(player_id);

-- Backfill the sports each player already lists in players.sports.
insert into public.player_sports (player_id, sport_name)
select p.id, initcap(trim(s))
from public.players p
cross join lateral unnest(string_to_array(coalesce(p.sports, ''), ',')) as s
where trim(s) <> ''
on conflict (player_id, sport_name) do nothing;

-- ---------------------------------------------------------------------------
-- 3) RLS: profiles are directory-visible; only the owner writes their sports.
-- ---------------------------------------------------------------------------
alter table public.player_sports enable row level security;

drop policy if exists player_sports_read on public.player_sports;
create policy player_sports_read on public.player_sports
  for select to authenticated
  using (true);

drop policy if exists player_sports_write_self on public.player_sports;
create policy player_sports_write_self on public.player_sports
  for all to authenticated
  using (player_id = public.current_player_id())
  with check (player_id = public.current_player_id());

grant select, insert, update, delete on public.player_sports to authenticated;
