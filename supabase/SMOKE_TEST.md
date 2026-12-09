# Smoke test

## 1. Database check (1 minute)
Run `supabase/smoke-test.sql` in the Supabase SQL Editor. It only reads. Any `FAIL` row names the migration to run
(0019 to 0027, in order, all safe to re-run). Run it again until everything says `PASS`.

To make yourself a moderator (needed for `admin.html`), run once:
`update public.players set is_admin = true where email = 'you@example.com';`

## 2. Two-browser checklist (two accounts, A and B, in different browsers)
1. A creates a meet with "Needs approval". B sees "Request to join"; A gets a notification and approves; B is in the meet.
2. A creates a "Club members only" meet. B (not a member) cannot see or join it.
3. A sends a chat message; B sees it appear without refreshing.
4. B reacts to the message; A sees the reaction live. B removes it for everyone; A sees "Message removed".
5. A sends a photo in the chat; B sees it and can open it full size.
6. A archives and mutes a chat (swipe or 3-dots); a new message from B does not notify A and the mute stays.
7. A announces to everyone in the Meet Hub; B sees it in the meet chat.
8. End a meet: both get the "24 hours to give kudos" notification; each can give the other kudos once per category.
9. A player who is not in the meet cannot give kudos on it.
10. B reports one of A's messages; an admin opens Reports (More menu) and removes it; A's message disappears for both.
11. A blocks B: B cannot message A; A can unblock B in Settings.
12. Change a profile photo (More > Profile) and see it on the leaderboard.
13. Add a joined meet to the calendar (.ics opens in the calendar app).
14. Set a Home city and radius in Settings; Discover still shows all meets by default.
15. Sign out and back in; chats, archive and mute are still as you left them.
