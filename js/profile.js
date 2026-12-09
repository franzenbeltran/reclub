/* =========================================================
   WeClub Web App - Player profile view
   Reads ?id=<playerId>, loads the profile + sports + clubs from
   Supabase through window.DB, and renders the profile page.
   ========================================================= */

(function () {
  "use strict";

  const ACTIVE_WINDOW_MS = 10 * 60 * 1000;
  const BOOKMARK_PREFIX = "weclub_profile_bookmark:";

  const ICONS = {
    paddle: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="9.5" cy="9.5" rx="6.5" ry="7" transform="rotate(-20 9.5 9.5)"/><path d="m13.5 15.5 3 4.5a1.4 1.4 0 0 0 2.4-1.4l-3.2-4.2"/><circle cx="8" cy="8" r=".7" fill="currentColor" stroke="none"/><circle cx="11.2" cy="8.4" r=".7" fill="currentColor" stroke="none"/><circle cx="9.6" cy="11.4" r=".7" fill="currentColor" stroke="none"/></svg>`,
    shoe: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 15.5h18l-1.6-4.2-4.4-.8-3.2 1.8-4.6-4.3L3 9.6v5.9Z"/><path d="M3 15.5V19h18v-3.5"/><path d="m9 5 1.5 1.5M12 4l1.5 1.5"/></svg>`,
    ball: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4a10 10 0 0 0 0 16M4 12h16"/></svg>`,
    chevron: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>`,
    bookmark: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 4h12v17l-6-4.2L6 21V4Z"/></svg>`,
    dots: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>`,
    male: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="14" r="5"/><path d="m14 10 5-5M15 5h4v4"/></svg>`,
    female: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="9" r="5"/><path d="M12 14v7M9 18h6"/></svg>`,
    neutral: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="10" r="5"/><path d="M12 15v6M9 18h6M17 5l3-3"/></svg>`,
    addFriend: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M18 8v6M15 11h6"/></svg>`,
    invite: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21 3-7 18-3.5-7.5L3 10 21 3Z"/><path d="M21 3 10.5 13.5"/></svg>`,
    chat: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5A8.4 8.4 0 0 1 12 20a9.4 9.4 0 0 1-3.8-.8L3 21l1.5-4.7A8.5 8.5 0 1 1 21 11.5Z"/></svg>`
  };

  let topbarBound = false;

  /* ---------------- pure helpers (also used by tests) ---------------- */

  function titleCase(value) {
    return String(value == null ? "" : value)
      .trim()
      .replace(/\s+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function slugify(value) {
    return String(value == null ? "" : value)
      .trim()
      .replace(/^@+/, "")
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "_")
      .replace(/^[_\-.]+|[_\-.]+$/g, "");
  }

  function handleFor(profile) {
    const raw = profile && (profile.username || profile.name);
    const slug = slugify(raw);
    return slug ? "@" + slug : "";
  }

  function normalizeGender(value) {
    const v = String(value == null ? "" : value).trim().toLowerCase();
    if (!v) return "";
    if (v === "m" || v === "male" || v === "man" || v === "boy") return "Male";
    if (v === "f" || v === "female" || v === "woman" || v === "girl") return "Female";
    if (v === "nb" || v === "nonbinary" || v === "non-binary" || v === "non binary") return "Non-binary";
    return titleCase(v);
  }

  function isActive(lastActiveAt, nowMs) {
    if (!lastActiveAt) return false;
    const t = new Date(lastActiveAt).getTime();
    if (!Number.isFinite(t)) return false;
    const now = nowMs == null ? Date.now() : nowMs;
    return now - t <= ACTIVE_WINDOW_MS;
  }

  function sportKind(name) {
    const k = String(name == null ? "" : name).toLowerCase();
    if (k.includes("pickle")) return "pickleball";
    if (k.includes("run")) return "running";
    return "other";
  }

  function sportsFor(profile) {
    const rows = profile && Array.isArray(profile.sportsList)
      ? profile.sportsList.filter((s) => s && String(s.sport || "").trim())
      : [];
    if (rows.length) return rows;
    return String((profile && profile.sports) || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((sport) => ({ sport, duprStatus: "not_connected", skillLevel: "" }));
  }

  const STAT_ROWS = [
    { key: "driving", label: "Drive" },
    { key: "serve", label: "Serve" },
    { key: "dinking", label: "Defence" }
  ];

  function statsFor(profile) {
    const kudos = (profile && profile.kudos) || {};
    return STAT_ROWS.map((row) => ({
      key: row.key,
      label: row.label,
      value: Math.max(0, Math.floor(Number(kudos[row.key]) || 0))
    }));
  }

  function duprText(profile, sport) {
    const dupr = Number(profile && profile.dupr) || 0;
    if (dupr > 0) return "DUPR: " + dupr.toFixed(2);
    const status = String((sport && sport.duprStatus) || "").toLowerCase();
    if (status === "connected") return "DUPR: Connected";
    return "DUPR: Not connected";
  }

  function safeImageUrl(value) {
    const v = String(value == null ? "" : value).trim();
    if (/^https?:\/\//i.test(v)) return escapeHtml(v);
    if (/^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i.test(v)) return v;
    return "";
  }

  /* ---------------- markup ---------------- */

  function avatarHtml(profile, active) {
    const imageUrl = safeImageUrl(profile.avatarUrl);
    const inner = imageUrl
      ? `<img class="profile-avatar-img" src="${imageUrl}" alt="${escapeHtml(profile.name || "Player")}" loading="lazy" />`
      : `<span class="profile-avatar-initials">${escapeHtml(profile.initials || "?")}</span>`;
    const style = imageUrl ? "" : ` style="background:${safeColor(profile.avatarColor, "#3b38f2")};"`;
    return `<div class="profile-avatar"${style}>
      ${inner}
      ${active ? `<span class="profile-active-dot" role="img" aria-label="Active now" title="Active now"></span>` : ""}
    </div>`;
  }

  function genderIcon(label) {
    if (label === "Male") return ICONS.male;
    if (label === "Female") return ICONS.female;
    if (label) return ICONS.neutral;
    return "";
  }

  function headerHtml(profile, isSelf, rel) {
    const active = isActive(profile.lastActiveAt);
    const handle = handleFor(profile);
    const gender = normalizeGender(profile.gender);
    const age = profile.ageGroup ? titleCase(profile.ageGroup) : "";
    const metaParts = [gender, age].filter(Boolean);
    const metaIcon = genderIcon(gender);
    const friendLabel = { none: "Add friend", outgoing: "Requested", incoming: "Accept request", friends: "Friends" }[(rel && rel.friend) || "none"];
    const actions = isSelf
      ? ""
      : rel && rel.blocked
        ? `<div class="profile-blocked" role="status">
            <span>You blocked this player.</span>
            <button type="button" class="profile-action" data-profile-action="unblock"><span>Unblock</span></button>
          </div>`
        : `<div class="profile-actions" role="group" aria-label="Profile actions">
          <button type="button" class="profile-action${rel && rel.friend === "friends" ? " is-on" : ""}" data-profile-action="friend">${ICONS.addFriend}<span>${friendLabel}</span></button>
          <button type="button" class="profile-action" data-profile-action="invite">${ICONS.invite}<span>Invite</span></button>
          <button type="button" class="profile-action" data-profile-action="chat">${ICONS.chat}<span>Chat</span></button>
        </div>`;
    return `<header class="profile-hero">
      ${avatarHtml(profile, active)}
      <h1 class="profile-name">${escapeHtml(profile.name || "Player")}</h1>
      ${handle ? `<p class="profile-handle">${escapeHtml(handle)}</p>` : ""}
      ${metaParts.length ? `<p class="profile-meta">${metaIcon ? `<span class="profile-gender-icon" aria-hidden="true">${metaIcon}</span>` : ""}<span>${escapeHtml(metaParts.join(" • "))}</span></p>` : ""}
      ${actions}
    </header>`;
  }

  function sportCardHtml(sport, profile) {
    const kind = sportKind(sport.sport);
    const icon = kind === "running" ? ICONS.shoe : kind === "pickleball" ? ICONS.paddle : ICONS.ball;
    let sub = "";
    if (kind === "pickleball") {
      sub = `<p class="sport-card-sub">${escapeHtml(duprText(profile, sport))}</p>`;
    } else if (sport.skillLevel) {
      sub = `<p class="sport-card-sub">${escapeHtml(sport.skillLevel)}</p>`;
    }
    const pills = kind === "pickleball"
      ? `<div class="profile-stat-row" aria-label="Pickleball stats">${statsFor(profile)
          .map((s) => `<span class="profile-stat"><span class="profile-stat-value">${s.value}</span><span class="profile-stat-label">${s.label}</span></span>`)
          .join("")}</div>`
      : "";
    return `<article class="sport-card">
      <div class="sport-card-main">
        <span class="sport-card-icon" aria-hidden="true">${icon}</span>
        <div class="sport-card-text">
          <h2 class="sport-card-title">${escapeHtml(sport.sport)}</h2>
          ${sub}
        </div>
        <span class="sport-card-chevron" aria-hidden="true">${ICONS.chevron}</span>
      </div>
      ${pills}
    </article>`;
  }

  function clubsHtml(profile) {
    const clubs = Array.isArray(profile.clubs) ? profile.clubs : [];
    if (!clubs.length) {
      return `<p class="profile-empty-line">Not a member of any club yet.</p>`;
    }
    return `<div class="profile-clubs-grid">${clubs
      .map((club) => {
        const name = String(club.name || "Club");
        const logo = String(club.logoText || name.slice(0, 2)).slice(0, 5);
        return `<a class="profile-club" href="club.html?id=${encodeURIComponent(club.id || "")}">
          <span class="profile-club-logo" style="background:${safeColor(club.logoBg, "#ffffff")};color:${safeColor(club.logoColor, "#111827")};">${escapeHtml(logo)}</span>
          <span class="profile-club-name">${escapeHtml(name)}</span>
        </a>`;
      })
      .join("")}</div>`;
  }

  function profileBodyHtml(profile, isSelf, rel) {
    const sports = sportsFor(profile);
    return `
      ${headerHtml(profile, isSelf, rel)}
      <section class="profile-section" aria-labelledby="profile-sports-title">
        <h2 class="profile-section-title" id="profile-sports-title">JOINED SPORTS</h2>
        <div class="profile-sports">
          ${sports.length ? sports.map((s) => sportCardHtml(s, profile)).join("") : `<p class="profile-empty-line">No sports added yet.</p>`}
        </div>
      </section>
      <section class="profile-section" aria-labelledby="profile-clubs-title">
        <h2 class="profile-section-title" id="profile-clubs-title">CLUBS</h2>
        ${clubsHtml(profile)}
      </section>`;
  }

  function stateHtml({ title, body, actions }) {
    return `<div class="profile-state">
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(body)}</p>
      ${actions || ""}
    </div>`;
  }

  /* ---------------- page wiring ---------------- */

  function toast(message, type) {
    if (window.showToast) window.showToast(message, type);
  }

  function bookmarkKey(playerId) {
    return BOOKMARK_PREFIX + playerId;
  }

  function readBookmark(playerId) {
    try {
      return localStorage.getItem(bookmarkKey(playerId)) === "1";
    } catch (e) {
      return false;
    }
  }

  function saveBookmark(playerId, value) {
    try {
      if (value) localStorage.setItem(bookmarkKey(playerId), "1");
      else localStorage.removeItem(bookmarkKey(playerId));
    } catch (e) {
      /* ignore */
    }
  }

  function currentProfileId() {
    const params = new URLSearchParams(location.search);
    return params.get("id") || params.get("player") || "";
  }

  function bindTopbar() {
    if (topbarBound) return;
    topbarBound = true;

    const back = document.getElementById("profile-back-btn");
    if (back) {
      back.addEventListener("click", () => {
        if (history.length > 1) history.back();
        else location.href = "players.html";
      });
    }

    const bookmark = document.getElementById("profile-bookmark-btn");
    if (bookmark) {
      bookmark.addEventListener("click", () => {
        const id = currentProfileId();
        const next = bookmark.getAttribute("aria-pressed") !== "true";
        bookmark.setAttribute("aria-pressed", String(next));
        bookmark.classList.toggle("active", next);
        if (id) saveBookmark(id, next);
        toast(next ? "Profile saved." : "Bookmark removed.");
      });
    }

    const menuBtn = document.getElementById("profile-menu-btn");
    const menu = document.getElementById("profile-menu");
    if (menuBtn && menu) {
      menuBtn.addEventListener("click", () => {
        const open = menu.hidden;
        menu.hidden = !open;
        menuBtn.setAttribute("aria-expanded", String(open));
      });
      menu.addEventListener("click", async (e) => {
        const item = e.target.closest("[data-profile-menu]");
        if (!item) return;
        menu.hidden = true;
        menuBtn.setAttribute("aria-expanded", "false");
        if (item.dataset.profileMenu === "copy") {
          try {
            await navigator.clipboard.writeText(location.href);
            toast("Profile link copied.");
          } catch (err) {
            toast("Copy the address bar to share this profile.");
          }
        } else if (item.dataset.profileMenu === "report") {
          openReportSheet();
        } else if (item.dataset.profileMenu === "block") {
          toggleBlock();
        }
      });
      document.addEventListener("click", (e) => {
        if (menu.hidden) return;
        if (menu.contains(e.target) || menuBtn.contains(e.target)) return;
        menu.hidden = true;
        menuBtn.setAttribute("aria-expanded", "false");
      });
    }
  }

  async function startChat(btn) {
    const playerId = currentProfileId();
    if (!playerId || !window.DB) return;
    btn.disabled = true;
    try {
      const threadId = await window.DB.ensureDirectThread(playerId);
      location.href = "inbox.html?thread=" + encodeURIComponent(threadId);
    } catch (err) {
      console.error(err);
      toast((err && err.message) || "Could not start that conversation.");
      btn.disabled = false;
    }
  }

  /* ---------------- social actions (friends, invite, report, block) ---------------- */

  let actionsBound = false;
  let currentRel = null;
  let currentProfile = null;

  function refreshProfile() {
    return initProfilePage();
  }

  function errorToast(err, fallback) {
    console.error(err);
    toast((err && err.message) || fallback);
  }

  async function handleFriendAction(btn) {
    const rel = currentRel || {};
    const id = currentProfileId();
    btn.disabled = true;
    try {
      if (rel.friend === "friends") {
        if (!window.confirm("Remove " + ((currentProfile && currentProfile.name) || "this player") + " from your friends?")) {
          btn.disabled = false;
          return;
        }
        await window.DB.removeFriend(id);
        toast("Friend removed.");
      } else if (rel.friend === "outgoing") {
        await window.DB.removeFriend(id);
        toast("Friend request cancelled.");
      } else {
        const result = await window.DB.sendFriendRequest(id);
        toast(result === "friends" ? "You are now friends." : "Friend request sent.");
      }
      await refreshProfile();
    } catch (err) {
      errorToast(err, "Could not update the friend request.");
      btn.disabled = false;
    }
  }

  async function openInviteSheet() {
    const rel = currentRel || {};
    if (rel.friend !== "friends") {
      toast("Add them as a friend first to invite them to a meet.");
      return;
    }
    let meets = [];
    try {
      const meId = window.DB.state?.currentPlayer?.id || "p-6";
      meets = (await window.DB.listDiscoverMeets()).filter((m) => m.isJoined || m.organizerId === meId);
    } catch (err) {
      errorToast(err, "Could not load your meets.");
      return;
    }
    const rows = meets.length
      ? meets.map((m) => `<div class="invite-row">
          <span class="invite-row-text"><strong>${escapeHtml(m.title || "Meet")}</strong><span>${escapeHtml([m.timeLabel || m.time || "", m.venue || m.location || ""].filter(Boolean).join(" · "))}</span></span>
          <button type="button" class="pm-edit-btn" data-invite-meet="${escapeHtml(m.id)}">Invite</button>
        </div>`).join("")
      : `<p class="profile-empty-line">Join or host a meet first, then you can invite friends.</p>`;
    const { overlay } = window.WeClubSheet.open({
      title: "Invite to a meet",
      submitLabel: "Done",
      body: `<div class="invite-list">${rows}</div>`,
      onSubmit: async (_d, close) => close()
    });
    overlay.querySelectorAll("[data-invite-meet]").forEach((b) => {
      b.addEventListener("click", async () => {
        b.disabled = true;
        try {
          await window.DB.inviteToMeet(b.dataset.inviteMeet, currentProfileId());
          b.textContent = "Invited";
          toast("Invite sent.");
        } catch (err) {
          errorToast(err, "Could not send the invite.");
          b.disabled = false;
        }
      });
    });
  }

  function openReportSheet() {
    const id = currentProfileId();
    if (!id) return;
    const reasons = (window.DB.REPORT_REASONS || ["Spam", "Harassment", "Inappropriate content", "Fake profile", "Other"])
      .map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join("");
    window.WeClubSheet.open({
      title: "Report profile",
      submitLabel: "Send report",
      body: `
        <label class="stack-field">Reason
          <select class="text-input" name="reason">${reasons}</select></label>
        <label class="stack-field">Details (optional)
          <textarea class="text-area" name="details" rows="3" maxlength="500" placeholder="Tell us what happened"></textarea></label>`,
      onSubmit: async (data, close) => {
        await window.DB.reportTarget({ type: "player", id, reason: data.reason, details: data.details });
        close();
        toast("Thanks, your report was sent.");
      }
    });
  }

  async function toggleBlock() {
    const id = currentProfileId();
    const rel = currentRel || {};
    const name = (currentProfile && currentProfile.name) || "this player";
    try {
      if (rel.blocked) {
        await window.DB.unblockPlayer(id);
        toast("Player unblocked.");
      } else {
        if (!window.confirm("Block " + name + "? You will no longer see them in lists, and neither of you can message the other.")) return;
        await window.DB.blockPlayer(id);
        toast("Player blocked.");
      }
      await refreshProfile();
    } catch (err) {
      errorToast(err, "Could not update the block.");
    }
  }

  function bindProfileActions() {
    if (actionsBound) return;
    actionsBound = true;
    const root = document.getElementById("profile-content");
    if (!root) return;
    root.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-profile-action]");
      if (!btn) return;
      const action = btn.dataset.profileAction;
      if (action === "friend") handleFriendAction(btn);
      else if (action === "invite") openInviteSheet();
      else if (action === "unblock") toggleBlock();
      else startChat(btn);
    });
  }

  function setBookmarkState(playerId) {
    const bookmark = document.getElementById("profile-bookmark-btn");
    if (!bookmark) return;
    const saved = readBookmark(playerId);
    bookmark.setAttribute("aria-pressed", String(saved));
    bookmark.classList.toggle("active", saved);
  }

  async function initProfilePage() {
    const root = document.getElementById("profile-content");
    if (!root) return;
    bindTopbar();
    bindProfileActions();

    const playerId = currentProfileId();
    const real = !!(window.DB && window.DB.isSupabase());

    const meId = (window.DB?.state?.currentPlayer?.id) || (real ? "" : "p-6");
    if (playerId && meId && playerId === meId) {
      location.replace("profile-me.html");
      return;
    }

    if (!playerId) {
      root.innerHTML = stateHtml({
        title: "No player selected",
        body: "Open a player profile from an avatar, the Kudos leaderboard, or a meet roster.",
        actions: `<a class="primary-btn" href="players.html">Browse players</a>`
      });
      return;
    }

    root.innerHTML = `<p class="page-loading">Loading profile…</p>`;
    try {
      const profile = await window.DB.getPlayerProfile(playerId);
      if (!profile) {
        root.innerHTML = stateHtml({
          title: "Player not found",
          body: "This profile may have been removed or the link is out of date.",
          actions: `<a class="primary-btn" href="players.html">Browse players</a>`
        });
        return;
      }
      const me = window.DB.state && window.DB.state.currentPlayer;
      const isSelf = !!(me && me.id === profile.id);
      let rel = { friend: "none", blocked: false, available: true };
      if (!isSelf) {
        try { rel = await window.DB.getRelationship(profile.id); }
        catch (err) { console.error(err); }
      }
      currentRel = rel;
      currentProfile = profile;
      root.innerHTML = profileBodyHtml(profile, isSelf, rel);
      const blockItem = document.querySelector('[data-profile-menu="block"]');
      if (blockItem) {
        blockItem.textContent = rel.blocked ? "Unblock player" : "Block player";
        blockItem.hidden = isSelf;
      }
      document.title = (profile.name || "Player") + " — WeClub";
      setBookmarkState(profile.id);
    } catch (error) {
      console.error(error);
      root.innerHTML = stateHtml({
        title: "Could not load this profile",
        body: (error && error.message) || "Something went wrong while loading the profile.",
        actions: `<button type="button" class="primary-btn" id="profile-retry">Try again</button>`
      });
      const retry = document.getElementById("profile-retry");
      if (retry) retry.addEventListener("click", () => initProfilePage());
    }
  }

  window.initProfilePage = initProfilePage;
  window.WeClubProfile = {
    handleFor,
    normalizeGender,
    isActive,
    sportKind,
    sportsFor,
    statsFor,
    duprText,
    slugify
  };
})();
