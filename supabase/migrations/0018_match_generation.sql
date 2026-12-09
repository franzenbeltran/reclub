-- 0018_match_generation.sql
-- Automated match generation: scheduled (unscored) matches, schedule metadata,
-- and an atomic organizer-only RPC. Safe to re-run.
--
-- The app generates matchups only. It never invents scores or winners: a
-- scheduled match has winner = null and games = [] until the organizer records
-- the real result.

-- ---------------------------------------------------------------------------
-- 1) matches: allow scheduled matches without a winner.
-- ---------------------------------------------------------------------------
alter table public.matches alter column winner drop not null;

alter table public.matches add column if not exists status text not null default 'completed';
alter table public.matches add column if not exists source text not null default 'manual';
alter table public.matches add column if not exists generation_id text;

-- Replace the old inline winner check (A/B, not null) with a nullable one.
alter table public.matches drop constraint if exists matches_winner_check;
alter table public.matches add constraint matches_winner_check
  check (winner is null or winner in ('A','B'));

alter table public.matches drop constraint if exists matches_status_check;
alter table public.matches add constraint matches_status_check
  check (status in ('scheduled','completed'));

alter table public.matches drop constraint if exists matches_source_check;
alter table public.matches add constraint matches_source_check
  check (source in ('manual','generated'));

-- completed <=> has a winner. Existing rows all have winners, so they remain
-- valid as completed/manual.
alter table public.matches drop constraint if exists matches_status_winner_check;
alter table public.matches add constraint matches_status_winner_check
  check ((status = 'completed' and winner is not null)
      or (status = 'scheduled' and winner is null));

create index if not exists idx_matches_meet_round on public.matches(meet_id, round);
create index if not exists idx_matches_generation on public.matches(generation_id)
  where generation_id is not null;

-- Recording a result on a scheduled match flips it to completed, so existing
-- update code (which sets winner + games) keeps working.
create or replace function public.matches_sync_status()
returns trigger
language plpgsql
as $$
begin
  if new.winner is not null and new.status = 'scheduled' then
    new.status := 'completed';
  end if;
  return new;
end;
$$;

drop trigger if exists matches_sync_status on public.matches;
create trigger matches_sync_status
  before update on public.matches
  for each row execute function public.matches_sync_status();

-- ---------------------------------------------------------------------------
-- 2) meet_schedules: one row per generated schedule (config + metadata).
-- ---------------------------------------------------------------------------
create table if not exists public.meet_schedules (
  id text primary key,
  meet_id text not null references public.meets(id) on delete cascade,
  format text not null check (format in ('ladder','rotating','preset_teams','singles')),
  config jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('active','superseded')),
  created_by text references public.players(id) on delete set null,
  created_at timestamptz not null default now()
);

-- One active schedule per meet (ladder rounds append to it).
create unique index if not exists uq_meet_schedules_active
  on public.meet_schedules(meet_id) where status = 'active';
create index if not exists idx_meet_schedules_meet on public.meet_schedules(meet_id);

alter table public.meet_schedules enable row level security;

drop policy if exists meet_schedules_read on public.meet_schedules;
create policy meet_schedules_read on public.meet_schedules
  for select to authenticated using (true);

drop policy if exists meet_schedules_write_org on public.meet_schedules;
create policy meet_schedules_write_org on public.meet_schedules
  for all to authenticated
  using (public.is_meet_organizer(meet_id))
  with check (public.is_meet_organizer(meet_id));

-- ---------------------------------------------------------------------------
-- 3) Notifications: scheduled/generated rows must not notify one by one.
--    A result notifies when a match is inserted as completed (manual flow) or
--    when a scheduled match becomes completed.
-- ---------------------------------------------------------------------------
create or replace function public.notify_match_result()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_organizer text;
  v_title text;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'completed' or new.source = 'generated' then
      return new;
    end if;
  elsif tg_op = 'UPDATE' then
    if not (old.status = 'scheduled' and new.status = 'completed') then
      return new;
    end if;
  end if;

  select organizer_id, title into v_organizer, v_title
  from public.meets
  where id = new.meet_id;

  if v_organizer is null then
    return new;
  end if;

  insert into public.notifications
    (player_id, actor_id, type, title, body, link_page, link_id)
  select
    mp.player_id,
    v_organizer,
    'match',
    'New match result',
    'A result was added to ' || coalesce(nullif(v_title, ''), 'your meet') || '.',
    'discover.html',
    new.meet_id
  from public.meet_participants mp
  where mp.meet_id = new.meet_id
    and mp.player_id is distinct from v_organizer
    and (mp.is_joined or mp.is_waitlisted);

  return new;
end;
$$;

drop trigger if exists notify_match_result on public.matches;
create trigger notify_match_result
  after insert on public.matches
  for each row execute function public.notify_match_result();

drop trigger if exists notify_match_result_update on public.matches;
create trigger notify_match_result_update
  after update on public.matches
  for each row
  when (old.status = 'scheduled' and new.status = 'completed')
  execute function public.notify_match_result();

-- ---------------------------------------------------------------------------
-- 4) generate_meet_schedule: atomic, organizer-only.
--
--    p_matches: [{ "round": 1, "court": "Court 1",
--                  "teamA": ["p-1","p-2"], "teamB": ["p-3","p-4"] }, ...]
--    p_mode:
--      'create'  new schedule (fails if one is active; idempotent on p_schedule_id)
--      'replace' remove the active schedule's UNSCORED scheduled matches and
--                write the new ones (completed matches are never touched)
--      'append'  add later rounds to the active schedule (ladder)
-- ---------------------------------------------------------------------------
create or replace function public.generate_meet_schedule(
  p_meet_id text,
  p_schedule_id text,
  p_format text,
  p_mode text,
  p_config jsonb,
  p_matches jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := public.current_player_id();
  v_meet record;
  v_active record;
  v_schedule_id text;
  v_item jsonb;
  v_match_id text;
  v_round int;
  v_court text;
  v_a jsonb;
  v_b jsonb;
  v_pid text;
  v_removed int := 0;
  v_created int := 0;
  v_max_round int;
  v_min_new int;
  v_round_players text[];
  v_round_key text;
  v_seen jsonb := '{}'::jsonb;
begin
  if v_me is null then
    raise exception 'Sign in to generate a schedule.' using errcode = '28000';
  end if;

  select id, organizer_id, status into v_meet
  from public.meets where id = p_meet_id for update;
  if not found then
    raise exception 'Meet not found.' using errcode = 'P0002';
  end if;
  if v_meet.organizer_id is distinct from v_me then
    raise exception 'Only the organizer can generate matches.' using errcode = '42501';
  end if;
  if lower(coalesce(v_meet.status, '')) in ('cancelled', 'canceled') then
    raise exception 'Matches cannot be generated for a cancelled meet.' using errcode = '22023';
  end if;

  if p_format not in ('ladder','rotating','preset_teams','singles') then
    raise exception 'Choose a match format.' using errcode = '22023';
  end if;
  if p_mode not in ('create','replace','append') then
    raise exception 'Unknown generation mode.' using errcode = '22023';
  end if;
  if coalesce(nullif(trim(p_schedule_id), ''), '') = '' then
    raise exception 'A schedule id is required.' using errcode = '22023';
  end if;
  if p_matches is null or jsonb_typeof(p_matches) <> 'array'
     or jsonb_array_length(p_matches) = 0 or jsonb_array_length(p_matches) > 400 then
    raise exception 'Provide between 1 and 400 matches.' using errcode = '22023';
  end if;

  -- Idempotent retry of a create: the schedule already exists.
  if p_mode = 'create' and exists (
    select 1 from public.meet_schedules where id = p_schedule_id and meet_id = p_meet_id
  ) then
    return jsonb_build_object('schedule_id', p_schedule_id, 'created', 0, 'removed', 0, 'duplicate', true);
  end if;

  select * into v_active
  from public.meet_schedules
  where meet_id = p_meet_id and status = 'active';

  -- Validate every item before writing anything.
  for v_item in select * from jsonb_array_elements(p_matches) loop
    if v_item ? 'winner' or v_item ? 'games' then
      raise exception 'Generated matches cannot include scores or winners.' using errcode = '22023';
    end if;
    v_round := nullif(v_item->>'round', '')::int;
    if v_round is null or v_round < 1 or v_round > 50 then
      raise exception 'Each match needs a round from 1 to 50.' using errcode = '22023';
    end if;
    v_court := left(trim(coalesce(v_item->>'court', '')), 40);
    if v_court = '' then
      raise exception 'Each match needs a court.' using errcode = '22023';
    end if;
    v_a := coalesce(v_item->'teamA', '[]'::jsonb);
    v_b := coalesce(v_item->'teamB', '[]'::jsonb);
    if jsonb_typeof(v_a) <> 'array' or jsonb_typeof(v_b) <> 'array'
       or jsonb_array_length(v_a) not between 1 and 2
       or jsonb_array_length(v_b) not between 1 and 2 then
      raise exception 'Each team needs 1 or 2 players.' using errcode = '22023';
    end if;

    v_round_key := v_round::text;
    select coalesce(array_agg(x), '{}') into v_round_players
    from jsonb_array_elements_text(coalesce(v_seen->v_round_key, '[]'::jsonb)) x;

    for v_pid in
      select x from jsonb_array_elements_text(v_a) x
      union all
      select x from jsonb_array_elements_text(v_b) x
    loop
      if v_pid = any(v_round_players) then
        raise exception 'A player cannot be in two matches in the same round.' using errcode = '22023';
      end if;
      v_round_players := v_round_players || v_pid;
      if not (
        v_pid = v_meet.organizer_id
        or exists (
          select 1 from public.meet_participants mp
          where mp.meet_id = p_meet_id and mp.player_id = v_pid
            and mp.is_joined and not mp.is_waitlisted
        )
      ) then
        raise exception 'Only joined participants of this meet can be scheduled.' using errcode = '22023';
      end if;
    end loop;
    v_seen := jsonb_set(v_seen, array[v_round_key], to_jsonb(v_round_players), true);
  end loop;

  -- Mode rules.
  if p_mode = 'create' then
    if v_active.id is not null then
      raise exception 'This meet already has a schedule. Regenerate it instead.' using errcode = '23505';
    end if;
  elsif v_active.id is null then
    raise exception 'There is no schedule to %.', p_mode using errcode = 'P0002';
  elsif v_active.format <> p_format then
    raise exception 'The existing schedule uses a different format.' using errcode = '22023';
  end if;

  if p_mode = 'replace' then
    -- Only unscored scheduled rows of this schedule. Completed matches and
    -- anything with recorded games are never deleted.
    with gone as (
      delete from public.matches
      where meet_id = p_meet_id
        and generation_id = v_active.id
        and status = 'scheduled'
        and winner is null
        and jsonb_array_length(coalesce(games, '[]'::jsonb)) = 0
      returning 1
    )
    select count(*) into v_removed from gone;
    v_schedule_id := v_active.id;
    update public.meet_schedules set config = coalesce(p_config, '{}'::jsonb) where id = v_schedule_id;
  elsif p_mode = 'append' then
    select coalesce(max(round), 0) into v_max_round
    from public.matches where meet_id = p_meet_id and generation_id = v_active.id;
    select min((x->>'round')::int) into v_min_new from jsonb_array_elements(p_matches) x;
    if v_min_new <= v_max_round then
      raise exception 'New rounds must come after round %.', v_max_round using errcode = '22023';
    end if;
    if exists (
      select 1 from public.matches
      where meet_id = p_meet_id and generation_id = v_active.id and status = 'scheduled'
    ) then
      raise exception 'Record every score from the previous round before generating the next one.' using errcode = '22023';
    end if;
    v_schedule_id := v_active.id;
    update public.meet_schedules set config = coalesce(p_config, '{}'::jsonb) where id = v_schedule_id;
  else
    v_schedule_id := p_schedule_id;
    insert into public.meet_schedules (id, meet_id, format, config, status, created_by)
    values (v_schedule_id, p_meet_id, p_format, coalesce(p_config, '{}'::jsonb), 'active', v_me);
  end if;

  for v_item in select * from jsonb_array_elements(p_matches) loop
    v_match_id := 'mt-' || (extract(epoch from clock_timestamp()) * 1000)::bigint
                  || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 6);
    insert into public.matches (id, meet_id, round, court, winner, games, status, source, generation_id)
    values (
      v_match_id, p_meet_id,
      (v_item->>'round')::int,
      left(trim(v_item->>'court'), 40),
      null, '[]'::jsonb, 'scheduled', 'generated', v_schedule_id
    );
    insert into public.match_players (match_id, player_id, team)
    select v_match_id, x, 'A' from jsonb_array_elements_text(v_item->'teamA') x
    union all
    select v_match_id, x, 'B' from jsonb_array_elements_text(v_item->'teamB') x;
    v_created := v_created + 1;
  end loop;

  -- One notification per participant for the whole schedule.
  insert into public.notifications
    (player_id, actor_id, type, title, body, link_page, link_id)
  select
    mp.player_id, v_me, 'match', 'Match schedule ready',
    'The organizer set up the matches for ' || coalesce(nullif(m.title, ''), 'your meet') || '.',
    'discover.html', p_meet_id
  from public.meet_participants mp
  join public.meets m on m.id = mp.meet_id
  where mp.meet_id = p_meet_id
    and mp.player_id is distinct from v_me
    and (mp.is_joined or mp.is_waitlisted);

  return jsonb_build_object(
    'schedule_id', v_schedule_id, 'created', v_created, 'removed', v_removed, 'duplicate', false
  );
end;
$$;

revoke all on function public.generate_meet_schedule(text, text, text, text, jsonb, jsonb) from public;
revoke all on function public.generate_meet_schedule(text, text, text, text, jsonb, jsonb) from anon;
grant execute on function public.generate_meet_schedule(text, text, text, text, jsonb, jsonb) to authenticated;

grant select, insert, update, delete on public.meet_schedules to authenticated;
