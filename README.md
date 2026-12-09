# Reclub Web App

A static club/meet web app with a separate Kudos search page, a Meet Hub, and optional Supabase auth + data.

## Auth (Supabase mode)
- Dedicated **`login.html`** with a modern Sign In / Create Account UI.
- Registration fields: display name, email, sports, password + confirm.
- Email confirmation supported (Supabase setting ON): after signup, a **Check your email** screen appears with resend.
- Confirmation links return to `login.html`; the app picks up the session and signs the user in.
- Password reset links open a **Set a new password** screen (not a magic login link).
- New registrations create a **fresh** `players` profile via `0004_auth_profiles.sql` trigger (no seeded history claim).
- Table permissions come from `0005_grants.sql`; security hardening and shared meet chat come from `0006_security.sql`.
- `0007_features.sql` adds player-created meets (`meets.club_name`), direct-message threads (`ensure_direct_thread`), delete-own-post RLS, editable profile fields, and consistent two-word initials.
- `0008_live.sql` enables Realtime on the core tables, marks incoming messages unread for recipients, and auto-promotes the next waitlisted player when a slot opens or capacity is raised.
- `0009_notifications.sql` adds real in-app notifications with security-definer triggers for messages, comments, reactions, kudos, meet edits/cancellations, match results, and waitlist promotions. The actor is never notified.
- `0010_clubs_venues.sql` adds club profile fields, a `venues` table with coordinates, and a `meets.venue_id` link while keeping the free-text venue fallback.
- `0011_notifications_hardening.sql` revokes client `EXECUTE` on `notify_player()` (trigger-only writes) and restricts meet-update/match-result notifications to current participants.
- `0012_security_hardening.sql` tightens Kudos, waitlist, and thread rules.
- `0013_club_members.sql` adds real club membership with a primary-club backfill, self-service join/leave RLS, and Realtime.
- `0014_notifications_extra.sql` extends meet-update notifications to fee/sport/tag/venue/club changes, adds organizer join/waitlist/leave notifications, and notifies club members about announcements.
- Protected pages redirect to `login.html?next=...` when Supabase is configured and no session exists.
- Demo/local mode still works when `js/supabase-config.js` is not configured.

## Folder Structure
```
reclub-web-app/
├── index.html          # Home / Dashboard
├── feed.html           # Club Feed & Announcements
├── inbox.html          # Messages & Activity Threads
├── discover.html       # Discover Meets, Date Strip, Live Search & Map
├── clubs.html          # Club + venue directory
├── club.html           # Club detail, membership, upcoming meets & venues
├── venue.html          # Venue detail, map, club link & meets at the venue
├── players.html        # Dedicated People & Kudos Search Filter Page
├── login.html          # Sign In / Create Account / Verify / Reset password
├── css/
│   ├── styles.css      # Core Reclub UI styles
│   ├── auth.css        # Auth page styles
│   ├── kudos.css       # Dedicated styles for the Kudos search & filter page
│   └── meet-hub.css    # Styles for the Meet Hub overlay
├── js/
│   ├── data.js         # Mock data + localStorage helpers
│   ├── db.js           # Data layer: Supabase or local demo
│   ├── url.js          # Small URL/deep-link cleanup helpers
│   ├── map-utils.js    # Pure map grouping helpers
│   ├── login.js        # Auth page controller
│   ├── auth-guard.js   # Redirects unauthenticated users to login.html
│   ├── auth.js         # Compatibility shim for legacy ReclubAuth calls
│   ├── nav.js          # Shared floating bottom bar & popover menu
│   ├── notifications.js # Notification list rendering + deep links
│   ├── meet-hub.js     # Meet Hub overlay (details, roster, payment, matches, kudos, chat)
│   ├── app.js          # Controllers for Home, Feed, Inbox, and Discover
│   ├── clubs.js        # Club directory, club detail, and venue detail controllers
│   └── kudos-filter.js # Dedicated search & filter logic for player kudos stats
├── tests/
│   ├── unit/           # Vitest + JSDOM tests for helpers and demo data
│   ├── e2e/            # Playwright browser and responsive tests
│   └── support/        # Static test server with demo-mode config override
└── supabase/
    ├── migrations/     # 0001 schema → 0014 extra notifications
    └── README.md       # Supabase setup guide
```

## Meet Hub Features
- **Entry points**: Click a game/activity thread in Inbox, or open a meet in Discover and tap **Open Meet Hub**.
- **Six tabs**: Details, Participants, Payment, Matches, Kudos, and Chat.
- **Details**: Date/time, venue, sport, fee, player count, description, organizer, and quick jump to meet chat.
- **Participants**: Full roster with organizer/you badges; Discover meets derive a roster for testing.
- **Payment**: In Supabase mode only the organizer sees the `Paid` / `Unpaid` / `Waived` controls, mark-all actions, and totals. Demo mode keeps the controls for testing. The database trigger in `0006_security.sql` blocks non-organizers from changing payment status.
- **Matches**: Round/court/team cards with game scores. Organizers can add a result (round, court, players, game scores) and delete a result with a two-tap confirmation; everyone else sees results read-only.
- **Organizer tools**: The organizer can edit a meet's title, venue, date/time, fee, capacity, and description, or cancel the meet with a two-tap confirmation. Cancelled meets show a banner and are hidden from Discover.
- **Waitlist**: Full meets list waitlisted players under Participants. In Supabase mode `0008_live.sql` promotes the earliest waiter automatically when a spot opens or capacity is raised.
- **Kudos**: Give one +1 per player per category per meet, tap again to undo. Awards write to `kudosLog` in demo mode or the `kudos` table in Supabase mode, and update player totals shown on the People leaderboard.
- **Chat**: In Supabase mode every meet gets a shared thread created on demand (`ensure_meet_thread`), so messages are visible to the whole group. Demo mode uses per-meet `meetChats` fallback.
- **Live updates**: With `0008_live.sql` applied, Home, Feed, Inbox, Discover, the nav unread badge, and an open Meet Hub refresh automatically when another browser changes meets, participants, kudos, messages, posts, or match results.

## Notifications
- **Live inbox**: Menu → **Notifications** shows real rows from the `notifications` table, with an exact unread count in the popover badge (not capped at the latest 50).
- **Actions**: Tap a notification to mark it read and follow its deep link (meet hub, inbox thread, feed post, player leaderboard, or club page). **Mark all as read** clears the badge, and **Clear read** removes only your read rows with a two-tap confirmation.
- **What creates them**: new messages, feed comments/reactions, kudos, meet edits/cancellations (including fee, sport, tag, venue, and club changes), new match results, waitlist promotions, organizer join/waitlist/leave events, and club announcements. The database triggers skip the actor, so you are never notified about your own action.
- **Deep links clean up after themselves**: once the target meet, post, or thread opens, `?meet=`, `?post=`, or `?thread=` is removed with `history.replaceState()` so a refresh does not reopen the overlay.
- **Demo fallback**: without Supabase, sample notifications live in `localStorage` under `reclub_v3_notifications`; read state, mark-all, clear-read, and the same deep links work the same way.

## Clubs & Venues
- **Directory**: `clubs.html` lists every club with its logo, city, description, and a link to its profile. The same page has a **VENUES** tab listing courts with addresses and coordinates.
- **Club profile**: `club.html?id=...` shows the club hero, description, upcoming meets, linked venues, member count, and a **Join club / Leave club** button.
- **Real membership**: `0013_club_members.sql` stores explicit memberships. Demo mode mirrors it with `reclub_v3_clubMemberships`. Existing players are backfilled from their primary club; meet participation no longer implies membership.
- **My Clubs**: Menu → **My clubs** lists only explicit memberships.
- **Venue detail**: `venue.html?id=...` shows the address, club link, map, and upcoming meets. The venue directory and Meet Hub venue field link here, and **See meets here** opens `discover.html?venue=...&view=map`, which filters to that venue, jumps to the first day with a meet there, and opens map view focused on its pins.
- **Create Meet pickers**: the **Club / host** dropdown is the source of truth for `meets.club_id` (or **Community meet** for no club), and both Create Meet and Edit Meet load saved venues from `DB.listVenues()` while still allowing a custom court name.

## Player Profiles
- **Profile page**: `profile.html?id=<playerId>` renders the player's avatar (with a green presence dot), display name, `@handle`, gender/age line, joined-sport cards, and a three-column club-logo grid. It reads from Supabase only.
- **Stats**: Pickleball cards show DUPR and Drive / Serve / Defence pills. Those three values come from the player's existing kudos counts (`driving`, `serve`, `dinking`).
- **Avatar links**: Avatars in the Meet Hub roster, the Kudos leaderboard, and direct-message threads open that player's profile. The nav menu's **My profile** link opens your own.
- **Own profile**: Add friend, Invite, and Chat are hidden on your own profile. On other profiles they are visual stubs for now.
- **Presence**: The active dot shows when `players.last_active_at` is within the last 10 minutes. Signed-in users refresh it at most every 5 minutes while browsing.
- **Schema**: `0015_player_profiles.sql` adds `username`, `gender`, `age_group`, `avatar_url`, and `last_active_at` to `players`, plus a `player_sports` table. Club membership still comes from `club_members` (`0013`).

## Discover Map
- **Map view**: Tap the 📍 button on Discover to switch between list and map. The map uses Leaflet + OpenStreetMap tiles (no API key).
- **Filter sync**: Date, distance, sport, availability, search, and venue filters apply to the map markers too.
- **Grouped pins**: Meets at the same venue share one pin. The popup lists every meet at that pin, and the legend shows how many meets are grouped. **Recenter** fits the current results.
- **Open the right meet**: Tap a marker and choose a meet to open that exact meet's detail sheet.
- **Graceful fallback**: If the Leaflet CDN or the tile server is unavailable, Discover shows a venue/meet list instead of an empty map.

## Kudos Search Features
- **Search bar** supports searching by player name, club, location, OR typing a skill keyword directly (e.g., `driving`, `serve`, `dinking`, `volley`, `drop`).
- **Stat filter chips**: All Kudos, Driving, Serve, Dinking, Volley, 3rd Shot Drop, Sportsmanship.
- **Sport / Min Kudos / Sort dropdowns**: Filter by sport and minimum kudos (`20+`, `30+`, `40+`, `50+`), and sort by Most Kudos, Highest DUPR, or Name.
- **Player breakdown**: Tap any player card to view their full stat breakdown. In demo mode you can award `+1 Kudos` (saved in `localStorage`). In Supabase mode kudos are given per meet from the Meet Hub → Kudos tab, so the fake local increment is disabled.

## Other Interactions
- **Discover Meets**: The 14-day date strip rolls from today forward, distance/sport dropdowns filter live, `☰` opens an "open slots only" filter, time groups collapse when you tap their header, and the 📍 button opens the Leaflet map view. A `?venue=` link shows a clearable venue filter bar.
- **Club links**: Feed club names, Meet Hub titles, venue cards, and embedded meet cards link to the relevant club or venue profile when a real id is available.
- **Join / Waitlist**: Join any meet with space; full meets offer a waitlist toggle instead of a dead button. Capacity is also enforced in the database.
- **Create Meet**: Open the menu → **+**. Pick a club (or **Community meet**), a saved venue (or a custom court name), then fill in title, sport, date, times, fee, capacity, and description. The organizer is auto-joined and a shared meet chat is created.
- **Profile & Settings**: Menu → profile/settings opens an editable form for display name, club, location, and primary sport. Initials update automatically.
- **My History**: Menu → My history lists the past meets you joined; tap one to open its matches, payments, and kudos in the Meet Hub.
- **Direct messages**: Inbox → new-message button opens a player picker. Picking a player creates (or reuses) a one-to-one thread.
- **Feed & Inbox**: New posts, comments, reactions, and chat messages persist across reloads. You can delete your own posts (tap Delete twice). Empty states explain what to do next.
- **Overlays**: All modals close with `Escape`, a backdrop tap, or the ✕ button, lock background scrolling, and keep keyboard focus inside the dialog.

## Testing
The app stays static; tests run against the same files with no bundler.

```bash
npm install
npm test              # Vitest + JSDOM unit tests
npm run test:e2e      # Playwright browser tests (demo mode)
npm run test:responsive # Playwright viewport/layout tests
```

- `npm test` covers URL cleanup, map grouping, club membership, notification state, organizer/club notifications, venue attachment, and profile helpers.
- The Playwright config serves the app with a test-only demo configuration and blocks third-party CDNs, so tests exercise the documented offline fallbacks. It uses the installed Microsoft Edge channel by default (`PW_CHANNEL=msedge`). To use Playwright's bundled Chromium instead, run `npx playwright install chromium` and set `PW_CHANNEL=chromium`.
- `npm run test:e2e` checks boot, the notification popover, club join/leave, venue links, and deep-link cleanup.
- `npm run test:responsive` checks 360, 390, 768, and 1280 px viewports for horizontal overflow, nav bounds, and modal bounds.

## Notes
- App state is stored in `localStorage` under a versioned `reclub_v<N>_` prefix. Bump `DATA_VERSION` in `js/data.js` when mock data changes so stale caches are discarded automatically.
- Demo meet hub state keys include `meetPayments`, `meetChats`, `meetMatches`, `kudosLog`, and `clubMemberships`, alongside existing keys like `players`, `inboxThreads`, `meets`, and `notifications`. Supabase mode never reads these demo keys for real meets.
- Supabase behavior depends on running every migration in `supabase/migrations` in order. Migrations `0013`, `0014`, and `0015` are new in this phase; until they are applied, club membership, the extra notification types, and player profiles remain unavailable in real mode.
- Seeded venues live in both `js/data.js` (demo mode) and `0010_clubs_venues.sql` (Supabase mode) with matching IDs (`v-mad`, `v-rally`, etc.), so map pins and venue pickers work the same in both modes.
- The mock data includes 8 additional test players (`p-11`–`p-18`) and 4 historical meets (`h-1`–`h-4`) linked to inbox threads.
- All user-entered text is HTML-escaped before rendering.
