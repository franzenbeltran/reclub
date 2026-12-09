# Supabase setup

This app is static. Supabase provides Postgres, Auth, and Realtime.

## 1. Create project
- Create a Supabase project.
- In **Authentication > Providers > Email**, enable Email.
- For quick testing you can disable email confirmation, or keep it on and confirm the test user.

## 2. Configure frontend
Edit `js/supabase-config.js`:

```js
window.WECLUB_SUPABASE = {
  url: "https://YOUR_PROJECT.supabase.co",
  anonKey: "YOUR_ANON_PUBLIC_KEY"
};
```

Use only the anon/public key. Never put `service_role` in frontend files.

## 3. Run SQL
In Supabase SQL Editor, run these files in order:

1. `supabase/migrations/0001_schema.sql`
2. `supabase/migrations/0002_rls.sql`
3. `supabase/migrations/0003_seed.sql`
4. `supabase/migrations/0004_auth_profiles.sql`
5. `supabase/migrations/0005_grants.sql`
6. `supabase/migrations/0006_security.sql`
7. `supabase/migrations/0007_features.sql`
8. `supabase/migrations/0008_live.sql`
9. `supabase/migrations/0009_notifications.sql`
10. `supabase/migrations/0010_clubs_venues.sql`
11. `supabase/migrations/0011_notifications_hardening.sql`
12. `supabase/migrations/0012_security_hardening.sql`
13. `supabase/migrations/0013_club_members.sql`
14. `supabase/migrations/0014_notifications_extra.sql`
15. `supabase/migrations/0015_player_profiles.sql`
16. `supabase/migrations/0016_profile_me.sql`
17. `supabase/migrations/0017_social.sql`
18. `supabase/migrations/0018_match_generation.sql`
19. `supabase/migrations/0019_meet_end.sql`
20. `supabase/migrations/0020_chat_actions.sql`
21. `supabase/migrations/0021_kudos_per_giver.sql`
22. `supabase/migrations/0022_kudos_24h_window.sql`
23. `supabase/migrations/0023_thread_previews.sql`
24. `supabase/migrations/0024_reminders.sql`
25. `supabase/migrations/0025_join_modes.sql`
26. `supabase/migrations/0026_moderation.sql`
27. `supabase/migrations/0027_media.sql`

> Note: Creating `0012_security_hardening.sql`, `0013_club_members.sql`,
> `0014_notifications_extra.sql`, `0015_player_profiles.sql`, or
> `0016_profile_me.sql` locally does **not** apply them to your hosted Supabase
> project. Run them in the Supabase SQL Editor in order before relying on these
> database protections in production. Until `0013` runs, real-mode club
> membership is unavailable; the app falls back to the player's primary club
> only. Until `0014` runs, organizer join/leave and club-announcement
> notifications are unavailable, and announcement authors are only
> author-checked rather than required to be club members. Until `0015` runs,
> player profiles have no username/gender/age/avatar columns and no
> `player_sports` table; the profile page will fail to load sports (it still
> falls back to `players.sports` for the sport list). Until `0016` runs, My
> Profile cards show "Not connected" for DUPR and zero Drive/Serve/Returning
> counts, and the bio line is hidden. Until `0017` runs, Add friend, Invite,
> Report, and Block show a message asking you to run it (everything else keeps
> working).

`0002`, `0006`, `0007`, `0008`, `0009`, `0010`, `0011`, `0012`, `0013`, `0014`,
`0015`, `0016`, `0017`, `0018`, `0019`, `0020`, `0021`, `0022`, `0023`, `0024`, `0025`, `0026`, and `0027` are idempotent (safe to re-run). `0008` adds the core tables to the
`supabase_realtime` publication, marks incoming messages unread for
recipients, and creates the waitlist-promotion triggers. `0009` creates the
`notifications` table, its RLS policies, realtime publication entry, and the
security-definer triggers that write notifications without notifying the
actor. `0010` adds club profile fields, the `venues` table, the
`meets.venue_id` link, and seed venue coordinates for the Discover map.
`0011` revokes client `EXECUTE` on `notify_player()` so notifications can only
be written by triggers, and limits meet-update/match-result notifications to
current participants.
`0012` revokes direct client `EXECUTE` on `promote_next_waiter(text)`, limits
`ensure_meet_thread(text)` and `ensure_direct_thread(text)` to `authenticated`,
restricts `kudos` deletion to the original giver (`given_by = current_player_id()`),
and requires both giver and recipient to be eligible joined participants (or
organizer) of a non-cancelled meet when inserting kudos.
`0013` creates `club_members` with a primary-club backfill, directory reads,
self-service join/leave RLS, and Realtime. `0014` extends meet-update
notifications to fee/sport/tag/venue/club changes, adds organizer
join/waitlist/leave notifications, notifies club members about
announcements, and tightens the `feed_posts` insert policy so only explicit
club members can publish announcements for that club.
`0015` adds profile fields to `players` (username backfilled and kept current
by a trigger, plus gender, age group, avatar URL, and last-active timestamp)
and a `player_sports` table with directory reads and self-service writes. It
backfills sport rows from each player's existing `players.sports` text.
`0016` adds `players.bio` and extends `player_sports` with `dupr_rating`,
`dupr_rank`, `drive`, `serve`, and `returning_count` (`returning` is a reserved SQL word) for the My Profile cards; it
seeds `dupr_rating` from each player's existing Pickleball `players.dupr`.
`0006` adds the
organizer-only payment trigger, the meet-capacity trigger, profile field
protection, and the `ensure_meet_thread` RPC used by the Meet Hub chat.
`0007` adds player-created meets (`meets.club_name`), the
`ensure_direct_thread` RPC for one-to-one messages, delete-own-post RLS, and
editable profile fields.

> Re-run order matters: `0002` drops and recreates the core policies. If you
> re-run `0002` later, run `0007`, `0012`, and `0014` again afterwards so the
> delete-own-post policy, hardened kudos policies, and club-announcement insert
> policy are restored.

## 4. Enable auth flow
- In **Authentication > URL Configuration** set:
  - Site URL: `http://127.0.0.1:5500`
  - Redirect URLs: `http://127.0.0.1:5500/**` (add your production URL later)
- In **Authentication > Providers > Email**, keep **Confirm email** ON for the real flow.
- Run `supabase/migrations/0004_auth_profiles.sql` to auto-create a fresh `players` row on signup.

### How the confirmation link works
The app does not build the link. `js/db.js` passes a redirect target
(`emailRedirectTo` = `<origin>/login.html`) to `supabase.auth.signUp()`, and
Supabase emails a link like:

```
https://<project-ref>.supabase.co/auth/v1/verify?token=...&type=signup&redirect_to=<origin>/login.html
```

Clicking it verifies the user and redirects to `login.html#access_token=...`.
`js/login.js` reads that session, ensures the player profile exists, then sends
the user into the app. If the redirect target is **not** in the allow list,
Supabase falls back to the Site URL — which is the usual cause of "the link goes
to a blank/dead page". The port must match exactly (e.g. `5500`).

## 5. Login / Registration
- Open `login.html` (or any protected page; unauthenticated users are redirected there).
- **Register** with display name, email, sports, password.
- New registrations get a **fresh player profile** (no seeded history claim).
- If email confirmation is ON, the app shows a **"Check your email"** screen with a **Resend email** button.
- Confirmation links land back on `login.html` and sign the user in automatically.
- Use **Forgot password** to send a reset email. The link opens the **Set a new password** panel in `login.html`; the user chooses a new password and is signed in.

## 6. Run app
Serve the folder with any static server and open `index.html`.

## Troubleshooting

### "Database error saving new user" (signup returns HTTP 500)
Supabase Auth could not write the new user, usually because a trigger on
`auth.users` failed. Re-run `0004_auth_profiles.sql` and `0005_grants.sql` —
`0004` removes stale signup triggers, recreates the profile trigger with an
exception guard, and drops the placeholder-email uniqueness that can collide.
The trigger now logs the real reason as a warning in **Logs → Postgres**:
```
handle_new_auth_user failed for <uuid>: <real error>
```

### "permission denied for table ..." in the browser console
Missing table grants. Run `0005_grants.sql`.

### Confirmation link opens a dead page
The redirect target is not allow-listed. Set Site URL and Redirect URLs under
**Authentication → URL Configuration** (see section 4).

## Notes
- If Supabase config is missing, app falls back to local demo mode.
- Kudos rule implemented: **one total kudos per player/category/meet across all users** (unique on meet_id, player_id, category).
- Payment status is organizer-only: RLS limits roster edits to the participant or organizer, and the `protect_meet_payment` trigger in `0006_security.sql` restores `payment_status` for non-organizers. The UI shows read-only status to everyone else.
- Meet capacity is enforced by the `enforce_meet_capacity` trigger: a join beyond `max_players` is converted to a waitlist entry.
- `0008_live.sql` promotes the earliest waitlisted player automatically when a joined player leaves or the organizer raises `max_players`. The `promote_waitlist` and `top_up_waitlist` triggers run as definer functions with a `pg_trigger_depth()` guard so the promotion update cannot loop.
- Realtime requires the table SELECT policies from `0002_rls.sql`; the app subscribes with the signed-in user's session. If live updates do not appear, confirm `0008` ran and that Realtime is enabled for the project. `0009` publishes `notifications` and `0010` publishes `clubs`/`venues` for live badges and directory updates.
- Notification rows are written by triggers in `0009`, never by client inserts. Each trigger uses `notify_player()`, which skips the actor and null targets. Clients can only select/update/delete their own rows through RLS. `0011` revokes client `EXECUTE` on `notify_player()` so it cannot be called through PostgREST.
- Club membership lives in `public.club_members` after `0013`. Reads are public to signed-in and anonymous visitors; inserts/deletes are restricted to `player_id = current_player_id()`. Meet participation is not membership.
- Club announcements are authorized at insert time: `0014` replaces `feed_posts_insert_self` so an announcement must have a non-null `club_id` and an explicit `club_members` row for the author. Ordinary non-announcement posts remain available to any authenticated player.
- If the Discover map loads but pins are missing, confirm `0010` ran so `meets.venue_id` exists and is populated, and that the venue rows have `lat`/`lng` values.

### Verifying `0011`

```sql
-- Should list notify_* triggers.
select tgname from pg_trigger where tgname like 'notify_%' and not tgisinternal;

-- Should return 0: no client role may execute the helper.
select count(*) from information_schema.routine_privileges
where routine_schema = 'public'
  and routine_name = 'notify_player'
  and grantee in ('PUBLIC', 'anon', 'authenticated');

-- Departed participants are expected to keep their row for history. This count
-- is informational and is NOT required to be 0. Notification triggers filter
-- on (is_joined or is_waitlisted), so departed rows receive nothing.
select count(*) from public.meet_participants
where not is_joined and not is_waitlisted;
```

With two real accounts:

1. Comment, message, give kudos, edit a meet, and add a match with account A.
2. Confirm account B receives the badge and the correct deep link.
3. Confirm account A (the actor) receives nothing.
4. Join a meet with B, leave it, then edit the meet with A; B must not be notified.
5. Call `/rest/v1/rpc/notify_player` while signed in; it must return a permission error.

### Verifying `0012` (after applying locally-created migration to hosted Supabase)

```sql
-- Should return 0: no client role may execute promote_next_waiter directly.
select count(*) from information_schema.routine_privileges
where routine_schema = 'public'
  and routine_name = 'promote_next_waiter'
  and grantee in ('PUBLIC', 'anon', 'authenticated');

-- Should return only 'authenticated' for thread RPCs (no PUBLIC or anon).
select routine_name, grantee, privilege_type
from information_schema.routine_privileges
where routine_schema = 'public'
  and routine_name in ('ensure_meet_thread', 'ensure_direct_thread')
  and grantee in ('PUBLIC', 'anon', 'authenticated')
order by routine_name, grantee;

-- Inspect hardened kudos policies.
select policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename = 'kudos'
order by policyname;
```

With two real accounts (plus a third non-participant account):

1. **Waitlist RPC restriction & trigger continuity:**
   - Call `/rest/v1/rpc/promote_next_waiter` as `anon` and as signed-in account A; both must return a permission error.
   - Fill a meet to `max_players`, waitlist account B, then have a joined player leave (or have the organizer raise `max_players`); confirm account B is still promoted automatically and receives the waitlist promotion notification.
2. **Giver-only Kudos undo:**
   - Have both account A and account B join an open meet.
   - Account A gives kudos (e.g. `driving`) to a third joined player (or A gives to B and B inspects another player). Any other joined user must see that category as already awarded and non-undoable, while direct `DELETE` on `kudos` from another user's session must delete `0` rows.
   - Account A taps their own `✓` to undo; confirm the row is deleted and player counts decrease.
3. **Participant-only Kudos insertion:**
   - As account C (not joined, waitlisted, or after leaving the meet), open Meet Hub → Kudos: no interactive `+1 Kudos` controls should appear, and a direct PostgREST `INSERT` into `public.kudos` must fail with an RLS error (`42501`).
   - Confirm self-kudos (`player_id = given_by`) and kudos on a `cancelled` meet are also rejected by RLS.
- Organizer-only writes are enforced by RLS/triggers as well as the UI: only the organizer can edit/cancel a meet, change payment status, or add/delete match results.

### Verifying `0013` and `0014` (after applying the local migrations)

```sql
-- Should list notify_* triggers, including notify_organizer_participant and
-- notify_club_announcement after 0014.
select tgname from pg_trigger where tgname like 'notify_%' and not tgisinternal;

-- Membership table exists and was backfilled from primary clubs.
select count(*) from public.club_members;

-- Members can only insert/delete their own row.
select policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'club_members'
order by policyname;

-- Announcement inserts require explicit membership of the target club.
select policyname, cmd, roles, with_check
from pg_policies
where schemaname = 'public' and tablename = 'feed_posts'
order by policyname;
```

With at least two real accounts (and a third account that is not a member of
the test club):

1. **Club membership:** account B joins a club on `club.html?id=...`; confirm the member count rises and B's row appears in `club_members`. B leaves; confirm the row disappears and B no longer sees the club under **My clubs**. Joining a meet at that club must not add the club to **My clubs**.
2. **Organizer join/leave:** account B joins account A's meet. A receives a `participant_join` notification; B (the actor) receives nothing. B leaves and A receives `participant_leave`.
3. **Club announcement:** A posts an announcement with a `club_id` for a club B belongs to. B receives `club_announcement` with a `feed.html?post=...` deep link; A receives nothing.
4. **Meet edits:** A changes the fee, sport, tag, venue, or club; current joined/waitlisted participants receive one `meet_update` notification. No-op updates should not notify.
5. **Announcement authorization:** B (a member of club X) can publish an announcement for club X. C (not a member of club X) must be unable to insert an announcement for club X: the insert must fail with RLS error `42501`. C can still insert an ordinary post with `is_announcement = false`; an announcement with `club_id = null` must also be rejected.

`0017` adds `friendships` (pending/accepted pairs), `blocks`, and `reports`
with row level security (parties see their friendships, users manage only their
own blocks, reports are write-only), friend-request/accept notifications,
`invite_to_meet(meet_id, player_id)` (friends only, once per day), and a trigger
that rejects direct messages between blocked players.

`0018` prepares automated match generation (not yet used by the app UI). It
makes `matches.winner` nullable and adds `matches.status`
(`scheduled`/`completed`), `source` (`manual`/`generated`) and `generation_id`;
a check keeps `completed` tied to a winner, so existing matches stay valid as
completed/manual. It adds `meet_schedules` (one active schedule per meet, RLS:
read for signed-in users, write for the organizer) and the organizer-only,
all-or-nothing `generate_meet_schedule(meet_id, schedule_id, format, mode,
config, matches)` function (`create`, `replace`, `append`). Generation only
stores matchups: it rejects scores/winners, requires joined participants,
never deletes completed or scored matches, and sends one "Match schedule
ready" notification. Entering a score on a scheduled match flips it to
completed and sends the usual result notification.

`0019` adds meet ending. `end_meet(meet_id)` (organizer only) sets the status to
`ended`, pulls a future end time back to now, and sends every joined player a
"How was the meet?" notification (type `meet_ended`). `finalize_ended_meets()`
does the same automatically for meets whose end time has passed (meets with no
end time close 3 hours after they start); each meet is processed once because
the status change is the guard. It is scheduled every 10 minutes with `pg_cron`
when that extension is available (enable it under Database > Extensions if the
migration reports it was skipped). Without `pg_cron`, the app calls
`finalize_ended_meets_public()` once per page load, which does the same thing.
`notify_meet_update` no longer sends "Meet updated" when a meet simply ends.
Check with `select jobname, schedule from cron.job;` and
`select id, status from meets where ends_at < now();`.


`0020` adds chat message reactions (`message_reactions`), removing messages (`message_hidden` for "remove for me",
`messages.deleted_at` plus `delete_message_for_everyone(id)` for the sender), per-member chat archive
(`thread_members.archived`, cleared by a new message unless the chat is muted), muted chats no longer create
notifications, and `create_club(name, city, description)` which creates a club, makes the caller its owner and first
member and creates the club chat. Demo mode works without it.

`0021` makes kudos per giver and per meet: `unique (meet_id, player_id, category, given_by)` replaces the old
one-per-category rule, so each participant can give each category to each player once in a meet. Only players in the
meet (joined, not waitlisted, or the organizer) can give kudos, and an ended or cancelled meet is read-only. Existing
rows are kept; profile totals and the leaderboard still add up every row.

`0022` keeps kudos open for 24 hours after a meet ends (ends_at, or start + 3 hours, plus 24 hours); after that the meet's kudos are read-only. Undoing your own kudos follows the same window.

`0023` adds `thread_last_messages(thread_ids)`, one latest message per chat, so the Chats list no longer downloads every message of every chat. Optional: the app falls back to a limited query without it.

`0024` sends meet reminders (24 h and 2 h before start, and 2 h before kudos close) from `send_meet_reminders()`, scheduled every 10 minutes when pg_cron exists (the app also triggers it as a fallback), and fixes the end-of-meet text to "You have 24 hours to give kudos."

`0025` adds `meets.join_mode` (`open`, `approval`, `club_only`), `meet_join_requests`, and the functions `request_join_meet`, `respond_join_request` and `message_meet_participants` (organizer announcements). Club-only meets are only visible to the organizer, participants and club members.

`0026` adds reports for meets and messages, report status, `players.is_admin` (set by you in SQL, never from the app), and `admin_list_reports` / `admin_action_report` for `admin.html`.

`0027` adds `messages.image_url` and the `chat-media` storage bucket (JPEG/PNG/WebP, 5 MB, writable only in your own folder) for photos in chat, and the `avatars` bucket (2 MB, own folder only) for profile photos. If you already ran 0027, run it again.

After running them, run `supabase/smoke-test.sql` (read-only) and follow `supabase/SMOKE_TEST.md`.
