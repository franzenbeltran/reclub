-- 0017_social.sql
-- Friends, meet invites, blocking, and reports. Safe to re-run.
--
-- Notifications are written by security-definer code (never directly by the
-- client), reusing public.notify_player() from 0009/0011.

-- ---------------------------------------------------------------------------
-- 1) Friendships (one row per pair, in either direction).
-- ---------------------------------------------------------------------------
create table if not exists public.friendships (
  id bigserial primary key,
  requester_id text not null references public.players(id) on delete cascade,
  addressee_id text not null references public.players(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (requester_id <> addressee_id)
);

create unique index if not exists uniq_friendship_pair
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index if not exists idx_friendships_addressee on public.friendships(addressee_id, status);
create index if not exists idx_friendships_requester on public.friendships(requester_id, status);

-- ---------------------------------------------------------------------------
-- 2) Blocks and reports.
-- ---------------------------------------------------------------------------
create table if not exists public.blocks (
  blocker_id text not null references public.players(id) on delete cascade,
  blocked_id text not null references public.players(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.reports (
  id bigserial primary key,
  reporter_id text not null references public.players(id) on delete cascade,
  target_type text not null check (target_type in ('player', 'message', 'post')),
  target_id text not null,
  reason text not null check (char_length(reason) between 1 and 60),
  details text not null default '' check (char_length(details) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists idx_reports_reporter on public.reports(reporter_id, created_at desc);

-- True when either player has blocked the other.
create or replace function public.is_blocked_pair(a text, b text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = a and blocked_id = b)
       or (blocker_id = b and blocked_id = a)
  );
$$;

revoke all on function public.is_blocked_pair(text, text) from public;
revoke all on function public.is_blocked_pair(text, text) from anon;
grant execute on function public.is_blocked_pair(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Row level security + grants.
-- ---------------------------------------------------------------------------
alter table public.friendships enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;

drop policy if exists friendships_select_party on public.friendships;
create policy friendships_select_party on public.friendships
  for select to authenticated
  using (requester_id = public.current_player_id() or addressee_id = public.current_player_id());

drop policy if exists friendships_insert_requester on public.friendships;
create policy friendships_insert_requester on public.friendships
  for insert to authenticated
  with check (
    requester_id = public.current_player_id()
    and status = 'pending'
    and not public.is_blocked_pair(requester_id, addressee_id)
  );

-- Only the addressee may accept, and only into the 'accepted' state.
drop policy if exists friendships_update_addressee on public.friendships;
create policy friendships_update_addressee on public.friendships
  for update to authenticated
  using (addressee_id = public.current_player_id())
  with check (addressee_id = public.current_player_id() and status = 'accepted');

drop policy if exists friendships_delete_party on public.friendships;
create policy friendships_delete_party on public.friendships
  for delete to authenticated
  using (requester_id = public.current_player_id() or addressee_id = public.current_player_id());

drop policy if exists blocks_select_own on public.blocks;
create policy blocks_select_own on public.blocks
  for select to authenticated
  using (blocker_id = public.current_player_id());

drop policy if exists blocks_insert_own on public.blocks;
create policy blocks_insert_own on public.blocks
  for insert to authenticated
  with check (blocker_id = public.current_player_id());

drop policy if exists blocks_delete_own on public.blocks;
create policy blocks_delete_own on public.blocks
  for delete to authenticated
  using (blocker_id = public.current_player_id());

drop policy if exists reports_select_own on public.reports;
create policy reports_select_own on public.reports
  for select to authenticated
  using (reporter_id = public.current_player_id());

drop policy if exists reports_insert_own on public.reports;
create policy reports_insert_own on public.reports
  for insert to authenticated
  with check (reporter_id = public.current_player_id());

grant select, insert, update, delete on public.friendships to authenticated;
grant select, insert, delete on public.blocks to authenticated;
grant select, insert on public.reports to authenticated;
grant usage, select on sequence public.friendships_id_seq to authenticated;
grant usage, select on sequence public.reports_id_seq to authenticated;

-- ---------------------------------------------------------------------------
-- 4) Friend request notifications.
-- ---------------------------------------------------------------------------
create or replace function public.notify_friendship()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if tg_op = 'INSERT' then
    select display_name into v_name from public.players where id = new.requester_id;
    perform public.notify_player(
      new.addressee_id, new.requester_id, 'friend_request',
      coalesce(nullif(v_name, ''), 'Someone') || ' sent you a friend request',
      'Open their profile to accept.',
      'profile.html', new.requester_id
    );
  elsif tg_op = 'UPDATE' and new.status = 'accepted' and old.status is distinct from 'accepted' then
    select display_name into v_name from public.players where id = new.addressee_id;
    perform public.notify_player(
      new.requester_id, new.addressee_id, 'friend_accept',
      coalesce(nullif(v_name, ''), 'Someone') || ' accepted your friend request',
      'You are now friends.',
      'profile.html', new.addressee_id
    );
  end if;
  return new;
end;
$$;

drop trigger if exists notify_friendship_ins on public.friendships;
create trigger notify_friendship_ins
  after insert on public.friendships
  for each row execute function public.notify_friendship();

drop trigger if exists notify_friendship_upd on public.friendships;
create trigger notify_friendship_upd
  after update on public.friendships
  for each row execute function public.notify_friendship();

-- ---------------------------------------------------------------------------
-- 5) Blocking removes any friendship and stops direct messages both ways.
-- ---------------------------------------------------------------------------
create or replace function public.apply_block()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.friendships
  where (requester_id = new.blocker_id and addressee_id = new.blocked_id)
     or (requester_id = new.blocked_id and addressee_id = new.blocker_id);
  return new;
end;
$$;

drop trigger if exists apply_block_after on public.blocks;
create trigger apply_block_after
  after insert on public.blocks
  for each row execute function public.apply_block();

create or replace function public.enforce_block_on_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1
    from public.threads t
    join public.thread_members tm on tm.thread_id = t.id
    where t.id = new.thread_id
      and t.type = 'direct'
      and tm.player_id <> new.sender_id
      and public.is_blocked_pair(new.sender_id, tm.player_id)
  ) then
    raise exception 'You can''t message this player.';
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_block_on_message_before on public.messages;
create trigger enforce_block_on_message_before
  before insert on public.messages
  for each row execute function public.enforce_block_on_message();

-- ---------------------------------------------------------------------------
-- 6) Invite a friend to a meet (writes a notification, never exposed raw).
-- ---------------------------------------------------------------------------
create or replace function public.invite_to_meet(p_meet_id text, p_player_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := public.current_player_id();
  v_meet public.meets;
  v_name text;
begin
  if v_me is null then
    raise exception 'Not signed in';
  end if;
  if p_player_id is null or p_player_id = v_me then
    raise exception 'Pick a friend to invite';
  end if;

  select * into v_meet from public.meets where id = p_meet_id;
  if not found or lower(v_meet.status) in ('cancelled', 'canceled', 'ended') then
    raise exception 'This meet is closed.';
  end if;

  if v_meet.organizer_id is distinct from v_me and not exists (
    select 1 from public.meet_participants mp
    where mp.meet_id = p_meet_id and mp.player_id = v_me
      and mp.is_joined = true and mp.is_waitlisted = false
  ) then
    raise exception 'Join this meet before inviting friends.';
  end if;

  if not exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester_id = v_me and f.addressee_id = p_player_id)
        or (f.requester_id = p_player_id and f.addressee_id = v_me))
  ) then
    raise exception 'You can only invite friends.';
  end if;

  if public.is_blocked_pair(v_me, p_player_id) then
    raise exception 'You can''t invite this player.';
  end if;

  if exists (
    select 1 from public.notifications n
    where n.player_id = p_player_id and n.actor_id = v_me
      and n.type = 'meet_invite' and n.link_id = p_meet_id
      and n.created_at > now() - interval '1 day'
  ) then
    raise exception 'You already invited this friend.';
  end if;

  select display_name into v_name from public.players where id = v_me;
  perform public.notify_player(
    p_player_id, v_me, 'meet_invite',
    coalesce(nullif(v_name, ''), 'A friend') || ' invited you to a meet',
    coalesce(v_meet.title, 'A meet'),
    'discover.html', p_meet_id
  );
end;
$$;

revoke all on function public.invite_to_meet(text, text) from public;
revoke all on function public.invite_to_meet(text, text) from anon;
grant execute on function public.invite_to_meet(text, text) to authenticated;
