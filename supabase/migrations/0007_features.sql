-- 0007_features.sql
-- Feature + polish migration. Safe to re-run.

-- ---------------------------------------------------------------------------
-- 1) Meets created by players who do not belong to a club row still need a
--    display name. Existing seeded meets keep using clubs(name).
-- ---------------------------------------------------------------------------
alter table public.meets
  add column if not exists club_name text not null default '';

-- ---------------------------------------------------------------------------
-- 2) Direct-message threads. Creating a thread + its members is otherwise
--    blocked by RLS, so this runs as a security-definer RPC.
-- ---------------------------------------------------------------------------
create or replace function public.ensure_direct_thread(p_other_player_id text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := public.current_player_id();
  v_other public.players;
  v_thread_id text;
begin
  if v_me is null then
    raise exception 'Not signed in';
  end if;
  if p_other_player_id is null or p_other_player_id = v_me then
    raise exception 'Pick another player';
  end if;

  select * into v_other from public.players where id = p_other_player_id;
  if not found then
    raise exception 'Player not found';
  end if;

  select t.id into v_thread_id
  from public.threads t
  where t.type = 'direct'
    and exists (
      select 1 from public.thread_members a
      where a.thread_id = t.id and a.player_id = v_me
    )
    and exists (
      select 1 from public.thread_members b
      where b.thread_id = t.id and b.player_id = p_other_player_id
    )
  order by t.created_at
  limit 1;

  if v_thread_id is null then
    v_thread_id := 'dm-' || least(v_me, p_other_player_id) || '-' || greatest(v_me, p_other_player_id);
    insert into public.threads (id, type, title, avatar_type, avatar_text, avatar_color)
    values (
      v_thread_id,
      'direct',
      v_other.display_name,
      'person',
      v_other.initials,
      v_other.avatar_color
    )
    on conflict (id) do nothing;
  end if;

  insert into public.thread_members (thread_id, player_id, muted, unread)
  values (v_thread_id, v_me, false, false), (v_thread_id, p_other_player_id, false, false)
  on conflict (thread_id, player_id) do nothing;

  return v_thread_id;
end;
$$;

grant execute on function public.ensure_direct_thread(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Feed authors can delete their own posts.
-- ---------------------------------------------------------------------------
drop policy if exists feed_posts_delete_own on public.feed_posts;
create policy feed_posts_delete_own on public.feed_posts for delete to authenticated
  using (author_id = public.current_player_id());

-- ---------------------------------------------------------------------------
-- 4) Allow owners to edit presentation fields (display name, initials, avatar
--    color, club, location, sport) while keeping server-controlled fields
--    immutable: id, auth link, email, DUPR, kudos baseline and created_at.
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
-- 5) Repair initials for existing auth users so they match the new two-word
--    rule (e.g. "Swenth Ash" -> "SA").
-- ---------------------------------------------------------------------------
update public.players p
set initials = upper(
  coalesce(left((regexp_split_to_array(trim(p.display_name), '\s+'))[1], 1), '') ||
  coalesce(left((regexp_split_to_array(trim(p.display_name), '\s+'))[2], 1), '')
)
where p.auth_user_id is not null
  and trim(p.display_name) <> '';
