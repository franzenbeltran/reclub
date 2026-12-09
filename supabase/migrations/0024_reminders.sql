-- 0024_reminders.sql
-- Meet reminders (24 h and 2 h before the start), a "kudos closing soon"
-- reminder, and the corrected end-of-meet text. Safe to re-run. Run after 0023.

-- ---------------------------------------------------------------------------
-- 1) End-of-meet text now mentions the 24-hour kudos window.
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
    coalesce(v_meet.title, 'Your meet') || ' has ended. You have 24 hours to give kudos.',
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
-- 2) One row per reminder that was already sent, so nothing is sent twice.
-- ---------------------------------------------------------------------------
create table if not exists public.reminder_log (
  meet_id text not null references public.meets(id) on delete cascade,
  player_id text not null references public.players(id) on delete cascade,
  kind text not null check (kind in ('start_24h', 'start_2h', 'kudos_closing')),
  sent_at timestamptz not null default now(),
  primary key (meet_id, player_id, kind)
);

alter table public.reminder_log enable row level security;
-- No policies: only the security definer function below touches it.

-- ---------------------------------------------------------------------------
-- 3) Send every reminder that is due. Idempotent: reminder_log is the guard.
--    - start_24h : between 24 h and 2 h before the start (so a late join still
--                  gets one), only if the meet starts within 24 h
--    - start_2h  : within 2 h before the start
--    - kudos_closing : within 2 h before the 24 h kudos window closes
-- ---------------------------------------------------------------------------
create or replace function public.send_meet_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
  v_rows integer;
begin
  -- 2 hours before the start
  with due as (
    select mp.meet_id, mp.player_id, m.title, m.organizer_id
    from public.meet_participants mp
    join public.meets m on m.id = mp.meet_id
    where mp.is_joined and not mp.is_waitlisted
      and lower(coalesce(m.status, '')) not in ('cancelled', 'canceled', 'ended')
      and m.starts_at > now()
      and m.starts_at <= now() + interval '2 hours'
  ), fresh as (
    insert into public.reminder_log (meet_id, player_id, kind)
    select meet_id, player_id, 'start_2h' from due
    on conflict do nothing
    returning meet_id, player_id
  )
  insert into public.notifications (player_id, actor_id, type, title, body, link_page, link_id)
  select d.player_id, d.organizer_id, 'meet_reminder', 'Starting soon',
         coalesce(d.title, 'Your meet') || ' starts in less than 2 hours.', 'discover.html', d.meet_id
  from due d join fresh f on f.meet_id = d.meet_id and f.player_id = d.player_id;
  get diagnostics v_rows = row_count;
  v_count := v_count + v_rows;

  -- 24 hours before the start (skipped when the 2 h reminder already went out)
  with due as (
    select mp.meet_id, mp.player_id, m.title, m.organizer_id
    from public.meet_participants mp
    join public.meets m on m.id = mp.meet_id
    where mp.is_joined and not mp.is_waitlisted
      and lower(coalesce(m.status, '')) not in ('cancelled', 'canceled', 'ended')
      and m.starts_at > now() + interval '2 hours'
      and m.starts_at <= now() + interval '24 hours'
  ), fresh as (
    insert into public.reminder_log (meet_id, player_id, kind)
    select meet_id, player_id, 'start_24h' from due
    on conflict do nothing
    returning meet_id, player_id
  )
  insert into public.notifications (player_id, actor_id, type, title, body, link_page, link_id)
  select d.player_id, d.organizer_id, 'meet_reminder', 'Tomorrow''s meet',
         coalesce(d.title, 'Your meet') || ' starts within 24 hours.', 'discover.html', d.meet_id
  from due d join fresh f on f.meet_id = d.meet_id and f.player_id = d.player_id;
  get diagnostics v_rows = row_count;
  v_count := v_count + v_rows;

  -- kudos window closing within 2 hours
  with due as (
    select mp.meet_id, mp.player_id, m.title, m.organizer_id
    from public.meet_participants mp
    join public.meets m on m.id = mp.meet_id
    where mp.is_joined and not mp.is_waitlisted
      and lower(coalesce(m.status, '')) = 'ended'
      and coalesce(m.ends_at, m.starts_at + interval '3 hours') + interval '24 hours' > now()
      and coalesce(m.ends_at, m.starts_at + interval '3 hours') + interval '22 hours' <= now()
  ), fresh as (
    insert into public.reminder_log (meet_id, player_id, kind)
    select meet_id, player_id, 'kudos_closing' from due
    on conflict do nothing
    returning meet_id, player_id
  )
  insert into public.notifications (player_id, actor_id, type, title, body, link_page, link_id)
  select d.player_id, d.organizer_id, 'kudos_closing', 'Kudos closing soon',
         'Kudos for ' || coalesce(d.title, 'your meet') || ' close in about 2 hours.', 'discover.html', d.meet_id
  from due d join fresh f on f.meet_id = d.meet_id and f.player_id = d.player_id;
  get diagnostics v_rows = row_count;
  v_count := v_count + v_rows;

  return v_count;
end;
$$;

revoke all on function public.send_meet_reminders() from public, anon, authenticated;

-- Client fallback (no pg_cron): safe, idempotent, signed-in only.
create or replace function public.send_meet_reminders_public()
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_player_id() is null then
    return 0;
  end if;
  return public.send_meet_reminders();
end;
$$;

revoke all on function public.send_meet_reminders_public() from public, anon;
grant execute on function public.send_meet_reminders_public() to authenticated;

-- ---------------------------------------------------------------------------
-- 4) Schedule every 10 minutes when pg_cron is available.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    if exists (select 1 from cron.job where jobname = 'weclub-meet-reminders') then
      perform cron.unschedule('weclub-meet-reminders');
    end if;
    perform cron.schedule('weclub-meet-reminders', '*/10 * * * *', 'select public.send_meet_reminders()');
  end if;
exception when others then
  raise notice 'pg_cron scheduling skipped: %', sqlerrm;
end;
$$;
