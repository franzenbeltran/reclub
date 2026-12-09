/* =========================================================
   Reclub Web App - Data layer
   - Demo mode: localStorage via existing helpers
   - Supabase mode: Postgres/Auth when configured
   ========================================================= */
(function () {
  "use strict";

  const cfg = window.RECLUB_SUPABASE || {};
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

  function emit(name, detail) {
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
    let channel = state.client.channel("reclub-" + key);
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
      { table: "threads" },
      { table: "thread_members" }
    ], onChange);
  }

  function subscribeToThread(threadId, onChange, key) {
    if (!threadId) return () => {};
    return subscribeChannel(key || "thread:" + threadId, [
      { table: "messages", event: "INSERT", filter: "thread_id=eq." + threadId }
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
    const dateSpan = (RECLUB_DATA.discoverDates || []).length || 14;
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
      gender: row.gender || "",
      ageGroup: row.age_group || "",
      lastActiveAt: row.last_active_at || null,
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
      isWaitlisted: !!(my && my.is_waitlisted)
    };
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
      return { id: "p-6", name: RECLUB_DATA.user.name, initials: RECLUB_DATA.user.initials, club: "", location: RECLUB_DATA.user.location, sports: "Pickleball" };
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
    emit("reclub:auth-changed", { session: state.session, player: state.currentPlayer });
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
      emit("reclub:auth-changed", { session: state.session, player: state.currentPlayer });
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
    emit("reclub:auth-changed", { session: null, player: null });
  }

  /* ---------- Demo wrappers ---------- */
  const demo = {
    async listPlayers() { return loadState("players", RECLUB_DATA.players); },
    async savePlayers(players) { saveState("players", players); return players; },
    async listMeets() { return loadState("meets", RECLUB_DATA.meets); },
    async saveMeets(meets) { saveState("meets", meets); return meets; },
    async listPastMeets() { return RECLUB_DATA.pastMeets || []; },
    async listThreads() { return loadState("inboxThreads", RECLUB_DATA.inboxThreads); },
    async saveThreads(threads) { saveState("inboxThreads", threads); return threads; },
    async listFeed() { return loadState("feedPosts", RECLUB_DATA.feedPosts); },
    async saveFeed(posts) { saveState("feedPosts", posts); return posts; },
    async listClubs() { return (RECLUB_DATA.clubs || []).map(mapClub); },
    async listVenues() { return (RECLUB_DATA.venues || []).map(mapVenue); },
    async listNotifications() {
      const currentId = state.currentPlayer?.id || "p-6";
      return loadState("notifications", RECLUB_DATA.notifications)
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
    const list = loadState("notifications", RECLUB_DATA.notifications);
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
    emit("reclub:notifications-updated", { id: notification.id });
    return notification;
  }

  /* ---------- Supabase reads ---------- */
  async function listPlayers() {
    if (!isSupabase()) return demo.listPlayers();
    const { data: players, error } = await state.client.from("players").select("*").order("display_name");
    if (error) throw error;
    const { data: kudosRows } = await state.client.from("kudos").select("player_id,category");
    const counts = {};
    (kudosRows || []).forEach((k) => {
      counts[k.player_id] = counts[k.player_id] || {};
      counts[k.player_id][k.category] = (counts[k.player_id][k.category] || 0) + 1;
    });
    return (players || []).map((p) => mapPlayer(p, counts[p.id] || {}));
  }

  /* ---------- Player profile ---------- */
  function playerSportsTableMissing(error) {
    const msg = String((error && error.message) || "");
    return /player_sports/i.test(msg) && /(does not exist|schema cache|could not find|relation)/i.test(msg);
  }

  function normalizeSportRows(rows, fallbackSports) {
    let list = (rows || [])
      .map((s) => ({
        sport: String(s.sport_name || "").trim(),
        duprStatus: s.dupr_status || "not_connected",
        skillLevel: s.skill_level || ""
      }))
      .filter((s) => s.sport);
    if (!list.length && fallbackSports) {
      list = String(fallbackSports)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((sport) => ({ sport, duprStatus: "not_connected", skillLevel: "" }));
    }
    return list;
  }

  async function getPlayerProfile(playerId) {
    if (!isSupabase() || !playerId) return null;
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
    } else if (!playerSportsTableMissing(sportsRes.error)) {
      throw sportsRes.error;
    } else {
      sports = normalizeSportRows([], player.sports);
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

  /* Best-effort presence ping for the active dot on profile pages. Throttled
     per player so normal browsing does not rewrite the row on every page. */
  async function touchLastActive() {
    if (!isSupabase()) return;
    const me = state.currentPlayer;
    if (!me || !me.id) return;
    const key = "reclub_v3_lastActivePing:" + me.id;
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
      return meets
        .filter((m) => (m.status || "open") !== "cancelled")
        .map((m) => attachVenue(m, venues));
    }
    const meets = await selectMeets((sel) =>
      state.client.from("meets").select(sel).in("source", ["discover"]).order("starts_at")
    );
    const ids = (meets || []).map((m) => m.id);
    const { data: parts } = await state.client.from("meet_participants").select("*").in("meet_id", ids.length ? ids : ["__none__"]);
    const byMeet = {};
    (parts || []).forEach((p) => { (byMeet[p.meet_id] = byMeet[p.meet_id] || []).push(p); });
    const mapped = (meets || [])
      .map((m) => mapMeet(m, byMeet[m.id] || [], state.currentPlayer?.id))
      // Past or cancelled meets do not belong in the upcoming discover list.
      .filter((m) => m.dateId !== "past" && m.status !== "cancelled");
    // compute group labels by timeGroup within date
    const groups = {};
    mapped.forEach((m) => { const k = m.dateId + "|" + m.timeGroup; groups[k] = (groups[k] || 0) + 1; });
    mapped.forEach((m) => { m.groupLabel = groups[m.dateId + "|" + m.timeGroup] + " meets"; });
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
        matches: (matchesByMeet[m.id] || []).map((mt) => {
          const mps = mpByMatch[mt.id] || [];
          return {
            id: mt.id, round: mt.round, court: mt.court, winner: mt.winner, games: mt.games || [],
            teamA: mps.filter(x=>x.team==="A").map(x=>x.player_id),
            teamB: mps.filter(x=>x.team==="B").map(x=>x.player_id)
          };
        })
      };
    });
  }

  async function getMeet(meetId) {
    if (!isSupabase()) {
      const past = (RECLUB_DATA.pastMeets || []).find((m) => m.id === meetId);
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
    const { data: parts } = await state.client.from("meet_participants").select("*").eq("meet_id", meetId);
    const { data: ms } = await state.client.from("matches").select("*").eq("meet_id", meetId).order("round");
    const ids = (ms || []).map((x) => x.id);
    const { data: mps } = ids.length
      ? await state.client.from("match_players").select("*").in("match_id", ids)
      : { data: [] };
    const by = {};
    (mps || []).forEach((p) => {
      (by[p.match_id] = by[p.match_id] || []).push(p);
    });
    const matchRows = (ms || []).map((mt) => ({
      id: mt.id,
      round: mt.round,
      court: mt.court,
      winner: mt.winner,
      games: mt.games || [],
      teamA: (by[mt.id] || []).filter((x) => x.team === "A").map((x) => x.player_id),
      teamB: (by[mt.id] || []).filter((x) => x.team === "B").map((x) => x.player_id)
    }));
    const mapped = mapMeet(m, parts || [], state.currentPlayer?.id);
    mapped.participantIds = (parts || []).filter((p) => p.is_joined && !p.is_waitlisted).map((p) => p.player_id);
    mapped.payments = Object.fromEntries((parts || []).map((p) => [p.player_id, p.payment_status || "unpaid"]));
    mapped.matches = matchRows;
    return mapped;
  }

  /* Create (or join) the chat thread for a meet. Returns the thread id. */
  async function ensureMeetThread(meetId) {
    if (!isSupabase()) return null;
    const { data, error } = await state.client.rpc("ensure_meet_thread", { p_meet_id: meetId });
    if (error) throw error;
    return data || null;
  }

  async function listThreads() {
    if (!isSupabase()) return demo.listThreads();
    const pid = state.currentPlayer?.id;
    if (!pid) return [];
    const { data: members, error: me } = await state.client.from("thread_members").select("*, threads(*)").eq("player_id", pid);
    if (me) throw me;
    const threadIds = (members||[]).map(m=>m.thread_id);
    const { data: msgs } = threadIds.length ? await state.client.from("messages").select("*").in("thread_id", threadIds).order("created_at", { ascending: false }) : { data: [] };
    const { data: threadMembers } = threadIds.length
      ? await state.client.from("thread_members").select("thread_id,player_id").in("thread_id", threadIds)
      : { data: [] };
    const otherByThread = {};
    (threadMembers || []).forEach((m) => {
      if (m.player_id !== pid) otherByThread[m.thread_id] = m.player_id;
    });
    const lastBy = {};
    (msgs||[]).forEach(msg => { if (!lastBy[msg.thread_id]) lastBy[msg.thread_id] = msg; });
    const rows = (members||[]).filter(m => m.threads).map(m => {
      const t = m.threads;
      const last = lastBy[t.id];
      return {
        id: t.id,
        title: t.title,
        meetId: t.meet_id,
        preview: last ? ((last.sender_id === pid ? "You: " : "") + last.body) : "",
        date: last ? formatRelative(last.created_at) : "",
        lastAt: last ? last.created_at : t.created_at,
        category: t.type === "club" ? "clubs" : t.type,
        unread: !!m.unread,
        muted: !!m.muted,
        otherPlayerId: t.type === "direct" ? otherByThread[t.id] || null : null,
        avatarType: t.avatar_type,
        avatarText: t.avatar_text,
        avatarColor: t.avatar_color,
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

  async function getThreadMessages(threadId) {
    if (!isSupabase()) {
      const threads = await demo.listThreads();
      const t = threads.find(x=>x.id===threadId);
      return t ? t.messages || [] : [];
    }
    const { data, error } = await state.client.from("messages").select("*").eq("thread_id", threadId).order("created_at", { ascending: true });
    if (error) throw error;
    const pid = state.currentPlayer?.id;
    return (data||[]).map(m => ({ sender: m.sender_id === pid ? "outgoing" : "incoming", text: m.body, at: m.created_at, senderId: m.sender_id }));
  }

  async function sendThreadMessage(threadId, text) {
    const body = String(text || "").trim();
    if (!body) throw new Error("Message cannot be empty.");
    if (!isSupabase()) {
      const threads = await demo.listThreads();
      const t = threads.find(x=>x.id===threadId);
      if (!t) return;
      t.messages.push({ sender: "outgoing", text: body });
      t.preview = "You: " + body; t.date = "Now";
      await demo.saveThreads(threads);
      emit("reclub:inbox-updated");
      return;
    }
    const pid = state.currentPlayer?.id;
    if (!pid) throw new Error("Sign in to send messages.");
    const { error } = await state.client.from("messages").insert({ thread_id: threadId, sender_id: pid, body });
    if (error) throw error;
    await state.client.from("thread_members").update({ unread: false, last_read_at: new Date().toISOString() }).eq("thread_id", threadId).eq("player_id", pid);
    emit("reclub:inbox-updated");
  }

  async function markThreadRead(threadId) {
    if (!isSupabase()) {
      const threads = await demo.listThreads(); const t = threads.find(x=>x.id===threadId);
      if (t) { t.unread = false; await demo.saveThreads(threads); emit("reclub:inbox-updated"); }
      return;
    }
    const pid = state.currentPlayer?.id;
    if (!pid) return;
    await state.client.from("thread_members").update({ unread: false, last_read_at: new Date().toISOString() }).eq("thread_id", threadId).eq("player_id", pid);
    emit("reclub:inbox-updated");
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

  async function toggleKudos(meetId, playerId, category) {
    if (!isSupabase()) {
      const log = loadState("kudosLog", []);
      const players = loadState("players", RECLUB_DATA.players);
      const p = players.find(x=>x.id===playerId); if (!p) return;
      if (playerId === "p-6") throw new Error("You cannot give kudos to yourself.");
      const idx = log.findIndex(e=>e.meetId===meetId && e.playerId===playerId && e.stat===category);
      if (idx >= 0) {
        if (log[idx].by && log[idx].by !== "p-6") {
          throw new Error("Only the player who gave this kudos can undo it.");
        }
        log.splice(idx,1);
        p.kudos[category]=Math.max(0,(p.kudos[category]||0)-1);
      } else {
        log.push({ meetId, playerId, stat: category, by: "p-6", at: new Date().toISOString() });
        p.kudos[category]=(p.kudos[category]||0)+1;
      }
      saveState("players", players); saveState("kudosLog", log);
      return;
    }
    const pid = state.currentPlayer?.id;
    if (!pid) throw new Error("Sign in to give kudos.");
    if (playerId === pid) throw new Error("You cannot give kudos to yourself.");
    // one total across all users: check existence
    const { data: existing, error: readErr } = await state.client
      .from("kudos")
      .select("id, given_by")
      .eq("meet_id", meetId)
      .eq("player_id", playerId)
      .eq("category", category)
      .maybeSingle();
    if (readErr) throw readErr;
    if (existing) {
      if (existing.given_by !== pid) {
        throw new Error("Only the player who gave this kudos can undo it.");
      }
      const { data: deleted, error } = await state.client
        .from("kudos")
        .delete()
        .eq("id", existing.id)
        .eq("given_by", pid)
        .select("id");
      if (error) throw error;
      if (!deleted || !deleted.length) {
        throw new Error("Only the player who gave this kudos can undo it.");
      }
    } else {
      const { error } = await state.client
        .from("kudos")
        .insert({ meet_id: meetId, player_id: playerId, category, given_by: pid });
      if (error) {
        if (error.code === "23505") {
          throw new Error("Someone already gave kudos for this category in this meet.");
        }
        if (error.code === "42501" || /row-level security/i.test(error.message || "")) {
          throw new Error("Only joined participants or the organizer of an active meet can give kudos.");
        }
        throw error;
      }
    }
  }

  async function getKudosForMeet(meetId) {
    if (!isSupabase()) return loadState("kudosLog", []).filter(e=>e.meetId===meetId);
    const { data, error } = await state.client.from("kudos").select("*").eq("meet_id", meetId);
    if (error) throw error;
    return (data||[]).map(k => ({ meetId: k.meet_id, playerId: k.player_id, stat: k.category, by: k.given_by }));
  }

  async function joinMeet(meetId) {
    if (!isSupabase()) {
      const meets = await demo.listMeets(); const m = meets.find(x=>x.id===meetId); if (!m) return;
      if (isCancelledStatus(m.status) || String(m.status || "").toLowerCase() === "ended") {
        throw new Error("This meet is closed and cannot be joined or left.");
      }
      const wasIn = !!(m.isJoined || m.isWaitlisted);
      if (m.isJoined) { m.isJoined=false; m.joined=Math.max(0,m.joined-1); }
      else if (m.max && m.joined >= m.max) { m.isWaitlisted = !m.isWaitlisted; }
      else { m.isJoined=true; m.isWaitlisted=false; m.joined += 1; }
      await demo.saveMeets(meets);
      const nowIn = !!(m.isJoined || m.isWaitlisted);
      if (wasIn !== nowIn || (!wasIn && nowIn)) {
        const actor = state.currentPlayer || RECLUB_DATA.user;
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
      comments: (cBy[p.id]||[]).map(c=>({ author: c.author_name, text: c.body }))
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
      p.comments.push({ author: RECLUB_DATA.user.name.split(" ")[0], text }); await demo.saveFeed(posts); return;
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
      RECLUB_DATA.user.name = name;
      RECLUB_DATA.user.initials = initials;
      RECLUB_DATA.user.club = club;
      RECLUB_DATA.user.location = location;
      RECLUB_DATA.user.sports = sports;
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

  async function getMyStats() {
    if (!isSupabase()) {
      const players = await demo.listPlayers();
      const me = players.find((p) => p.id === "p-6") || RECLUB_DATA.user;
      const past = RECLUB_DATA.pastMeets || [];
      return {
        dupr: Number(me.dupr) || 0,
        meetsPlayed: past.filter((m) => (m.participantIds || []).includes("p-6")).length,
        kudos: Object.values(me.kudos || {}).reduce((a, b) => a + b, 0)
      };
    }
    const me = state.currentPlayer;
    if (!me) return { dupr: 0, meetsPlayed: 0, kudos: 0 };
    let past = [];
    try { past = await listPastMeets(); } catch (e) { console.error(e); }
    let kudos = 0;
    try {
      const players = await listPlayers();
      const mine = players.find((p) => p.id === me.id);
      kudos = mine ? Object.values(mine.kudos || {}).reduce((a, b) => a + b, 0) : 0;
    } catch (e) { console.error(e); }
    return {
      dupr: Number(me.dupr) || 0,
      meetsPlayed: past.filter((m) => (m.participantIds || []).includes(me.id)).length,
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
      "Reclub Community";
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
      isJoined: true,
      isWaitlisted: false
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

    const { error } = await state.client.from("meets").update({ status: "cancelled" }).eq("id", meetId);
    if (error) throw error;
    return { ...row, status: "cancelled" };
  }

  async function addMatch(meetId, input) {
    const clean = normalizeMatch(input);
    if (!isSupabase()) {
      const meets = loadState("meets", RECLUB_DATA.meets);
      const past = (RECLUB_DATA.pastMeets || []).find((m) => m.id === meetId);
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
      const meets = loadState("meets", RECLUB_DATA.meets);
      const past = (RECLUB_DATA.pastMeets || []).find((m) => m.id === meetId);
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
          games: existingMatch.games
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
      const meets = loadState("meets", RECLUB_DATA.meets);
      const past = (RECLUB_DATA.pastMeets || []).find((m) => m.id === meetId);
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
    return loadState("notifications", RECLUB_DATA.notifications);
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
        emit("reclub:notifications-updated", { id: notificationId });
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
    emit("reclub:notifications-updated", { id: notificationId });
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
        emit("reclub:notifications-updated", { all: true });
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
    emit("reclub:notifications-updated", { all: true });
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
        emit("reclub:notifications-updated", { cleared: removed });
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
    if (removed) emit("reclub:notifications-updated", { cleared: removed });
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
    const fallback = Array.isArray(RECLUB_DATA.user?.clubIds) ? RECLUB_DATA.user.clubIds : [];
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
        emit("reclub:clubs-updated", { clubId, joined: true });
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
    emit("reclub:clubs-updated", { clubId, joined: true });
    return { joined: true };
  }

  async function leaveClub(clubId) {
    if (!clubId) throw new Error("Pick a club first.");
    if (!isSupabase()) {
      const ids = demoMembershipIds();
      const next = ids.filter((id) => id !== clubId);
      if (next.length !== ids.length) {
        saveDemoMembershipIds(next);
        emit("reclub:clubs-updated", { clubId, joined: false });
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
    emit("reclub:clubs-updated", { clubId, joined: false });
    return { joined: false };
  }

  window.DB = {
    state, isSupabase, getSession, getCurrentPlayer, ensurePlayerProfile, signIn, signUp, signOut,
    resendVerification, requestPasswordReset, updatePassword, authRedirectUrl,
    listPlayers, listDiscoverMeets, listPastMeets, getMeet, ensureMeetThread,
    getPlayerProfile, touchLastActive,
    listThreads, getThreadMessages, sendThreadMessage, markThreadRead,
    setMeetPayment, toggleKudos, getKudosForMeet, joinMeet,
    listFeed, createFeedPost, toggleReaction, addComment, deleteFeedPost,
    ensureDirectThread, updateProfile, getMyStats, createMeet,
    updateMeet, cancelMeet, addMatch, updateMatch, deleteMatch,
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
