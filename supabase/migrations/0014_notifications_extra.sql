-- 0014_notifications_extra.sql
-- More useful notifications. Safe to re-run.
--
-- 1) Meet updates also cover fee, sport, tag, venue, and club changes.
-- 2) Organizers are told when someone joins, waitlists, or leaves. The shared
--    notify_player() helper already skips the actor, so organizers are not
--    notified about their own participation rows.
-- 3) Club announcements reach explicit club members only.

-- ---------------------------------------------------------------------------
-- 1) Meet edits and cancellations: current participants only.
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
-- 2) Organizer join / waitlist / leave notifications.
-- ---------------------------------------------------------------------------
create or replace function public.notify_organizer_participant()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_meet_id text;
  v_organizer text;
  v_meet_title text;
  v_player_id text;
  v_player_name text;
  v_kind text;
  v_body text;
begin
  if tg_op = 'DELETE' then
    v_meet_id := old.meet_id;
    v_player_id := old.player_id;
  else
    v_meet_id := new.meet_id;
    v_player_id := new.player_id;
  end if;

  select organizer_id, title
    into v_organizer, v_meet_title
  from public.meets
  where id = v_meet_id;

  if v_organizer is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if tg_op = 'INSERT' then
    if new.is_joined and not new.is_waitlisted then
      v_kind := 'joined';
    elsif new.is_waitlisted then
      v_kind := 'waitlist';
    end if;
  elsif tg_op = 'UPDATE' then
    if new.is_joined and not new.is_waitlisted
       and not (old.is_joined and not old.is_waitlisted) then
      v_kind := 'joined';
    elsif new.is_waitlisted and not old.is_waitlisted then
      v_kind := 'waitlist';
    elsif (old.is_joined or old.is_waitlisted)
       and not (new.is_joined or new.is_waitlisted) then
      v_kind := 'left';
    end if;
  elsif tg_op = 'DELETE' then
    if old.is_joined or old.is_waitlisted then
      v_kind := 'left';
    end if;
  end if;

  if v_kind is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  select display_name into v_player_name
  from public.players
  where id = v_player_id;

  v_player_name := coalesce(nullif(v_player_name, ''), 'Someone');

  if v_kind = 'joined' then
    v_body := v_player_name || ' joined ' || coalesce(nullif(v_meet_title, ''), 'your meet') || '.';
  elsif v_kind = 'waitlist' then
    v_body := v_player_name || ' joined the waitlist for ' || coalesce(nullif(v_meet_title, ''), 'your meet') || '.';
  else
    v_body := v_player_name || ' left ' || coalesce(nullif(v_meet_title, ''), 'your meet') || '.';
  end if;

  perform public.notify_player(
    v_organizer,
    v_player_id,
    case v_kind when 'left' then 'participant_leave' else 'participant_join' end,
    case v_kind
      when 'joined' then 'New participant'
      when 'waitlist' then 'New waitlist entry'
      else 'Participant left'
    end,
    v_body,
    'discover.html',
    v_meet_id
  );

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

drop trigger if exists notify_organizer_participant on public.meet_participants;
create trigger notify_organizer_participant
  after insert or update or delete on public.meet_participants
  for each row execute function public.notify_organizer_participant();

-- ---------------------------------------------------------------------------
-- 3) Club announcements reach club members.
-- ---------------------------------------------------------------------------
create or replace function public.notify_club_announcement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_club_name text;
  v_actor_name text;
begin
  if not new.is_announcement or new.club_id is null then
    return new;
  end if;

  select name into v_club_name
  from public.clubs
  where id = new.club_id;

  v_actor_name := coalesce(nullif(new.author_name, ''), 'A member');

  insert into public.notifications
    (player_id, actor_id, type, title, body, link_page, link_id)
  select
    cm.player_id,
    new.author_id,
    'club_announcement',
    coalesce(nullif(v_club_name, ''), 'Your club') || ' posted an announcement',
    coalesce(nullif(new.title, ''), left(coalesce(new.body, ''), 160)),
    'feed.html',
    new.id
  from public.club_members cm
  where cm.club_id = new.club_id
    and cm.player_id is distinct from new.author_id;

  return new;
end;
$$;

drop trigger if exists notify_club_announcement on public.feed_posts;
create trigger notify_club_announcement
  after insert on public.feed_posts
  for each row execute function public.notify_club_announcement();

-- ---------------------------------------------------------------------------
-- 4) Announcements may only be authored by explicit members of the club.
--
-- 0002_rls.sql only checked author_id = current_player_id(). That let any
-- authenticated player publish an announcement for another club and trigger
-- notifications to that club's members. Ordinary non-announcement posts stay
-- available to every authenticated player.
-- ---------------------------------------------------------------------------
drop policy if exists feed_posts_insert_self on public.feed_posts;
create policy feed_posts_insert_self on public.feed_posts
  for insert to authenticated
  with check (
    author_id = public.current_player_id()
    and (
      not is_announcement
      or (
        club_id is not null
        and club_id in (
          select cm.club_id
          from public.club_members cm
          where cm.player_id = public.current_player_id()
        )
      )
    )
  );
