-- 0009_notifications.sql
-- Real in-app notifications. Safe to re-run.
--
-- Notifications are written by security-definer triggers so clients never
-- insert rows directly. Each trigger skips the actor, which prevents users
-- from notifying themselves.

create table if not exists public.notifications (
  id bigserial primary key,
  player_id text not null references public.players(id) on delete cascade,
  actor_id text references public.players(id) on delete set null,
  type text not null default 'system',
  title text not null default '',
  body text not null default '',
  link_page text not null default '',
  link_id text not null default '',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_player_created
  on public.notifications(player_id, created_at desc);
create index if not exists idx_notifications_player_unread
  on public.notifications(player_id, is_read, created_at desc);

-- ---------------------------------------------------------------------------
-- 1) Row level security + grants.
-- ---------------------------------------------------------------------------
alter table public.notifications enable row level security;

drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications
  for select to authenticated
  using (player_id = public.current_player_id());

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (player_id = public.current_player_id())
  with check (player_id = public.current_player_id());

drop policy if exists notifications_delete_own on public.notifications;
create policy notifications_delete_own on public.notifications
  for delete to authenticated
  using (player_id = public.current_player_id());

grant select, insert, update, delete on public.notifications to authenticated;
grant usage, select on sequence public.notifications_id_seq to authenticated;

-- ---------------------------------------------------------------------------
-- 2) Realtime.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'notifications'
     ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

alter table public.notifications replica identity full;

-- ---------------------------------------------------------------------------
-- 3) Shared helper. Skips empty targets and the actor.
-- ---------------------------------------------------------------------------
create or replace function public.notify_player(
  p_player_id text,
  p_actor_id text,
  p_type text,
  p_title text,
  p_body text,
  p_link_page text default '',
  p_link_id text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_player_id is null or p_player_id = '' then
    return;
  end if;
  if p_actor_id is not null and p_player_id = p_actor_id then
    return;
  end if;

  insert into public.notifications
    (player_id, actor_id, type, title, body, link_page, link_id)
  values
    (p_player_id, p_actor_id, coalesce(nullif(p_type, ''), 'system'),
     coalesce(p_title, ''), coalesce(p_body, ''),
     coalesce(p_link_page, ''), coalesce(p_link_id, ''));
end;
$$;

-- ---------------------------------------------------------------------------
-- 4) Direct and club messages.
-- ---------------------------------------------------------------------------
create or replace function public.notify_thread_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  select display_name into v_name
  from public.players
  where id = new.sender_id;

  insert into public.notifications
    (player_id, actor_id, type, title, body, link_page, link_id)
  select
    tm.player_id,
    new.sender_id,
    'message',
    coalesce(nullif(v_name, ''), 'Someone') || ' sent a message',
    left(coalesce(new.body, ''), 180),
    'inbox.html',
    new.thread_id
  from public.thread_members tm
  where tm.thread_id = new.thread_id
    and tm.player_id is distinct from new.sender_id;

  return new;
end;
$$;

drop trigger if exists notify_thread_message on public.messages;
create trigger notify_thread_message
  after insert on public.messages
  for each row execute function public.notify_thread_message();

-- ---------------------------------------------------------------------------
-- 5) Feed comments and reactions.
-- ---------------------------------------------------------------------------
create or replace function public.notify_post_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_post_author text;
  v_actor_name text;
begin
  select author_id into v_post_author
  from public.feed_posts
  where id = new.post_id;

  select display_name into v_actor_name
  from public.players
  where id = new.author_id;

  if v_post_author is null or v_post_author = new.author_id then
    return new;
  end if;

  perform public.notify_player(
    v_post_author,
    new.author_id,
    'comment',
    coalesce(nullif(v_actor_name, ''), 'Someone') || ' commented on your post',
    left(coalesce(new.body, ''), 180),
    'feed.html',
    new.post_id
  );

  return new;
end;
$$;

drop trigger if exists notify_post_comment on public.post_comments;
create trigger notify_post_comment
  after insert on public.post_comments
  for each row execute function public.notify_post_comment();

create or replace function public.notify_post_reaction()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_post_author text;
  v_actor_name text;
begin
  select author_id into v_post_author
  from public.feed_posts
  where id = new.post_id;

  select display_name into v_actor_name
  from public.players
  where id = new.player_id;

  if v_post_author is null or v_post_author = new.player_id then
    return new;
  end if;

  perform public.notify_player(
    v_post_author,
    new.player_id,
    'reaction',
    coalesce(nullif(v_actor_name, ''), 'Someone') || ' reacted to your post',
    '',
    'feed.html',
    new.post_id
  );

  return new;
end;
$$;

drop trigger if exists notify_post_reaction on public.post_reactions;
create trigger notify_post_reaction
  after insert on public.post_reactions
  for each row execute function public.notify_post_reaction();

-- ---------------------------------------------------------------------------
-- 6) Kudos.
-- ---------------------------------------------------------------------------
create or replace function public.notify_kudos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_name text;
  v_meet_title text;
begin
  select display_name into v_actor_name
  from public.players
  where id = new.given_by;

  select title into v_meet_title
  from public.meets
  where id = new.meet_id;

  if new.player_id = new.given_by then
    return new;
  end if;

  perform public.notify_player(
    new.player_id,
    new.given_by,
    'kudos',
    coalesce(nullif(v_actor_name, ''), 'Someone') || ' gave you kudos',
    'For ' || initcap(replace(new.category, '_', ' ')) ||
      coalesce(' at ' || nullif(v_meet_title, ''), ''),
    'discover.html',
    new.meet_id
  );

  return new;
end;
$$;

drop trigger if exists notify_kudos on public.kudos;
create trigger notify_kudos
  after insert on public.kudos
  for each row execute function public.notify_kudos();

-- ---------------------------------------------------------------------------
-- 7) Meet edits, cancellations and new match results.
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
    and mp.player_id is distinct from new.organizer_id;

  return new;
end;
$$;

drop trigger if exists notify_meet_update on public.meets;
create trigger notify_meet_update
  after update on public.meets
  for each row execute function public.notify_meet_update();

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
    and mp.player_id is distinct from v_organizer;

  return new;
end;
$$;

drop trigger if exists notify_match_result on public.matches;
create trigger notify_match_result
  after insert on public.matches
  for each row execute function public.notify_match_result();

-- ---------------------------------------------------------------------------
-- 8) Waitlist promotion.
-- ---------------------------------------------------------------------------
create or replace function public.notify_waitlist_promotion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text;
begin
  if not (old.is_waitlisted and not new.is_waitlisted and new.is_joined) then
    return new;
  end if;

  select title into v_title
  from public.meets
  where id = new.meet_id;

  perform public.notify_player(
    new.player_id,
    null,
    'waitlist',
    'You are off the waitlist',
    'A slot opened for ' || coalesce(nullif(v_title, ''), 'a meet') || '. You are now joining.',
    'discover.html',
    new.meet_id
  );

  return new;
end;
$$;

drop trigger if exists notify_waitlist_promotion on public.meet_participants;
create trigger notify_waitlist_promotion
  after update of is_waitlisted on public.meet_participants
  for each row execute function public.notify_waitlist_promotion();
