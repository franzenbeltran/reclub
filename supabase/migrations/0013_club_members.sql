-- 0013_club_members.sql
-- Real club membership. Safe to re-run.
--
-- Before this migration, "my clubs" was inferred from the player's primary
-- club and from every meet they had ever joined, including meets they left.
-- This table records explicit membership instead.
--
-- Backfill: existing players are treated as members of their primary club.
-- The canonical link is players.club_id; older rows that only carry a display
-- name fall back to matching clubs.name against players.club_name. No other
-- membership is invented.

create table if not exists public.club_members (
  club_id text not null references public.clubs(id) on delete cascade,
  player_id text not null references public.players(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (club_id, player_id)
);

create index if not exists idx_club_members_player
  on public.club_members(player_id);
create index if not exists idx_club_members_club
  on public.club_members(club_id);

-- ---------------------------------------------------------------------------
-- 1) Backfill from the documented primary club field.
--    players.club_id is the canonical link; players.club_name is only a
--    display fallback for rows created before club_id was populated.
-- ---------------------------------------------------------------------------
insert into public.club_members (club_id, player_id)
select p.club_id, p.id
from public.players p
where p.club_id is not null
on conflict (club_id, player_id) do nothing;

insert into public.club_members (club_id, player_id)
select c.id, p.id
from public.players p
join public.clubs c
  on lower(trim(c.name)) = lower(trim(p.club_name))
where p.club_id is null
  and coalesce(trim(p.club_name), '') <> ''
on conflict (club_id, player_id) do nothing;

-- ---------------------------------------------------------------------------
-- 2) RLS: directory-visible membership, self-service join/leave only.
-- ---------------------------------------------------------------------------
alter table public.club_members enable row level security;

drop policy if exists club_members_select_all on public.club_members;
create policy club_members_select_all on public.club_members
  for select to anon, authenticated
  using (true);

drop policy if exists club_members_insert_self on public.club_members;
create policy club_members_insert_self on public.club_members
  for insert to authenticated
  with check (player_id = public.current_player_id());

drop policy if exists club_members_delete_self on public.club_members;
create policy club_members_delete_self on public.club_members
  for delete to authenticated
  using (player_id = public.current_player_id());

grant select on public.club_members to anon;
grant select on public.club_members to authenticated;
grant insert, delete on public.club_members to authenticated;

-- Realtime so the club page can keep member counts accurate across tabs.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'club_members'
     ) then
    alter publication supabase_realtime add table public.club_members;
  end if;
end $$;

alter table public.club_members replica identity full;
