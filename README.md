# WeClub Web App

WeClub is a static, responsive club/meet web app for social sports (pickleball, badminton, tennis and more): discover and join meets, chat, give Kudos, manage a profile, add friends, and more. It runs fully offline in demo mode, or against Supabase for real accounts and data.

- **Responsive**: phones get a bottom navigation bar; tablets and desktops (>= 768px) get a left sidebar and wider content; desktops (>= 1024px) show the Inbox as a two-pane Messenger-style layout. See `css/layout.css`.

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
weclub-web-app/
├── index.html          # Home / Dashboard
├── feed.html           # Club Feed & Announcements
├── inbox.html          # Messages & Activity Threads (Messenger-style Chats)
├── discover.html       # Discover Meets, Date Strip, Live Search & Map
├── clubs.html          # Club + venue directory
├── club.html           # Club detail, membership, upcoming meets & venues
├── venue.html          # Venue detail, map, club link & meets at the venue
├── players.html        # Kudos leaderboard: People search + filters
├── profile.html        # Another player's profile (friend, invite, chat, report, block)
├── profile-me.html     # My Profile (edit, photo, sports, friends, blocked)
├── login.html          # Sign In / Create Account / Verify / Reset password
├── css/
│   ├── styles.css      # Core WeClub UI styles
│   ├── layout.css      # Adaptive layout: sidebar, two-pane inbox, a11y rules
│   ├── inbox.css       # Messenger-style Chats
│   ├── profile.css     # Profile pages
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
│   ├── auth.js         # Compatibility shim for legacy WeClubAuth calls
│   ├── nav.js          # Shared floating bottom bar & popover menu
│   ├── notifications.js # Notification list rendering + deep links
│   ├── chat-ui.js      # Chat grouping + time separators (pure helpers)
│   ├── calendar.js     # Share link, .ics export, meet reminders (pure helpers)
│   ├── meet-summary.js # Ended-meet recap: standings, totals, kudos tally (pure helpers)
│   ├── match-generator.js   # Automated match generation (pure, no scores)
│   ├── meet-schedule-ui.js  # Generation setup/preview UI state + HTML
│   ├── sheet.js        # Shared bottom-sheet form helper
│   ├── profile.js      # Other-player profile controller
│   ├── profile-me.js   # My Profile controller
│   ├── meet-hub.js     # Meet Hub overlay (details, roster, payment, matches, kudos, chat)
│   ├── app.js          # Controllers for Home, Feed, Inbox, and Discover
│   ├── clubs.js        # Club directory, club detail, and venue detail controllers
│   └── kudos-filter.js # Dedicated search & filter logic for player kudos stats
├── tests/
│   ├── unit/           # Vitest + JSDOM tests for helpers and demo data
│   ├── e2e/            # Playwright browser and responsive tests
│   └── support/        # Static test server with demo-mode config override
└── supabase/
    ├── migrations/     # 0001 schema → 0017 friends, blocks, reports
    └── README.md       # Supabase setup guide
```

## Meet Hub Features
- **Automated match generation**: organizers open Matches and tap **Generate matches** (or **Create custom match** for the manual form), pick a format (rotating partners, singles, preset teams, ladder run), set courts, rounds and players, review a preview, then confirm. Matches are grouped by round and court and shown as **Scheduled** until the organizer enters real scores with **Enter score**; the system never invents scores or winners. **Regenerate** is available only while nothing is scored; ladder runs add the **Next round** once every match is scored. Scheduled matches are ignored by standings and the ended-meet recap. Logic: `js/match-generator.js` (pure generators + validation), `js/meet-schedule-ui.js` (setup state and HTML), `DB.generateSchedule` / `DB.getSchedule` (demo: localStorage; Supabase: `generate_meet_schedule` from migration `0018`).
- **Ended meet recap**: ended meets (status `ended`, or end time passed) open on a **Summary** tab: totals (players, matches, games, kudos), **Standings** (wins, then point difference, with an MVP), **Match history** by round with game scores, **Kudos highlights**, and a **Chat** preview. The tabs then run Matches, Participants, Kudos, Chat, Details, Payment. Logic lives in `js/meet-summary.js`.
- **Direct chats show the other person**: a direct thread stores one title, so the app always displays the other participant's name and avatar to the viewer (`DB.directThreadIdentity`).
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
- **Messenger-style Chats**: `inbox.html` has a search pill, filter chips, and a full-screen chat with grouped bubbles, time separators, and a pill composer (`css/inbox.css`, helpers in `js/chat-ui.js`). Meet Hub chat keeps its own look.
- **Live inbox**: Menu → **Notifications** shows real rows from the `notifications` table, with an exact unread count in the popover badge (not capped at the latest 50).
- **Actions**: Tap a notification to mark it read and follow its deep link (meet hub, inbox thread, feed post, player leaderboard, or club page). **Mark all as read** clears the badge, and **Clear read** removes only your read rows with a two-tap confirmation.
- **What creates them**: new messages, feed comments/reactions, kudos, meet edits/cancellations (including fee, sport, tag, venue, and club changes), new match results, waitlist promotions, organizer join/waitlist/leave events, and club announcements. The database triggers skip the actor, so you are never notified about your own action.
- **Deep links clean up after themselves**: once the target meet, post, or thread opens, `?meet=`, `?post=`, or `?thread=` is removed with `history.replaceState()` so a refresh does not reopen the overlay.
- **Demo fallback**: without Supabase, sample notifications live in `localStorage` under `weclub_v3_notifications`; read state, mark-all, clear-read, and the same deep links work the same way.

## Clubs & Venues
- **Directory**: `clubs.html` lists every club with its logo, city, description, and a link to its profile. The same page has a **VENUES** tab listing courts with addresses and coordinates.
- **Club profile**: `club.html?id=...` shows the club hero, description, upcoming meets, linked venues, member count, and a **Join club / Leave club** button.
- **Real membership**: `0013_club_members.sql` stores explicit memberships. Demo mode mirrors it with `weclub_v3_clubMemberships`. Existing players are backfilled from their primary club; meet participation no longer implies membership.
- **My Clubs**: Menu → **My clubs** lists only explicit memberships.
- **Venue detail**: `venue.html?id=...` shows the address, club link, map, and upcoming meets. The venue directory and Meet Hub venue field link here, and **See meets here** opens `discover.html?venue=...&view=map`, which filters to that venue, jumps to the first day with a meet there, and opens map view focused on its pins.
- **Create Meet pickers**: the **Club / host** dropdown is the source of truth for `meets.club_id` (or **Community meet** for no club), and both Create Meet and Edit Meet load saved venues from `DB.listVenues()` while still allowing a custom court name.

## Player Profiles
- **Other players**: `profile.html?id=<playerId>` renders the player's avatar (with a green presence dot), display name, `@handle`, gender/age line, joined-sport cards, and a three-column club-logo grid. It works in demo mode and in Supabase mode.
- **My Profile**: `profile-me.html` is the signed-in player's own page. It shows the centered avatar, name, `@handle`, gender/age line, bio and an **Edit profile** button (tap the avatar to upload or remove a photo; it is cropped to 256 px and stored in `players.avatar_url`), plus a **SPORTS** section where you can **Add Sport**, tap a card to edit its DUPR rating/rank, or remove it. Opening `profile.html?id=<your id>` redirects here.
- **My Profile cards**: each sport card shows a blue **DUPR** badge with the rating + rank (for example `2.531 NR`) and Drive / Serve / Returning pills from `player_sports`. Drive / Serve / Returning fall back to the player's kudos (`driving`, `serve`, `dinking`) when a sport row has no counters.
- **Other-player stats**: the other-player profile still derives DUPR and Drive / Serve / Defence from `players.dupr` and the player's kudos (`driving`, `serve`, `dinking`).
- **Avatar links**: Avatars in the Meet Hub roster, the Kudos leaderboard, and direct-message threads open that player's profile. The nav menu's profile row and **My profile** link open `profile-me.html`.
- **Removed edit flow**: the old Edit Profile modal and the duplicate Settings form are gone; the nav menu no longer shows **Settings**. My Profile is the only profile destination.
- **Presence**: the active dot shows when `players.last_active_at` is within the last 10 minutes. Signed-in users refresh it at most every 5 minutes while browsing.
- **Schema**: `0015_player_profiles.sql` adds `username`, `gender`, `age_group`, `avatar_url`, and `last_active_at` to `players`, plus a `player_sports` table. `0016_profile_me.sql` adds `players.bio` and the `player_sports` rating/rank/stat columns. Club membership still comes from `club_members` (`0013`).

## Friends, Invites, Report & Block
- **Friends**: on a player's profile, **Add friend** sends a request (button becomes **Requested**; tap to cancel). If they already asked you it reads **Accept request**. Once friends it shows **Friends** (tap to remove). My Profile lists **Friend requests** (Accept/Decline), **Friends**, and **Blocked**.
- **Invites**: **Invite** (friends only) lists the meets you joined or host and notifies the friend with a `meet_invite` notification that opens the meet.
- **Report**: the profile's ⋮ menu → **Report profile** records a reason and optional details in `reports` (write-only for users).
- **Block**: ⋮ menu → **Block player**. Blocked players disappear from player lists and search, any friendship is removed, and direct messages are blocked in both directions (database trigger). Unblock from their profile or from My Profile.
- **Schema**: `0017_social.sql` adds `friendships`, `blocks`, `reports`, friend-request notifications, the `invite_to_meet()` function and the message-block trigger. Until it runs, these actions show a message asking you to run it.
- **Demo mode**: friend/block/report data lives in `localStorage` (one incoming request and one friend are seeded).

## Share, Calendar & Reminders
- The Meet Hub header has **Share** (native share sheet, or copies a `discover.html?meet=<id>` link) and **Add to calendar** (downloads an `.ics` file).
- Home shows a banner for joined meets starting within the next 24 hours.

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
- **My Profile**: the menu's profile row and **My profile** link open `profile-me.html`; profile editing now lives on that page (the old Profile/Settings form was removed).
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
- `npm run test:responsive` checks 360, 390, 768, and 1280 px viewports for horizontal overflow, the right navigation (bottom bar vs sidebar), the two-pane inbox, and modal bounds.

## Notes
- App state is stored in `localStorage` under a versioned `weclub_v<N>_` prefix. Bump `DATA_VERSION` in `js/data.js` when mock data changes so stale caches are discarded automatically.
- Demo meet hub state keys include `meetPayments`, `meetChats`, `meetMatches`, `kudosLog`, and `clubMemberships`, alongside existing keys like `players`, `inboxThreads`, `meets`, and `notifications`. Supabase mode never reads these demo keys for real meets.
- Supabase behavior depends on running every migration in `supabase/migrations` in order. Migrations `0013` to `0017` are the newest; until they are applied, club membership, the extra notification types, player profiles, and friends/block/report remain unavailable in real mode.
- Seeded venues live in both `js/data.js` (demo mode) and `0010_clubs_venues.sql` (Supabase mode) with matching IDs (`v-mad`, `v-rally`, etc.), so map pins and venue pickers work the same in both modes.
- The mock data includes 8 additional test players (`p-11`–`p-18`) and 4 historical meets (`h-1`–`h-4`) linked to inbox threads.
- All user-entered text is HTML-escaped before rendering.

## Design system (UI/UX pass)

- **Font**: Nunito via Google Fonts, with a system-font fallback (needs internet on first load).
- **Icons**: `js/icons.js` provides one inline-SVG icon set (`wcIcon(name, {size, label})`, or `<span data-icon="name">` in HTML). Emoji are no longer used as UI icons.
- **Tokens** in `css/styles.css` `:root`: type scale (12px minimum), spacing, motion and focus ring. Text colors meet WCAG AA (4.5:1).
- **Interaction**: 44px touch targets on phones, a visible `:focus-visible` ring, `prefers-reduced-motion` support, and skeleton loaders on list pages.
- **Guard tests**: `tests/unit/design-system.test.mjs` (contrast, icon registry, no emoji icons) and the responsive Playwright spec (touch targets, focus, reduced motion).

## Ending a meet

- **Manual**: organizers get an **End meet** button (tap twice to confirm) in the Meet Hub Details tab. The meet becomes ended, the hub opens its Summary recap, and joined players get a "How was the meet?" notification to give kudos.
- **Automatic**: a database job (migration `0019`) ends meets whose end time has passed (3 hours after the start if no end time was set) and sends the same notification. In demo mode a meet is simply treated as ended once its end time passes.


**Palette rule**: brand blue (`--primary`, `#3b38f2`) is the highlight and primary-button color everywhere (active tabs, chips, pills, CTAs). Green is reserved for status meaning (open, paid, winner, awarded kudos, success, active-now dot); a unit test keeps it from spreading back.


## Chats, create menu and settings

- **Reactions and removing**: long-press a message (phone), or use the hover button / right-click (desktop), to react
  with one of 6 reactions, remove it for you, or remove your own message for everyone. Works in Chats and in the Meet Hub chat.
- **Archive and mute**: swipe a chat left on a phone, or use the 3-dots on desktop. Archived chats live under the
  Archived filter and return on a new message unless muted. Muted chats show no unread dot, badge or notification.
- **Status ribbons**: Open = blue, Ended = red, Cancelled = red outline on every meet card; Discover has a status filter.
- **+ menu**: Create meet, Create competition (coming soon) and Create club.
- **Settings** (`settings.html`): change password, home city and search radius (`weclub_v3_homeLocation`, stored on this device only; drives Discover's "Near Home" filter and distances), help and log out.

- **Kudos**: each player gives their own kudos per meet, only while they are in that meet, until 24 hours after it ends. A new meet
  starts clean; what was given stays recorded in that meet and adds up on profiles and the leaderboard.
- **Home** lists the meet you created or joined most recently first.

## Round 4 additions
- Meet reminders and "Add to calendar" (.ics), live chat/meet updates, approval-only and club-only meets with organizer announcements, reporting (messages, meets, players) with an admin queue at `admin.html`, blocked-player list in Settings, and photos in chat (migrations 0024 to 0027).
- Verify a database with `supabase/smoke-test.sql` and the checklist in `supabase/SMOKE_TEST.md`.

## Deploy on Netlify (installable PWA)
1. Put this folder in a Git repo (`.gitignore` is included) and connect it in Netlify, or drag the folder into Netlify Drop. No build command; publish directory is `.` (see `netlify.toml`).
2. Open `js/supabase-config.js` and make sure it has your Supabase URL and anon key (the anon key is public by design).
3. In Supabase > Authentication > URL Configuration: set Site URL to your Netlify address and add `https://YOUR-SITE.netlify.app/**` to Redirect URLs, otherwise email confirmation and reset links will not return to the app.
4. Open the site on a phone: Android Chrome shows Install (or Settings > Install app); on iPhone use Share > Add to Home Screen.
5. Deploys update the app automatically: users see "A new version is ready. Reload". Push notifications are not included.
