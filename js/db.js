/* =========================================================
   WeClub Web App - Data layer
   - Demo mode: localStorage via existing helpers
   - Supabase mode: Postgres/Auth when configured
   ========================================================= */
(function () {
  "use strict";

  const cfg = window.WECLUB_SUPABASE || {};
  const hasConfig = Boolean(cfg.url && cfg.anonKey && !String(cfg.url).includes("YOUR_PROJECT"));
  // Guard against a blocked CDN so the app can still run in demo mode.
  const supabase = hasConfig && window.supabase ? window.supabase.createClient(cfg.url, cfg.anonKey) : null;

  const state = {
    mode: supabase ? "supabase" : "demo",
    client: supabase,
    session: null,
    currentPlayer: null
  };

  function isSupabase() {
    return state.mode === "supabase" && !!state.client;
  }

  /* Short-lived caches so the nav badge, Chats and the Meet Hub do not each
     repeat the same queries within a moment. Writes and realtime events
     invalidate them. */
  const CACHE_MS = 2500;
  let threadsCache = null;
  let playersListCache = null;
  function invalidateThreads() { threadsCache = null; }
  function invalidatePlayers() { playersListCache = null; }
  function emit(name, detail) {
    if (name === "weclub:inbox-updated") invalidateThreads();
    document.dispatchEvent(new CustomEvent(name, { detail }));
  }

  /* ---------- Realtime channels ---------- */
  const realtimeChannels = {};

  function unsubscribeChannel(key) {
    const channel = realtimeChannels[key];
    if (!channel) return;
    try {
      state.client.removeChannel(channel);
    } catch (e) {
      console.warn("Could not remove realtime channel", key, e);
    }
    delete realtimeChannels[key];
  }

  function unsubscribeAll() {
    Object.keys(realtimeChannels).forEach(unsubscribeChannel);
  }

  /* spec = { table, event?, filter? }. Demo mode is a no-op so pages can
     always call the subscribe helpers without branching. */
  function subscribeChannel(key, specs, onChange) {
    if (!isSupabase()) return () => {};
    unsubscribeChannel(key);
    let channel = state.client.channel("weclub-" + key);
    const seen = {};
    (specs || []).forEach((spec) => {
      if (!spec || !spec.table) return;
      const signature = spec.table + "|" + (spec.event || "*") + "|" + (spec.filter || "");
      if (seen[signature]) return;
      seen[signature] = true;
      const config = {
        event: spec.event || "*",
        schema: "public",
        table: spec.table
      };
      if (spec.filter) config.filter = spec.filter;
      channel = channel.on("postgres_changes", config, (payload) => {
        try {
          if (typeof onChange === "function") onChange(payload);
        } catch (e) {
          console.error("Realtime handler failed", e);
        }
      });
    });
    channel.subscribe((status) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn("Realtime channel unavailable:", key, status);
      }
    });
    realtimeChannels[key] = channel;
    return () => unsubscribeChannel(key);
  }

  function subscribeToInbox(onChange, key) {
    return subscribeChannel(key || "inbox", [
      { table: "messages", event: "INSERT" },
      { table: "messages", event: "UPDATE" },
      { table: "message_reactions" },
      { table: "threads" },
      { table: "thread_members" }
    ], (payload) => { invalidateThreads(); onChange(payload); });
  }

  function subscribeToThread(threadId, onChange, key) {
    if (!threadId) return () => {};
    return subscribeChannel(key || "thread:" + threadId, [
      { table: "messages", event: "INSERT", filter: "thread_id=eq." + threadId },
      { table: "messages", event: "UPDATE", filter: "thread_id=eq." + threadId },
      { table: "message_reactions" }
    ], onChange);
  }

  function subscribeToFeed(onChange, key) {
    return subscribeChannel(key || "feed", [
      { table: "feed_posts" },
      { table: "post_reactions" },
      { table: "post_comments" }
    ], onChange);
  }

  function subscribeToMeet(meetId, threadId, onChange, key) {
    if (!meetId) return () => {};
    const specs = [
      { table: "meet_participants", filter: "meet_id=eq." + meetId },
      { table: "kudos", filter: "meet_id=eq." + meetId },
      { table: "meets", filter: "id=eq." + meetId },
      { table: "matches", filter: "meet_id=eq." + meetId }
    ];
    if (threadId) {
      specs.push({ table: "messages", event: "INSERT", filter: "thread_id=eq." + threadId });
      specs.push({ table: "messages", event: "UPDATE", filter: "thread_id=eq." + threadId });
      specs.push({ table: "message_reactions" });
    }
    return subscribeChannel(key || "meet:" + meetId, specs, onChange);
  }

  function subscribeToDiscover(onChange, key) {
    return subscribeChannel(key || "discover", [
      { table: "meets" },
      { table: "meet_participants" }
    ], onChange);
  }

  // Keep the in-memory session fresh when Supabase refreshes or clears it.
  if (supabase) {
    supabase.auth.onAuthStateChange((event, session) => {
      state.session = session || null;
      if (event === "SIGNED_OUT") {
        state.currentPlayer = null;
        unsubscribeAll();
      }
    });
  }

  function toNum(v, d = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : d;
  }

  function formatTimeLabel(startsAt, endsAt) {
    const s = new Date(startsAt);
    if (Number.isNaN(s.getTime())) return "";
    const fmt = (d) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (!endsAt) return fmt(s);
    const e = new Date(endsAt);
    if (Number.isNaN(e.getTime())) return fmt(s);
    return fmt(s) + " – " + fmt(e);
  }

  function formatDateLabel(d) {
    const dt = new Date(d);
    if (Number.isNaN(dt.getTime())) return "";
    return dt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  function discoverDateId(startsAt) {
    const d = new Date(startsAt);
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startD = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const diff = Math.round((startD - startToday) / 86400000);
    return diff >= 0 ? "d" + diff : "past";
  }

  function isoToDateInput(value) {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    return (
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0")
    );
  }

  function isoToTimeInput(value) {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  /* Validate the date/time fields shared by Create Meet and Edit Meet. */
  function parseMeetSchedule(dateStr, startTime, endTime) {
    if (!dateStr || !startTime) throw new Error("Pick a date and start time.");
    const startsAt = new Date(dateStr + "T" + startTime + ":00");
    if (Number.isNaN(startsAt.getTime())) throw new Error("That date/time is not valid.");
    const endsAt = endTime ? new Date(dateStr + "T" + endTime + ":00") : null;
    if (endsAt && endsAt <= startsAt) throw new Error("End time must be after the start time.");

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (startsAt < startOfToday) throw new Error("Choose today or a future date.");
    const dateSpan = (WECLUB_DATA.discoverDates || []).length || 14;
    const dayNum = parseInt(discoverDateId(startsAt).slice(1), 10);
    if (Number.isNaN(dayNum) || dayNum >= dateSpan) {
      throw new Error("Choose a date within the next " + (dateSpan - 1) + " days.");
    }

    return {
      startsAt,
      endsAt,
      dateLabel: startsAt.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      timeLabel: endsAt
        ? formatTimeLabel(startsAt, endsAt)
        : startsAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
      timeGroup: startsAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    };
  }

  function isCancelledStatus(status) {
    const raw = String(status || "").trim().toLowerCase();
    return raw === "cancelled" || raw === "canceled";
  }

  function normalizeMatch(input) {
    const p = input || {};
    const round = Math.max(1, parseInt(p.round, 10) || 1);
    const court = String(p.court || "").trim().slice(0, 40) || "Court 1";
    const teamA = (p.teamA || []).filter(Boolean).slice(0, 2);
    const teamB = (p.teamB || []).filter(Boolean).slice(0, 2);
    if (!teamA.length || !teamB.length) {
      throw new Error("Pick at least one player for each team.");
    }
    const everyone = teamA.concat(teamB);
    if (new Set(everyone).size !== everyone.length) {
      throw new Error("Each player can only appear once per match.");
    }
    const rawGames = Array.isArray(p.games) ? p.games : [];
    for (let i = 0; i < rawGames.length; i++) {
      const g = rawGames[i] || [];
      const hasA = g[0] !== "" && g[0] !== null && g[0] !== undefined;
      const hasB = g[1] !== "" && g[1] !== null && g[1] !== undefined;
      if (hasA !== hasB) {
        throw new Error(`Enter both scores for Game ${i + 1}.`);
      }
    }
    const games = rawGames
      .filter((g) => g && g[0] !== "" && g[0] != null && g[1] !== "" && g[1] != null)
      .map((g) => [Number(g[0]), Number(g[1])]);
    if (!games.length) throw new Error("Add at least one game score.");
    if (games.some((g) => !Number.isInteger(g[0]) || !Number.isInteger(g[1]) || g[0] < 0 || g[1] < 0)) {
      throw new Error("Scores must be non-negative whole numbers.");
    }
    const aWins = games.filter((g) => g[0] > g[1]).length;
    const bWins = games.filter((g) => g[1] > g[0]).length;
    if (aWins === bWins) throw new Error("Add a decisive score so the match has a winner.");
    return { round, court, teamA, teamB, games, winner: aWins > bWins ? "A" : "B" };
  }

  /* One place that turns a matches row (+ its match_players) into the app shape.
     Rows from before migration 0018 have no status/source: they are completed
     manual matches. */
  function mapMatchRow(mt, mps) {
    const list = mps || [];
    return {
      id: mt.id,
      round: mt.round,
      court: mt.court,
      winner: mt.winner || null,
      games: mt.games || [],
      status: mt.status || "completed",
      source: mt.source || "manual",
      scheduleId: mt.generation_id || null,
      teamA: list.filter((x) => x.team === "A").map((x) => x.player_id),
      teamB: list.filter((x) => x.team === "B").map((x) => x.player_id)
    };
  }

  function isScoredMatch(m) {
    return !!m && (m.winner === "A" || m.winner === "B") && (m.status || "completed") === "completed";
  }

  /* Validates generated rows (matchups only, never scores) and returns clean
     copies. Mirrors the checks inside generate_meet_schedule. */
  function normalizeScheduledRows(meet, rows) {
    if (!Array.isArray(rows) || !rows.length || rows.length > 400) {
      throw new Error("Provide between 1 and 400 matches.");
    }
    const byRound = {};
    const clean = rows.map((raw) => {
      if (raw && (raw.winner != null || raw.games != null)) {
        throw new Error("Generated matches cannot include scores or winners.");
      }
      const round = Number(raw && raw.round);
      if (!Number.isInteger(round) || round < 1 || round > 50) throw new Error("Each match needs a round from 1 to 50.");
      const court = String((raw && raw.court) || "").trim().slice(0, 40);
      if (!court) throw new Error("Each match needs a court.");
      const teamA = ((raw && raw.teamA) || []).filter(Boolean);
      const teamB = ((raw && raw.teamB) || []).filter(Boolean);
      if (teamA.length < 1 || teamA.length > 2 || teamB.length < 1 || teamB.length > 2) {
        throw new Error("Each team needs 1 or 2 players.");
      }
      const used = (byRound[round] = byRound[round] || new Set());
      teamA.concat(teamB).forEach((id) => {
        if (used.has(id)) throw new Error("A player cannot be in two matches in the same round.");
        used.add(id);
      });
      assertMatchPlayersEligible(meet, { teamA, teamB });
      return { round, court, teamA, teamB };
    });
    return clean;
  }

  function assertMatchPlayersEligible(meet, clean) {
    if (!meet || !Array.isArray(meet.participantIds)) return;
    if (!meet.participantIds.length && !isSupabase()) return;
    const eligible = new Set(meet.participantIds);
    if (meet.organizerId) eligible.add(meet.organizerId);
    const invalid = clean.teamA.concat(clean.teamB).some((id) => !eligible.has(id));
    if (invalid) {
      throw new Error("Only joined participants of this meet can be added to a match result.");
    }
  }

  function mapPlayer(row, kudosCounts) {
    const base = row.kudos_base || {};
    const extra = kudosCounts || {};
    const keys = ["driving", "serve", "dinking", "volley", "dropShot", "sportsmanship"];
    const kudos = {};
    keys.forEach((k) => (kudos[k] = toNum(base[k]) + toNum(extra[k])));
    return {
      id: row.id,
      authUserId: row.auth_user_id,
      email: row.email || "",
      name: row.display_name,
      initials: row.initials,
      avatarColor: row.avatar_color,
      avatarUrl: row.avatar_url || "",
      username: row.username || "",
      isAdmin: !!row.is_admin,
      gender: row.gender || "",
      ageGroup: row.age_group || "",
      lastActiveAt: row.last_active_at || null,
      bio: row.bio || "",
      clubId: row.club_id || null,
      club: row.club_name || (row.clubs && row.clubs.name) || "",
      location: row.location || "",
      sports: row.sports || "Pickleball",
      dupr: toNum(row.dupr),
      kudos
    };
  }

  function mapClub(row) {
    return {
      id: row.id,
      name: row.name,
      logoText: row.logo_text || row.logoText || "",
      logoBg: row.logo_bg || row.logoBg || "#ffffff",
      logoColor: row.logo_color || row.logoColor || "#111827",
      description: row.description || "",
      location: row.location || "",
      city: row.city || ""
    };
  }

  function mapVenue(row) {
    return {
      id: row.id,
      clubId: row.club_id || row.clubId || null,
      name: row.name,
      address: row.address || "",
      city: row.city || "",
      lat: row.lat != null ? toNum(row.lat) : null,
      lng: row.lng != null ? toNum(row.lng) : null
    };
  }

  function mapNotification(row) {
    return {
      id: String(row.id),
      playerId: row.player_id || null,
      actorId: row.actor_id || null,
      type: row.type || "system",
      title: row.title || "",
      body: row.body || "",
      linkPage: row.link_page || row.linkPage || "",
      linkId: row.link_id || row.linkId || "",
      isRead: row.is_read != null ? !!row.is_read : !!row.isRead,
      createdAt: row.created_at || row.createdAt || new Date().toISOString()
    };
  }

  /* Match a demo meet to a venue by explicit id, venue name, or location.
     Never fall back to the club's default venue: a meet with a custom court
     must not be plotted at the club's home venue. */
  function attachVenue(meet, venues) {
    if (!meet) return meet;
    const list = venues || [];
    const norm = (v) => String(v || "").trim().toLowerCase();
    const venue =
      list.find((v) => v.id === meet.venueId) ||
      list.find((v) => norm(v.name) === norm(meet.venue)) ||
      list.find((v) => norm(v.name) === norm(meet.location));
    if (!venue) return meet;
    return {
      ...meet,
      // Older demo rows only carry a venue; the venue's club is the safest
      // existing association to use for club links.
      clubId: meet.clubId || venue.clubId || null,
      venueId: venue.id,
      venueName: venue.name,
      lat: venue.lat,
      lng: venue.lng
    };
  }

  const MEET_SELECT = "*, clubs(name), venues(id,name,address,city,club_id,lat,lng)";
  const MEET_SELECT_BASE = "*, clubs(name)";

  // Running an older migration set should not break Discover. If the venues
  // relationship is missing, retry the same query without it.
  function venuesUnavailable(error) {
    const msg = String((error && error.message) || "");
    return /venues/i.test(msg) && /(does not exist|schema cache|could not find)/i.test(msg);
  }

  function venuesSchemaError(error) {
    if (venuesUnavailable(error)) return true;
    const msg = String((error && error.message) || "");
    return /venue_id/i.test(msg) && /(column|schema cache|does not exist|could not find)/i.test(msg);
  }

  async function selectMeets(build) {
    let result = await build(MEET_SELECT);
    if (result.error && venuesUnavailable(result.error)) {
      result = await build(MEET_SELECT_BASE);
    }
    if (result.error) throw result.error;
    return result.data;
  }

  function mapMeet(row, participants, currentPlayerId) {
    const joinedParticipants = (participants || []).filter((p) => p.is_joined && !p.is_waitlisted);
    const my = (participants || []).find((p) => p.player_id === currentPlayerId);
    const startsAt = row.starts_at;
    const d = new Date(startsAt);
    const timeGroup = row.time_label || d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    // Seeded discover meets are stamped relative to when the migration ran.
    // Once that day passes, keep the demo populated by trusting the friendly
    // "Today"/"Tomorrow" labels instead of hiding the meet as past.
    let dateId = discoverDateId(startsAt);
    if (dateId === "past") {
      const label = String(row.date_label || "").trim().toLowerCase();
      if (label === "today") dateId = "d0";
      else if (label === "tomorrow") dateId = "d1";
    }
    return {
      id: row.id,
      clubId: row.club_id || (row.venues && row.venues.club_id) || null,
      club: row.club_name || (row.clubs && row.clubs.name) || "",
      logoText: row.logo_text || "",
      logoBg: row.logo_bg || "#fff",
      logoColor: row.logo_color || "#111827",
      title: row.title,
      description: row.description || "",
      sport: row.sport || "Pickleball",
      tag: row.tag || "Social",
      venue: row.venue || row.location || "",
      venueId: row.venue_id || null,
      venueName: (row.venues && row.venues.name) || row.venue || row.location || "",
      lat: row.venues && row.venues.lat != null ? toNum(row.venues.lat) : null,
      lng: row.venues && row.venues.lng != null ? toNum(row.venues.lng) : null,
      location: row.location || "",
      startsAt,
      endsAt: row.ends_at,
      dateId,
      dateLabel: row.date_label || formatDateLabel(startsAt),
      time: formatTimeLabel(startsAt, row.ends_at),
      timeGroup,
      groupLabel: "",
      fee: toNum(row.fee),
      joined: joinedParticipants.length,
      max: toNum(row.max_players),
      distance: toNum(row.distance_km) ? toNum(row.distance_km) + "km" : "0km",
      status: row.status,
      source: row.source,
      organizerId: row.organizer_id,
      participantIds: joinedParticipants.map((p) => p.player_id),
      waitlistedIds: (participants || []).filter((p) => p.is_waitlisted).map((p) => p.player_id),
      payments: Object.fromEntries((participants || []).map((p) => [p.player_id, p.payment_status || "unpaid"])),
      isJoined: !!(my && my.is_joined && !my.is_waitlisted),
      isWaitlisted: !!(my && my.is_waitlisted),
      joinMode: row.join_mode || "open",
      activityAt: latestIso(my && my.joined_at, row.organizer_id === currentPlayerId ? row.created_at : null)
    };
  }

  /* The later of two timestamps (ISO string) or "" when neither is set. Used to
     order Home by what the player created or joined most recently. */
  function latestIso(a, b) {
    const ta = a ? new Date(a).getTime() : NaN;
    const tb = b ? new Date(b).getTime() : NaN;
    const best = Math.max(Number.isFinite(ta) ? ta : -Infinity, Number.isFinite(tb) ? tb : -Infinity);
    return Number.isFinite(best) ? new Date(best).toISOString() : "";
  }

  function formatRelative(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    if (sameDay) return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  async function getSession() {
    if (!isSupabase()) return null;
    const { data } = await state.client.auth.getSession();
    state.session = data.session || null;
    return state.session;
  }

  function makeInitials(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    const initials = ((parts[0] || "U")[0] || "U") + ((parts[1] || parts[0] || "")[0] || "");
    return initials.toUpperCase().slice(0, 2);
  }

  function fallbackPlayerFromSession(session) {
    const meta = session?.user?.user_metadata || {};
    const email = session?.user?.email || "";
    const name = meta.display_name || meta.full_name || (email ? email.split("@")[0] : "Player");
    return {
      id: null,
      authUserId: session?.user?.id || null,
      email,
      name,
      initials: makeInitials(name),
      avatarColor: "#3b38f2",
      club: meta.club_name || "",
      location: meta.location || "",
      sports: meta.sports || "Pickleball",
      dupr: 0,
      kudos: { driving: 0, serve: 0, dinking: 0, volley: 0, dropShot: 0, sportsmanship: 0 }
    };
  }

  async function ensurePlayerProfile() {
    if (!isSupabase()) return state.currentPlayer;
    const session = await getSession();
    if (!session) { state.currentPlayer = null; return null; }

    const { data: existing, error } = await state.client
      .from("players")
      .select("*")
      .eq("auth_user_id", session.user.id)
      .maybeSingle();
    if (error) throw error;
    if (existing) {
      state.currentPlayer = mapPlayer(existing, {});
      return state.currentPlayer;
    }

    // Create a fresh player profile for this auth user.
    const meta = session.user.user_metadata || {};
    const email = session.user.email || "";
    const displayName = meta.display_name || meta.full_name || (email ? email.split("@")[0] : "Player");
    const row = {
      id: "u-" + session.user.id.replace(/-/g, ""),
      auth_user_id: session.user.id,
      email: email.toLowerCase(),
      display_name: displayName,
      initials: makeInitials(displayName),
      avatar_color: "#3b38f2",
      club_name: meta.club_name || "",
      location: meta.location || "",
      dupr: 0,
      kudos_base: { driving: 0, serve: 0, dinking: 0, volley: 0, dropShot: 0, sportsmanship: 0 },
      sports: meta.sports || "Pickleball"
    };

    const { data: inserted, error: insErr } = await state.client
      .from("players")
      .upsert(row, { onConflict: "auth_user_id" })
      .select("*")
      .single();
    if (insErr) {
      // If insert is blocked/raced, try reading again; otherwise keep fallback so UI works.
      const { data: again } = await state.client.from("players").select("*").eq("auth_user_id", session.user.id).maybeSingle();
      if (again) { state.currentPlayer = mapPlayer(again, {}); return state.currentPlayer; }
      console.warn("Could not create player profile", insErr);
      state.currentPlayer = fallbackPlayerFromSession(session);
      return state.currentPlayer;
    }
    state.currentPlayer = mapPlayer(inserted, {});
    return state.currentPlayer;
  }

  async function getCurrentPlayer() {
    if (!isSupabase()) {
      return { id: "p-6", name: WECLUB_DATA.user.name, initials: WECLUB_DATA.user.initials, club: "", location: WECLUB_DATA.user.location, sports: "Pickleball" };
    }
    const session = await getSession();
    if (!session) { state.currentPlayer = null; return null; }
    return ensurePlayerProfile();
  }

  async function signIn(email, password) {
    if (!isSupabase()) throw new Error("Supabase not configured");
    const { data, error } = await state.client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    state.session = data.session;
    await getCurrentPlayer();
    emit("weclub:auth-changed", { session: state.session, player: state.currentPlayer });
    return data;
  }

  /* Redirect target used by Supabase auth emails (confirmation, reset).
     Supabase builds the actual /auth/v1/verify link; this URL must be
     allow-listed under Authentication > URL Configuration in Supabase. */
  function authRedirectUrl() {
    return location.origin + location.pathname.replace(/[^/]*$/, "") + "login.html";
  }

  async function signUp(email, password, profile) {
    if (!isSupabase()) throw new Error("Supabase not configured");
    const p = typeof profile === "string" ? { displayName: profile } : (profile || {});
    const displayName = p.displayName || p.name || email.split("@")[0];
    const options = {
      data: {
        display_name: displayName,
        full_name: displayName,
        club_name: p.club || "",
        location: p.location || "",
        sports: p.sports || "Pickleball"
      },
      emailRedirectTo: authRedirectUrl()
    };
    const { data, error } = await state.client.auth.signUp({ email, password, options });
    if (error) throw error;
    if (data?.session) {
      state.session = data.session;
      await ensurePlayerProfile();
      emit("weclub:auth-changed", { session: state.session, player: state.currentPlayer });
    }
    return data;
  }

  async function resendVerification(email) {
    if (!isSupabase()) throw new Error("Supabase not configured");
    const { data, error } = await state.client.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: authRedirectUrl() }
    });
    if (error) throw error;
    return data;
  }

  async function requestPasswordReset(email) {
    if (!isSupabase()) throw new Error("Supabase not configured");
    const { data, error } = await state.client.auth.resetPasswordForEmail(email, {
      redirectTo: authRedirectUrl()
    });
    if (error) throw error;
    return data;
  }

  async function updatePassword(password) {
    if (!isSupabase()) throw new Error("Supabase not configured");
    const { data, error } = await state.client.auth.updateUser({ password });
    if (error) throw error;
    return data;
  }

  async function signOut() {
    if (!isSupabase()) return;
    unsubscribeAll();
    await state.client.auth.signOut();
    state.session = null;
    state.currentPlayer = null;
    emit("weclub:auth-changed", { session: null, player: null });
  }

  /* ---------- Demo wrappers ---------- */
  const demo = {
    async listPlayers() { return loadState("players", WECLUB_DATA.players); },
    async savePlayers(players) { saveState("players", players); return players; },
    async listMeets() { return loadState("meets", WECLUB_DATA.meets); },
    async saveMeets(meets) { saveState("meets", meets); return meets; },
    async listPastMeets() { return WECLUB_DATA.pastMeets || []; },
    async listThreads() { return loadState("inboxThreads", WECLUB_DATA.inboxThreads); },
    async saveThreads(threads) { saveState("inboxThreads", threads); return threads; },
    async listFeed() { return loadState("feedPosts", WECLUB_DATA.feedPosts); },
    async saveFeed(posts) { saveState("feedPosts", posts); return posts; },
    async listClubs() { return [...(WECLUB_DATA.clubs || []), ...loadState("customClubs", [])].map(mapClub); },
    async listVenues() { return (WECLUB_DATA.venues || []).map(mapVenue); },
    async listNotifications() {
      const currentId = state.currentPlayer?.id || "p-6";
      return loadState("notifications", WECLUB_DATA.notifications)
        .map(mapNotification)
        .filter((n) => !n.playerId || n.playerId === currentId);
    },
    async saveNotifications(list) { saveState("notifications", list); return list; }
  };

  /* ---------- Demo notifications ---------- */
  function demoActorId() {
    return state.currentPlayer?.id || "p-6";
  }

  function addDemoNotification(entry) {
    if (!entry || !entry.playerId) return null;
    if (entry.playerId === demoActorId()) return null; // never notify yourself
    const list = loadState("notifications", WECLUB_DATA.notifications);
    const notification = {
      id: "n-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
      playerId: entry.playerId,
      actorId: entry.actorId || demoActorId(),
      type: entry.type || "system",
      title: entry.title || "",
      body: entry.body || "",
      linkPage: entry.linkPage || "",
      linkId: entry.linkId || "",
      isRead: false,
      createdAt: new Date().toISOString()
    };
    list.unshift(notification);
    saveState("notifications", list);
    emit("weclub:notifications-updated", { id: notification.id });
    return notification;
  }

  /* ---------- Supabase reads ---------- */
  async function listPlayers() {
    if (!isSupabase()) {
      const blocked = await blockedIdSet();
      return (await demo.listPlayers()).filter((p) => !blocked.has(p.id));
    }
    if (!playersListCache || Date.now() - playersListCache.at >= CACHE_MS) {
      const entry = { at: Date.now(), promise: null };
      entry.promise = loadPlayersFresh().catch((e) => { if (playersListCache === entry) playersListCache = null; throw e; });
      playersListCache = entry;
    }
    return (await playersListCache.promise).map((p) => ({ ...p }));
  }

  async function loadPlayersFresh() {
    const [blocked, playersRes, kudosRes] = await Promise.all([
      blockedIdSet(),
      state.client.from("players").select("*").order("display_name"),
      state.client.from("kudos").select("player_id,category")
    ]);
    const { data: players, error } = playersRes;
    if (error) throw error;
    const kudosRows = kudosRes.data;
    const counts = {};
    (kudosRows || []).forEach((k) => {
      counts[k.player_id] = counts[k.player_id] || {};
      counts[k.player_id][k.category] = (counts[k.player_id][k.category] || 0) + 1;
    });
    return (players || []).filter((p) => !blocked.has(p.id)).map((p) => mapPlayer(p, counts[p.id] || {}));
  }

  /* ---------- Player profile ---------- */
  function playerSportsTableMissing(error) {
    const msg = String((error && error.message) || "");
    return /player_sports/i.test(msg) && /(does not exist|schema cache|could not find|relation)/i.test(msg);
  }

  function mapSportRow(s) {
    const rating = s.dupr_rating == null || s.dupr_rating === "" ? null : toNum(s.dupr_rating);
    return {
      sport: String(s.sport_name || "").trim(),
      duprStatus: s.dupr_status || "not_connected",
      skillLevel: s.skill_level || "",
      duprRating: rating,
      duprRank: s.dupr_rank || "",
      drive: Math.max(0, Math.floor(toNum(s.drive))),
      serve: Math.max(0, Math.floor(toNum(s.serve))),
      returning: Math.max(0, Math.floor(toNum(s.returning_count)))
    };
  }

  /* Pickleball cards show Drive/Serve/Returning from the player's kudos
     (driving/serve/dinking) unless the sport row stores its own counters. */
  function withDerivedStats(sports, player) {
    const kudos = (player && player.kudos) || {};
    return (sports || []).map((sp) => {
      if (!sportKindIsPickle(sp.sport)) return sp;
      return {
        ...sp,
        drive: sp.drive || toNum(kudos.driving),
        serve: sp.serve || toNum(kudos.serve),
        returning: sp.returning || toNum(kudos.dinking)
      };
    });
  }

  function sportKindIsPickle(name) {
    return String(name || "").toLowerCase().includes("pickle");
  }

  function emptySportRow(sport) {
    return {
      sport,
      duprStatus: "not_connected",
      skillLevel: "",
      duprRating: null,
      duprRank: "",
      drive: 0,
      serve: 0,
      returning: 0
    };
  }

  function normalizeSportRows(rows, fallbackSports) {
    let list = (rows || [])
      .map(mapSportRow)
      .filter((s) => s.sport);
    if (!list.length && fallbackSports) {
      list = String(fallbackSports)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map(emptySportRow);
    }
    return list;
  }

  async function getPlayerProfile(playerId) {
    if (!playerId) return null;
    if (!isSupabase()) {
      const players = await demo.listPlayers();
      const row = players.find((p) => p.id === playerId);
      if (!row) return null;
      const kudos = row.kudos || {};
      const dupr = Number(row.dupr) > 0 ? Number(row.dupr) : null;
      const club = (WECLUB_DATA.clubs || []).find((c) => c.id === row.clubId || c.name === row.club);
      return {
        ...row,
        username: row.username || "",
        gender: row.gender || "",
        ageGroup: row.ageGroup || "",
        avatarUrl: row.avatarUrl || "",
        bio: row.bio || "",
        lastActiveAt: row.lastActiveAt || null,
        sportsList: normalizeSportRows([], row.sports || "Pickleball").map((sp) => ({
          ...sp,
          duprRating: sportKindIsPickle(sp.sport) ? dupr : null,
          drive: Math.max(0, Math.floor(Number(kudos.driving) || 0)),
          serve: Math.max(0, Math.floor(Number(kudos.serve) || 0)),
          returning: Math.max(0, Math.floor(Number(kudos.dinking) || 0))
        })),
        clubs: club ? [mapClub(club)] : []
      };
    }
    const { data: row, error } = await state.client
      .from("players")
      .select("*")
      .eq("id", playerId)
      .maybeSingle();
    if (error) throw error;
    if (!row) return null;

    const [kudosRes, sportsRes, clubsRes] = await Promise.all([
      state.client.from("kudos").select("category").eq("player_id", playerId),
      state.client.from("player_sports").select("*").eq("player_id", playerId),
      state.client.from("club_members").select("club_id, clubs(*)").eq("player_id", playerId)
    ]);
    if (kudosRes.error) throw kudosRes.error;

    const counts = {};
    (kudosRes.data || []).forEach((k) => {
      if (k.category) counts[k.category] = (counts[k.category] || 0) + 1;
    });
    const player = mapPlayer(row, counts);

    let sports = [];
    if (!sportsRes.error) {
      sports = normalizeSportRows(sportsRes.data, player.sports);
      sports = withDerivedStats(sports, player);
    } else if (!playerSportsTableMissing(sportsRes.error)) {
      throw sportsRes.error;
    } else {
      sports = withDerivedStats(normalizeSportRows([], player.sports), player);
    }

    let clubs = [];
    if (!clubsRes.error) {
      clubs = (clubsRes.data || [])
        .filter((r) => r.clubs)
        .map((r) => mapClub(r.clubs))
        .sort((a, b) => String(a.name).localeCompare(String(b.name)));
    } else if (!clubMembersTableMissing(clubsRes.error)) {
      throw clubsRes.error;
    }

    return { ...player, sportsList: sports, clubs };
  }

  /* Signed-in player's own profile for profile-me.html. Demo mode returns the
     local sample player with one synthesized sport card so the page still
     renders without Supabase. */
  async function getMyProfile() {
    if (!isSupabase()) {
      const me = state.currentPlayer || (await getCurrentPlayer());
      const players = await demo.listPlayers();
      const row =
        players.find((p) => p.id === (me && me.id)) ||
        players.find((p) => p.id === "p-6") ||
        players[0] ||
        WECLUB_DATA.user;
      const kudos = row.kudos || {};
      return {
        ...row,
        bio: row.bio || "Pickleball regular · Cebu City",
        gender: row.gender || "Male",
        ageGroup: row.ageGroup || "Adult",
        username: row.username || "",
        avatarUrl: row.avatarUrl || "",
        sportsList: loadState("mySports", null) || [
          {
            sport: "Pickleball",
            duprStatus: "connected",
            skillLevel: "",
            duprRating: Number(row.dupr) > 0 ? Number(row.dupr) : null,
            duprRank: "NR",
            drive: Math.max(0, Math.floor(Number(kudos.driving) || 0)),
            serve: Math.max(0, Math.floor(Number(kudos.serve) || 0)),
            returning: Math.max(0, Math.floor(Number(kudos.dinking) || 0))
          }
        ],
        clubs: []
      };
    }
    const me = state.currentPlayer || (await getCurrentPlayer());
    if (!me || !me.id) return null;
    return getPlayerProfile(me.id);
  }

  /* ---------- My Profile editing ---------- */
  function cleanUsername(value) {
    return String(value == null ? "" : value)
      .trim()
      .replace(/^@+/, "")
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "_")
      .replace(/^[_\-.]+|[_\-.]+$/g, "")
      .slice(0, 30);
  }

  /* Saves the signed-in player's header fields. Demo mode edits the sample
     player in local storage. Returns the refreshed profile. */
  async function updateMyProfile(input) {
    const p = input || {};
    const name = String(p.name || "").trim();
    if (!name) throw new Error("Name is required.");
    if (name.length > 60) throw new Error("Name must be 60 characters or fewer.");
    const bio = String(p.bio || "").trim();
    if (bio.length > 200) throw new Error("Bio must be 200 characters or fewer.");
    const fields = {
      name,
      initials: makeInitials(name),
      username: cleanUsername(p.username),
      gender: String(p.gender || "").trim().slice(0, 20),
      ageGroup: String(p.ageGroup || "").trim().slice(0, 20),
      bio
    };

    if (!isSupabase()) {
      const players = await demo.listPlayers();
      const me = players.find((x) => x.id === "p-6");
      if (me) {
        Object.assign(me, fields);
        await demo.savePlayers(players);
      }
      WECLUB_DATA.user.name = name;
      WECLUB_DATA.user.initials = fields.initials;
      return getMyProfile();
    }

    const me = state.currentPlayer || (await getCurrentPlayer());
    if (!me || !me.id) throw new Error("Not signed in");
    const { error } = await state.client
      .from("players")
      .update({
        display_name: fields.name,
        initials: fields.initials,
        username: fields.username || null,
        gender: fields.gender || null,
        age_group: fields.ageGroup || null,
        bio: fields.bio
      })
      .eq("id", me.id);
    if (error) throw error;
    state.currentPlayer = { ...me, name: fields.name, initials: fields.initials };
    return getMyProfile();
  }

  /* Sets (data URL) or clears ("") the signed-in player's avatar photo. */
  async function updateMyAvatar(dataUrl) {
    const url = String(dataUrl == null ? "" : dataUrl).trim();
    if (url) {
      if (!/^data:image\/(png|jpe?g|webp);base64,[a-z0-9+/=]+$/i.test(url)) {
        throw new Error("Choose a PNG, JPEG or WebP image.");
      }
      if (url.length > 200000) throw new Error("That image is too large.");
    }

    if (!isSupabase()) {
      const players = await demo.listPlayers();
      const me = players.find((x) => x.id === "p-6");
      if (me) {
        me.avatarUrl = url;
        await demo.savePlayers(players);
      }
      return getMyProfile();
    }

    const me = state.currentPlayer || (await getCurrentPlayer());
    if (!me || !me.id) throw new Error("Not signed in");
    let finalUrl = url;
    if (url) {
      // Store the photo in the public `avatars` bucket (migration 0027); fall back to the inline copy if it is not set up.
      try {
        const blob = await (await fetch(url)).blob();
        const name = me.id + "/avatar-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8) + ".jpg";
        const up = await state.client.storage.from("avatars").upload(name, blob, { contentType: blob.type || "image/jpeg", upsert: false });
        if (!up.error) finalUrl = state.client.storage.from("avatars").getPublicUrl(name).data.publicUrl;
      } catch (_e) { /* keep the inline copy */ }
    }
    const { error } = await state.client
      .from("players")
      .update({ avatar_url: finalUrl || null })
      .eq("id", me.id);
    if (error) throw error;
    return getMyProfile();
  }

  function validateSportInput(input) {
    const p = input || {};
    const sport = String(p.sport || "").trim().replace(/\s+/g, " ");
    if (!sport) throw new Error("Sport name is required.");
    if (sport.length > 40) throw new Error("Sport name must be 40 characters or fewer.");
    let rating = null;
    if (p.duprRating !== "" && p.duprRating != null) {
      rating = Number(p.duprRating);
      if (!Number.isFinite(rating) || rating <= 0 || rating > 8) {
        throw new Error("DUPR rating must be a number between 0 and 8.");
      }
      rating = Math.round(rating * 1000) / 1000;
    }
    const rank = String(p.duprRank || "").trim().slice(0, 12);
    return { sport, rating, rank };
  }

  /* Adds a sport, or updates its DUPR rating/rank when it already exists
     (matched case-insensitively). Counters (drive/serve/returning) are kept. */
  async function saveMySport(input) {
    const { sport, rating, rank } = validateSportInput(input);
    const status = rating == null ? "not_connected" : "connected";

    if (!isSupabase()) {
      const profile = await getMyProfile();
      const list = (profile.sportsList || []).map((x) => ({ ...x }));
      const existing = list.find((x) => x.sport.toLowerCase() === sport.toLowerCase());
      if (existing) {
        existing.duprRating = rating;
        existing.duprRank = rank;
        existing.duprStatus = status;
      } else {
        list.push({ ...emptySportRow(sport), duprRating: rating, duprRank: rank, duprStatus: status });
      }
      saveState("mySports", list);
      return list;
    }

    const me = state.currentPlayer || (await getCurrentPlayer());
    if (!me || !me.id) throw new Error("Not signed in");
    const { data: rows, error: readError } = await state.client
      .from("player_sports")
      .select("sport_name")
      .eq("player_id", me.id);
    if (readError) throw readError;
    const match = (rows || []).find((r) => String(r.sport_name).toLowerCase() === sport.toLowerCase());
    const { error } = await state.client.from("player_sports").upsert(
      {
        player_id: me.id,
        sport_name: match ? match.sport_name : sport,
        dupr_status: status,
        dupr_rating: rating,
        dupr_rank: rank
      },
      { onConflict: "player_id,sport_name" }
    );
    if (error) throw error;
    return true;
  }

  async function removeMySport(sportName) {
    const name = String(sportName || "").trim();
    if (!name) throw new Error("Sport name is required.");

    if (!isSupabase()) {
      const profile = await getMyProfile();
      const list = (profile.sportsList || []).filter((x) => x.sport !== name);
      saveState("mySports", list);
      return list;
    }

    const me = state.currentPlayer || (await getCurrentPlayer());
    if (!me || !me.id) throw new Error("Not signed in");
    const { error } = await state.client
      .from("player_sports")
      .delete()
      .eq("player_id", me.id)
      .eq("sport_name", name);
    if (error) throw error;
    return true;
  }

  /* ---------- Friends, invites, blocks, reports ---------- */
  const SOCIAL_SETUP_MESSAGE = "Run supabase/migrations/0017_social.sql in the SQL Editor, then try again.";

  function socialTableMissing(error) {
    const msg = String((error && error.message) || "");
    return /(friendships|blocks|reports|invite_to_meet)/i.test(msg) &&
      /(does not exist|schema cache|could not find|relation)/i.test(msg);
  }

  function socialError(error) {
    return socialTableMissing(error) ? new Error(SOCIAL_SETUP_MESSAGE) : error;
  }

  async function socialMeId() {
    if (!isSupabase()) return "p-6";
    const me = state.currentPlayer || (await getCurrentPlayer());
    if (!me || !me.id) throw new Error("Not signed in");
    return me.id;
  }

  function demoFriendships() {
    return loadState("friendships", [
      { id: 1, requesterId: "p-1", addresseeId: "p-6", status: "pending" },
      { id: 2, requesterId: "p-6", addresseeId: "p-2", status: "accepted" }
    ]);
  }

  function demoPairMatch(f, a, b) {
    return (f.requesterId === a && f.addresseeId === b) || (f.requesterId === b && f.addresseeId === a);
  }

  /* Ids of players the signed-in user has blocked (empty when signed out or
     before 0017 has been run). */
  async function blockedIdSet() {
    try {
      if (!isSupabase()) return new Set(loadState("blocks", []));
      const me = state.currentPlayer;
      if (!me || !me.id) return new Set();
      const { data, error } = await state.client.from("blocks").select("blocked_id").eq("blocker_id", me.id);
      if (error) return new Set();
      return new Set((data || []).map((r) => r.blocked_id));
    } catch (e) {
      return new Set();
    }
  }

  /* { friend: none|outgoing|incoming|friends, requestId, blocked, available } */
  async function getRelationship(otherId) {
    const result = { friend: "none", requestId: null, blocked: false, available: true };
    if (!otherId) return result;
    const me = await socialMeId();
    if (!isSupabase()) {
      const f = demoFriendships().find((x) => demoPairMatch(x, me, otherId));
      if (f) {
        result.requestId = f.id;
        result.friend = f.status === "accepted" ? "friends" : f.requesterId === me ? "outgoing" : "incoming";
      }
      result.blocked = loadState("blocks", []).includes(otherId);
      return result;
    }
    const [fr, bl] = await Promise.all([
      state.client
        .from("friendships")
        .select("id, requester_id, addressee_id, status")
        .or(`and(requester_id.eq.${me},addressee_id.eq.${otherId}),and(requester_id.eq.${otherId},addressee_id.eq.${me})`)
        .maybeSingle(),
      state.client.from("blocks").select("blocked_id").eq("blocker_id", me).eq("blocked_id", otherId).maybeSingle()
    ]);
    if ((fr.error && socialTableMissing(fr.error)) || (bl.error && socialTableMissing(bl.error))) {
      result.available = false;
      return result;
    }
    if (fr.error) throw fr.error;
    if (fr.data) {
      result.requestId = fr.data.id;
      result.friend = fr.data.status === "accepted" ? "friends" : fr.data.requester_id === me ? "outgoing" : "incoming";
    }
    result.blocked = !!(bl.data);
    return result;
  }

  async function playersByIds(ids) {
    if (!ids.length) return [];
    const wanted = new Set(ids);
    const all = await listPlayers();
    return all.filter((p) => wanted.has(p.id));
  }

  async function listFriends() {
    const me = await socialMeId();
    let ids = [];
    if (!isSupabase()) {
      ids = demoFriendships()
        .filter((f) => f.status === "accepted" && (f.requesterId === me || f.addresseeId === me))
        .map((f) => (f.requesterId === me ? f.addresseeId : f.requesterId));
    } else {
      const { data, error } = await state.client
        .from("friendships")
        .select("requester_id, addressee_id")
        .eq("status", "accepted")
        .or(`requester_id.eq.${me},addressee_id.eq.${me}`);
      if (error) {
        if (socialTableMissing(error)) return [];
        throw error;
      }
      ids = (data || []).map((f) => (f.requester_id === me ? f.addressee_id : f.requester_id));
    }
    return (await playersByIds(ids)).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }

  /* Incoming pending requests: [{ id, player }]. */
  async function listFriendRequests() {
    const me = await socialMeId();
    let rows = [];
    if (!isSupabase()) {
      rows = demoFriendships()
        .filter((f) => f.status === "pending" && f.addresseeId === me)
        .map((f) => ({ id: f.id, playerId: f.requesterId }));
    } else {
      const { data, error } = await state.client
        .from("friendships")
        .select("id, requester_id")
        .eq("addressee_id", me)
        .eq("status", "pending");
      if (error) {
        if (socialTableMissing(error)) return [];
        throw error;
      }
      rows = (data || []).map((f) => ({ id: f.id, playerId: f.requester_id }));
    }
    const players = await playersByIds(rows.map((r) => r.playerId));
    return rows
      .map((r) => ({ id: r.id, player: players.find((p) => p.id === r.playerId) }))
      .filter((r) => r.player);
  }

  async function sendFriendRequest(otherId) {
    const me = await socialMeId();
    if (!otherId || otherId === me) throw new Error("Pick another player.");
    const rel = await getRelationship(otherId);
    if (!rel.available) throw new Error(SOCIAL_SETUP_MESSAGE);
    if (rel.blocked) throw new Error("Unblock this player first.");
    if (rel.friend === "friends" || rel.friend === "outgoing") return rel.friend;
    if (rel.friend === "incoming") {
      await respondFriendRequest(rel.requestId, true);
      return "friends";
    }
    if (!isSupabase()) {
      const list = demoFriendships();
      list.push({ id: Date.now(), requesterId: me, addresseeId: otherId, status: "pending" });
      saveState("friendships", list);
      return "outgoing";
    }
    const { error } = await state.client
      .from("friendships")
      .insert({ requester_id: me, addressee_id: otherId, status: "pending" });
    if (error) throw socialError(error);
    return "outgoing";
  }

  async function respondFriendRequest(requestId, accept) {
    await socialMeId();
    if (!isSupabase()) {
      let list = demoFriendships();
      if (accept) list = list.map((f) => (f.id === requestId ? { ...f, status: "accepted" } : f));
      else list = list.filter((f) => f.id !== requestId);
      saveState("friendships", list);
      return true;
    }
    const query = accept
      ? state.client.from("friendships").update({ status: "accepted", responded_at: new Date().toISOString() }).eq("id", requestId)
      : state.client.from("friendships").delete().eq("id", requestId);
    const { error } = await query;
    if (error) throw socialError(error);
    return true;
  }

  /* Removes a friendship or cancels a pending request. */
  async function removeFriend(otherId) {
    const me = await socialMeId();
    if (!isSupabase()) {
      saveState("friendships", demoFriendships().filter((f) => !demoPairMatch(f, me, otherId)));
      return true;
    }
    const { error } = await state.client
      .from("friendships")
      .delete()
      .or(`and(requester_id.eq.${me},addressee_id.eq.${otherId}),and(requester_id.eq.${otherId},addressee_id.eq.${me})`);
    if (error) throw socialError(error);
    return true;
  }

  async function inviteToMeet(meetId, playerId) {
    const me = await socialMeId();
    if (!meetId || !playerId) throw new Error("Pick a meet and a friend.");
    if (!isSupabase()) {
      const rel = await getRelationship(playerId);
      if (rel.friend !== "friends") throw new Error("You can only invite friends.");
      const key = meetId + ":" + playerId;
      const sent = loadState("meetInvites", []);
      if (sent.includes(key)) throw new Error("You already invited this friend.");
      saveState("meetInvites", sent.concat(key));
      return true;
    }
    const { error } = await state.client.rpc("invite_to_meet", { p_meet_id: meetId, p_player_id: playerId });
    if (error) throw socialError(error);
    return true;
  }

  async function blockPlayer(otherId) {
    const me = await socialMeId();
    if (!otherId || otherId === me) throw new Error("Pick another player.");
    if (!isSupabase()) {
      const blocks = loadState("blocks", []);
      if (!blocks.includes(otherId)) saveState("blocks", blocks.concat(otherId));
      saveState("friendships", demoFriendships().filter((f) => !demoPairMatch(f, me, otherId)));
      return true;
    }
    const { error } = await state.client
      .from("blocks")
      .upsert({ blocker_id: me, blocked_id: otherId }, { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true });
    if (error) throw socialError(error);
    return true;
  }

  async function unblockPlayer(otherId) {
    const me = await socialMeId();
    if (!isSupabase()) {
      saveState("blocks", loadState("blocks", []).filter((id) => id !== otherId));
      return true;
    }
    const { error } = await state.client.from("blocks").delete().eq("blocker_id", me).eq("blocked_id", otherId);
    if (error) throw socialError(error);
    return true;
  }

  async function listBlocked() {
    const me = await socialMeId();
    let ids = [];
    if (!isSupabase()) {
      ids = loadState("blocks", []);
    } else {
      const { data, error } = await state.client.from("blocks").select("blocked_id").eq("blocker_id", me);
      if (error) {
        if (socialTableMissing(error)) return [];
        throw error;
      }
      ids = (data || []).map((r) => r.blocked_id);
    }
    if (!ids.length) return [];
    // listPlayers hides blocked players, so read the raw list here.
    const raw = isSupabase()
      ? await state.client.from("players").select("*").in("id", ids).then((r) => {
          if (r.error) throw r.error;
          return (r.data || []).map((p) => mapPlayer(p, {}));
        })
      : (await demo.listPlayers()).filter((p) => ids.includes(p.id));
    return raw.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }

  const REPORT_REASONS = ["Spam", "Harassment", "Inappropriate content", "Fake profile", "Other"];

  async function reportTarget(input) {
    const me = await socialMeId();
    const p = input || {};
    const type = String(p.type || "");
    if (!["player", "message", "post", "meet"].includes(type)) throw new Error("Nothing to report.");
    const targetId = String(p.id || "").trim();
    if (!targetId) throw new Error("Nothing to report.");
    const reason = String(p.reason || "").trim();
    if (!REPORT_REASONS.includes(reason)) throw new Error("Choose a reason.");
    const details = String(p.details || "").trim().slice(0, 500);
    if (!isSupabase()) {
      const list = loadState("reports", []);
      const dupe = list.some((r) => r.by === me && r.type === type && r.id === targetId && (r.status || "open") === "open");
      if (dupe) return true; // one open report per target
      list.push({ rid: "r-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), type, id: targetId, reason, details, by: me, status: "open", preview: String(p.preview || "").slice(0, 200), at: new Date().toISOString() });
      saveState("reports", list);
      return true;
    }
    const { error } = await state.client
      .from("reports")
      .insert({ reporter_id: me, target_type: type, target_id: targetId, reason, details });
    if (error) {
      if (error.code === "23505") return true; // already reported
      if (/reports_target_type_check|violates check constraint/i.test(String(error.message || ""))) {
        throw new Error("Run supabase/migrations/0026_moderation.sql in the SQL Editor, then try again.");
      }
      throw socialError(error);
    }
    return true;
  }

  /* ---------- Admin queue ---------- */
  function isAdmin() {
    if (!isSupabase()) return true; // the local demo is a sandbox
    return !!(state.currentPlayer && state.currentPlayer.isAdmin);
  }

  async function listReportsAdmin(status) {
    const wanted = status || "open";
    if (!isSupabase()) {
      return loadState("reports", [])
        .filter((r) => wanted === "all" || (r.status || "open") === wanted)
        .map((r) => ({ id: r.rid || r.id, type: r.type, targetId: r.id, reason: r.reason, details: r.details || "", status: r.status || "open", createdAt: r.at || "", reporterName: r.by === DEMO_ME ? "You" : r.by, preview: r.preview || "" }))
        .reverse();
    }
    const { data, error } = await state.client.rpc("admin_list_reports", { p_status: wanted });
    if (error) throw error;
    return (data || []).map((r) => ({ id: r.id, type: r.target_type, targetId: r.target_id, reason: r.reason, details: r.details, status: r.status, createdAt: r.created_at, reporterName: r.reporter_name, preview: r.preview || "" }));
  }

  async function adminActionReport(reportId, action) {
    if (!["dismiss", "remove_content", "cancel_meet"].includes(action)) throw new Error("Unknown action.");
    if (!isSupabase()) {
      const list = loadState("reports", []);
      const r = list.find((x) => (x.rid || x.id) === reportId);
      if (!r) throw new Error("Report not found.");
      if ((r.status || "open") !== "open") throw new Error("This report was already handled.");
      if (action === "cancel_meet") {
        const meets = await demo.listMeets();
        const m = meets.find((x) => x.id === r.id);
        if (m) { m.status = "cancelled"; await demo.saveMeets(meets); }
      }
      r.status = action === "dismiss" ? "dismissed" : "actioned";
      saveState("reports", list);
      return r.status;
    }
    const { data, error } = await state.client.rpc("admin_action_report", { p_report_id: reportId, p_action: action });
    if (error) throw error;
    return data;
  }

  /* Best-effort presence ping for the active dot on profile pages. Throttled
     per player so normal browsing does not rewrite the row on every page. */
  async function touchLastActive() {
    if (!isSupabase()) return;
    const me = state.currentPlayer;
    if (!me || !me.id) return;
    const key = "weclub_v3_lastActivePing:" + me.id;
    const now = Date.now();
    try {
      const last = Number(localStorage.getItem(key) || 0);
      if (last && now - last < 5 * 60 * 1000) return;
    } catch (e) {
      /* localStorage can be unavailable; fall through and ping. */
    }
    const stamp = new Date(now).toISOString();
    const { error } = await state.client
      .from("players")
      .update({ last_active_at: stamp })
      .eq("id", me.id);
    if (error) return;
    me.lastActiveAt = stamp;
    try { localStorage.setItem(key, String(now)); } catch (e) { /* ignore */ }
  }

  async function listDiscoverMeets() {
    if (!isSupabase()) {
      const meets = await demo.listMeets();
      const venues = await demo.listVenues();
      return attachMyRequests(meets.map((m) => attachVenue(m, venues)));
    }
    await finalizeExpiredMeets();
    sendDueReminders();
    const meets = await selectMeets((sel) =>
      state.client.from("meets").select(sel).in("source", ["discover"]).order("starts_at")
    );
    const ids = (meets || []).map((m) => m.id);
    const { data: parts } = await state.client.from("meet_participants").select("*").in("meet_id", ids.length ? ids : ["__none__"]);
    const byMeet = {};
    (parts || []).forEach((p) => { (byMeet[p.meet_id] = byMeet[p.meet_id] || []).push(p); });
    const mapped = (meets || [])
      .map((m) => mapMeet(m, byMeet[m.id] || [], state.currentPlayer?.id))
      // Meets from earlier days drop off; ended and cancelled meets stay
      // visible (with a status ribbon) on their own day.
      .filter((m) => m.dateId !== "past");
    // compute group labels by timeGroup within date
    const groups = {};
    mapped.forEach((m) => { const k = m.dateId + "|" + m.timeGroup; groups[k] = (groups[k] || 0) + 1; });
    mapped.forEach((m) => { m.groupLabel = groups[m.dateId + "|" + m.timeGroup] + " meets"; });
    await attachMyRequests(mapped);
    return mapped;
  }

  async function listPastMeets() {
    if (!isSupabase()) {
      const venues = await demo.listVenues();
      return demo.listPastMeets().then((meets) => meets.map((m) => attachVenue(m, venues)));
    }
    const meets = await selectMeets((sel) =>
      state.client.from("meets").select(sel).eq("source", "past").order("starts_at", { ascending: false })
    );
    const ids = (meets || []).map((m) => m.id);
    const { data: parts } = await state.client.from("meet_participants").select("*").in("meet_id", ids.length ? ids : ["__none__"]);
    const { data: matches } = await state.client.from("matches").select("*").in("meet_id", ids.length ? ids : ["__none__"]).order("round");
    const { data: mplayers } = await state.client.from("match_players").select("*").in("match_id", (matches || []).length ? matches.map(m=>m.id) : ["__none__"]);
    const mpByMatch = {};
    (mplayers || []).forEach((mp) => { (mpByMatch[mp.match_id] = mpByMatch[mp.match_id] || []).push(mp); });
    const partsByMeet = {};
    (parts || []).forEach((p) => { (partsByMeet[p.meet_id] = partsByMeet[p.meet_id] || []).push(p); });
    const matchesByMeet = {};
    (matches || []).forEach((m) => { (matchesByMeet[m.meet_id] = matchesByMeet[m.meet_id] || []).push(m); });

    return (meets || []).map((m) => {
      const ps = partsByMeet[m.id] || [];
      return {
        ...mapMeet(m, ps, state.currentPlayer?.id),
        threadId: null, // resolved below if needed
        participantIds: ps.filter(p=>p.is_joined && !p.is_waitlisted).map(p=>p.player_id),
        payments: Object.fromEntries(ps.map(p=>[p.player_id,p.payment_status||"unpaid"])),
        matches: (matchesByMeet[m.id] || []).map((mt) => mapMatchRow(mt, mpByMatch[mt.id]))
      };
    });
  }

  async function getMeet(meetId) {
    if (!isSupabase()) {
      const past = (WECLUB_DATA.pastMeets || []).find((m) => m.id === meetId);
      const meet = past || (await demo.listMeets()).find((m) => m.id === meetId) || null;
      if (!meet) return null;
      // Organizer-entered results are stored separately from the demo meet
      // rows so seeded and player-created meets behave the same way.
      const saved = loadState("meetMatches", {});
      const venues = await demo.listVenues();
      return attachVenue({ ...meet, matches: saved[meetId] || meet.matches || [] }, venues);
    }
    const m = await selectMeets((sel) =>
      state.client.from("meets").select(sel).eq("id", meetId).maybeSingle()
    );
    if (!m) return null;
    const [{ data: parts }, { data: ms }] = await Promise.all([
      state.client.from("meet_participants").select("*").eq("meet_id", meetId),
      state.client.from("matches").select("*").eq("meet_id", meetId).order("round")
    ]);
    const ids = (ms || []).map((x) => x.id);
    const { data: mps } = ids.length
      ? await state.client.from("match_players").select("*").in("match_id", ids)
      : { data: [] };
    const by = {};
    (mps || []).forEach((p) => {
      (by[p.match_id] = by[p.match_id] || []).push(p);
    });
    const matchRows = (ms || []).map((mt) => mapMatchRow(mt, by[mt.id]));
    const mapped = mapMeet(m, parts || [], state.currentPlayer?.id);
    mapped.participantIds = (parts || []).filter((p) => p.is_joined && !p.is_waitlisted).map((p) => p.player_id);
    mapped.payments = Object.fromEntries((parts || []).map((p) => [p.player_id, p.payment_status || "unpaid"]));
    mapped.matches = matchRows;
    await attachMyRequests([mapped]);
    return mapped;
  }

  /* Create (or join) the chat thread for a meet. Returns the thread id. */
  async function ensureMeetThread(meetId) {
    if (!isSupabase()) return null;
    const { data, error } = await state.client.rpc("ensure_meet_thread", { p_meet_id: meetId });
    if (error) throw error;
    return data || null;
  }

  /* A direct thread stores ONE title/avatar (the other person's, from whoever
     started it), so the second participant would see their own name. Always
     show the other participant's identity to the viewer. */
  function directThreadIdentity(thread, otherPlayer) {
    const t = thread || {};
    if (!otherPlayer) {
      return { title: t.title, avatarText: t.avatarText, avatarColor: t.avatarColor, avatarUrl: t.avatarUrl || "" };
    }
    const name = otherPlayer.name || otherPlayer.display_name || t.title;
    return {
      title: name,
      avatarText: otherPlayer.initials || makeInitials(name),
      avatarColor: otherPlayer.avatarColor || otherPlayer.avatar_color || t.avatarColor,
      avatarUrl: otherPlayer.avatarUrl || otherPlayer.avatar_url || ""
    };
  }

  async function listThreads() {
    if (!isSupabase()) return demo.listThreads();
    const pid = state.currentPlayer?.id;
    if (!pid) return [];
    if (!threadsCache || Date.now() - threadsCache.at >= CACHE_MS) {
      const entry = { at: Date.now(), promise: null };
      entry.promise = loadThreadsFresh(pid).catch((e) => { if (threadsCache === entry) threadsCache = null; throw e; });
      threadsCache = entry;
    }
    const rows = await threadsCache.promise;
    return rows.map((r) => ({ ...r }));
  }

  /* Last message per chat, without downloading every chat's whole history.
     Uses the thread_last_messages function from migration 0023 when present. */
  async function lastMessagesFor(threadIds) {
    if (!threadIds.length) return [];
    const rpc = await state.client.rpc("thread_last_messages", { p_thread_ids: threadIds });
    if (!rpc.error && Array.isArray(rpc.data)) return rpc.data;
    const { data } = await state.client.from("messages").select("*").in("thread_id", threadIds).order("created_at", { ascending: false }).limit(300);
    return data || [];
  }

  async function loadThreadsFresh(pid) {
    const { data: members, error: me } = await state.client.from("thread_members").select("*, threads(*)").eq("player_id", pid);
    if (me) throw me;
    const threadIds = (members||[]).map(m=>m.thread_id);
    const [msgs, tmRes] = await Promise.all([
      lastMessagesFor(threadIds),
      threadIds.length
        ? state.client.from("thread_members").select("thread_id,player_id").in("thread_id", threadIds)
        : Promise.resolve({ data: [] })
    ]);
    const threadMembers = tmRes.data;
    const otherByThread = {};
    (threadMembers || []).forEach((m) => {
      if (m.player_id !== pid) otherByThread[m.thread_id] = m.player_id;
    });
    const lastBy = {};
    (msgs||[]).forEach(msg => { if (!lastBy[msg.thread_id]) lastBy[msg.thread_id] = msg; });
    const otherIds = Array.from(new Set(
      (members || []).filter((m) => m.threads && m.threads.type === "direct").map((m) => otherByThread[m.thread_id]).filter(Boolean)
    ));
    const otherById = {};
    if (otherIds.length) {
      const { data: others } = await state.client
        .from("players")
        .select("id, display_name, initials, avatar_color, avatar_url")
        .in("id", otherIds);
      (others || []).forEach((p) => { otherById[p.id] = p; });
    }
    const rows = (members||[]).filter(m => m.threads).map(m => {
      const t = m.threads;
      const last = lastBy[t.id];
      const identity = t.type === "direct"
        ? directThreadIdentity(
            { title: t.title, avatarText: t.avatar_text, avatarColor: t.avatar_color },
            otherById[otherByThread[t.id]]
          )
        : { title: t.title, avatarText: t.avatar_text, avatarColor: t.avatar_color, avatarUrl: "" };
      return {
        id: t.id,
        title: identity.title,
        meetId: t.meet_id,
        preview: last ? (last.deleted_at ? "Message removed" : (last.sender_id === pid ? "You: " : "") + (last.body || (last.image_url ? "Photo" : ""))) : "",
        date: last ? formatRelative(last.created_at) : "",
        lastAt: last ? last.created_at : t.created_at,
        category: t.type === "club" ? "clubs" : t.type,
        unread: !!m.unread,
        muted: !!m.muted,
        archived: !!m.archived,
        otherPlayerId: t.type === "direct" ? otherByThread[t.id] || null : null,
        avatarType: t.avatar_type,
        avatarText: identity.avatarText,
        avatarColor: identity.avatarColor,
        avatarUrl: identity.avatarUrl,
        messages: [] // loaded on demand
      };
    });
    // Newest conversation first. Threads without messages fall back to creation time.
    rows.sort((a, b) => {
      const at = new Date(a.lastAt || 0).getTime() || 0;
      const bt = new Date(b.lastAt || 0).getTime() || 0;
      return bt - at;
    });
    rows.forEach((r) => { delete r.lastAt; });
    return rows;
  }

  /* ---------- Message actions: reactions and removing messages ---------- */
  const REACTION_KEYS = ["like", "love", "haha", "wow", "sad", "angry"];
  const DEMO_ME = "p-6";

  /* Demo chats live in two places: inbox threads, and per-meet chats that have
     no thread ("meet:<meetId>"). Both are plain message arrays. */
  async function demoBucket(threadId) {
    if (String(threadId).startsWith("meet:")) {
      const meetId = String(threadId).slice(5);
      const chats = loadState("meetChats", {});
      chats[meetId] = chats[meetId] || [];
      return { list: chats[meetId], save: async () => saveState("meetChats", chats), thread: null };
    }
    const threads = await demo.listThreads();
    const thread = threads.find((x) => x.id === threadId);
    if (!thread) return null;
    thread.messages = thread.messages || [];
    return { list: thread.messages, save: async () => { await demo.saveThreads(threads); }, thread };
  }

  /* Seeded demo messages have no ids; give them stable ones once. */
  function ensureDemoIds(list, threadId) {
    let changed = false;
    list.forEach((m, i) => {
      if (!m.id) { m.id = "dm-" + threadId + "-" + i + "-" + Math.random().toString(36).slice(2, 6); changed = true; }
    });
    return changed;
  }

  function newDemoMessageId() {
    return "dm-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
  }

  function shapeDemoMessage(m) {
    return {
      id: m.id,
      sender: m.sender === "outgoing" ? "outgoing" : "incoming",
      senderId: m.senderId || (m.sender === "outgoing" ? DEMO_ME : null),
      text: m.deletedForAll ? "" : m.text,
      imageUrl: m.deletedForAll ? "" : (m.imageUrl || ""),
      at: m.at,
      reactions: m.reactions || {},
      deleted: !!m.deletedForAll
    };
  }

  async function getThreadMessages(threadId) {
    if (!isSupabase()) {
      const bucket = await demoBucket(threadId);
      if (!bucket) return [];
      if (ensureDemoIds(bucket.list, threadId)) await bucket.save();
      return bucket.list
        .filter((m) => !(m.hiddenFor || []).includes(DEMO_ME))
        .map(shapeDemoMessage);
    }
    const { data, error } = await state.client.from("messages").select("*").eq("thread_id", threadId).order("created_at", { ascending: true });
    if (error) throw error;
    const pid = state.currentPlayer?.id;
    const ids = (data || []).map((m) => m.id);
    // Reactions and "removed for me" need migration 0020; without it the chat still works.
    const reactionsBy = {};
    let hidden = new Set();
    if (ids.length) {
      const [rx, hd] = await Promise.all([
        state.client.from("message_reactions").select("message_id,player_id,reaction").in("message_id", ids),
        pid ? state.client.from("message_hidden").select("message_id").eq("player_id", pid).in("message_id", ids) : Promise.resolve({ data: [] })
      ]);
      (rx.data || []).forEach((r) => {
        const bucket = (reactionsBy[r.message_id] = reactionsBy[r.message_id] || {});
        (bucket[r.reaction] = bucket[r.reaction] || []).push(r.player_id);
      });
      hidden = new Set((hd.data || []).map((r) => r.message_id));
    }
    return (data || [])
      .filter((m) => !hidden.has(m.id))
      .map((m) => ({
        id: m.id,
        sender: m.sender_id === pid ? "outgoing" : "incoming",
        text: m.deleted_at ? "" : m.body,
        imageUrl: m.deleted_at ? "" : (m.image_url || ""),
        at: m.created_at,
        senderId: m.sender_id,
        reactions: reactionsBy[m.id] || {},
        deleted: !!m.deleted_at
      }));
  }

  async function reactToMessage(threadId, messageId, reaction) {
    if (reaction && !REACTION_KEYS.includes(reaction)) throw new Error("Unknown reaction.");
    if (!isSupabase()) {
      const bucket = await demoBucket(threadId);
      const msg = bucket && bucket.list.find((m) => String(m.id) === String(messageId));
      if (!msg) throw new Error("Message not found.");
      if (msg.deletedForAll) throw new Error("This message was removed.");
      const rx = (msg.reactions = msg.reactions || {});
      Object.keys(rx).forEach((k) => {
        rx[k] = (rx[k] || []).filter((id) => id !== DEMO_ME);
        if (!rx[k].length) delete rx[k];
      });
      if (reaction) (rx[reaction] = rx[reaction] || []).push(DEMO_ME);
      await bucket.save();
      return;
    }
    const pid = state.currentPlayer?.id;
    if (!pid) throw new Error("Sign in to react.");
    const q = reaction
      ? state.client.from("message_reactions").upsert({ message_id: messageId, player_id: pid, reaction }, { onConflict: "message_id,player_id" })
      : state.client.from("message_reactions").delete().eq("message_id", messageId).eq("player_id", pid);
    const { error } = await q;
    if (error) throw error;
  }

  async function deleteMessageForMe(threadId, messageId) {
    if (!isSupabase()) {
      const bucket = await demoBucket(threadId);
      const msg = bucket && bucket.list.find((m) => String(m.id) === String(messageId));
      if (!msg) throw new Error("Message not found.");
      msg.hiddenFor = Array.from(new Set([...(msg.hiddenFor || []), DEMO_ME]));
      await bucket.save();
      return;
    }
    const pid = state.currentPlayer?.id;
    if (!pid) throw new Error("Sign in first.");
    const { error } = await state.client
      .from("message_hidden")
      .upsert({ message_id: messageId, player_id: pid }, { onConflict: "message_id,player_id" });
    if (error) throw error;
  }

  async function deleteMessageForEveryone(threadId, messageId) {
    if (!isSupabase()) {
      const bucket = await demoBucket(threadId);
      const msg = bucket && bucket.list.find((m) => String(m.id) === String(messageId));
      if (!msg) throw new Error("Message not found.");
      if (msg.sender !== "outgoing") throw new Error("You can only remove your own messages for everyone.");
      msg.deletedForAll = true;
      msg.text = "";
      msg.reactions = {};
      const last = bucket.list[bucket.list.length - 1];
      if (bucket.thread && last === msg) bucket.thread.preview = "You removed a message";
      await bucket.save();
      emit("weclub:inbox-updated");
      return;
    }
    const { error } = await state.client.rpc("delete_message_for_everyone", { p_message_id: messageId });
    if (error) throw error;
    emit("weclub:inbox-updated");
  }

  /* Photos in chat: Supabase Storage bucket chat-media (migration 0027); the
     local demo keeps a small inline copy so it stays testable. */
  async function uploadChatImage(file) {
    const img = window.WeClubImage;
    if (!img) throw new Error("Photo support is not loaded on this page.");
    img.validate(file);
    if (!isSupabase()) return img.toDataUrl(file, 150000);
    const pid = state.currentPlayer?.id;
    if (!pid) throw new Error("Sign in to send photos.");
    const blob = await img.toBlob(file, 1280, 0.85);
    const name = pid + "/" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10) + ".jpg";
    const { error } = await state.client.storage.from("chat-media").upload(name, blob, { contentType: "image/jpeg", upsert: false });
    if (error) {
      if (/bucket not found|not found/i.test(String(error.message || ""))) {
        throw new Error("Run supabase/migrations/0027_media.sql in the SQL Editor, then try again.");
      }
      throw error;
    }
    return state.client.storage.from("chat-media").getPublicUrl(name).data.publicUrl;
  }

  async function sendThreadMessage(threadId, text, opts) {
    const body = String(text || "").trim();
    const imageUrl = opts && opts.imageUrl ? String(opts.imageUrl) : "";
    if (imageUrl && !(window.WeClubImage ? window.WeClubImage.isSafeUrl(imageUrl) : /^(https:|data:image)/i.test(imageUrl))) throw new Error("That photo link is not allowed.");
    if (!body && !imageUrl) throw new Error("Message cannot be empty.");
    if (!isSupabase()) {
      const threads = await demo.listThreads();
      const t = threads.find(x=>x.id===threadId);
      if (!t) return;
      t.messages.push({ id: newDemoMessageId(), sender: "outgoing", senderId: DEMO_ME, text: body, imageUrl, at: new Date().toISOString() });
      t.preview = "You: " + (body || "Photo"); t.date = "Now";
      t.archived = false; // writing in a chat brings it back
      await demo.saveThreads(threads);
      emit("weclub:inbox-updated");
      return;
    }
    const pid = state.currentPlayer?.id;
    if (!pid) throw new Error("Sign in to send messages.");
    const row = { thread_id: threadId, sender_id: pid, body };
    if (imageUrl) row.image_url = imageUrl;
    const { error } = await state.client.from("messages").insert(row);
    if (error) {
      if (imageUrl && /image_url/i.test(String(error.message || ""))) throw new Error("Run supabase/migrations/0027_media.sql in the SQL Editor, then try again.");
      throw error;
    }
    await state.client.from("thread_members").update({ unread: false, last_read_at: new Date().toISOString() }).eq("thread_id", threadId).eq("player_id", pid);
    emit("weclub:inbox-updated");
  }

  /* Mute and archive are per member. Muting silences the unread dot, badge
     and notifications; archiving moves the chat out of the main list. */
  async function setThreadFlag(threadId, flag, value) {
    if (!isSupabase()) {
      const threads = await demo.listThreads();
      const t = threads.find((x) => x.id === threadId);
      if (!t) throw new Error("Conversation not found.");
      t[flag] = !!value;
      await demo.saveThreads(threads);
      emit("weclub:inbox-updated");
      return;
    }
    const pid = state.currentPlayer?.id;
    if (!pid) throw new Error("Sign in first.");
    const { error } = await state.client.from("thread_members").update({ [flag]: !!value }).eq("thread_id", threadId).eq("player_id", pid);
    if (error) throw error;
    emit("weclub:inbox-updated");
  }

  const setThreadMuted = (threadId, muted) => setThreadFlag(threadId, "muted", muted);
  const setThreadArchived = (threadId, archived) => setThreadFlag(threadId, "archived", archived);

  async function markThreadRead(threadId) {
    if (!isSupabase()) {
      const threads = await demo.listThreads(); const t = threads.find(x=>x.id===threadId);
      if (t) { t.unread = false; await demo.saveThreads(threads); }
      return;
    }
    const pid = state.currentPlayer?.id;
    if (!pid) return;
    invalidateThreads();
    await state.client.from("thread_members").update({ unread: false, last_read_at: new Date().toISOString() }).eq("thread_id", threadId).eq("player_id", pid);
    invalidateThreads();
  }

  async function setMeetPayment(meetId, playerId, status) {
    if (!["paid", "unpaid", "waived"].includes(status)) {
      throw new Error("Invalid payment status.");
    }
    if (!isSupabase()) {
      const stored = loadState("meetPayments", {}); stored[meetId]=stored[meetId]||{}; stored[meetId][playerId]=status; saveState("meetPayments", stored); return;
    }
    if (!state.currentPlayer?.id) throw new Error("Sign in to update payment status.");
    const { error } = await state.client.from("meet_participants").update({ payment_status: status }).eq("meet_id", meetId).eq("player_id", playerId);
    if (error) throw error;
  }

  /* Kudos belong to the meet they were given in. Every giver has their own
     kudos per (meet, player, category); a new meet starts clean. Only players
     in the meet can give them, and an ended or cancelled meet is read-only.
     Totals on profiles and the leaderboard add up every kudos row. */
  async function toggleKudos(meetId, playerId, category) {
    try { return await toggleKudosInner(meetId, playerId, category); }
    finally { invalidatePlayers(); }
  }

  async function toggleKudosInner(meetId, playerId, category) {
    if (!isSupabase()) {
      const me = "p-6";
      if (playerId === me) throw new Error("You cannot give kudos to yourself.");
      const meets = await demo.listMeets();
      const meet = meets.find((x) => x.id === meetId);
      if (!meet) throw new Error("Meet not found.");
      if (isCancelledStatus(meet.status)) throw new Error("Kudos cannot be given for a cancelled meet.");
      if (meetIsEnded(meet)) {
        const end = meet.endsAt ? new Date(meet.endsAt).getTime() : new Date(meet.startsAt || 0).getTime() + 3 * 3600 * 1000;
        if (Number.isFinite(end) && Date.now() > end + 24 * 3600 * 1000) {
          throw new Error("The 24-hour kudos window for this meet has closed.");
        }
      }
      const roster = Array.isArray(meet.participantIds) ? meet.participantIds : [];
      const giverIn = (meet.isJoined && !meet.isWaitlisted) || meet.organizerId === me || roster.includes(me);
      if (!giverIn) throw new Error("Join this meet to give kudos to other participants.");
      const log = loadState("kudosLog", []);
      const players = loadState("players", WECLUB_DATA.players);
      const p = players.find((x) => x.id === playerId);
      if (!p) return;
      p.kudos = p.kudos || {};
      const idx = log.findIndex((e) => e.meetId === meetId && e.playerId === playerId && e.stat === category && (e.by || me) === me);
      if (idx >= 0) {
        log.splice(idx, 1);
        p.kudos[category] = Math.max(0, (p.kudos[category] || 0) - 1);
      } else {
        log.push({ meetId, playerId, stat: category, by: me, at: new Date().toISOString() });
        p.kudos[category] = (p.kudos[category] || 0) + 1;
      }
      saveState("players", players); saveState("kudosLog", log);
      return;
    }
    const pid = state.currentPlayer?.id;
    if (!pid) throw new Error("Sign in to give kudos.");
    if (playerId === pid) throw new Error("You cannot give kudos to yourself.");
    const { data: existing, error: readErr } = await state.client
      .from("kudos")
      .select("id")
      .eq("meet_id", meetId)
      .eq("player_id", playerId)
      .eq("category", category)
      .eq("given_by", pid)
      .maybeSingle();
    if (readErr) throw readErr;
    if (existing) {
      const { error } = await state.client.from("kudos").delete().eq("id", existing.id).eq("given_by", pid);
      if (error) throw error;
      return;
    }
    const { error } = await state.client
      .from("kudos")
      .insert({ meet_id: meetId, player_id: playerId, category, given_by: pid });
    if (error) {
      if (error.code === "23505") return; // already given by you
      if (error.code === "42501" || /row-level security/i.test(error.message || "")) {
        throw new Error("Only players in an open meet can give kudos to other players in it.");
      }
      throw error;
    }
  }

  async function getKudosForMeet(meetId) {
    if (!isSupabase()) return loadState("kudosLog", []).filter(e=>e.meetId===meetId);
    const { data, error } = await state.client.from("kudos").select("*").eq("meet_id", meetId);
    if (error) throw error;
    return (data||[]).map(k => ({ meetId: k.meet_id, playerId: k.player_id, stat: k.category, by: k.given_by }));
  }

  function joinModeError(error) {
    const msg = String((error && error.message) || "");
    if (/request_join_meet|enforce_join_mode|join_mode/i.test(msg) && /(does not exist|schema cache|could not find|column)/i.test(msg)) {
      return new Error("Run supabase/migrations/0025_join_modes.sql in the SQL Editor, then try again.");
    }
    return error;
  }

  /* My own request status per meet, attached to meets as myJoinRequest. */
  async function attachMyRequests(meets) {
    const pid = isSupabase() ? state.currentPlayer?.id : DEMO_ME;
    if (!pid || !meets.length) return meets;
    let rows = [];
    if (!isSupabase()) {
      rows = loadState("joinRequests", []).filter((r) => r.playerId === pid).map((r) => ({ meet_id: r.meetId, status: r.status }));
    } else if (meets.some((m) => m.joinMode && m.joinMode !== "open")) {
      const { data, error } = await state.client.from("meet_join_requests").select("meet_id,status").eq("player_id", pid);
      if (!error) rows = data || [];
    }
    const by = {};
    rows.forEach((r) => { by[r.meet_id] = r.status; });
    meets.forEach((m) => { if (by[m.id]) m.myJoinRequest = by[m.id]; });
    return meets;
  }

  /* Organizer: pending requests for a meet, with the requesting players. */
  async function listJoinRequests(meetId) {
    if (!isSupabase()) {
      const players = loadState("players", WECLUB_DATA.players);
      return loadState("joinRequests", [])
        .filter((r) => r.meetId === meetId && r.status === "pending")
        .map((r) => ({ meetId, playerId: r.playerId, at: r.at, player: players.find((p) => p.id === r.playerId) || null }));
    }
    const { data, error } = await state.client
      .from("meet_join_requests")
      .select("meet_id,player_id,created_at")
      .eq("meet_id", meetId)
      .eq("status", "pending")
      .order("created_at");
    if (error) {
      if (/meet_join_requests/i.test(String(error.message || ""))) return [];
      throw error;
    }
    const ids = (data || []).map((r) => r.player_id);
    const { data: players } = ids.length ? await state.client.from("players").select("*").in("id", ids) : { data: [] };
    return (data || []).map((r) => {
      const row = (players || []).find((p) => p.id === r.player_id);
      return { meetId, playerId: r.player_id, at: r.created_at, player: row ? mapPlayer(row, {}) : null };
    });
  }

  async function respondJoinRequest(meetId, playerId, approve) {
    if (!isSupabase()) {
      const meets = await demo.listMeets();
      const m = meets.find((x) => x.id === meetId);
      if (!m) throw new Error("Meet not found.");
      if (m.organizerId !== DEMO_ME) throw new Error("Only the organizer can answer join requests.");
      const reqs = loadState("joinRequests", []);
      const req = reqs.find((r) => r.meetId === meetId && r.playerId === playerId && r.status === "pending");
      if (!req) throw new Error("There is no pending request from that player.");
      let result = "declined";
      if (approve) {
        m.participantIds = Array.isArray(m.participantIds) ? m.participantIds : [];
        const full = m.max && (m.joined || 0) >= m.max;
        if (full) { m.waitlistedIds = [...(m.waitlistedIds || []), playerId]; result = "waitlisted"; }
        else { if (!m.participantIds.includes(playerId)) m.participantIds.push(playerId); m.joined = (m.joined || 0) + 1; result = "approved"; }
        req.status = "approved";
      } else {
        req.status = "declined";
      }
      saveState("joinRequests", reqs);
      await demo.saveMeets(meets);
      return result;
    }
    const { data, error } = await state.client.rpc("respond_join_request", { p_meet_id: meetId, p_player_id: playerId, p_approve: !!approve });
    if (error) throw joinModeError(error);
    return data;
  }

  /* Organizer announcement posted into the meet chat. */
  async function announceToMeet(meetId, text) {
    const body = String(text || "").trim();
    if (!body) throw new Error("Write a message first.");
    if (!isSupabase()) {
      const meets = await demo.listMeets();
      const m = meets.find((x) => x.id === meetId);
      if (!m || m.organizerId !== DEMO_ME) throw new Error("Only the organizer can announce to everyone.");
      const threads = await demo.listThreads();
      const thread = threads.find((t) => t.meetId === meetId);
      if (thread) return sendThreadMessage(thread.id, body);
      const chats = loadState("meetChats", {});
      (chats[meetId] = chats[meetId] || []).push({ id: newDemoMessageId(), sender: "outgoing", senderId: DEMO_ME, text: body, at: new Date().toISOString() });
      saveState("meetChats", chats);
      return;
    }
    const { error } = await state.client.rpc("message_meet_participants", { p_meet_id: meetId, p_body: body });
    if (error) throw joinModeError(error);
    invalidateThreads();
  }

  async function joinMeet(meetId) {
    if (!isSupabase()) {
      const meets = await demo.listMeets(); const m = meets.find(x=>x.id===meetId); if (!m) return;
      if (isCancelledStatus(m.status) || String(m.status || "").toLowerCase() === "ended") {
        throw new Error("This meet is closed and cannot be joined or left.");
      }
      const wasIn = !!(m.isJoined || m.isWaitlisted);
      if (!wasIn && m.joinMode === "approval" && m.organizerId !== DEMO_ME) {
        const reqs = loadState("joinRequests", []);
        const existingReq = reqs.find((r) => r.meetId === meetId && r.playerId === DEMO_ME);
        if (!existingReq || existingReq.status === "declined") {
          if (existingReq) { existingReq.status = "pending"; } else { reqs.push({ meetId, playerId: DEMO_ME, status: "pending", at: new Date().toISOString() }); }
          saveState("joinRequests", reqs);
          return { ...m, requested: true };
        }
        if (existingReq.status === "pending") return { ...m, requested: true };
      }
      if (!wasIn && m.joinMode === "club_only" && m.organizerId !== DEMO_ME) {
        const member = demoMembershipIds().includes(m.clubId);
        if (!member) throw new Error("Only members of this club can join this meet.");
      }
      if (m.isJoined) { m.isJoined=false; m.joined=Math.max(0,m.joined-1); }
      else if (m.max && m.joined >= m.max) { m.isWaitlisted = !m.isWaitlisted; }
      else { m.isJoined=true; m.isWaitlisted=false; m.joined += 1; }
      if (m.isJoined || m.isWaitlisted) m.activityAt = new Date().toISOString();
      await demo.saveMeets(meets);
      const nowIn = !!(m.isJoined || m.isWaitlisted);
      if (wasIn !== nowIn || (!wasIn && nowIn)) {
        const actor = state.currentPlayer || WECLUB_DATA.user;
        const actorName = String(actor?.name || "Someone").split(" ")[0];
        const label = m.title || "your meet";
        if (!wasIn && nowIn) {
          addDemoNotification({
            playerId: m.organizerId,
            actorId: actor?.id || "p-6",
            type: "participant_join",
            title: m.isWaitlisted ? "New waitlist entry" : "New participant",
            body: `${actorName} ${m.isWaitlisted ? "joined the waitlist for" : "joined"} ${label}.`,
            linkPage: "discover.html",
            linkId: m.id
          });
        } else if (wasIn && !nowIn) {
          addDemoNotification({
            playerId: m.organizerId,
            actorId: actor?.id || "p-6",
            type: "participant_leave",
            title: "Participant left",
            body: `${actorName} left ${label}.`,
            linkPage: "discover.html",
            linkId: m.id
          });
        }
      }
      return m;
    }
    const pid = state.currentPlayer?.id;
    if (!pid) throw new Error("Sign in to join a meet.");
    const meet = await getMeet(meetId);
    if (!meet) return;
    if (isCancelledStatus(meet.status) || String(meet.status || "").toLowerCase() === "ended") {
      throw new Error("This meet is closed and cannot be joined or left.");
    }
    const { data: existing, error: readErr } = await state.client.from("meet_participants").select("*").eq("meet_id", meetId).eq("player_id", pid).maybeSingle();
    if (readErr) throw readErr;
    const leaving = !!(existing && (existing.is_joined || existing.is_waitlisted));
    if (!leaving && meet.joinMode === "approval" && meet.organizerId !== pid) {
      const { data: status, error: reqErr } = await state.client.rpc("request_join_meet", { p_meet_id: meetId });
      if (reqErr) throw joinModeError(reqErr);
      if (status !== "approved") return { ...meet, requested: true };
    }
    if (existing && existing.is_joined && !existing.is_waitlisted) {
      const { error } = await state.client.from("meet_participants").update({ is_joined: false, is_waitlisted: false }).eq("meet_id", meetId).eq("player_id", pid);
      if (error) throw error;
    } else if (meet.max && meet.joined >= meet.max && !(existing && existing.is_joined)) {
      const { error } = await state.client.from("meet_participants").upsert({ meet_id: meetId, player_id: pid, is_joined: false, is_waitlisted: !(existing && existing.is_waitlisted), payment_status: existing?.payment_status || 'unpaid' });
      if (error) throw error;
    } else {
      const { error } = await state.client.from("meet_participants").upsert({ meet_id: meetId, player_id: pid, is_joined: true, is_waitlisted: false, payment_status: existing?.payment_status || 'unpaid' });
      if (error) throw error;
    }
  }

  async function listFeed() {
    if (!isSupabase()) return demo.listFeed();
    const pid = state.currentPlayer?.id;
    const { data: posts, error } = await state.client.from("feed_posts").select("*").order("created_at", { ascending: false });
    if (error) throw error;
    const ids = (posts||[]).map(p=>p.id);
    const { data: reacts } = ids.length ? await state.client.from("post_reactions").select("*").in("post_id", ids) : { data: [] };
    const { data: comments } = ids.length ? await state.client.from("post_comments").select("*").in("post_id", ids).order("created_at", { ascending: true }) : { data: [] };
    const rBy = {}; (reacts||[]).forEach(r => { (rBy[r.post_id]=rBy[r.post_id]||[]).push(r); });
    const cBy = {}; (comments||[]).forEach(c => { (cBy[c.post_id]=cBy[c.post_id]||[]).push(c); });
    return (posts||[]).map(p => ({
      id: p.id, authorId: p.author_id, clubId: p.club_id || null,
      club: p.club_name, clubBadge: p.club_badge, author: p.author_name, time: formatRelative(p.created_at),
      isAnnouncement: p.is_announcement, title: p.title, body: p.body, rsvpLink: p.rsvp_link || '', embeddedMeet: p.embedded_meet,
      reacted: (rBy[p.id]||[]).some(r=>r.player_id===pid), reactCount: (rBy[p.id]||[]).length,
      comments: (cBy[p.id]||[]).map(c=>({ authorId: c.author_id || null, author: c.author_name, text: c.body }))
    }));
  }

  async function createFeedPost(post) {
    if (!isSupabase()) {
      const posts = await demo.listFeed();
      posts.unshift({ ...post, authorId: post.authorId || "p-6" });
      await demo.saveFeed(posts);
      if (post.isAnnouncement && post.clubId) {
        const authorId = post.authorId || "p-6";
        const [players, clubs] = await Promise.all([demo.listPlayers(), demo.listClubs()]);
        const club = clubs.find((c) => c.id === post.clubId);
        const memberIds = new Set(demoMembershipIds());
        if (club) {
          players.forEach((p) => {
            if (p.club && String(p.club).toLowerCase() === String(club.name).toLowerCase()) {
              memberIds.add(p.id);
            }
          });
        }
        memberIds.forEach((playerId) => {
          if (playerId === authorId) return;
          addDemoNotification({
            playerId,
            actorId: authorId,
            type: "club_announcement",
            title: `${post.club || "Your club"} posted an announcement`,
            body: post.title || String(post.body || "").slice(0, 160),
            linkPage: "feed.html",
            linkId: post.id
          });
        });
      }
      return post;
    }
    const pid = state.currentPlayer?.id;
    const { error } = await state.client.from("feed_posts").insert({
      id: post.id, club_id: post.clubId || null, club_name: post.club, club_badge: post.clubBadge, author_id: pid, author_name: post.author,
      is_announcement: !!post.isAnnouncement, title: post.title, body: post.body, rsvp_link: post.rsvpLink || '', embedded_meet: post.embeddedMeet
    });
    if (error) throw error;
  }

  async function toggleReaction(postId) {
    if (!isSupabase()) {
      const posts = await demo.listFeed(); const p = posts.find(x=>x.id===postId); if (!p) return;
      p.reacted=!p.reacted; p.reactCount += p.reacted?1:-1; await demo.saveFeed(posts); return;
    }
    const pid = state.currentPlayer?.id;
    const { data: existing } = await state.client.from("post_reactions").select("*").eq("post_id", postId).eq("player_id", pid).maybeSingle();
    if (existing) {
      const { error } = await state.client.from("post_reactions").delete().eq("post_id", postId).eq("player_id", pid);
      if (error) throw error;
    } else {
      const { error } = await state.client.from("post_reactions").insert({ post_id: postId, player_id: pid });
      if (error) throw error;
    }
  }

  async function addComment(postId, text) {
    if (!isSupabase()) {
      const posts = await demo.listFeed(); const p = posts.find(x=>x.id===postId); if (!p) return;
      p.comments.push({ authorId: "p-6", author: WECLUB_DATA.user.name.split(" ")[0], text }); await demo.saveFeed(posts); return;
    }
    const pid = state.currentPlayer?.id;
    const author = state.currentPlayer?.name?.split(" ")[0] || "User";
    const { error } = await state.client.from("post_comments").insert({ post_id: postId, author_id: pid, author_name: author, body: text });
    if (error) throw error;
  }

  /* ---------- Direct messages ---------- */
  async function ensureDirectThread(playerId) {
    if (!playerId) throw new Error("Pick a player first.");
    if (!isSupabase()) {
      const players = await demo.listPlayers();
      const other = players.find((p) => p.id === playerId);
      if (!other) throw new Error("Player not found.");
      const threads = await demo.listThreads();
      // Reuse an existing demo DM with this player when possible.
      let thread = threads.find(
        (t) => (t.category === "direct" || t.type === "direct") && t.title === other.name
      );
      if (!thread) {
        thread = {
          id: "dm-p-6-" + other.id,
          meetId: null,
          category: "direct",
          title: other.name,
          preview: "",
          date: "",
          unread: false,
          muted: false,
          avatarType: "person",
          avatarText: other.initials || "?",
          avatarColor: other.avatarColor || "#3b38f2",
          messages: []
        };
        threads.unshift(thread);
        await demo.saveThreads(threads);
      }
      return thread.id;
    }
    const { data, error } = await state.client.rpc("ensure_direct_thread", {
      p_other_player_id: playerId
    });
    if (error) {
      if (/could not find the function|function .* does not exist|schema cache/i.test(error.message || "")) {
        throw new Error("Run supabase/migrations/0007_features.sql in the SQL Editor, then try again.");
      }
      throw error;
    }
    return data;
  }

  /* ---------- Profile ---------- */
  async function updateProfile(input) {
    const p = input || {};
    const name = String(p.displayName || "").trim();
    if (!name) throw new Error("Display name is required.");
    const initials = makeInitials(name);
    const club = String(p.club || "").trim();
    const location = String(p.location || "").trim();
    const sports = p.sports || "Pickleball";

    if (!isSupabase()) {
      const players = await demo.listPlayers();
      const me = players.find((x) => x.id === "p-6");
      if (me) {
        me.name = name;
        me.initials = initials;
        me.club = club;
        me.location = location;
        me.sports = sports;
        await demo.savePlayers(players);
      }
      WECLUB_DATA.user.name = name;
      WECLUB_DATA.user.initials = initials;
      WECLUB_DATA.user.club = club;
      WECLUB_DATA.user.location = location;
      WECLUB_DATA.user.sports = sports;
      return { name, initials, club, location, sports };
    }

    const session = await getSession();
    if (!session) throw new Error("Not signed in");
    const { error } = await state.client
      .from("players")
      .update({ display_name: name, initials, club_name: club, location, sports })
      .eq("auth_user_id", session.user.id);
    if (error) throw error;
    state.currentPlayer = { ...(state.currentPlayer || {}), name, initials, club, location, sports };
    return state.currentPlayer;
  }

  /* ---------- My history + stats ---------- */
  function meetIsEnded(meet) {
    if (!meet) return false;
    const status = String(meet.status || "").trim().toLowerCase();
    if (status === "cancelled" || status === "canceled") return false;
    if (status === "ended") return true;
    const end = meet.endsAt ? new Date(meet.endsAt).getTime() : NaN;
    return Number.isFinite(end) && end < Date.now();
  }

  function startTime(meet) {
    const t = meet && meet.startsAt ? new Date(meet.startsAt).getTime() : NaN;
    return Number.isFinite(t) ? t : 0;
  }

  /* Every ended (not cancelled) meet the player joined or organized: the
     seeded sample history plus meets created in the app that have finished. */
  async function listMyMeetHistory() {
    if (!isSupabase()) {
      const myId = "p-6";
      const venues = await demo.listVenues();
      const seeded = (WECLUB_DATA.pastMeets || []).filter((m) => (m.participantIds || []).includes(myId));
      const live = (await demo.listMeets()).filter(
        (m) => meetIsEnded(m) && ((m.participantIds || []).includes(myId) || m.organizerId === myId)
      );
      const seen = new Set();
      return [...live.sort((a, b) => startTime(b) - startTime(a)), ...seeded]
        .filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)))
        .map((m) => attachVenue(m, venues));
    }
    const me = state.currentPlayer || (await getCurrentPlayer());
    if (!me) return [];
    const nowIso = new Date().toISOString();
    const meets = await selectMeets((sel) =>
      state.client
        .from("meets")
        .select(sel)
        .or("status.eq.ended,ends_at.lt." + nowIso)
        .neq("status", "cancelled")
        .order("starts_at", { ascending: false })
        .limit(200)
    );
    const ids = (meets || []).map((m) => m.id);
    if (!ids.length) return [];
    const { data: parts } = await state.client.from("meet_participants").select("*").in("meet_id", ids);
    const byMeet = {};
    (parts || []).forEach((p) => { (byMeet[p.meet_id] = byMeet[p.meet_id] || []).push(p); });
    return (meets || [])
      .map((m) => mapMeet(m, byMeet[m.id] || [], me.id))
      .filter((m) => (m.participantIds || []).includes(me.id) || m.organizerId === me.id);
  }

  /* Scored matches the player was in, from stored results (demo) or the DB. */
  async function myMatchRecord(history, myId) {
    let matches = [];
    if (!isSupabase()) {
      const saved = loadState("meetMatches", {});
      history.forEach((m) => { matches = matches.concat(saved[m.id] || m.matches || []); });
    } else if (history.length) {
      const ids = history.map((m) => m.id);
      const { data: ms } = await state.client.from("matches").select("*").in("meet_id", ids);
      const mids = (ms || []).map((x) => x.id);
      const { data: mps } = mids.length
        ? await state.client.from("match_players").select("*").in("match_id", mids)
        : { data: [] };
      const by = {};
      (mps || []).forEach((p) => { (by[p.match_id] = by[p.match_id] || []).push(p); });
      matches = (ms || []).map((mt) => mapMatchRow(mt, by[mt.id]));
    }
    let played = 0;
    let wins = 0;
    matches.forEach((m) => {
      if (!isScoredMatch(m)) return;
      const inA = (m.teamA || []).includes(myId);
      const inB = (m.teamB || []).includes(myId);
      if (!inA && !inB) return;
      played += 1;
      if ((inA && m.winner === "A") || (inB && m.winner === "B")) wins += 1;
    });
    return { played, wins };
  }

  async function getMyStats() {
    if (!isSupabase()) {
      const players = await demo.listPlayers();
      const me = players.find((p) => p.id === "p-6") || WECLUB_DATA.user;
      const history = await listMyMeetHistory();
      const record = await myMatchRecord(history, "p-6");
      return {
        dupr: Number(me.dupr) || 0,
        meetsPlayed: history.length,
        matchesPlayed: record.played,
        wins: record.wins,
        kudos: Object.values(me.kudos || {}).reduce((a, b) => a + b, 0)
      };
    }
    const me = state.currentPlayer;
    if (!me) return { dupr: 0, meetsPlayed: 0, matchesPlayed: 0, wins: 0, kudos: 0 };
    let history = [];
    try { history = await listMyMeetHistory(); } catch (e) { console.error(e); }
    let record = { played: 0, wins: 0 };
    try { record = await myMatchRecord(history, me.id); } catch (e) { console.error(e); }
    let kudos = 0;
    try {
      const players = await listPlayers();
      const mine = players.find((p) => p.id === me.id);
      kudos = mine ? Object.values(mine.kudos || {}).reduce((a, b) => a + b, 0) : 0;
    } catch (e) { console.error(e); }
    return {
      dupr: Number(me.dupr) || 0,
      meetsPlayed: history.length,
      matchesPlayed: record.played,
      wins: record.wins,
      kudos
    };
  }

  /* ---------- Feed ownership ---------- */
  async function deleteFeedPost(postId) {
    if (!isSupabase()) {
      const posts = await demo.listFeed();
      await demo.saveFeed(posts.filter((p) => p.id !== postId));
      return;
    }
    const { error } = await state.client.from("feed_posts").delete().eq("id", postId);
    if (error) throw error;
  }

  /* ---------- Create meet ---------- */
  async function createMeet(input) {
    const p = input || {};
    const title = String(p.title || "").trim();
    if (!title) throw new Error("Give your meet a title.");
    if (!p.date || !p.startTime) throw new Error("Pick a date and start time.");

    const schedule = parseMeetSchedule(p.date, p.startTime, p.endTime);
    const startsAt = schedule.startsAt;
    const endsAt = schedule.endsAt;

    const joinMode = ["open", "approval", "club_only"].includes(p.joinMode) ? p.joinMode : "open";
    const fee = Math.max(0, Number(p.fee) || 0);
    const max = Math.max(0, parseInt(p.maxPlayers, 10) || 0);
    const sport = p.sport || "Pickleball";
    const tag = p.tag || "Social";
    const hasClubChoice = Object.prototype.hasOwnProperty.call(p, "clubId");
    const pickedClubId = String(p.clubId || "").trim() || null;
    let pickedClub = null;
    if (pickedClubId) {
      try {
        const clubs = await listClubs();
        pickedClub = (clubs || []).find((c) => c.id === pickedClubId) || null;
      } catch (e) {
        console.error("Could not resolve the selected club", e);
      }
    }
    const club =
      (pickedClub && pickedClub.name) ||
      String(p.club || "").trim() ||
      (!hasClubChoice ? state.currentPlayer?.club : "") ||
      "WeClub Community";
    const clubId = pickedClub ? pickedClub.id : pickedClubId;
    const venue = String(p.venue || "").trim() || club;
    const location = String(p.location || "").trim() || venue;
    const description =
      String(p.description || "").trim() ||
      "Open play session. Bring your own paddle and water.";
    const logoText =
      (pickedClub && pickedClub.logoText) ||
      ((club.match(/[A-Za-z0-9]+/g) || ["R"]).slice(0, 2).map((w) => w[0]).join("").toUpperCase().slice(0, 4)) ||
      "R";
    const logoBg = (pickedClub && pickedClub.logoBg) || "#3b38f2";
    const logoColor = (pickedClub && pickedClub.logoColor) || "#ffffff";
    const dateLabel = schedule.dateLabel;
    const timeLabel = schedule.timeLabel;
    const id = "meet-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
    const myId = state.currentPlayer?.id || (isSupabase() ? null : "p-6");

    const meet = {
      id,
      clubId: clubId || null,
      club,
      logoText,
      logoBg,
      logoColor,
      title,
      description,
      sport,
      tag,
      venue,
      venueId: p.venueId || null,
      location,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt ? endsAt.toISOString() : null,
      dateId: discoverDateId(startsAt),
      dateLabel,
      time: timeLabel,
      timeGroup: schedule.timeGroup,
      groupLabel: "",
      fee,
      joined: 1,
      max,
      distance: "0km",
      status: "open",
      source: "discover",
      organizerId: myId,
      participantIds: myId ? [myId] : [],
      payments: myId ? { [myId]: "unpaid" } : {},
      joinMode,
      isJoined: true,
      isWaitlisted: false,
      createdAt: new Date().toISOString(),
      activityAt: new Date().toISOString()
    };

    if (!isSupabase()) {
      const meets = await demo.listMeets();
      meets.push(meet);
      await demo.saveMeets(meets);
      const threads = await demo.listThreads();
      if (!threads.some((t) => t.meetId === id)) {
        threads.unshift({
          id: "meet-" + id,
          meetId: id,
          category: "activity",
          title,
          preview: "You created this meet.",
          date: "Now",
          unread: false,
          muted: false,
          avatarType: "club",
          avatarText: logoText,
          avatarColor: "#3b38f2",
          messages: []
        });
        await demo.saveThreads(threads);
      }
      return meet;
    }

    const session = await getSession();
    if (!session) throw new Error("Sign in to create a meet.");
    const pid = state.currentPlayer?.id || (await ensurePlayerProfile())?.id;
    if (!pid) throw new Error("Your player profile is not ready yet.");
    meet.organizerId = pid;
    meet.participantIds = [pid];
    meet.payments = { [pid]: "unpaid" };
    meet.joinMode = joinMode;

    const insertPayload = {
      id,
      club_id: clubId || null,
      club_name: club,
      organizer_id: pid,
      title,
      description,
      sport,
      tag,
      venue,
      venue_id: p.venueId || null,
      location,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt ? endsAt.toISOString() : null,
      time_label: timeLabel,
      date_label: dateLabel,
      fee,
      max_players: max,
      distance_km: 0,
      status: "open",
      logo_text: logoText,
      logo_bg: logoBg,
      logo_color: logoColor,
      source: "discover"
    };
    if (joinMode !== "open") {
      if (joinMode === "club_only" && !clubId) throw new Error("Pick a club to make this meet club-only.");
      insertPayload.join_mode = joinMode;
    }
    let { data, error } = await state.client
      .from("meets")
      .insert(insertPayload)
      .select(MEET_SELECT)
      .single();
    if (error && venuesSchemaError(error)) {
      const fallback = { ...insertPayload };
      delete fallback.venue_id;
      const retry = await state.client
        .from("meets")
        .insert(fallback)
        .select(MEET_SELECT_BASE)
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) {
      if (/club_name/i.test(error.message || "")) {
        throw new Error("Run supabase/migrations/0007_features.sql in the SQL Editor, then try again.");
      }
      throw error;
    }

    const { error: joinErr } = await state.client.from("meet_participants").upsert({
      meet_id: id,
      player_id: pid,
      is_joined: true,
      is_waitlisted: false,
      payment_status: "unpaid"
    });
    if (joinErr) throw joinErr;
    try { await ensureMeetThread(id); } catch (e) { console.error("Meet chat not created", e); }

    const mapped = mapMeet(
      data,
      [{ meet_id: id, player_id: pid, is_joined: true, is_waitlisted: false, payment_status: "unpaid" }],
      pid
    );
    mapped.isJoined = true;
    mapped.activityAt = new Date().toISOString();
    return mapped;
  }

  /* ---------- Organizer tools ---------- */
  async function updateMeet(meetId, patch) {
    const p = patch || {};
    const title = String(p.title || "").trim();

    if (!isSupabase()) {
      const meets = await demo.listMeets();
      const m = meets.find((x) => x.id === meetId);
      if (!m) throw new Error("Meet not found. Only meets you created can be edited here.");
      if (m.organizerId !== "p-6") throw new Error("Only the organizer can edit this meet.");
      if (isCancelledStatus(m.status)) throw new Error("Cancelled meets cannot be edited.");
      if (!title) throw new Error("Give your meet a title.");

      const dateStr = p.date || (m.startsAt ? isoToDateInput(m.startsAt) : "");
      const startTime = p.startTime || (m.startsAt ? isoToTimeInput(m.startsAt) : "");
      const endTime = p.endTime !== undefined ? p.endTime : (m.endsAt ? isoToTimeInput(m.endsAt) : "");
      const schedule = parseMeetSchedule(dateStr, startTime, endTime);

      const oldMax = Math.max(0, parseInt(m.max, 10) || 0);
      m.title = title;
      m.venue = String(p.venue || "").trim() || m.venue;
      m.venueId = p.venueId || m.venueId || null;
      m.location = String(p.location || "").trim() || m.location;
      m.startsAt = schedule.startsAt.toISOString();
      m.endsAt = schedule.endsAt ? schedule.endsAt.toISOString() : null;
      m.dateId = discoverDateId(schedule.startsAt);
      m.dateLabel = schedule.dateLabel;
      m.time = schedule.timeLabel;
      m.timeGroup = schedule.timeGroup;
      if (p.fee !== undefined) m.fee = Math.max(0, Number(p.fee) || 0);
      if (p.maxPlayers !== undefined) m.max = Math.max(0, parseInt(p.maxPlayers, 10) || 0);
      m.description = String(p.description || "").trim() || m.description;
      if (p.sport) m.sport = p.sport;
      if (p.tag) m.tag = p.tag;

      // A capacity bump can free a slot for the only local waitlister.
      if (m.isWaitlisted && m.max && (m.joined || 0) < m.max) {
        m.isWaitlisted = false;
        m.isJoined = true;
        m.joined = (m.joined || 0) + 1;
        if (window.showToast) window.showToast("You were promoted from the waitlist.");
      }
      if (oldMax !== m.max && m.max === 0) m.joined = Math.max(1, m.joined || 1);

      await demo.saveMeets(meets);
      return m;
    }

    const session = await getSession();
    if (!session) throw new Error("Sign in to edit a meet.");
    const pid = state.currentPlayer?.id;
    const { data: row, error: readErr } = await state.client
      .from("meets")
      .select("*")
      .eq("id", meetId)
      .maybeSingle();
    if (readErr) throw readErr;
    if (!row) throw new Error("Meet not found.");
    if (row.organizer_id !== pid) throw new Error("Only the organizer can edit this meet.");
    if (isCancelledStatus(row.status)) throw new Error("Cancelled meets cannot be edited.");
    if (!title) throw new Error("Give your meet a title.");

    const dateStr = p.date || isoToDateInput(row.starts_at);
    const startTime = p.startTime || isoToTimeInput(row.starts_at);
    const endTime = p.endTime !== undefined ? p.endTime : (row.ends_at ? isoToTimeInput(row.ends_at) : "");
    const schedule = parseMeetSchedule(dateStr, startTime, endTime);

    const payload = {
      title,
      venue: String(p.venue || "").trim() || row.venue,
      venue_id: p.venueId !== undefined ? (p.venueId || null) : (row.venue_id || null),
      location: String(p.location || "").trim() || row.location,
      starts_at: schedule.startsAt.toISOString(),
      ends_at: schedule.endsAt ? schedule.endsAt.toISOString() : null,
      time_label: schedule.timeLabel,
      date_label: schedule.dateLabel,
      description: String(p.description || "").trim() || row.description
    };
    if (p.fee !== undefined) payload.fee = Math.max(0, Number(p.fee) || 0);
    if (p.maxPlayers !== undefined) payload.max_players = Math.max(0, parseInt(p.maxPlayers, 10) || 0);
    if (p.sport) payload.sport = p.sport;
    if (p.tag) payload.tag = p.tag;

    let { data, error } = await state.client
      .from("meets")
      .update(payload)
      .eq("id", meetId)
      .select(MEET_SELECT)
      .single();
    if (error && venuesSchemaError(error)) {
      const fallback = { ...payload };
      delete fallback.venue_id;
      const retry = await state.client
        .from("meets")
        .update(fallback)
        .eq("id", meetId)
        .select(MEET_SELECT_BASE)
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) throw error;

    const { data: parts } = await state.client.from("meet_participants").select("*").eq("meet_id", meetId);
    return mapMeet(data, parts || [], pid);
  }

  async function cancelMeet(meetId) {
    if (!isSupabase()) {
      const meets = await demo.listMeets();
      const m = meets.find((x) => x.id === meetId);
      if (!m) throw new Error("Meet not found.");
      if (m.organizerId !== "p-6") throw new Error("Only the organizer can cancel this meet.");
      if (String(m.status || "").toLowerCase() === "ended") throw new Error("An ended meet cannot be cancelled.");
      m.status = "cancelled";
      await demo.saveMeets(meets);
      return m;
    }

    const pid = state.currentPlayer?.id;
    const { data: row, error: readErr } = await state.client
      .from("meets")
      .select("id, organizer_id, status")
      .eq("id", meetId)
      .maybeSingle();
    if (readErr) throw readErr;
    if (!row) throw new Error("Meet not found.");
    if (row.organizer_id !== pid) throw new Error("Only the organizer can cancel this meet.");
    if (String(row.status || "").toLowerCase() === "ended") throw new Error("An ended meet cannot be cancelled.");

    const { error } = await state.client.from("meets").update({ status: "cancelled" }).eq("id", meetId);
    if (error) throw error;
    return { ...row, status: "cancelled" };
  }

  /* Organizer ends the meet now. Supabase does it in one RPC (status,
     end time and the "How was the meet?" notification stay consistent). */
  async function endMeet(meetId) {
    if (!isSupabase()) {
      const meets = await demo.listMeets();
      const m = meets.find((x) => x.id === meetId);
      if (!m) throw new Error("Meet not found.");
      if (m.organizerId !== "p-6") throw new Error("Only the organizer can end this meet.");
      const status = String(m.status || "").toLowerCase();
      if (status === "cancelled" || status === "canceled") throw new Error("A cancelled meet cannot be ended.");
      if (status === "ended") throw new Error("This meet has already ended.");
      const now = new Date();
      m.status = "ended";
      const end = m.endsAt ? new Date(m.endsAt) : null;
      if (!end || !Number.isFinite(end.getTime()) || end > now) m.endsAt = now.toISOString();
      await demo.saveMeets(meets);
      return m;
    }
    const { error } = await state.client.rpc("end_meet", { p_meet_id: meetId });
    if (error) throw error;
    return await getMeet(meetId);
  }

  /* Fallback for projects without pg_cron: close expired meets once per
     page load. Errors are ignored (the function may not exist yet). */
  let finalizeAsked = false;
  let remindersAsked = false;
  /* Fallback when pg_cron is not available: once per session, ask the server to
     send any reminders that are due (it is idempotent). */
  async function sendDueReminders() {
    if (!isSupabase() || remindersAsked) return;
    remindersAsked = true;
    try { await state.client.rpc("send_meet_reminders_public"); } catch (e) { /* optional */ }
  }

  async function finalizeExpiredMeets() {
    if (!isSupabase() || finalizeAsked) return;
    finalizeAsked = true;
    try { await state.client.rpc("finalize_ended_meets_public"); } catch (e) { /* optional */ }
  }

  async function addMatch(meetId, input) {
    const clean = normalizeMatch(input);
    if (!isSupabase()) {
      const meets = loadState("meets", WECLUB_DATA.meets);
      const past = (WECLUB_DATA.pastMeets || []).find((m) => m.id === meetId);
      const meet = meets.find((m) => m.id === meetId) || past;
      if (!meet) throw new Error("Meet not found.");
      if (meet.organizerId !== "p-6") throw new Error("Only the organizer can add results.");
      if (isCancelledStatus(meet.status)) throw new Error("Matches cannot be added to a cancelled meet.");
      assertMatchPlayersEligible(meet, clean);
      const saved = loadState("meetMatches", {});
      const list = saved[meetId] || (meet.matches ? meet.matches.slice() : []);
      const match = {
        id: "mt-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
        round: clean.round,
        court: clean.court,
        winner: clean.winner,
        games: clean.games,
        status: "completed",
        source: "manual",
        teamA: clean.teamA,
        teamB: clean.teamB
      };
      list.push(match);
      saved[meetId] = list;
      saveState("meetMatches", saved);
      return match;
    }

    const meet = await getMeet(meetId);
    if (!meet) throw new Error("Meet not found.");
    if (meet.organizerId !== state.currentPlayer?.id) {
      throw new Error("Only the organizer can add results.");
    }
    if (isCancelledStatus(meet.status)) {
      throw new Error("Matches cannot be added to a cancelled meet.");
    }
    assertMatchPlayersEligible(meet, clean);
    const id = "mt-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6);
    const { error } = await state.client.from("matches").insert({
      id,
      meet_id: meetId,
      round: clean.round,
      court: clean.court,
      winner: clean.winner,
      games: clean.games
    });
    if (error) throw error;

    const rows = clean.teamA
      .map((playerId) => ({ match_id: id, player_id: playerId, team: "A" }))
      .concat(clean.teamB.map((playerId) => ({ match_id: id, player_id: playerId, team: "B" })));
    const { error: playerErr } = await state.client.from("match_players").insert(rows);
    if (playerErr) {
      await state.client.from("matches").delete().eq("id", id);
      throw playerErr;
    }

    return {
      id,
      round: clean.round,
      court: clean.court,
      winner: clean.winner,
      games: clean.games,
      teamA: clean.teamA,
      teamB: clean.teamB
    };
  }

  async function updateMatch(meetId, matchId, input) {
    if (!matchId) throw new Error("Match not found.");
    const clean = normalizeMatch(input);
    if (!isSupabase()) {
      const meets = loadState("meets", WECLUB_DATA.meets);
      const past = (WECLUB_DATA.pastMeets || []).find((m) => m.id === meetId);
      const meet = meets.find((m) => m.id === meetId) || past;
      if (!meet) throw new Error("Meet not found.");
      if (meet.organizerId !== "p-6") throw new Error("Only the organizer can edit results.");
      if (isCancelledStatus(meet.status)) throw new Error("Matches cannot be edited on a cancelled meet.");
      assertMatchPlayersEligible(meet, clean);
      const saved = loadState("meetMatches", {});
      const list = (saved[meetId] || (meet.matches ? meet.matches.slice() : [])).slice();
      const idx = list.findIndex((m) => m.id === matchId);
      if (idx < 0) throw new Error("Match not found.");
      const updated = {
        id: matchId,
        round: clean.round,
        court: clean.court,
        winner: clean.winner,
        games: clean.games,
        status: "completed",
        source: list[idx].source || "manual",
        scheduleId: list[idx].scheduleId || null,
        teamA: clean.teamA,
        teamB: clean.teamB
      };
      list[idx] = updated;
      saved[meetId] = list;
      saveState("meetMatches", saved);
      return updated;
    }

    const meet = await getMeet(meetId);
    if (!meet) throw new Error("Meet not found.");
    if (meet.organizerId !== state.currentPlayer?.id) {
      throw new Error("Only the organizer can edit results.");
    }
    if (isCancelledStatus(meet.status)) {
      throw new Error("Matches cannot be edited on a cancelled meet.");
    }
    const existingMatch = (meet.matches || []).find((m) => m.id === matchId);
    if (!existingMatch) throw new Error("Match not found.");
    assertMatchPlayersEligible(meet, clean);

    const { data: oldPlayers } = await state.client
      .from("match_players")
      .select("match_id, player_id, team")
      .eq("match_id", matchId);

    const { error: matchErr } = await state.client
      .from("matches")
      .update({
        round: clean.round,
        court: clean.court,
        winner: clean.winner,
        games: clean.games
      })
      .eq("id", matchId)
      .eq("meet_id", meetId);
    if (matchErr) throw matchErr;

    const { error: delErr } = await state.client.from("match_players").delete().eq("match_id", matchId);
    if (delErr) throw delErr;

    const rows = clean.teamA
      .map((playerId) => ({ match_id: matchId, player_id: playerId, team: "A" }))
      .concat(clean.teamB.map((playerId) => ({ match_id: matchId, player_id: playerId, team: "B" })));
    const { error: insErr } = await state.client.from("match_players").insert(rows);
    if (insErr) {
      if (oldPlayers && oldPlayers.length) {
        await state.client.from("match_players").insert(oldPlayers);
      }
      await state.client
        .from("matches")
        .update({
          round: existingMatch.round,
          court: existingMatch.court,
          winner: existingMatch.winner,
          games: existingMatch.games,
          ...(existingMatch.status === "scheduled" ? { status: "scheduled" } : {})
        })
        .eq("id", matchId)
        .eq("meet_id", meetId);
      throw insErr;
    }

    return {
      id: matchId,
      round: clean.round,
      court: clean.court,
      winner: clean.winner,
      games: clean.games,
      teamA: clean.teamA,
      teamB: clean.teamB
    };
  }

  async function deleteMatch(meetId, matchId) {
    if (!isSupabase()) {
      const meets = loadState("meets", WECLUB_DATA.meets);
      const past = (WECLUB_DATA.pastMeets || []).find((m) => m.id === meetId);
      const meet = meets.find((m) => m.id === meetId) || past;
      if (!meet) throw new Error("Meet not found.");
      if (meet.organizerId !== "p-6") throw new Error("Only the organizer can delete results.");
      if (isCancelledStatus(meet.status)) throw new Error("Matches cannot be deleted on a cancelled meet.");
      const saved = loadState("meetMatches", {});
      const list = (saved[meetId] || (meet.matches ? meet.matches.slice() : [])).filter(
        (m) => m.id !== matchId
      );
      saved[meetId] = list;
      saveState("meetMatches", saved);
      return;
    }

    const meet = await getMeet(meetId);
    if (!meet) throw new Error("Meet not found.");
    if (meet.organizerId !== state.currentPlayer?.id) {
      throw new Error("Only the organizer can delete results.");
    }
    if (isCancelledStatus(meet.status)) {
      throw new Error("Matches cannot be deleted on a cancelled meet.");
    }
    const { error } = await state.client.from("matches").delete().eq("id", matchId).eq("meet_id", meetId);
    if (error) throw error;
  }

  /* ---------- Automated schedules ---------- */

  function newScheduleId() {
    return "sch-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6);
  }

  function demoMeetFor(meetId) {
    const meets = loadState("meets", WECLUB_DATA.meets);
    const past = (WECLUB_DATA.pastMeets || []).find((m) => m.id === meetId);
    return meets.find((m) => m.id === meetId) || past || null;
  }

  function friendlyScheduleError(error) {
    const msg = String((error && error.message) || "");
    if (/generate_meet_schedule/i.test(msg) && /(not find|does not exist|schema cache)/i.test(msg)) {
      return new Error("Run supabase/migrations/0018_match_generation.sql in Supabase first.");
    }
    return error;
  }

  /* rows: [{ round, court, teamA, teamB }] (no scores). mode: create | replace | append. */
  async function generateSchedule(meetId, format, config, rows, options) {
    const opts = options || {};
    const mode = opts.mode || "create";
    if (["create", "replace", "append"].indexOf(mode) < 0) throw new Error("Unknown generation mode.");
    if (["ladder", "rotating", "preset_teams", "singles"].indexOf(format) < 0) throw new Error("Choose a match format.");
    const scheduleId = opts.scheduleId || newScheduleId();

    if (!isSupabase()) {
      const meet = demoMeetFor(meetId);
      if (!meet) throw new Error("Meet not found.");
      if (meet.organizerId !== "p-6") throw new Error("Only the organizer can generate matches.");
      if (isCancelledStatus(meet.status)) throw new Error("Matches cannot be generated for a cancelled meet.");
      const clean = normalizeScheduledRows(meet, rows);
      const schedules = loadState("meetSchedules", {});
      const active = schedules[meetId] && schedules[meetId].status === "active" ? schedules[meetId] : null;
      const saved = loadState("meetMatches", {});
      let list = (saved[meetId] || (meet.matches ? meet.matches.slice() : [])).slice();

      if (mode === "create") {
        if (active && active.id === scheduleId) return { scheduleId, created: 0, removed: 0, duplicate: true };
        if (active) throw new Error("This meet already has a schedule. Regenerate it instead.");
      } else {
        if (!active) throw new Error("There is no schedule to " + mode + ".");
        if (active.format !== format) throw new Error("The existing schedule uses a different format.");
      }

      let removed = 0;
      let id = scheduleId;
      if (mode === "replace") {
        id = active.id;
        const before = list.length;
        list = list.filter(
          (m) => !(m.scheduleId === id && m.status === "scheduled" && !m.winner && !(m.games || []).length)
        );
        removed = before - list.length;
      } else if (mode === "append") {
        id = active.id;
        const own = list.filter((m) => m.scheduleId === id);
        const maxRound = own.reduce((n, m) => Math.max(n, Number(m.round) || 0), 0);
        if (Math.min.apply(null, clean.map((r) => r.round)) <= maxRound) {
          throw new Error("New rounds must come after round " + maxRound + ".");
        }
        if (own.some((m) => m.status === "scheduled")) {
          throw new Error("Record every score from the previous round before generating the next one.");
        }
      }

      clean.forEach((r, i) => {
        list.push({
          id: "mt-" + Date.now() + "-" + i + "-" + Math.random().toString(36).slice(2, 6),
          round: r.round,
          court: r.court,
          winner: null,
          games: [],
          status: "scheduled",
          source: "generated",
          scheduleId: id,
          teamA: r.teamA,
          teamB: r.teamB
        });
      });
      saved[meetId] = list;
      schedules[meetId] = { id, meetId, format, config: config || {}, status: "active", createdAt: new Date().toISOString() };
      saveState("meetMatches", saved);
      saveState("meetSchedules", schedules);
      return { scheduleId: id, created: clean.length, removed, duplicate: false };
    }

    const meet = await getMeet(meetId);
    if (!meet) throw new Error("Meet not found.");
    if (meet.organizerId !== state.currentPlayer?.id) throw new Error("Only the organizer can generate matches.");
    if (isCancelledStatus(meet.status)) throw new Error("Matches cannot be generated for a cancelled meet.");
    const clean = normalizeScheduledRows(meet, rows);
    const { data, error } = await state.client.rpc("generate_meet_schedule", {
      p_meet_id: meetId,
      p_schedule_id: scheduleId,
      p_format: format,
      p_mode: mode,
      p_config: config || {},
      p_matches: clean
    });
    if (error) throw friendlyScheduleError(error);
    const r = data || {};
    return {
      scheduleId: r.schedule_id || scheduleId,
      created: Number(r.created) || 0,
      removed: Number(r.removed) || 0,
      duplicate: !!r.duplicate
    };
  }

  /* The meet's active schedule ({ id, format, config }) or null. */
  async function getSchedule(meetId) {
    if (!isSupabase()) {
      const s = loadState("meetSchedules", {})[meetId];
      return s && s.status === "active" ? { id: s.id, format: s.format, config: s.config || {} } : null;
    }
    const { data, error } = await state.client
      .from("meet_schedules")
      .select("id, format, config, status")
      .eq("meet_id", meetId)
      .eq("status", "active")
      .maybeSingle();
    if (error) {
      // Table missing = migration 0018 not run yet: no schedule.
      if (/meet_schedules/i.test(String(error.message || "")) || error.code === "42P01") return null;
      throw error;
    }
    return data ? { id: data.id, format: data.format, config: data.config || {} } : null;
  }

  /* ---------- Notifications ---------- */
  async function listNotifications(limit = 50) {
    const cap = Math.max(1, Number(limit) || 50);
    if (!isSupabase()) {
      const list = await demo.listNotifications();
      return list
        .slice()
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
        .slice(0, cap);
    }
    const pid = state.currentPlayer?.id;
    if (!pid) return [];
    const { data, error } = await state.client
      .from("notifications")
      .select("*")
      .eq("player_id", pid)
      .order("created_at", { ascending: false })
      .limit(cap);
    if (error) throw error;
    return (data || []).map(mapNotification);
  }

  function demoNotificationRows() {
    return loadState("notifications", WECLUB_DATA.notifications);
  }

  function demoRowOwner(row) {
    return row.player_id || row.playerId || null;
  }

  function demoRowIsRead(row) {
    return row.is_read != null ? !!row.is_read : !!row.isRead;
  }

  function demoMarkRowRead(row) {
    row.isRead = true;
    if (row.is_read != null) row.is_read = true;
  }

  async function markNotificationRead(notificationId) {
    if (!isSupabase()) {
      const currentId = state.currentPlayer?.id || "p-6";
      const rows = demoNotificationRows();
      const row = rows.find((n) => {
        const owner = demoRowOwner(n);
        return String(n.id) === String(notificationId) && (!owner || owner === currentId);
      });
      if (row && !demoRowIsRead(row)) {
        demoMarkRowRead(row);
        await demo.saveNotifications(rows);
        emit("weclub:notifications-updated", { id: notificationId });
      }
      return;
    }
    const pid = state.currentPlayer?.id;
    if (!pid) return;
    const { error } = await state.client
      .from("notifications")
      .update({ is_read: true })
      .eq("id", notificationId)
      .eq("player_id", pid);
    if (error) throw error;
    emit("weclub:notifications-updated", { id: notificationId });
  }

  async function markAllNotificationsRead() {
    if (!isSupabase()) {
      const currentId = state.currentPlayer?.id || "p-6";
      const rows = demoNotificationRows();
      let changed = false;
      rows.forEach((row) => {
        const owner = demoRowOwner(row);
        if (owner && owner !== currentId) return;
        if (!demoRowIsRead(row)) {
          demoMarkRowRead(row);
          changed = true;
        }
      });
      if (changed) {
        await demo.saveNotifications(rows);
        emit("weclub:notifications-updated", { all: true });
      }
      return;
    }
    const pid = state.currentPlayer?.id;
    if (!pid) return;
    const { error } = await state.client
      .from("notifications")
      .update({ is_read: true })
      .eq("player_id", pid)
      .eq("is_read", false);
    if (error) throw error;
    emit("weclub:notifications-updated", { all: true });
  }

  /* Exact unread count. Supabase returns a head count, so it is not capped by
     the 50-row list that feeds the popover. */
  async function countUnreadNotifications() {
    if (!isSupabase()) {
      const list = await demo.listNotifications();
      return list.filter((n) => !n.isRead).length;
    }
    const pid = state.currentPlayer?.id;
    if (!pid) return 0;
    const { count, error } = await state.client
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("player_id", pid)
      .eq("is_read", false);
    if (error) throw error;
    return Number(count) || 0;
  }

  /* Delete only the current player's read notifications. Unread rows are
     never touched, and RLS enforces the player_id filter server-side. */
  async function clearReadNotifications() {
    if (!isSupabase()) {
      const currentId = state.currentPlayer?.id || "p-6";
      const rows = demoNotificationRows();
      const remaining = rows.filter((row) => {
        const owner = demoRowOwner(row);
        if (owner && owner !== currentId) return true;
        return !demoRowIsRead(row);
      });
      const removed = rows.length - remaining.length;
      if (removed) {
        await demo.saveNotifications(remaining);
        emit("weclub:notifications-updated", { cleared: removed });
      }
      return removed;
    }
    const pid = state.currentPlayer?.id;
    if (!pid) return 0;
    const { data, error } = await state.client
      .from("notifications")
      .delete()
      .eq("player_id", pid)
      .eq("is_read", true)
      .select("id");
    if (error) throw error;
    const removed = (data || []).length;
    if (removed) emit("weclub:notifications-updated", { cleared: removed });
    return removed;
  }

  function subscribeToNotifications(onChange, key) {
    if (!isSupabase()) return () => {};
    const pid = state.currentPlayer?.id;
    return subscribeChannel(key || "notifications", [
      { table: "notifications", filter: pid ? "player_id=eq." + pid : undefined }
    ], onChange);
  }

  /* ---------- Clubs & venues ---------- */
  async function listClubs() {
    if (!isSupabase()) return demo.listClubs();
    const { data, error } = await state.client.from("clubs").select("*").order("name");
    if (error) throw error;
    return (data || []).map(mapClub);
  }

  async function getClub(clubId) {
    if (!clubId) return null;
    if (!isSupabase()) {
      const club = (await demo.listClubs()).find((c) => c.id === clubId);
      if (!club) return null;
      const venues = (await demo.listVenues()).filter((v) => v.clubId === clubId);
      return { ...club, venues };
    }
    const { data, error } = await state.client
      .from("clubs")
      .select("*")
      .eq("id", clubId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const venues = await listVenues(clubId);
    return { ...mapClub(data), venues };
  }

  async function listVenues(clubId) {
    if (!isSupabase()) {
      const venues = await demo.listVenues();
      return clubId ? venues.filter((v) => v.clubId === clubId) : venues;
    }
    let query = state.client.from("venues").select("*").order("name");
    if (clubId) query = query.eq("club_id", clubId);
    const { data, error } = await query;
    if (error) throw error;
    return (data || []).map(mapVenue);
  }

  async function getVenue(venueId) {
    if (!venueId) return null;
    if (!isSupabase()) {
      const venue = (await demo.listVenues()).find((v) => v.id === venueId);
      if (!venue) return null;
      const club = (await demo.listClubs()).find((c) => c.id === venue.clubId) || null;
      return { ...venue, club };
    }
    const { data, error } = await state.client
      .from("venues")
      .select("*, clubs(*)")
      .eq("id", venueId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const mapped = mapVenue(data);
    mapped.club = data.clubs ? mapClub(data.clubs) : null;
    return mapped;
  }

  /* ---------- Club membership ---------- */
  const CLUB_MEMBERS_KEY = "clubMemberships";

  function demoMembershipIds() {
    const fallback = Array.isArray(WECLUB_DATA.user?.clubIds) ? WECLUB_DATA.user.clubIds : [];
    const ids = loadState(CLUB_MEMBERS_KEY, fallback);
    return Array.isArray(ids) ? ids.slice() : [];
  }

  function saveDemoMembershipIds(ids) {
    saveState(CLUB_MEMBERS_KEY, Array.from(new Set(ids || [])));
  }

  function clubMembersTableMissing(error) {
    const msg = String((error && error.message) || "");
    return /club_members/i.test(msg) && /(does not exist|schema cache|could not find|relation)/i.test(msg);
  }

  function missingClubMembersError() {
    return new Error("Run supabase/migrations/0013_club_members.sql in the SQL Editor, then try again.");
  }

  async function listMyClubs() {
    if (!isSupabase()) {
      const ids = new Set(demoMembershipIds());
      const clubs = await demo.listClubs();
      return clubs.filter((c) => ids.has(c.id));
    }
    const pid = state.currentPlayer?.id;
    if (!pid) return [];
    const { data, error } = await state.client
      .from("club_members")
      .select("club_id, clubs(*)")
      .eq("player_id", pid);
    if (error) {
      if (!clubMembersTableMissing(error)) throw error;
      // The membership table has not been applied yet. Fall back to the
      // player's primary club only; meet participation is not membership.
      if (!state.currentPlayer?.clubId) return [];
      const { data: club, error: clubErr } = await state.client
        .from("clubs")
        .select("*")
        .eq("id", state.currentPlayer.clubId)
        .maybeSingle();
      if (clubErr) throw clubErr;
      return club ? [mapClub(club)] : [];
    }
    return (data || [])
      .filter((row) => row.clubs)
      .map((row) => mapClub(row.clubs))
      .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }

  async function getClubMembership(clubId) {
    if (!clubId) return { isMember: false, count: 0 };
    const pid = state.currentPlayer?.id || (isSupabase() ? null : "p-6");
    if (!isSupabase()) {
      const memberships = new Set(demoMembershipIds());
      const clubs = await demo.listClubs();
      const club = clubs.find((c) => c.id === clubId);
      const players = await demo.listPlayers();
      const members = new Set();
      if (club) {
        // Demo approximation: primary-club players mirror the documented
        // Supabase backfill, and explicit memberships add everyone else.
        players.forEach((p) => {
          // The current player's demo membership is tracked explicitly, so a
          // leave action is not masked by their primary-club label.
          if (p.id === pid) return;
          if (p.club && String(p.club).toLowerCase() === String(club.name).toLowerCase()) {
            members.add(p.id);
          }
        });
      }
      const isMember = !!pid && memberships.has(clubId);
      if (isMember && pid) members.add(pid);
      return { isMember, count: members.size };
    }
    const { count, error } = await state.client
      .from("club_members")
      .select("player_id", { count: "exact", head: true })
      .eq("club_id", clubId);
    if (error) {
      if (clubMembersTableMissing(error)) throw missingClubMembersError();
      throw error;
    }
    let isMember = false;
    if (pid) {
      const { data, error: ownErr } = await state.client
        .from("club_members")
        .select("player_id")
        .eq("club_id", clubId)
        .eq("player_id", pid)
        .maybeSingle();
      if (ownErr) {
        if (clubMembersTableMissing(ownErr)) throw missingClubMembersError();
        throw ownErr;
      }
      isMember = !!data;
    }
    return { isMember, count: Number(count) || 0 };
  }

  async function joinClub(clubId) {
    if (!clubId) throw new Error("Pick a club first.");
    if (!isSupabase()) {
      const ids = demoMembershipIds();
      if (!ids.includes(clubId)) {
        ids.push(clubId);
        saveDemoMembershipIds(ids);
        emit("weclub:clubs-updated", { clubId, joined: true });
      }
      return { joined: true };
    }
    const pid = state.currentPlayer?.id;
    if (!pid) throw new Error("Sign in to join a club.");
    const { error } = await state.client
      .from("club_members")
      .insert({ club_id: clubId, player_id: pid });
    if (error) {
      if (error.code === "23505") return { joined: true };
      if (clubMembersTableMissing(error)) throw missingClubMembersError();
      throw error;
    }
    emit("weclub:clubs-updated", { clubId, joined: true });
    return { joined: true };
  }

  /* Starts a club: the creator owns it and is its first member. Supabase
     does this in the create_club function (migration 0020). */
  const CLUB_COLORS = ["#3b38f2", "#0f766e", "#b45309", "#be185d", "#7c3aed", "#0369a1"];

  function cleanClubInput(input) {
    const p = input || {};
    const name = String(p.name || "").trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 40) throw new Error("Club name must be 2 to 40 characters.");
    return {
      name,
      city: String(p.city || "").trim().slice(0, 80),
      description: String(p.description || "").trim().slice(0, 400)
    };
  }

  async function createClub(input) {
    const clean = cleanClubInput(input);
    if (!isSupabase()) {
      const existing = await demo.listClubs();
      if (existing.some((c) => String(c.name).trim().toLowerCase() === clean.name.toLowerCase())) {
        throw new Error("A club with that name already exists.");
      }
      const id = "c-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      const logoText = (clean.name.replace(/[^A-Za-z0-9]/g, "").slice(0, 4) || clean.name.slice(0, 1)).toUpperCase();
      const club = {
        id,
        name: clean.name,
        logoText,
        logoBg: CLUB_COLORS[Math.abs(Array.from(id).reduce((a, c) => a + c.charCodeAt(0), 0)) % CLUB_COLORS.length],
        logoColor: "#ffffff",
        description: clean.description,
        location: "",
        city: clean.city,
        ownerId: "p-6"
      };
      const custom = loadState("customClubs", []);
      custom.push(club);
      saveState("customClubs", custom);
      saveDemoMembershipIds([...demoMembershipIds(), id]);
      emit("weclub:clubs-updated", { clubId: id, joined: true });
      return mapClub(club);
    }
    const pid = state.currentPlayer?.id;
    if (!pid) throw new Error("Sign in to create a club.");
    const { data, error } = await state.client.rpc("create_club", {
      p_name: clean.name,
      p_city: clean.city,
      p_description: clean.description
    });
    if (error) {
      if (/create_club/i.test(String(error.message || "")) && /(does not exist|schema cache|could not find)/i.test(String(error.message || ""))) {
        throw new Error("Run supabase/migrations/0020_chat_actions.sql in the SQL Editor, then try again.");
      }
      throw error;
    }
    const row = Array.isArray(data) ? data[0] : data;
    emit("weclub:clubs-updated", { clubId: row && row.id, joined: true });
    return mapClub(row);
  }

  async function leaveClub(clubId) {
    if (!clubId) throw new Error("Pick a club first.");
    if (!isSupabase()) {
      const ids = demoMembershipIds();
      const next = ids.filter((id) => id !== clubId);
      if (next.length !== ids.length) {
        saveDemoMembershipIds(next);
        emit("weclub:clubs-updated", { clubId, joined: false });
      }
      return { joined: false };
    }
    const pid = state.currentPlayer?.id;
    if (!pid) throw new Error("Sign in to leave a club.");
    const { error } = await state.client
      .from("club_members")
      .delete()
      .eq("club_id", clubId)
      .eq("player_id", pid);
    if (error) {
      if (clubMembersTableMissing(error)) throw missingClubMembersError();
      throw error;
    }
    emit("weclub:clubs-updated", { clubId, joined: false });
    return { joined: false };
  }

  window.DB = {
    state, isSupabase, getSession, getCurrentPlayer, ensurePlayerProfile, signIn, signUp, signOut,
    resendVerification, requestPasswordReset, updatePassword, authRedirectUrl,
    listPlayers, listDiscoverMeets, listPastMeets, getMeet, ensureMeetThread,
    directThreadIdentity, getPlayerProfile, getMyProfile, getRelationship, listFriends, listFriendRequests, sendFriendRequest, respondFriendRequest, removeFriend, inviteToMeet, blockPlayer, unblockPlayer, listBlocked, reportTarget, isAdmin, listReportsAdmin, adminActionReport, REPORT_REASONS, updateMyProfile, updateMyAvatar, saveMySport, removeMySport, touchLastActive,
    listThreads, getThreadMessages, sendThreadMessage, markThreadRead,
    setMeetPayment, toggleKudos, getKudosForMeet, joinMeet,
    listFeed, createFeedPost, toggleReaction, addComment, deleteFeedPost,
    ensureDirectThread, updateProfile, getMyStats, listMyMeetHistory, createClub, setThreadMuted, setThreadArchived, reactToMessage, deleteMessageForMe, deleteMessageForEveryone, createMeet, uploadChatImage,
    updateMeet, cancelMeet, endMeet, finalizeExpiredMeets, sendDueReminders, listJoinRequests, respondJoinRequest, announceToMeet, addMatch, updateMatch, deleteMatch, generateSchedule, getSchedule, isScoredMatch, mapMatchRow,
    listClubs, getClub, listVenues, getVenue, listMyClubs,
    getClubMembership, joinClub, leaveClub,
    listNotifications, markNotificationRead, markAllNotificationsRead,
    countUnreadNotifications, clearReadNotifications,
    subscribeToInbox, subscribeToThread, subscribeToFeed, subscribeToMeet, subscribeToDiscover,
    subscribeToNotifications,
    unsubscribeChannel, unsubscribeAll,
    on: (name, fn) => document.addEventListener(name, fn),
    emit
  };
})();
