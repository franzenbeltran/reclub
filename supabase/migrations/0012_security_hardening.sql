-- 0012_security_hardening.sql
-- Security hardening for waitlist RPCs, thread RPCs, and Kudos RLS policies.
-- Safe to re-run (idempotent).
--
-- Note: 0002_rls.sql drops and recreates policies on core tables. If 0002 is
-- ever re-run later, re-run 0007_features.sql and this migration afterwards.

-- ---------------------------------------------------------------------------
-- 1) Waitlist promotion helper: trigger-only, no direct client RPC access.
--    promote_waitlist() and top_up_waitlist() are SECURITY DEFINER triggers
--    owned by the migration role, so trigger-driven promotion continues to
--    work while direct /rest/v1/rpc/promote_next_waiter calls are blocked.
-- ---------------------------------------------------------------------------
revoke all on function public.promote_next_waiter(text) from public;
revoke all on function public.promote_next_waiter(text) from anon;
revoke all on function public.promote_next_waiter(text) from authenticated;

-- ---------------------------------------------------------------------------
-- 2) Thread creation RPCs: authenticated users only (revoke default PUBLIC/anon).
-- ---------------------------------------------------------------------------
revoke all on function public.ensure_meet_thread(text) from public;
revoke all on function public.ensure_meet_thread(text) from anon;
grant execute on function public.ensure_meet_thread(text) to authenticated;

revoke all on function public.ensure_direct_thread(text) from public;
revoke all on function public.ensure_direct_thread(text) from anon;
grant execute on function public.ensure_direct_thread(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Kudos deletion: only the original giver may remove their kudos row.
-- ---------------------------------------------------------------------------
drop policy if exists kudos_delete_auth on public.kudos;
create policy kudos_delete_auth on public.kudos
  for delete to authenticated
  using (given_by = public.current_player_id());

-- ---------------------------------------------------------------------------
-- 4) Kudos insertion: giver and recipient must both belong to the active/ended
--    meet (joined, non-waitlisted participant or meet organizer), giver cannot
--    award themselves, and existing unique(meet_id, player_id, category) +
--    notify_kudos trigger remain intact.
-- ---------------------------------------------------------------------------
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
    and (
      exists (
        select 1
        from public.meet_participants mp
        where mp.meet_id = kudos.meet_id
          and mp.player_id = public.current_player_id()
          and mp.is_joined = true
          and mp.is_waitlisted = false
      )
      or public.is_meet_organizer(kudos.meet_id)
    )
  );
