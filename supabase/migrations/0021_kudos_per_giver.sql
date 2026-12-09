-- 0021_kudos_per_giver.sql
-- Kudos belong to the meet they were given in, and every giver has their own.
-- Safe to re-run. Run after 0020.
--
-- Before: unique (meet_id, player_id, category) meant the first person to give
-- a category to a player in a meet blocked everyone else.
-- Now: unique (meet_id, player_id, category, given_by). Each giver can give each
-- category to each player once per meet; a different meet starts clean.
-- Totals on profiles and the leaderboard count every row, so they stack up.
-- The GIVER must also be in the meet (joined, not waitlisted, or the organizer),
-- and an ended or cancelled meet is read-only. Existing rows are kept.

do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    where con.conrelid = 'public.kudos'::regclass
      and con.contype = 'u'
      and (
        select array_agg(att.attname order by att.attname)
        from unnest(con.conkey) k
        join pg_attribute att on att.attrelid = con.conrelid and att.attnum = k
      ) = array['category', 'meet_id', 'player_id']::name[]
  loop
    execute format('alter table public.kudos drop constraint %I', c.conname);
  end loop;
end;
$$;

create unique index if not exists kudos_meet_player_category_giver_key
  on public.kudos (meet_id, player_id, category, given_by);

drop policy if exists kudos_insert_auth on public.kudos;
create policy kudos_insert_auth on public.kudos
  for insert to authenticated
  with check (
    given_by = public.current_player_id()
    and player_id <> given_by
    -- open meets only: not cancelled, not ended, end time not passed
    and exists (
      select 1
      from public.meets m
      where m.id = kudos.meet_id
        and lower(m.status) not in ('cancelled', 'canceled', 'ended')
        and (m.ends_at is null or m.ends_at > now())
    )
    -- the giver is in the meet
    and (
      exists (
        select 1
        from public.meet_participants mp
        where mp.meet_id = kudos.meet_id
          and mp.player_id = kudos.given_by
          and mp.is_joined = true
          and mp.is_waitlisted = false
      )
      or public.is_meet_organizer(kudos.meet_id)
    )
    -- so is the recipient
    and (
      exists (
        select 1
        from public.meet_participants mp
        where mp.meet_id = kudos.meet_id
          and mp.player_id = kudos.player_id
          and mp.is_joined = true
          and mp.is_waitlisted = false
      )
      or exists (
        select 1
        from public.meets m
        where m.id = kudos.meet_id
          and m.organizer_id = kudos.player_id
      )
    )
  );
