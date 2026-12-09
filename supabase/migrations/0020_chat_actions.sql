-- 0020_chat_actions.sql
-- Chat reactions, removing messages, archive + mute, and creating clubs.
-- Safe to re-run. Run after 0019.
--
-- 1) Message reactions (6 quick reactions, one per player per message).
-- 2) Remove a message for yourself (hidden) or for everyone (deleted_at).
-- 3) Archive a chat (per member). New messages bring it back unless muted.
-- 4) Muted chats no longer create "sent a message" notifications.
-- 5) create_club(): a signed-in player starts a club and owns it.

-- ---------------------------------------------------------------------------
-- 1) Reactions
-- ---------------------------------------------------------------------------
create table if not exists public.message_reactions (
  message_id bigint not null references public.messages(id) on delete cascade,
  player_id text not null references public.players(id) on delete cascade,
  reaction text not null check (reaction in ('like', 'love', 'haha', 'wow', 'sad', 'angry')),
  created_at timestamptz not null default now(),
  primary key (message_id, player_id)
);

create index if not exists idx_message_reactions_message
  on public.message_reactions(message_id);

alter table public.message_reactions enable row level security;

drop policy if exists message_reactions_read on public.message_reactions;
create policy message_reactions_read on public.message_reactions
  for select to authenticated
  using (exists (
    select 1 from public.messages m
    where m.id = message_reactions.message_id
      and public.is_thread_member(m.thread_id)
  ));

drop policy if exists message_reactions_insert_self on public.message_reactions;
create policy message_reactions_insert_self on public.message_reactions
  for insert to authenticated
  with check (
    player_id = public.current_player_id()
    and exists (
      select 1 from public.messages m
      where m.id = message_reactions.message_id
        and public.is_thread_member(m.thread_id)
    )
  );

drop policy if exists message_reactions_update_self on public.message_reactions;
create policy message_reactions_update_self on public.message_reactions
  for update to authenticated
  using (player_id = public.current_player_id())
  with check (player_id = public.current_player_id());

drop policy if exists message_reactions_delete_self on public.message_reactions;
create policy message_reactions_delete_self on public.message_reactions
  for delete to authenticated
  using (player_id = public.current_player_id());

grant select, insert, update, delete on public.message_reactions to authenticated;

-- ---------------------------------------------------------------------------
-- 2) Remove a message: for me (hidden) or for everyone (deleted_at)
-- ---------------------------------------------------------------------------
alter table public.messages
  add column if not exists deleted_at timestamptz;

create table if not exists public.message_hidden (
  message_id bigint not null references public.messages(id) on delete cascade,
  player_id text not null references public.players(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id, player_id)
);

alter table public.message_hidden enable row level security;

drop policy if exists message_hidden_read_self on public.message_hidden;
create policy message_hidden_read_self on public.message_hidden
  for select to authenticated
  using (player_id = public.current_player_id());

drop policy if exists message_hidden_insert_self on public.message_hidden;
create policy message_hidden_insert_self on public.message_hidden
  for insert to authenticated
  with check (
    player_id = public.current_player_id()
    and exists (
      select 1 from public.messages m
      where m.id = message_hidden.message_id
        and public.is_thread_member(m.thread_id)
    )
  );

drop policy if exists message_hidden_update_self on public.message_hidden;
create policy message_hidden_update_self on public.message_hidden
  for update to authenticated
  using (player_id = public.current_player_id())
  with check (player_id = public.current_player_id());

drop policy if exists message_hidden_delete_self on public.message_hidden;
create policy message_hidden_delete_self on public.message_hidden
  for delete to authenticated
  using (player_id = public.current_player_id());

grant select, insert, update, delete on public.message_hidden to authenticated;

-- Only the sender can remove a message for everyone. The text is blanked and
-- its reactions are cleared; the row stays so the chat shows "Message removed".
create or replace function public.delete_message_for_everyone(p_message_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := public.current_player_id();
  v_updated integer;
begin
  if v_me is null then
    raise exception 'Sign in first.';
  end if;

  update public.messages
     set deleted_at = now(),
         body = ''
   where id = p_message_id
     and sender_id = v_me
     and deleted_at is null;
  get diagnostics v_updated = row_count;

  if v_updated = 0 then
    raise exception 'You can only remove your own messages.';
  end if;

  delete from public.message_reactions where message_id = p_message_id;
end;
$$;

revoke all on function public.delete_message_for_everyone(bigint) from public, anon;
grant execute on function public.delete_message_for_everyone(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Archive (per member). A new message brings the chat back unless muted.
-- ---------------------------------------------------------------------------
alter table public.thread_members
  add column if not exists archived boolean not null default false;

create or replace function public.unarchive_on_new_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.thread_members
     set archived = false
   where thread_id = new.thread_id
     and player_id is distinct from new.sender_id
     and archived
     and not muted;
  return new;
end;
$$;

drop trigger if exists unarchive_on_new_message on public.messages;
create trigger unarchive_on_new_message
  after insert on public.messages
  for each row execute function public.unarchive_on_new_message();

-- ---------------------------------------------------------------------------
-- 4) Muted chats do not notify (same body as 0009 plus "not tm.muted").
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
    and tm.player_id is distinct from new.sender_id
    and not tm.muted;

  return new;
end;
$$;

drop trigger if exists notify_thread_message on public.messages;
create trigger notify_thread_message
  after insert on public.messages
  for each row execute function public.notify_thread_message();

-- ---------------------------------------------------------------------------
-- 5) Create a club. The creator owns it, becomes its first member, and gets
--    the club chat. Writes go through this function only.
-- ---------------------------------------------------------------------------
alter table public.clubs
  add column if not exists owner_id text references public.players(id) on delete set null;

create or replace function public.create_club(
  p_name text,
  p_city text default '',
  p_description text default ''
)
returns public.clubs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := public.current_player_id();
  v_name text := btrim(coalesce(p_name, ''));
  v_id text;
  v_logo text;
  v_bg text;
  v_club public.clubs%rowtype;
  v_palette text[] := array['#3b38f2', '#0f766e', '#b45309', '#be185d', '#7c3aed', '#0369a1'];
begin
  if v_me is null then
    raise exception 'Sign in to create a club.';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 40 then
    raise exception 'Club name must be 2 to 40 characters.';
  end if;
  if exists (select 1 from public.clubs where lower(btrim(name)) = lower(v_name)) then
    raise exception 'A club with that name already exists.';
  end if;

  v_id := 'c-' || substr(md5(random()::text || clock_timestamp()::text), 1, 10);
  v_logo := upper(left(regexp_replace(v_name, '[^A-Za-z0-9]', '', 'g'), 4));
  if v_logo = '' then
    v_logo := upper(left(v_name, 1));
  end if;
  v_bg := v_palette[1 + (abs(hashtext(v_id)) % array_length(v_palette, 1))];

  insert into public.clubs (id, name, logo_text, logo_bg, logo_color, description, city, owner_id)
  values (
    v_id,
    v_name,
    v_logo,
    v_bg,
    '#ffffff',
    left(btrim(coalesce(p_description, '')), 400),
    left(btrim(coalesce(p_city, '')), 80),
    v_me
  )
  returning * into v_club;

  insert into public.club_members (club_id, player_id)
  values (v_id, v_me)
  on conflict do nothing;

  insert into public.threads (id, type, title, club_id, avatar_type, avatar_text, avatar_color)
  values ('t-' || v_id, 'club', v_name, v_id, 'person', v_logo, v_bg)
  on conflict (id) do nothing;

  insert into public.thread_members (thread_id, player_id, muted, unread)
  values ('t-' || v_id, v_me, false, false)
  on conflict (thread_id, player_id) do nothing;

  return v_club;
end;
$$;

revoke all on function public.create_club(text, text, text) from public, anon;
grant execute on function public.create_club(text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime for the new tables (only if realtime is set up and not added yet).
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reactions'
    ) then
      alter publication supabase_realtime add table public.message_reactions;
    end if;
  end if;
end;
$$;
