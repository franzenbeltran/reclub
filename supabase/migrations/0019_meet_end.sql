-- 0019_meet_end.sql
-- Ending a meet: manual "End meet now" for organizers, and automatic closing
-- of meets whose end time has passed, each followed by a "How was the meet?"
-- notification (kudos reminder). Safe to re-run.
--
-- Run after 0018. Nothing here changes existing data until a meet ends.

-- ---------------------------------------------------------------------------
-- 1) Shared helper: tell joined players the meet is over.
--    Not callable by clients; only by the functions below.
-- ---------------------------------------------------------------------------
create or replace function public._notify_meet_ended(p_meet_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_meet public.meets%rowtype;
begin
  select * into v_meet from public.meets where id = p_meet_id;
  if not found then
    return;
  end if;

  insert into public.notifications
    (player_id, actor_id, type, title, body, link_page, link_id)
  select
    mp.player_id,
    v_meet.organizer_id,
    'meet_ended',
    'How was the meet?',
    coalesce(v_meet.title, 'Your meet') || ' has ended. Give kudos to the players you enjoyed.',
    'discover.html',
    v_meet.id
  from public.meet_participants mp
  where mp.meet_id = v_meet.id
    and mp.is_joined
    and mp.player_id is distinct from v_meet.organizer_id;
end;
$$;

revoke all on function public._notify_meet_ended(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2) "Meet updated" must not fire when a meet simply ends (ending also sets
--    ends_at). Same body as 0014 plus one early return.
-- ---------------------------------------------------------------------------
create or replace function public.notify_meet_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type text;
  v_title text;
  v_body text;
begin
  if new.organizer_id is null then
    return new;
  end if;

  -- Ending a meet has its own notification (_notify_meet_ended).
  if new.status = 'ended' and old.status is distinct from 'ended' then
    return new;
  end if;

  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    v_type := 'meet_cancel';
    v_title := 'Meet cancelled';
    v_body := coalesce(new.title, 'A meet') || ' was cancelled by the organizer.';
  elsif new.title is distinct from old.title
     or new.sport is distinct from old.sport
     or new.tag is distinct from old.tag
     or new.starts_at is distinct from old.starts_at
     or new.ends_at is distinct from old.ends_at
     or new.venue is distinct from old.venue
     or new.venue_id is distinct from old.venue_id
     or new.location is distinct from old.location
     or new.club_id is distinct from old.club_id
     or new.club_name is distinct from old.club_name
     or new.fee is distinct from old.fee
     or new.max_players is distinct from old.max_players
     or new.description is distinct from old.description then
    v_type := 'meet_update';
    v_title := 'Meet updated';
    v_body := coalesce(new.title, 'A meet') || ' has new details.';
  else
    return new;
  end if;

  insert into public.notifications
    (player_id, actor_id, type, title, body, link_page, link_id)
  select
    mp.player_id,
    new.organizer_id,
    v_type,
    v_title,
    v_body,
    'discover.html',
    new.id
  from public.meet_participants mp
  where mp.meet_id = new.id
    and mp.player_id is distinct from new.organizer_id
    and (mp.is_joined or mp.is_waitlisted);

  return new;
end;
$$;

drop trigger if exists notify_meet_update on public.meets;
create trigger notify_meet_update
  after update on public.meets
  for each row execute function public.notify_meet_update();

-- ---------------------------------------------------------------------------
-- 3) Manual: the organizer ends the meet now.
-- ---------------------------------------------------------------------------
create or replace function public.end_meet(p_meet_id text)
returns public.meets
language plpgsql
security definer
set search_path = public
as $$
declare
  v_meet public.meets%rowtype;
begin
  select * into v_meet from public.meets where id = p_meet_id for update;
  if not found then
    raise exception 'Meet not found.';
  end if;
  if v_meet.organizer_id is distinct from public.current_player_id() then
    raise exception 'Only the organizer can end this meet.';
  end if;
  if lower(coalesce(v_meet.status, '')) in ('cancelled', 'canceled') then
    raise exception 'A cancelled meet cannot be ended.';
  end if;
  if lower(coalesce(v_meet.status, '')) = 'ended' then
    raise exception 'This meet has already ended.';
  end if;

  update public.meets
     set status = 'ended',
         ends_at = case
           when ends_at is null or ends_at > now() then now()
           else ends_at
         end
   where id = p_meet_id
   returning * into v_meet;

  perform public._notify_meet_ended(p_meet_id);
  return v_meet;
end;
$$;

revoke all on function public.end_meet(text) from public, anon;
grant execute on function public.end_meet(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4) Automatic: close every meet whose end time has passed.
--    A meet without an end time closes 3 hours after it starts.
--    The status change is the guard, so each meet is processed exactly once.
-- ---------------------------------------------------------------------------
create or replace function public.finalize_ended_meets()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_ids text[];
begin
  with closed as (
    update public.meets
       set status = 'ended'
     where lower(coalesce(status, '')) in ('open', 'full', 'upcoming', '')
       and coalesce(ends_at, starts_at + interval '3 hours') < now()
    returning id
  )
  select coalesce(array_agg(id), '{}') into v_ids from closed;

  foreach v_id in array v_ids loop
    perform public._notify_meet_ended(v_id);
  end loop;
  return coalesce(array_length(v_ids, 1), 0);
end;
$$;

revoke all on function public.finalize_ended_meets() from public, anon, authenticated;

-- Safe for signed-in clients: it only closes meets already past their end
-- time, and it is idempotent. Used as the fallback when pg_cron is unavailable.
create or replace function public.finalize_ended_meets_public()
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_player_id() is null then
    return 0;
  end if;
  return public.finalize_ended_meets();
end;
$$;

revoke all on function public.finalize_ended_meets_public() from public, anon;
grant execute on function public.finalize_ended_meets_public() to authenticated;

-- ---------------------------------------------------------------------------
-- 5) Schedule it every 10 minutes when pg_cron is available. If it is not,
--    this block does nothing and the client fallback still closes meets.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    if exists (select 1 from cron.job where jobname = 'weclub-finalize-meets') then
      perform cron.unschedule('weclub-finalize-meets');
    end if;
    perform cron.schedule('weclub-finalize-meets', '*/10 * * * *', 'select public.finalize_ended_meets()');
  end if;
exception when others then
  raise notice 'pg_cron scheduling skipped: %', sqlerrm;
end;
$$;
