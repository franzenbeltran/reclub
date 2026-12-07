-- 0011_notifications_hardening.sql
-- Hardening for 0009_notifications.sql. Safe to re-run.
--
-- 1) notify_player() is security definer. It exists only for triggers, so
--    remove client RPC access. Without this, any signed-in user could call
--    /rest/v1/rpc/notify_player and send fake notifications to anyone.
-- 2) Meet updates and match results should only reach current participants.
--    Row level access keeps rows for people who left (is_joined = false);
--    they must not keep receiving notifications.

-- ---------------------------------------------------------------------------
-- 1) Trigger-only helper: no RPC access.
-- ---------------------------------------------------------------------------
revoke all on function public.notify_player(text, text, text, text, text, text, text)
  from public;
revoke all on function public.notify_player(text, text, text, text, text, text, text)
  from anon;
revoke all on function public.notify_player(text, text, text, text, text, text, text)
  from authenticated;

-- ---------------------------------------------------------------------------
-- 2) Meet edits and cancellations: current participants only.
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

  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    v_type := 'meet_cancel';
    v_title := 'Meet cancelled';
    v_body := coalesce(new.title, 'A meet') || ' was cancelled by the organizer.';
  elsif new.title is distinct from old.title
     or new.starts_at is distinct from old.starts_at
     or new.ends_at is distinct from old.ends_at
     or new.venue is distinct from old.venue
     or new.location is distinct from old.location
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

-- ---------------------------------------------------------------------------
-- 3) Match results: current participants only.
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

-- Triggers already point at these functions; create or replace keeps them
-- attached. Recreate defensively in case they were dropped.
drop trigger if exists notify_meet_update on public.meets;
create trigger notify_meet_update
  after update on public.meets
  for each row execute function public.notify_meet_update();

drop trigger if exists notify_match_result on public.matches;
create trigger notify_match_result
  after insert on public.matches
  for each row execute function public.notify_match_result();
