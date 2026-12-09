-- 0025_join_modes.sql
-- Meet approvals and private (club-only) meets. Safe to re-run. Run after 0024.
--
-- join_mode:
--   open      anyone can join (today's behavior)
--   approval  players send a request, the organizer approves or declines
--   club_only only members of the meet's club can see and join it

alter table public.meets
  add column if not exists join_mode text not null default 'open';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'meets_join_mode_check' and conrelid = 'public.meets'::regclass
  ) then
    alter table public.meets
      add constraint meets_join_mode_check check (join_mode in ('open', 'approval', 'club_only'));
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Requests
-- ---------------------------------------------------------------------------
create table if not exists public.meet_join_requests (
  meet_id text not null references public.meets(id) on delete cascade,
  player_id text not null references public.players(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  primary key (meet_id, player_id)
);

create index if not exists idx_meet_join_requests_meet on public.meet_join_requests(meet_id, status);

alter table public.meet_join_requests enable row level security;

drop policy if exists meet_join_requests_read on public.meet_join_requests;
create policy meet_join_requests_read on public.meet_join_requests
  for select to authenticated
  using (player_id = public.current_player_id() or public.is_meet_organizer(meet_id));

-- Writes only go through the functions below.
grant select on public.meet_join_requests to authenticated;

-- ---------------------------------------------------------------------------
-- Visibility: club-only meets are visible to the organizer, participants and
-- members of the meet's club.
-- ---------------------------------------------------------------------------
drop policy if exists meets_read on public.meets;
create policy meets_read on public.meets
  for select to authenticated
  using (
    join_mode <> 'club_only'
    or organizer_id = public.current_player_id()
    or exists (
      select 1 from public.meet_participants mp
      where mp.meet_id = meets.id and mp.player_id = public.current_player_id() and mp.is_joined
    )
    or (
      club_id is not null and exists (
        select 1 from public.club_members cm
        where cm.club_id = meets.club_id and cm.player_id = public.current_player_id()
      )
    )
  );

-- ---------------------------------------------------------------------------
-- Enforcement on joining, whatever the client does. The organizer is exempt.
-- ---------------------------------------------------------------------------
create or replace function public.enforce_join_mode()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_meet public.meets%rowtype;
begin
  if not (new.is_joined or new.is_waitlisted) then
    return new; -- leaving is always allowed
  end if;
  if tg_op = 'UPDATE' and old.is_joined = new.is_joined and old.is_waitlisted = new.is_waitlisted then
    return new; -- unrelated update (payment etc.)
  end if;

  select * into v_meet from public.meets where id = new.meet_id;
  if not found or v_meet.join_mode = 'open' or v_meet.organizer_id = new.player_id then
    return new;
  end if;

  if v_meet.join_mode = 'approval' then
    if not exists (
      select 1 from public.meet_join_requests r
      where r.meet_id = new.meet_id and r.player_id = new.player_id and r.status = 'approved'
    ) then
      raise exception 'This meet needs the organizer''s approval. Send a request to join.';
    end if;
  elsif v_meet.join_mode = 'club_only' then
    if v_meet.club_id is null or not exists (
      select 1 from public.club_members cm
      where cm.club_id = v_meet.club_id and cm.player_id = new.player_id
    ) then
      raise exception 'Only members of this club can join this meet.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_join_mode on public.meet_participants;
create trigger enforce_join_mode
  before insert or update on public.meet_participants
  for each row execute function public.enforce_join_mode();

-- ---------------------------------------------------------------------------
-- request_join_meet: for approval meets, records a pending request and tells
-- the organizer. Returns 'pending' (or 'approved' if already approved).
-- ---------------------------------------------------------------------------
create or replace function public.request_join_meet(p_meet_id text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := public.current_player_id();
  v_meet public.meets%rowtype;
  v_status text;
  v_name text;
begin
  if v_me is null then
    raise exception 'Sign in first.';
  end if;
  select * into v_meet from public.meets where id = p_meet_id;
  if not found then
    raise exception 'Meet not found.';
  end if;
  if lower(coalesce(v_meet.status, '')) in ('cancelled', 'canceled', 'ended') then
    raise exception 'This meet is closed.';
  end if;
  if v_meet.join_mode <> 'approval' then
    raise exception 'This meet does not need approval.';
  end if;

  select status into v_status from public.meet_join_requests
   where meet_id = p_meet_id and player_id = v_me;
  if v_status in ('pending', 'approved') then
    return v_status;
  end if;

  insert into public.meet_join_requests (meet_id, player_id, status)
  values (p_meet_id, v_me, 'pending')
  on conflict (meet_id, player_id)
  do update set status = 'pending', created_at = now(), decided_at = null;

  select display_name into v_name from public.players where id = v_me;
  insert into public.notifications (player_id, actor_id, type, title, body, link_page, link_id)
  values (
    v_meet.organizer_id, v_me, 'join_request', 'New join request',
    coalesce(nullif(v_name, ''), 'Someone') || ' wants to join ' || coalesce(v_meet.title, 'your meet') || '.',
    'discover.html', v_meet.id
  );
  return 'pending';
end;
$$;

revoke all on function public.request_join_meet(text) from public, anon;
grant execute on function public.request_join_meet(text) to authenticated;

-- ---------------------------------------------------------------------------
-- respond_join_request: organizer approves (adds the player, respecting
-- capacity: a full meet puts them on the waitlist) or declines.
-- ---------------------------------------------------------------------------
create or replace function public.respond_join_request(p_meet_id text, p_player_id text, p_approve boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_meet public.meets%rowtype;
  v_joined integer;
  v_full boolean;
begin
  select * into v_meet from public.meets where id = p_meet_id;
  if not found then
    raise exception 'Meet not found.';
  end if;
  if v_meet.organizer_id is distinct from public.current_player_id() then
    raise exception 'Only the organizer can answer join requests.';
  end if;
  if not exists (
    select 1 from public.meet_join_requests
    where meet_id = p_meet_id and player_id = p_player_id and status = 'pending'
  ) then
    raise exception 'There is no pending request from that player.';
  end if;

  if p_approve then
    update public.meet_join_requests
       set status = 'approved', decided_at = now()
     where meet_id = p_meet_id and player_id = p_player_id;

    select count(*) into v_joined from public.meet_participants
     where meet_id = p_meet_id and is_joined and not is_waitlisted;
    v_full := coalesce(v_meet.max_players, 0) > 0 and v_joined >= v_meet.max_players;

    insert into public.meet_participants (meet_id, player_id, is_joined, is_waitlisted, payment_status)
    values (p_meet_id, p_player_id, not v_full, v_full, 'unpaid')
    on conflict (meet_id, player_id)
    do update set is_joined = excluded.is_joined, is_waitlisted = excluded.is_waitlisted;

    insert into public.notifications (player_id, actor_id, type, title, body, link_page, link_id)
    values (
      p_player_id, v_meet.organizer_id, 'join_approved',
      case when v_full then 'You are on the waitlist' else 'You are in!' end,
      coalesce(v_meet.title, 'The meet') ||
        case when v_full then ': the meet is full, so you were added to the waitlist.' else ': your request was approved.' end,
      'discover.html', v_meet.id
    );
    return case when v_full then 'waitlisted' else 'approved' end;
  end if;

  update public.meet_join_requests
     set status = 'declined', decided_at = now()
   where meet_id = p_meet_id and player_id = p_player_id;
  insert into public.notifications (player_id, actor_id, type, title, body, link_page, link_id)
  values (
    p_player_id, v_meet.organizer_id, 'join_declined', 'Request declined',
    coalesce(v_meet.title, 'The meet') || ': the organizer declined your request.',
    'discover.html', v_meet.id
  );
  return 'declined';
end;
$$;

revoke all on function public.respond_join_request(text, text, boolean) from public, anon;
grant execute on function public.respond_join_request(text, text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Organizer announcement into the meet's chat.
-- ---------------------------------------------------------------------------
create or replace function public.message_meet_participants(p_meet_id text, p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := public.current_player_id();
  v_thread text;
  v_body text := btrim(coalesce(p_body, ''));
begin
  if v_body = '' then
    raise exception 'Write a message first.';
  end if;
  if not public.is_meet_organizer(p_meet_id) then
    raise exception 'Only the organizer can announce to everyone.';
  end if;
  v_thread := public.ensure_meet_thread(p_meet_id);
  if v_thread is null then
    raise exception 'This meet has no chat yet.';
  end if;
  insert into public.messages (thread_id, sender_id, body)
  values (v_thread, v_me, left(v_body, 1000));
end;
$$;

revoke all on function public.message_meet_participants(text, text) from public, anon;
grant execute on function public.message_meet_participants(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime for requests (only if realtime is set up and not added yet).
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'meet_join_requests'
    ) then
      alter publication supabase_realtime add table public.meet_join_requests;
    end if;
  end if;
end;
$$;
