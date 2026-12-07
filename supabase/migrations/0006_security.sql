-- 0006_security.sql
-- Security hardening + shared meet chat threads.
-- Safe to re-run.

-- ---------------------------------------------------------------------------
-- 1) Payment status is organizer-only.
--    Participants may still join/leave and edit their own row, but the trigger
--    restores the old payment_status for anyone who is not the organizer.
-- ---------------------------------------------------------------------------
create or replace function public.protect_meet_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if not public.is_meet_organizer(new.meet_id) then
      new.payment_status := 'unpaid';
    end if;
    return new;
  end if;

  if not public.is_meet_organizer(new.meet_id) then
    new.payment_status := old.payment_status;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_meet_payment on public.meet_participants;
create trigger protect_meet_payment
  before insert or update on public.meet_participants
  for each row execute function public.protect_meet_payment();

-- ---------------------------------------------------------------------------
-- 2) Capacity is enforced in the database, not only in the UI.
-- ---------------------------------------------------------------------------
create or replace function public.enforce_meet_capacity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max int;
  v_joined int;
begin
  if new.is_joined and not new.is_waitlisted then
    select max_players into v_max from public.meets where id = new.meet_id;
    if coalesce(v_max, 0) > 0 then
      select count(*) into v_joined
      from public.meet_participants
      where meet_id = new.meet_id
        and is_joined
        and not is_waitlisted
        and player_id <> new.player_id;

      if v_joined >= v_max then
        new.is_joined := false;
        new.is_waitlisted := true;
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_meet_capacity on public.meet_participants;
create trigger enforce_meet_capacity
  before insert or update on public.meet_participants
  for each row execute function public.enforce_meet_capacity();

-- ---------------------------------------------------------------------------
-- 3) Keep server-controlled player fields immutable for normal users.
--    Users may update presentation fields (display name, club, location,
--    sports) but not IDs, email, DUPR, kudos base, initials, avatar color
--    or auth linkage.
-- ---------------------------------------------------------------------------
create or replace function public.protect_player_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- auth.uid() is null for service-role / admin maintenance updates.
  if auth.uid() is not null then
    new.id := old.id;
    new.auth_user_id := old.auth_user_id;
    new.email := old.email;
    new.dupr := old.dupr;
    new.kudos_base := old.kudos_base;
    new.initials := old.initials;
    new.avatar_color := old.avatar_color;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_player_profile on public.players;
create trigger protect_player_profile
  before update on public.players
  for each row execute function public.protect_player_profile();

-- ---------------------------------------------------------------------------
-- 4) Create/join the chat thread for a meet on demand.
--    Returns the thread id so the client can load and send messages.
-- ---------------------------------------------------------------------------
create or replace function public.ensure_meet_thread(p_meet_id text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_player text := public.current_player_id();
  v_meet public.meets;
  v_thread_id text;
begin
  if v_player is null then
    raise exception 'Not signed in';
  end if;

  select * into v_meet from public.meets where id = p_meet_id;
  if not found then
    raise exception 'Meet not found';
  end if;

  select id into v_thread_id
  from public.threads
  where meet_id = p_meet_id
  order by created_at
  limit 1;

  if v_thread_id is null then
    v_thread_id := 'meet-' || p_meet_id;
    insert into public.threads (id, type, title, meet_id, club_id, avatar_type, avatar_text, avatar_color)
    values (
      v_thread_id,
      'activity',
      v_meet.title,
      v_meet.id,
      v_meet.club_id,
      'club',
      coalesce(v_meet.logo_text, ''),
      coalesce(v_meet.logo_bg, '#2b3a99')
    )
    on conflict (id) do nothing;

    -- A concurrent request may have created a different thread id.
    select id into v_thread_id
    from public.threads
    where meet_id = p_meet_id
    order by created_at
    limit 1;
  end if;

  insert into public.thread_members (thread_id, player_id, muted, unread)
  select v_thread_id, x.player_id, false, false
  from (
    select v_meet.organizer_id as player_id
    union
    select mp.player_id
    from public.meet_participants mp
    where mp.meet_id = p_meet_id and mp.is_joined and not mp.is_waitlisted
    union
    select v_player
  ) x
  where x.player_id is not null
  on conflict (thread_id, player_id) do nothing;

  return v_thread_id;
end;
$$;

grant execute on function public.ensure_meet_thread(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5) Helpful indexes for the new lookups.
-- ---------------------------------------------------------------------------
create index if not exists idx_threads_meet on public.threads(meet_id);
create index if not exists idx_meet_participants_player on public.meet_participants(player_id);
