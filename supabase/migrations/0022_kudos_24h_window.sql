-- 0022_kudos_24h_window.sql
-- Kudos stay open for 24 hours after a meet ends. Safe to re-run. Run after 0021.
--
-- Window = ends_at + 24 hours (ends_at falls back to starts_at + 3 hours).
-- Cancelled meets never allow kudos. Giver and recipient must still be in the
-- meet. Undoing your own kudos follows the same window.

drop policy if exists kudos_insert_auth on public.kudos;
create policy kudos_insert_auth on public.kudos
  for insert to authenticated
  with check (
    given_by = public.current_player_id()
    and player_id <> given_by
    and exists (
      select 1
      from public.meets m
      where m.id = kudos.meet_id
        and lower(m.status) not in ('cancelled', 'canceled')
        and coalesce(m.ends_at, m.starts_at + interval '3 hours') + interval '24 hours' > now()
    )
    and (
      exists (
        select 1
        from public.meet_participants mp
        where mp.meet_id = kudos.meet_id
          and mp.player_id = kudos.given_by
          and mp.is_joined = true
          and mp.is_waitlisted = false
      )
      or public.is_meet_organizer(kudos.meet_id)
    )
    and (
      exists (
        select 1
        from public.meet_participants mp
        where mp.meet_id = kudos.meet_id
          and mp.player_id = kudos.player_id
          and mp.is_joined = true
          and mp.is_waitlisted = false
      )
      or exists (
        select 1
        from public.meets m
        where m.id = kudos.meet_id
          and m.organizer_id = kudos.player_id
      )
    )
  );

drop policy if exists kudos_delete_auth on public.kudos;
create policy kudos_delete_auth on public.kudos
  for delete to authenticated
  using (
    given_by = public.current_player_id()
    and exists (
      select 1
      from public.meets m
      where m.id = kudos.meet_id
        and coalesce(m.ends_at, m.starts_at + interval '3 hours') + interval '24 hours' > now()
    )
  );
