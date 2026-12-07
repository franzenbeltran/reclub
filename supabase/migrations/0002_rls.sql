-- RLS policies (idempotent: safe to re-run)
alter table public.clubs enable row level security;
alter table public.players enable row level security;
alter table public.meets enable row level security;
alter table public.meet_participants enable row level security;
alter table public.matches enable row level security;
alter table public.match_players enable row level security;
alter table public.kudos enable row level security;
alter table public.threads enable row level security;
alter table public.thread_members enable row level security;
alter table public.messages enable row level security;
alter table public.feed_posts enable row level security;
alter table public.post_reactions enable row level security;
alter table public.post_comments enable row level security;

-- Remove stale policies from older versions of this migration so re-running it
-- never leaves a second, more permissive policy behind. Keep the signup policy
-- owned by 0004_auth_profiles.sql.
do $$
declare
  r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'clubs','players','meets','meet_participants','matches','match_players',
        'kudos','threads','thread_members','messages','feed_posts',
        'post_reactions','post_comments'
      )
      and policyname <> 'players_insert_self'
  loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

-- Clubs: readable by authenticated users
drop policy if exists clubs_read on public.clubs;
create policy clubs_read on public.clubs for select to authenticated using (true);

-- Players: readable by authenticated users; users can update their own profile
drop policy if exists players_read on public.players;
create policy players_read on public.players for select to authenticated using (true);
drop policy if exists players_update_self on public.players;
create policy players_update_self on public.players for update to authenticated
  using (auth_user_id = auth.uid())
  with check (auth_user_id = auth.uid());

-- Meets: readable by authenticated users
drop policy if exists meets_read on public.meets;
create policy meets_read on public.meets for select to authenticated using (true);
drop policy if exists meets_insert_org on public.meets;
create policy meets_insert_org on public.meets for insert to authenticated with check (organizer_id = public.current_player_id());
drop policy if exists meets_update_org on public.meets;
create policy meets_update_org on public.meets for update to authenticated using (public.is_meet_organizer(id)) with check (public.is_meet_organizer(id));

-- Participants: readable by authenticated; users manage own join/waitlist; organizer manages payment/roster
drop policy if exists meet_participants_read on public.meet_participants;
create policy meet_participants_read on public.meet_participants for select to authenticated using (true);
drop policy if exists meet_participants_insert_self on public.meet_participants;
create policy meet_participants_insert_self on public.meet_participants for insert to authenticated
  with check (player_id = public.current_player_id() or public.is_meet_organizer(meet_id));
drop policy if exists meet_participants_update_self_or_org on public.meet_participants;
create policy meet_participants_update_self_or_org on public.meet_participants for update to authenticated
  using (player_id = public.current_player_id() or public.is_meet_organizer(meet_id))
  with check (player_id = public.current_player_id() or public.is_meet_organizer(meet_id));
drop policy if exists meet_participants_delete_self_or_org on public.meet_participants;
create policy meet_participants_delete_self_or_org on public.meet_participants for delete to authenticated
  using (player_id = public.current_player_id() or public.is_meet_organizer(meet_id));

-- Matches: readable by authenticated; organizer manages
drop policy if exists matches_read on public.matches;
create policy matches_read on public.matches for select to authenticated using (true);
drop policy if exists matches_write_org on public.matches;
create policy matches_write_org on public.matches for all to authenticated
  using (public.is_meet_organizer(meet_id)) with check (public.is_meet_organizer(meet_id));
drop policy if exists match_players_read on public.match_players;
create policy match_players_read on public.match_players for select to authenticated using (true);
drop policy if exists match_players_write_org on public.match_players;
create policy match_players_write_org on public.match_players for all to authenticated
  using (exists (select 1 from public.matches m where m.id = match_id and public.is_meet_organizer(m.meet_id)))
  with check (exists (select 1 from public.matches m where m.id = match_id and public.is_meet_organizer(m.meet_id)));

-- Kudos: readable by authenticated; any authenticated user can give/remove the single meet/player/category kudos
-- (one total across all users). We allow insert/delete by authenticated users.
drop policy if exists kudos_read on public.kudos;
create policy kudos_read on public.kudos for select to authenticated using (true);
drop policy if exists kudos_insert_auth on public.kudos;
create policy kudos_insert_auth on public.kudos for insert to authenticated
  with check (given_by = public.current_player_id() and player_id <> given_by);
drop policy if exists kudos_delete_auth on public.kudos;
create policy kudos_delete_auth on public.kudos for delete to authenticated using (true);

-- Threads/messages: members only
drop policy if exists threads_read_member on public.threads;
create policy threads_read_member on public.threads for select to authenticated using (public.is_thread_member(id));
drop policy if exists thread_members_read_member on public.thread_members;
create policy thread_members_read_member on public.thread_members for select to authenticated
  using (public.is_thread_member(thread_id) or player_id = public.current_player_id());
drop policy if exists thread_members_update_self on public.thread_members;
create policy thread_members_update_self on public.thread_members for update to authenticated
  using (player_id = public.current_player_id()) with check (player_id = public.current_player_id());

drop policy if exists messages_read_member on public.messages;
create policy messages_read_member on public.messages for select to authenticated using (public.is_thread_member(thread_id));
drop policy if exists messages_insert_member on public.messages;
create policy messages_insert_member on public.messages for insert to authenticated
  with check (public.is_thread_member(thread_id) and sender_id = public.current_player_id());

-- Feed: readable by authenticated users
drop policy if exists feed_posts_read on public.feed_posts;
create policy feed_posts_read on public.feed_posts for select to authenticated using (true);
drop policy if exists feed_posts_insert_self on public.feed_posts;
create policy feed_posts_insert_self on public.feed_posts for insert to authenticated with check (author_id = public.current_player_id());
drop policy if exists post_reactions_read on public.post_reactions;
create policy post_reactions_read on public.post_reactions for select to authenticated using (true);
drop policy if exists post_reactions_insert_self on public.post_reactions;
create policy post_reactions_insert_self on public.post_reactions for insert to authenticated with check (player_id = public.current_player_id());
drop policy if exists post_reactions_delete_self on public.post_reactions;
create policy post_reactions_delete_self on public.post_reactions for delete to authenticated using (player_id = public.current_player_id());
drop policy if exists post_comments_read on public.post_comments;
create policy post_comments_read on public.post_comments for select to authenticated using (true);
drop policy if exists post_comments_insert_self on public.post_comments;
create policy post_comments_insert_self on public.post_comments for insert to authenticated with check (author_id = public.current_player_id());
