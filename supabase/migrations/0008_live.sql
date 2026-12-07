-- 0008_live.sql
-- Live core: Realtime publication, incoming-message unread flags, and
-- automatic waitlist promotion. Safe to re-run.

-- ---------------------------------------------------------------------------
-- 1) Realtime publication.
--    Supabase creates the `supabase_realtime` publication. Add the app tables
--    once; skip any table that is already published so re-running is safe.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
  tables text[] := array[
    'messages',
    'threads',
    'thread_members',
    'feed_posts',
    'post_reactions',
    'post_comments',
    'meet_participants',
    'kudos',
    'meets',
    'matches'
  ];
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

-- Updates/deletes need the old row values for realtime filters.
alter table public.meet_participants replica identity full;
alter table public.kudos              replica identity full;
alter table public.post_reactions     replica identity full;
alter table public.threads            replica identity full;
alter table public.matches            replica identity full;

-- ---------------------------------------------------------------------------
-- 2) Mark a thread unread for everyone except the sender.
--    The RPC runs as the definer so it can update other members' rows even
--    though RLS only lets each user update their own thread_members row.
-- ---------------------------------------------------------------------------
create or replace function public.mark_thread_unread()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.thread_members
     set unread = true
   where thread_id = new.thread_id
     and player_id is distinct from new.sender_id;
  return new;
end;
$$;

drop trigger if exists mark_thread_unread on public.messages;
create trigger mark_thread_unread
  after insert on public.messages
  for each row execute function public.mark_thread_unread();

-- ---------------------------------------------------------------------------
-- 3) Waitlist promotion.
--    A meet is "full" when the joined count reaches max_players. When a slot
--    opens (someone leaves) or the organizer raises capacity, promote the
--    earliest waitlisted player.
-- ---------------------------------------------------------------------------
create or replace function public.promote_next_waiter(p_meet_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max int;
  v_joined int;
  v_next text;
begin
  select max_players into v_max
  from public.meets
  where id = p_meet_id;

  if not found then
    return;
  end if;

  -- A capacity of 0 means "unlimited".
  if coalesce(v_max, 0) <= 0 then
    return;
  end if;

  select count(*) into v_joined
  from public.meet_participants
  where meet_id = p_meet_id
    and is_joined
    and not is_waitlisted;

  if v_joined >= v_max then
    return;
  end if;

  select player_id into v_next
  from public.meet_participants
  where meet_id = p_meet_id
    and is_waitlisted
    and not is_joined
  order by joined_at asc, player_id asc
  limit 1;

  if v_next is null then
    return;
  end if;

  update public.meet_participants
     set is_joined = true,
         is_waitlisted = false
   where meet_id = p_meet_id
     and player_id = v_next;
end;
$$;

create or replace function public.promote_waitlist()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- The promotion update below re-fires this trigger; stop at depth 2.
  if pg_trigger_depth() > 1 then
    return null;
  end if;

  if tg_op = 'DELETE' then
    if old.is_joined and not old.is_waitlisted then
      perform public.promote_next_waiter(old.meet_id);
    end if;
    return old;
  end if;

  if old.is_joined and not old.is_waitlisted
     and (not new.is_joined or new.is_waitlisted) then
    perform public.promote_next_waiter(new.meet_id);
  end if;

  return new;
end;
$$;

drop trigger if exists promote_waitlist on public.meet_participants;
create trigger promote_waitlist
  after delete or update on public.meet_participants
  for each row execute function public.promote_waitlist();

create or replace function public.top_up_waitlist()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_free int;
  i int;
begin
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  if new.max_players > coalesce(old.max_players, 0) then
    select greatest(new.max_players - count(*), 0) into v_free
    from public.meet_participants
    where meet_id = new.id
      and is_joined
      and not is_waitlisted;

    for i in 1..v_free loop
      perform public.promote_next_waiter(new.id);
    end loop;
  end if;

  return new;
end;
$$;

drop trigger if exists top_up_waitlist on public.meets;
create trigger top_up_waitlist
  after update of max_players on public.meets
  for each row execute function public.top_up_waitlist();

-- ---------------------------------------------------------------------------
-- 4) Index for the waitlist lookup.
-- ---------------------------------------------------------------------------
create index if not exists idx_meet_participants_waitlist
  on public.meet_participants(meet_id, is_waitlisted, joined_at);
