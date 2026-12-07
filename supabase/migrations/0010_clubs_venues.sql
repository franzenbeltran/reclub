-- 0010_clubs_venues.sql
-- Club profiles, venue records, and meet -> venue links. Safe to re-run.

-- ---------------------------------------------------------------------------
-- 1) Club profile fields.
-- ---------------------------------------------------------------------------
alter table public.clubs
  add column if not exists description text not null default '';
alter table public.clubs
  add column if not exists location text not null default '';
alter table public.clubs
  add column if not exists city text not null default '';

update public.clubs set
  description = case id
    when 'c-mad' then 'Cebu''s home court for DUPR nights, rotating doubles, and all-level open play. Friendly games, fast rallies, and a post-match coffee crowd.'
    when 'c-rally' then 'Competitive social play at The Courts Of Cebu. Weekly men''s and women''s DUPR sessions plus weekend open doubles.'
    when 'c-court' then 'A community-first club running beginner clinics and high-energy all-level meets across Cebu.'
    when 'c-xcourt' then 'Big-court sessions with a competitive edge. Home of the Thursday night 5C3H rotation.'
    when 'c-dink' then 'A relaxed neighborhood club focused on dinking drills, social doubles, and first-timers.'
    when 'c-norte' then 'North Cebu''s growing pickleball family. Weekend meets and beginner-friendly open play.'
    when 'c-luzz' then 'Tournament-style play and pro exhibitions, including the Reclub vs. The World tour stops.'
    when 'c-reclub' then 'The traveling Reclub squad. Community meets, international friendlies, and tour updates.'
    else description
  end,
  location = case id
    when 'c-mad' then 'Mad Lads Pickleball'
    when 'c-rally' then 'The Courts Of Cebu'
    when 'c-court' then 'Court District Cebu'
    when 'c-xcourt' then 'XCOURT'
    when 'c-dink' then 'DINK SPOT'
    when 'c-norte' then 'Norte Uno Pickleball'
    when 'c-luzz' then 'Luzz Pro Tour Arena'
    when 'c-reclub' then 'Reclub Arena'
    else location
  end,
  city = case id
    when 'c-mad' then 'Cebu City'
    when 'c-rally' then 'Cebu City'
    when 'c-court' then 'Cebu City'
    when 'c-xcourt' then 'Lapu-Lapu City'
    when 'c-dink' then 'Cebu City'
    when 'c-norte' then 'Consolacion'
    when 'c-luzz' then 'Cebu City'
    when 'c-reclub' then 'Cebu City'
    else city
  end
where id in ('c-mad','c-rally','c-court','c-xcourt','c-dink','c-norte','c-luzz','c-reclub');

-- ---------------------------------------------------------------------------
-- 2) Venues.
-- ---------------------------------------------------------------------------
create table if not exists public.venues (
  id text primary key,
  club_id text references public.clubs(id) on delete set null,
  name text not null,
  address text not null default '',
  city text not null default '',
  lat double precision,
  lng double precision,
  created_at timestamptz not null default now()
);

create index if not exists idx_venues_club on public.venues(club_id);
create index if not exists idx_venues_name on public.venues(lower(name));

insert into public.venues (id, club_id, name, address, city, lat, lng) values
  ('v-mad',   'c-mad',   'Mad Lads Pickleball', '12 F. Ramos St, Cebu City',       'Cebu City',      10.3157, 123.8854),
  ('v-rally', 'c-rally', 'The Courts Of Cebu',   '8 Banilad Rd, Cebu City',        'Cebu City',      10.3320, 123.9030),
  ('v-court', 'c-court', 'Court District Cebu',  '45 Osmeña Blvd, Cebu City',      'Cebu City',      10.3070, 123.9000),
  ('v-xcourt','c-xcourt','XCOURT',               'Mactan, Lapu-Lapu City',         'Lapu-Lapu City', 10.2900, 123.9700),
  ('v-dink',  'c-dink',  'DINK SPOT',            '22 Gorordo Ave, Cebu City',      'Cebu City',      10.3400, 123.8900),
  ('v-norte', 'c-norte', 'Norte Uno Pickleball', 'Consolacion Sports Complex',     'Consolacion',    10.3800, 123.9600),
  ('v-luzz',  'c-luzz',  'Luzz Pro Tour Arena',  'IT Park, Cebu City',             'Cebu City',      10.3300, 123.9070),
  ('v-reclub','c-reclub','Reclub Arena',         'Cebu Business Park',             'Cebu City',      10.3180, 123.9050)
on conflict (id) do update set
  club_id = excluded.club_id,
  name = excluded.name,
  address = excluded.address,
  city = excluded.city,
  lat = excluded.lat,
  lng = excluded.lng;

-- ---------------------------------------------------------------------------
-- 3) Link meets to venues while keeping the free-text fallback for old rows.
-- ---------------------------------------------------------------------------
alter table public.meets
  add column if not exists venue_id text references public.venues(id) on delete set null;

create index if not exists idx_meets_venue on public.meets(venue_id);

update public.meets m
set venue_id = v.id
from public.venues v
where m.venue_id is null
  and (
    lower(trim(m.venue)) = lower(trim(v.name))
    or lower(trim(m.location)) = lower(trim(v.name))
    or (m.club_id is not null and m.club_id = v.club_id)
  );

-- ---------------------------------------------------------------------------
-- 4) RLS + grants. Clubs and venues are public read-only directories.
-- ---------------------------------------------------------------------------
alter table public.venues enable row level security;

drop policy if exists venues_select_all on public.venues;
create policy venues_select_all on public.venues
  for select to anon, authenticated
  using (true);

grant select on public.venues to anon;
grant select, insert, update, delete on public.venues to authenticated;

-- Clubs already have read policies from 0002. Re-assert the directory read
-- policy so this migration also works on a schema created before 0002 ran.
drop policy if exists clubs_select_all on public.clubs;
create policy clubs_select_all on public.clubs
  for select to anon, authenticated
  using (true);

-- ---------------------------------------------------------------------------
-- 5) Realtime for the directory (so club/venue edits show up live).
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
  tables text[] := array['clubs', 'venues'];
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array tables loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

alter table public.venues replica identity full;
alter table public.clubs replica identity full;
