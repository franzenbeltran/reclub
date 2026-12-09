/* =========================================================
   WeClub Web App - Page Controllers (Home, Feed, Inbox, Discover)
   Async data layer: DB (demo localStorage or Supabase)
   ========================================================= */

async function bootWeClubApp() {
  if (document.body.dataset.weclubBooted) return;
  document.body.dataset.weclubBooted = "1";
  const page = document.body.dataset.page;
  try {
    if (window.DB?.isSupabase() && page !== "login") {
      // auth-guard.js owns the session/profile check and exposes its promise.
      if (window.WECLUB_AUTH_READY) {
        const session = await window.WECLUB_AUTH_READY;
        if (!session) return;
      } else {
        const session = await window.DB.getSession();
        if (!session) {
          const next = encodeURIComponent(location.pathname.split("/").pop() + location.search + location.hash);
          location.replace("login.html?next=" + next);
          return;
        }
        await window.DB.getCurrentPlayer();
      }
    }
  } catch (e) {
    console.error("Auth init failed", e);
  }

  document.addEventListener("weclub:auth-changed", () => {
    location.reload();
  });

  if (window.DB?.touchLastActive) {
    window.DB.touchLastActive().catch((e) => console.warn("Presence ping failed", e));
  }

  if (page === "home") {
    initWeClubNav("home");
    initHomePage();
  } else if (page === "feed") {
    initWeClubNav("feed");
    await initFeedPage();
  } else if (page === "inbox") {
    initWeClubNav("inbox");
    await initInboxPage();
  } else if (page === "discover") {
    document.querySelector('.app-shell')?.classList.add('has-nav');
    initWeClubNav("discover");
    await initDiscoverPage();
  } else if (page === "clubs") {
    initWeClubNav("discover");
    await initClubsPage();
  } else if (page === "club") {
    initWeClubNav("discover");
    await initClubPage();
  } else if (page === "venue") {
    document.querySelector('.app-shell')?.classList.add('has-nav');
    initWeClubNav("discover");
    await initVenuePage();
  } else if (page === "profile") {
    initWeClubNav("profile");
    if (typeof initProfilePage === "function") await initProfilePage();
  } else if (page === "settings") {
    initWeClubNav("settings");
  } else if (page === "admin") {
    initWeClubNav("admin");
  } else if (page === "profile-me") {
    if (typeof initProfileMePage === "function") await initProfileMePage();
  }
}

document.addEventListener("DOMContentLoaded", bootWeClubApp);
if (document.readyState !== "loading") bootWeClubApp();

function currentUser() {
  return window.DB?.state.currentPlayer || WECLUB_DATA.user;
}

function clubHref(clubId) {
  return clubId ? "club.html?id=" + encodeURIComponent(clubId) : "";
}

/* ---------------- HOME / DASHBOARD ---------------- */
/* Banner for joined meets starting in the next 24 hours. */
function renderHomeReminders(joinedMeets) {
  const host = document.getElementById("home-reminders");
  if (!host) return;
  const reminders = window.WeClubCalendar ? window.WeClubCalendar.upcomingReminders(joinedMeets) : [];
  if (!reminders.length) {
    host.hidden = true;
    host.innerHTML = "";
    return;
  }
  host.hidden = false;
  host.innerHTML = reminders.slice(0, 3).map((r) => `
    <button type="button" class="home-reminder" data-home-meet="${escapeHtml(r.meet.id)}">
      <span class="home-reminder-label">${escapeHtml(r.label)}</span>
      <span class="home-reminder-title">${escapeHtml(r.meet.title || "Meet")}</span>
      <span class="home-reminder-sub">${escapeHtml([r.meet.time || r.meet.timeGroup, r.meet.location].filter(Boolean).join(" · "))}</span>
    </button>`).join("");
  host.querySelectorAll("[data-home-meet]").forEach((card) => {
    card.addEventListener("click", () => {
      if (window.MeetHub) window.MeetHub.open(card.dataset.homeMeet);
      else showToast("Open this meet from the Discover tab.");
    });
  });
}

function initHomePage() {
  const user = currentUser();
  const greetingEl = document.querySelector(".greeting-title");
  if (greetingEl) greetingEl.textContent = `Hi, ${user.name}`;

  const promoBanner = document.getElementById("promo-banner");
  const closePromo = document.getElementById("close-promo");
  if (promoBanner && loadState("homePromoClosed", false)) promoBanner.style.display = "none";
  if (closePromo && promoBanner) {
    closePromo.addEventListener("click", () => {
      promoBanner.style.display = "none";
      saveState("homePromoClosed", true);
    });
  }

  const featureCard = document.getElementById("feature-card");
  const closeFeature = document.getElementById("close-feature");
  if (featureCard && loadState("homeFeatureClosed", false)) featureCard.style.display = "none";
  if (closeFeature && featureCard) {
    closeFeature.addEventListener("click", () => {
      featureCard.style.display = "none";
      saveState("homeFeatureClosed", true);
    });
  }

  const tourBtn = document.getElementById("take-tour-btn");
  const tourModal = document.getElementById("tour-modal");
  const closeTour = document.getElementById("close-tour-modal");
  if (tourBtn && tourModal) {
    tourBtn.addEventListener("click", () => tourModal.classList.add("open"));
    closeTour.addEventListener("click", () => tourModal.classList.remove("open"));
    tourModal.addEventListener("click", (e) => { if (e.target === tourModal) tourModal.classList.remove("open"); });
  }

  const filterButtons = document.querySelectorAll(".filter-pill");
  const activityArea = document.getElementById("home-activity-area");
  let activeHomeFilter = "active";

  async function renderHomeActivity(filter) {
    let meets = [];
    try { meets = await window.DB.listDiscoverMeets(); }
    catch (e) {
      console.error(e);
      // Never fall back to demo meets for a real account.
      meets = window.DB?.isSupabase() ? [] : loadState("meets", WECLUB_DATA.meets);
      if (window.DB?.isSupabase()) showToast("Could not load activity right now.", "error");
    }
    const joinedMeets = meets.filter((m) => m.isJoined).sort((a, b) => {
      const ta = Date.parse(a.activityAt || a.createdAt || "") || 0;
      const tb = Date.parse(b.activityAt || b.createdAt || "") || 0;
      return tb - ta;
    });
    renderHomeReminders(joinedMeets);

    if (filter === "active" && joinedMeets.length > 0) {
      activityArea.innerHTML = joinedMeets.map((m) => `
          <button type="button" class="home-meet-card has-ribbon" data-home-meet="${escapeHtml(m.id)}">
            ${window.WeClubMeetSummary ? WeClubMeetSummary.ribbonHtml(m) : ""}
            <div>
              <div style="font-size:11px;font-weight:700;color:var(--text-muted);">${escapeHtml(m.club)}</div>
              <div style="font-size:14px;font-weight:800;">${escapeHtml(m.title)}</div>
              <div style="font-size:12px;color:var(--text-muted);">${escapeHtml(m.timeGroup || m.time)} · ${escapeHtml(m.location)}</div>
            </div>
            <span class="capacity-pill cap-open">${m.joined}/${m.max || "∞"}</span>
          </button>`).join("");
      activityArea.querySelectorAll("[data-home-meet]").forEach((card) => {
        card.addEventListener("click", () => {
          if (window.MeetHub) window.MeetHub.open(card.dataset.homeMeet);
          else showToast("Open this meet from the Discover tab.");
        });
      });
      return;
    }

    const isReal = window.DB?.isSupabase();
    const user = currentUser();
    const messages = {
      active: "No active meets right now. Tap Discover to join a game!",
      friends: isReal
        ? "Join a meet to see what your friends are playing."
        : "Christian and Jhapet Tayo are playing at Mad Lads Pickleball.",
      clubs: isReal
        ? (user.club
            ? `No open plays from ${escapeHtml(user.club)} right now.`
            : "Join a club to see its open plays here.")
        : "4 Cebu clubs have open plays scheduled today."
    };

    activityArea.innerHTML = `
      <svg class="empty-state-icon" width="58" height="58" viewBox="0 0 64 64" fill="none" stroke="#9ca3af" stroke-width="2.5">
        <circle cx="32" cy="20" r="10"/><line x1="16" y1="50" x2="48" y2="34" stroke-linecap="round"/><line x1="48" y1="50" x2="16" y2="34" stroke-linecap="round"/>
      </svg>
      <p class="empty-state-text">${messages[filter]}</p>
      <a href="discover.html" class="discover-inline-btn">Discover</a>`;
  }

  filterButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      filterButtons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeHomeFilter = btn.dataset.filter;
      renderHomeActivity(activeHomeFilter);
    });
  });

  const liveHome = debounce(() => renderHomeActivity(activeHomeFilter), 300);
  if (window.DB?.isSupabase()) {
    window.DB.subscribeToDiscover(liveHome, "home-live");
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) liveHome();
    });
  }

  activityArea.innerHTML = `<p class="page-loading">Loading activity…</p>`;
  renderHomeActivity(activeHomeFilter);
}

/* ---------------- FEED ---------------- */
async function initFeedPage() {
  let posts = [];
  const feedList = document.getElementById("feed-list");
  const composeModal = document.getElementById("compose-modal");
  const commentModal = document.getElementById("comment-modal");
  let activeCommentPostId = null;
  let sendingComment = false;
  const clubsByName = new Map();
  let clubsLoaded = false;
  let playersById = {};

  async function loadPlayers() {
    try {
      const list = await window.DB.listPlayers();
      playersById = {};
      (list || []).forEach((p) => { if (p && p.id) playersById[p.id] = p; });
      const me = window.DB.state && window.DB.state.currentPlayer;
      if (me && me.id) playersById[me.id] = { ...(playersById[me.id] || {}), ...me };
    } catch (e) {
      console.error("Could not load players for avatars", e);
    }
  }

  async function loadClubs() {
    if (clubsLoaded) return;
    try {
      const clubs = await window.DB.listClubs();
      (clubs || []).forEach((club) => {
        if (club && club.name) clubsByName.set(String(club.name).trim().toLowerCase(), club);
      });
    } catch (e) {
      console.error("Could not load clubs for feed links", e);
    }
    clubsLoaded = true;
  }

  function feedClubId(post) {
    if (post && post.clubId) return post.clubId;
    if (!post || !post.club) return null;
    const club = clubsByName.get(String(post.club).trim().toLowerCase());
    return club ? club.id : null;
  }

  async function load() {
    try { posts = await window.DB.listFeed(); }
    catch (e) { console.error(e); posts = []; showToast("Could not load the feed right now.", "error"); }
  }

  async function renderFeed() {
    wcSkeleton(feedList, 3, "post");
    await Promise.all([load(), loadClubs(), loadPlayers()]);
    if (!posts.length) {
      feedList.innerHTML = `
        <div class="page-empty">
          <span class="page-empty-icon">${wcIcon("megaphone", { size: 40 })}</span>
          <p>No posts yet. Be the first to share something with the community.</p>
        </div>`;
      return;
    }
    const myId = window.DB?.state.currentPlayer?.id || (window.DB?.isSupabase() ? null : "p-6");
    feedList.innerHTML = posts.map((post) => {
      const clubId = feedClubId(post);
      const embedded = post.embeddedMeet || null;
      const embeddedId = embedded && (embedded.id || embedded.meetId);
      const embeddedHref = embeddedId
        ? "discover.html?meet=" + encodeURIComponent(embeddedId)
        : "discover.html";
      return `
      <article class="feed-card">
        <div class="feed-card-header">
          <div class="feed-author-wrap">
            <div class="club-avatar">
              <span>${escapeHtml(post.clubBadge)}</span>
              ${WeClubAvatar.html(playersById[post.authorId] || { name: post.author, avatarColor: "#374151" }, "club-avatar-sub")}
            </div>
            <div>
              ${clubId
                ? `<a class="feed-club-name feed-club-link" href="${clubHref(clubId)}">${escapeHtml(post.club)}</a>`
                : `<div class="feed-club-name">${escapeHtml(post.club)}</div>`}
              <div class="feed-meta">${escapeHtml(post.author)} · ${escapeHtml(post.time)}</div>
              ${post.isAnnouncement ? `<div class="announcement-tag">${wcIcon("megaphone", { size: 14 })} Announcement</div>` : ""}
            </div>
          </div>
          ${post.authorId && myId && post.authorId === myId
            ? `<button type="button" class="feed-delete-btn" data-delete-post="${escapeHtml(post.id)}">Delete</button>`
            : ""}
        </div>
        <h2 class="feed-post-title">${escapeHtml(post.title)}</h2>
        <p class="feed-post-body">${escapeHtml(post.body)}${post.rsvpLink ? `\n\nRSVP: <a href="discover.html" class="feed-link">${escapeHtml(post.rsvpLink)}</a>` : ""}</p>
        ${embedded ? `
          <div class="embedded-meet" data-embedded-href="${escapeHtml(embeddedHref)}">
            <div class="embedded-date-box">
              <span>${wcIcon("paddle", { size: 18 })}</span>
              <div class="embedded-date-day">${escapeHtml(embedded.day || '')}</div>
              <div class="embedded-date-day">${escapeHtml(embedded.date || '')}</div>
              <div class="embedded-date-time">${escapeHtml(embedded.time || '')}</div>
            </div>
            <div class="embedded-meet-info">
              <div><span class="ended-pill">${escapeHtml(embedded.status || '')}</span> <span class="embedded-club-label">${clubId ? `<a class="feed-club-link" href="${clubHref(clubId)}">${escapeHtml(embedded.club || '')}</a>` : escapeHtml(embedded.club || '')}</span></div>
              <div class="embedded-meet-title">${escapeHtml(embedded.title || '')}</div>
              <div class="embedded-meet-loc">${wcIcon("map-pin", { size: 14 })} ${escapeHtml(embedded.location || '')}</div>
              <div class="avatar-stack"><span>${escapeHtml(embedded.count || '')} ·</span><div class="avatar-dots"><span class="avatar-dot" style="background:#ef4444;">G</span><span class="avatar-dot" style="background:#3b82f6;">J</span><span class="avatar-dot" style="background:#10b981;">C</span><span class="avatar-dot" style="background:#6366f1;">H</span></div><span>${escapeHtml(embedded.extra || '')}</span></div>
            </div>
          </div>` : ""}
        <div class="feed-actions">
          <button type="button" class="feed-action-btn ${post.reacted ? "reacted" : ""}" data-react="${post.id}">
            <span>${wcIcon("heart", { size: 18 })}</span><span>${post.reacted ? `Reacted (${post.reactCount})` : "React"}</span>
          </button>
          <button type="button" class="feed-action-btn" data-comment="${post.id}">
            <span>${wcIcon("message", { size: 18 })}</span><span>Comment${post.comments.length ? ` (${post.comments.length})` : ""}</span>
          </button>
        </div>
      </article>`;
    }).join("");

    feedList.querySelectorAll("[data-embedded-href]").forEach((card) => {
      card.addEventListener("click", (e) => {
        if (e.target.closest("a")) return;
        location.href = card.dataset.embeddedHref;
      });
    });

    feedList.querySelectorAll("[data-react]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try { await window.DB.toggleReaction(btn.dataset.react); await renderFeed(); } catch (e) { console.error(e); showToast(e.message || "Something went wrong.", "error"); }
      });
    });
    feedList.querySelectorAll("[data-comment]").forEach((btn) => {
      btn.addEventListener("click", () => { activeCommentPostId = btn.dataset.comment; openComments(); });
    });
    feedList.querySelectorAll("[data-delete-post]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (btn.dataset.confirmed !== "1") {
          btn.dataset.confirmed = "1";
          btn.textContent = "Tap again to delete";
          setTimeout(() => {
            if (btn.isConnected) {
              btn.dataset.confirmed = "0";
              btn.textContent = "Delete";
            }
          }, 3000);
          return;
        }
        try {
          await window.DB.deleteFeedPost(btn.dataset.deletePost);
          showToast("Post deleted.");
          await renderFeed();
        } catch (e) {
          console.error(e);
          showToast(e.message || "Could not delete this post.", "error");
        }
      });
    });
  }

  async function openComments() {
    await load();
    const post = posts.find((p) => p.id === activeCommentPostId);
    if (!post) return false;
    const listEl = document.getElementById("comments-list");
    listEl.innerHTML = post.comments.length
      ? post.comments.map((c) => `
      <div class="comment-row">
        ${WeClubAvatar.html(playersById[c.authorId] || { name: c.author }, "comment-avatar")}
        <div class="comment-bubble">
          <div style="font-size:12px;font-weight:800;">${escapeHtml(c.author)}</div>
          <div style="font-size:14px;margin-top:2px;">${escapeHtml(c.text)}</div>
        </div>
      </div>`).join("")
      : `<p class="comments-empty">No comments yet. Start the conversation.</p>`;
    commentModal.classList.add("open");
    return true;
  }

  const composeError = document.getElementById("compose-error");
  function setComposeError(msg) {
    if (!composeError) return;
    composeError.textContent = msg || "";
    composeError.hidden = !msg;
  }

  document.getElementById("open-compose-btn").addEventListener("click", () => {
    setComposeError("");
    composeModal.classList.add("open");
  });
  document.getElementById("close-compose-modal").addEventListener("click", () => composeModal.classList.remove("open"));
  document.getElementById("close-comment-modal").addEventListener("click", () => commentModal.classList.remove("open"));

  ["new-post-title", "new-post-body"].forEach((id) => {
    document.getElementById(id).addEventListener("input", () => setComposeError(""));
  });

  document.getElementById("publish-post-btn").addEventListener("click", async () => {
    const title = document.getElementById("new-post-title").value.trim();
    const body = document.getElementById("new-post-body").value.trim();
    if (!title) {
      setComposeError("Add a title for your post.");
      document.getElementById("new-post-title").focus();
      return;
    }
    if (!body) {
      setComposeError("Add a message before publishing.");
      document.getElementById("new-post-body").focus();
      return;
    }
    setComposeError("");

    const u = currentUser();
    const isReal = window.DB?.isSupabase();
    const club = u.club || (isReal ? "WeClub Community" : "Mad Lads Pickleball");
    const badgeSource = isReal ? club : "Mad Lads";
    const clubBadge = badgeSource.split(/\s+/).slice(0, 2).join(" ").toUpperCase().slice(0, 12);
    const clubId = feedClubId({ club }) || u.clubId || null;
    const post = { id: "post-" + Date.now(), authorId: u.id || (isReal ? null : "p-6"), clubId, club, clubBadge, author: (u.name || "User").split(" ")[0], time: "Just now", isAnnouncement: false, title, body, rsvpLink: "", embeddedMeet: null, reacted: false, reactCount: 0, comments: [] };
    try {
      await window.DB.createFeedPost(post);
      document.getElementById("new-post-title").value = "";
      document.getElementById("new-post-body").value = "";
      composeModal.classList.remove("open");
      await renderFeed();
    } catch (e) { console.error(e); setComposeError(e.message || "Could not publish. Try again."); }
  });

  document.getElementById("send-comment-btn").addEventListener("click", async () => {
    if (sendingComment) return;
    const input = document.getElementById("new-comment-input");
    const sendBtn = document.getElementById("send-comment-btn");
    const text = input.value.trim();
    if (!text) return;
    sendingComment = true;
    if (sendBtn) sendBtn.disabled = true;
    try {
      await window.DB.addComment(activeCommentPostId, text);
      input.value = "";
      await openComments();
      await renderFeed();
    } catch (e) {
      console.error(e);
      showToast(e.message || "Something went wrong.", "error");
    } finally {
      sendingComment = false;
      if (sendBtn) sendBtn.disabled = false;
    }
  });

  document.getElementById("new-comment-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      document.getElementById("send-comment-btn").click();
    }
  });

  const liveFeed = debounce(async () => {
    await renderFeed();
    if (commentModal.classList.contains("open") && activeCommentPostId) {
      await openComments();
    }
  }, 250);
  if (window.DB?.isSupabase()) {
    window.DB.subscribeToFeed(liveFeed, "feed-page-live");
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) liveFeed();
    });
  }

  feedList.innerHTML = `<p class="page-loading">Loading feed…</p>`;
  await renderFeed();

  // Notification deep link: feed.html?post=<id>
  const linkedPost = new URLSearchParams(location.search).get("post");
  if (linkedPost) {
    if (posts.some((p) => p.id === linkedPost)) {
      activeCommentPostId = linkedPost;
      const opened = await openComments();
      if (opened && window.WeClubUrl) window.WeClubUrl.removeParam("post");
    } else {
      showToast("That post could not be found.", "error");
    }
  }
}

/* ---------------- INBOX ---------------- */
/* Only http(s) or small inline images are rendered as avatars. */
function threadPhotoUrl(thread) {
  const v = String((thread && thread.avatarUrl) || "").trim();
  if (/^https?:\/\//i.test(v)) return escapeHtml(v);
  if (/^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i.test(v)) return v;
  return "";
}

async function initInboxPage() {
  let threads = [];
  let activeFilter = "all";
  let activeThreadId = null;
  let inboxQuery = "";

  const threadList = document.getElementById("thread-list");
  const filterCards = document.querySelectorAll(".inbox-filter-card");
  const chatModal = document.getElementById("chat-modal");
  const unreadBadge = document.getElementById("unread-count-badge");

  /* A muted chat never shows an unread dot or counts toward the badge. */
  const isUnread = (t) => !!t.unread && !t.muted;

  async function loadThreads() {
    try { threads = await window.DB.listThreads(); }
    catch (e) { console.error(e); threads = []; showToast("Could not load messages right now.", "error"); }
  }

  async function renderInbox(opts) {
    if (!(opts && opts.reuse)) {
      wcSkeleton(threadList, 7, "row");
      await loadThreads();
    }
    const unreadCount = threads.filter((t) => isUnread(t) && !t.archived).length;
    unreadBadge.textContent = unreadCount;
    unreadBadge.style.display = unreadCount > 0 ? "flex" : "none";

    const filtered = threads.filter((t) => {
      const q = inboxQuery.trim().toLowerCase();
      if (q && !`${t.title || ""} ${t.preview || ""}`.toLowerCase().includes(q)) return false;
      if (activeFilter === "archived") return !!t.archived;
      if (t.archived) return false;
      if (activeFilter === "all") return true;
      if (activeFilter === "unread") return isUnread(t);
      return t.category === activeFilter;
    });

    if (!filtered.length) {
      const filteredOut = threads.length > 0;
      threadList.innerHTML = `
        <div class="page-empty">
          <span class="page-empty-icon">${wcIcon(filteredOut ? "search" : "message", { size: 40 })}</span>
          <p>${filteredOut
            ? "No conversations match your search or filter."
            : "No messages yet. Join a meet to start chatting with players."}</p>
          ${filteredOut
            ? `<button type="button" class="discover-inline-btn" id="clear-inbox-filter">Clear filters</button>`
            : `<a href="discover.html" class="discover-inline-btn">Discover meets</a>`}
        </div>`;
      if (filteredOut) {
        const clear = document.getElementById("clear-inbox-filter");
        if (clear) {
          clear.addEventListener("click", () => {
            activeFilter = "all";
            inboxQuery = "";
            const searchInput = document.getElementById("inbox-search-input");
            if (searchInput) searchInput.value = "";
            filterCards.forEach((c) => c.classList.remove("active"));
            renderInbox();
          });
        }
      }
      return;
    }

    threadList.innerHTML = filtered.map((t) => {
      const photo = threadPhotoUrl(t);
      const roundAvatar = photo
        ? `<span class="thread-avatar-round" style="background:transparent;"><img class="thread-avatar-img" src="${photo}" alt="" loading="lazy" /></span>`
        : `<span class="thread-avatar-round" style="background:${safeColor(t.avatarColor)};">${escapeHtml(t.avatarText)}</span>`;
      const avatarHtml = t.avatarType === "ended"
        ? `<div class="thread-avatar-ended"><span>${wcIcon("paddle", { size: 18 })}</span><span>Ended</span></div>`
        : t.otherPlayerId
          ? `<a class="thread-avatar-link" data-profile-link href="profile.html?id=${encodeURIComponent(t.otherPlayerId)}" aria-label="View ${escapeHtml(t.title)}'s profile">${roundAvatar}</a>`
          : roundAvatar;
      const unread = isUnread(t);
      return `
        <div class="thread-swipe" data-swipe="${escapeHtml(t.id)}">
          <div class="thread-swipe-actions">
            <button type="button" class="thread-swipe-btn is-mute" data-thread-act="mute" data-thread-id="${escapeHtml(t.id)}">${wcIcon(t.muted ? "bell" : "bell-off", { size: 20 })}<span>${t.muted ? "Unmute" : "Mute"}</span></button>
            <button type="button" class="thread-swipe-btn is-archive" data-thread-act="archive" data-thread-id="${escapeHtml(t.id)}">${wcIcon("archive", { size: 20 })}<span>${t.archived ? "Unarchive" : "Archive"}</span></button>
          </div>
          <div class="thread-item ${unread ? "is-unread" : ""}${t.id === activeThreadId && chatModal.classList.contains("open") ? " is-active" : ""}" data-thread="${t.id}">
            ${avatarHtml}
            <div class="thread-body">
              <div class="thread-title">${escapeHtml(t.title)}</div>
              <div class="thread-preview ${unread ? "unread" : ""}">
                <span class="thread-preview-text">${escapeHtml(t.preview || "No messages yet")}</span>${t.date ? `<span class="thread-date">· ${escapeHtml(t.date)}</span>` : ""}
              </div>
            </div>
            <div class="thread-right">
              ${unread ? `<span class="unread-dot" aria-label="Unread"></span>` : ""}
              ${t.muted ? `<span class="muted-icon">${wcIcon("bell-off", { size: 16, label: "Muted" })}</span>` : ""}
            </div>
            <button type="button" class="thread-more" data-thread-more="${escapeHtml(t.id)}" aria-haspopup="menu" aria-label="Chat options for ${escapeHtml(t.title)}">${wcIcon("more", { size: 20 })}</button>
          </div>
        </div>`;
    }).join("");

    threadList.querySelectorAll("[data-thread]").forEach((el) => {
      el.addEventListener("click", async (e) => {
        if (e.target.closest("[data-profile-link]") || e.target.closest("[data-thread-more]")) return;
        if (swipeMoved) return;
        if (openSwipeRow) { closeSwipe(); return; }
        const thread = threads.find((t) => t.id === el.dataset.thread);
        if (!thread) return;
        if (thread.meetId && window.MeetHub) { window.MeetHub.open(thread.meetId); return; }
        activeThreadId = thread.id;
        try { await openChat(); }
        catch (e) { console.error(e); showToast("Could not open this conversation.", "error"); }
      });
    });
  }

  document.addEventListener("weclub:inbox-updated", () => { renderInbox(); });

  /* ---- chat list actions: swipe left on phones, 3-dots on desktop ---- */
  const SWIPE_OPEN = 160;
  let openSwipeRow = null;
  let swipeMoved = false;

  function closeSwipe() {
    if (!openSwipeRow) return;
    openSwipeRow.style.transform = "";
    const wrap = openSwipeRow.closest(".thread-swipe");
    if (wrap) wrap.classList.remove("is-open");
    openSwipeRow = null;
  }

  async function threadAction(id, act) {
    const t = threads.find((x) => x.id === id);
    if (!t) return;
    try {
      if (act === "mute") {
        await window.DB.setThreadMuted(id, !t.muted);
        showToast(t.muted ? "Chat unmuted." : "Chat muted. You won't get alerts from it.");
      } else if (act === "archive") {
        await window.DB.setThreadArchived(id, !t.archived);
        showToast(t.archived ? "Chat moved back to your list." : "Chat archived. Find it under Archived.");
        if (activeThreadId === id) { chatModal.classList.remove("open"); document.body.classList.remove("has-open-overlay"); }
      }
    } catch (e) {
      console.error(e);
      showToast(e.message || "Could not update this chat.", "error");
    }
    closeSwipe();
    await renderInbox();
  }

  let threadMenu = null;
  function closeThreadMenu() { if (threadMenu) { threadMenu.remove(); threadMenu = null; } }

  function openThreadMenu(id, anchor) {
    closeThreadMenu();
    const t = threads.find((x) => x.id === id);
    if (!t) return;
    threadMenu = document.createElement("div");
    threadMenu.className = "chat-action-menu thread-menu";
    threadMenu.setAttribute("role", "menu");
    threadMenu.innerHTML = `
      <button type="button" role="menuitem" class="chat-menu-item" data-thread-act="mute">${wcIcon(t.muted ? "bell" : "bell-off", { size: 16 })} ${t.muted ? "Unmute" : "Mute"}</button>
      <button type="button" role="menuitem" class="chat-menu-item" data-thread-act="archive">${wcIcon("archive", { size: 16 })} ${t.archived ? "Unarchive" : "Archive"}</button>`;
    document.body.appendChild(threadMenu);
    const r = anchor.getBoundingClientRect();
    const w = threadMenu.offsetWidth;
    threadMenu.style.left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)) + "px";
    threadMenu.style.top = Math.min(r.bottom + 4, window.innerHeight - threadMenu.offsetHeight - 8) + "px";
    threadMenu.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-thread-act]");
      if (!btn) return;
      closeThreadMenu();
      threadAction(id, btn.dataset.threadAct);
    });
    const first = threadMenu.querySelector("button");
    if (first) first.focus();
  }

  document.addEventListener("pointerdown", (e) => {
    if (threadMenu && !threadMenu.contains(e.target) && !e.target.closest("[data-thread-more], #chat-more-btn")) closeThreadMenu();
  }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeThreadMenu(); });
  window.addEventListener("scroll", closeThreadMenu, true);

  threadList.addEventListener("click", (e) => {
    const act = e.target.closest("[data-thread-act]");
    if (act) { threadAction(act.dataset.threadId, act.dataset.threadAct); return; }
    const more = e.target.closest("[data-thread-more]");
    if (more) { e.stopPropagation(); openThreadMenu(more.dataset.threadMore, more); }
  });

  const chatMoreBtn = document.getElementById("chat-more-btn");
  if (chatMoreBtn) chatMoreBtn.addEventListener("click", () => { if (activeThreadId) openThreadMenu(activeThreadId, chatMoreBtn); });

  // Swipe left on a row (touch/pen) to reveal Mute and Archive.
  (function bindSwipe() {
    let row = null, startX = 0, startY = 0, base = 0, locked = false, aborted = false;
    threadList.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") return;
      const item = e.target.closest(".thread-item");
      if (!item || e.target.closest("[data-thread-more], [data-profile-link]")) return;
      if (openSwipeRow && openSwipeRow !== item) closeSwipe();
      row = item; startX = e.clientX; startY = e.clientY;
      base = openSwipeRow === item ? -SWIPE_OPEN : 0;
      locked = false; aborted = false; swipeMoved = false;
    });
    threadList.addEventListener("pointermove", (e) => {
      if (!row || aborted) return;
      const dx = e.clientX - startX, dy = e.clientY - startY;
      if (!locked) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { aborted = true; return; }
        if (Math.abs(dx) < 10) return;
        locked = true; swipeMoved = true;
        row.classList.add("is-dragging");
        row.closest(".thread-swipe").classList.add("is-swiping");
        try { row.setPointerCapture(e.pointerId); } catch (_) { /* optional */ }
      }
      row.style.transform = `translateX(${Math.max(-SWIPE_OPEN, Math.min(0, base + dx))}px)`;
    });
    const end = (e) => {
      if (!row) return;
      const item = row; row = null;
      item.classList.remove("is-dragging");
      const wrap = item.closest(".thread-swipe");
      if (wrap) wrap.classList.remove("is-swiping");
      if (!locked) return;
      const dx = e.clientX - startX;
      const open = base + dx < -SWIPE_OPEN / 2;
      if (open) { item.style.transform = `translateX(${-SWIPE_OPEN}px)`; wrap.classList.add("is-open"); openSwipeRow = item; }
      else { item.style.transform = ""; if (wrap) wrap.classList.remove("is-open"); if (openSwipeRow === item) openSwipeRow = null; }
      setTimeout(() => { swipeMoved = false; }, 60);
    };
    threadList.addEventListener("pointerup", end);
    threadList.addEventListener("pointercancel", end);
  })();


  function chatAvatarHtml(thread, small) {
    const cls = small ? "chat-mini-avatar" : "chat-empty-avatar";
    if (thread.avatarType === "ended") return `<span class="${cls}" style="background:var(--weclub-blue);color:#fff;">${wcIcon("paddle", { size: 20 })}</span>`;
    const photo = threadPhotoUrl(thread);
    if (photo) return `<span class="${cls}" style="background:transparent;"><img class="thread-avatar-img" src="${photo}" alt="" /></span>`;
    return `<span class="${cls}" style="background:${safeColor(thread.avatarColor)};">${escapeHtml(thread.avatarText || "?")}</span>`;
  }

  let paintedMessages = [];
  const chatMeId = () => (window.DB?.state.currentPlayer?.id) || (window.DB?.isSupabase() ? null : "p-6");

  async function afterChatAction() {
    const messages = await window.DB.getThreadMessages(activeThreadId);
    const thread = threads.find((t) => t.id === activeThreadId);
    const box = document.getElementById("chat-messages");
    const top = box ? box.scrollTop : null;
    if (thread) paintChat(thread, messages);
    if (box && top != null) box.scrollTop = top;
  }

  function paintChat(thread, messages) {
    paintedMessages = messages;
    document.getElementById("chat-modal-title").textContent = thread.title;
    const topAvatar = document.getElementById("chat-topbar-avatar");
    if (topAvatar) topAvatar.innerHTML = chatAvatarHtml(thread, true);
    const msgContainer = document.getElementById("chat-messages");
    const items = window.WeClubChat
      ? window.WeClubChat.groupChatMessages(messages)
      : messages.map((m) => ({ type: "msg", sender: m.sender, text: m.text, first: true, last: true }));
    msgContainer.innerHTML = items.length
      ? items.map((it) => {
          if (it.type === "time") return `<div class="chat-time">${escapeHtml(it.label)}</div>`;
          return WeClubChatActions.rowHtml(it, {
            meId: chatMeId(),
            avatarHtml: it.last ? chatAvatarHtml(thread, true) : `<span class="chat-avatar-spacer"></span>`
          });
        }).join("")
      : `<div class="chat-empty">${chatAvatarHtml(thread, false)}<strong>${escapeHtml(thread.title)}</strong><span>No messages yet. Say hello.</span></div>`;
    msgContainer.scrollTop = msgContainer.scrollHeight;
    WeClubChatActions.bind(msgContainer, {
      getMeId: chatMeId,
      find: (id) => paintedMessages.find((m) => String(m.id) === String(id)),
      onReact: async (id, key) => { await window.DB.reactToMessage(activeThreadId, id, key); await afterChatAction(); },
      onReport: async (id) => {
        const m = paintedMessages.find((x) => String(x.id) === String(id));
        if (window.WeClubReport) window.WeClubReport.open({ type: "message", id, label: "Report this message", preview: m ? m.text : "" });
      },
      onRemoveMe: async (id) => { await window.DB.deleteMessageForMe(activeThreadId, id); await afterChatAction(); showToast("Message removed for you."); },
      onRemoveAll: async (id) => { await window.DB.deleteMessageForEveryone(activeThreadId, id); await afterChatAction(); await renderInbox(); showToast("Message removed for everyone."); }
    });
  }

  async function refreshOpenChat() {
    if (!chatModal.classList.contains("open") || !activeThreadId) return;
    const thread = threads.find((t) => t.id === activeThreadId);
    if (!thread) return;
    if (thread.unread) await window.DB.markThreadRead(thread.id);
    const messages = await window.DB.getThreadMessages(thread.id);
    paintChat(thread, messages);
  }

  /* Opens the chat screen right away (title, avatar, skeleton) and fills in the
     messages as soon as they arrive. The list is reused, not reloaded. */
  async function openChat() {
    let thread = threads.find((t) => t.id === activeThreadId);
    if (!thread) {
      await loadThreads();
      thread = threads.find((t) => t.id === activeThreadId);
    }
    if (!thread) return false;
    const wasUnread = !!thread.unread;
    chatModal.classList.add("open");
    document.body.classList.add("has-open-overlay");
    document.getElementById("chat-modal-title").textContent = thread.title;
    const topAvatar = document.getElementById("chat-topbar-avatar");
    if (topAvatar) topAvatar.innerHTML = chatAvatarHtml(thread, true);
    const box = document.getElementById("chat-messages");
    box.innerHTML = "";
    wcSkeleton(box, 4, "row");
    if (wasUnread) { thread.unread = false; renderInbox({ reuse: true }); }
    const [messages] = await Promise.all([
      window.DB.getThreadMessages(thread.id),
      wasUnread ? window.DB.markThreadRead(thread.id) : Promise.resolve()
    ]);
    if (activeThreadId !== thread.id || !chatModal.classList.contains("open")) return true;
    box.removeAttribute("aria-busy");
    paintChat(thread, messages);
    renderInbox({ reuse: true });
    return true;
  }

  filterCards.forEach((card) => {
    card.addEventListener("click", () => {
      const f = card.dataset.inboxFilter;
      if (activeFilter === f) { activeFilter = "all"; card.classList.remove("active"); }
      else { filterCards.forEach((c) => c.classList.remove("active")); activeFilter = f; card.classList.add("active"); }
      renderInbox();
    });
  });

  document.getElementById("close-chat-modal").addEventListener("click", () => {
    chatModal.classList.remove("open");
    document.body.classList.remove("has-open-overlay");
  });

  const inboxSearch = document.getElementById("inbox-search-input");
  if (inboxSearch) {
    inboxSearch.addEventListener("input", (e) => {
      inboxQuery = e.target.value;
      renderInbox();
    });
  }

  const newMessageModal = document.getElementById("new-message-modal");
  const newMessageList = document.getElementById("new-message-list");
  const newMessageSearch = document.getElementById("new-message-search");
  let messagePlayers = [];
  let messageSearchQuery = "";

  function renderMessagePlayers() {
    if (!newMessageList) return;
    const meId = window.DB?.state.currentPlayer?.id || (window.DB?.isSupabase() ? null : "p-6");
    const q = messageSearchQuery.trim().toLowerCase();
    const filtered = messagePlayers.filter((p) => {
      if (meId && p.id === meId) return false;
      if (!q) return true;
      return (p.name || "").toLowerCase().includes(q) || (p.club || "").toLowerCase().includes(q);
    });
    if (!filtered.length) {
      newMessageList.innerHTML = `<p class="comments-empty">${messagePlayers.length ? "No players match your search." : "No players found yet."}</p>`;
      return;
    }
    newMessageList.innerHTML = filtered.map((p) => `
      <div class="new-message-item">
        <a class="new-message-avatar-link" data-profile-link href="profile.html?id=${encodeURIComponent(p.id)}" aria-label="View ${escapeHtml(p.name)}'s profile">
          ${WeClubAvatar.html(p, "thread-avatar-round")}
        </a>
        <button type="button" class="new-message-main" data-dm-player="${escapeHtml(p.id)}">
          <span class="new-message-meta">
            <span class="new-message-name">${escapeHtml(p.name)}</span>
            <span class="new-message-sub">${escapeHtml(p.club || "No club yet")}</span>
          </span>
          <span class="new-message-arrow" aria-hidden="true">${wcIcon("chevron-right", { size: 20 })}</span>
        </button>
      </div>`).join("");
    newMessageList.querySelectorAll("[data-dm-player]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        newMessageModal.classList.remove("open");
        try {
          const threadId = await window.DB.ensureDirectThread(btn.dataset.dmPlayer);
          await loadThreads();
          activeThreadId = threadId;
          await openChat();
        } catch (e) {
          console.error(e);
          showToast(e.message || "Could not start that conversation.", "error");
        }
      });
    });
  }

  const newMessageBtn = document.getElementById("new-message-btn");
  if (newMessageBtn && newMessageModal) {
    newMessageBtn.addEventListener("click", async () => {
      messageSearchQuery = "";
      if (newMessageSearch) newMessageSearch.value = "";
      newMessageList.innerHTML = `<p class="page-loading">Loading players…</p>`;
      newMessageModal.classList.add("open");
      try { messagePlayers = await window.DB.listPlayers(); }
      catch (e) { console.error(e); messagePlayers = []; showToast("Could not load players right now.", "error"); }
      renderMessagePlayers();
      if (newMessageSearch) newMessageSearch.focus();
    });
  }
  if (newMessageSearch) {
    newMessageSearch.addEventListener("input", (e) => {
      messageSearchQuery = e.target.value;
      renderMessagePlayers();
    });
  }
  const closeNewMessage = document.getElementById("close-new-message-modal");
  if (closeNewMessage) closeNewMessage.addEventListener("click", () => newMessageModal.classList.remove("open"));
  if (newMessageModal) {
    newMessageModal.addEventListener("click", (e) => {
      if (e.target === newMessageModal) newMessageModal.classList.remove("open");
    });
  }

  let sendingChat = false;
  document.getElementById("send-chat-btn").addEventListener("click", async () => {
    if (sendingChat) return;
    const input = document.getElementById("chat-input");
    const sendBtn = document.getElementById("send-chat-btn");
    const text = input.value.trim();
    if (!text) return;
    sendingChat = true;
    if (sendBtn) sendBtn.disabled = true;
    try {
      await window.DB.sendThreadMessage(activeThreadId, text);
      input.value = "";
      await openChat();
    } catch (e) {
      console.error(e);
      showToast(e.message || "Something went wrong.", "error");
    } finally {
      sendingChat = false;
      if (sendBtn) sendBtn.disabled = !input.value.trim();
    }
  });

  const chatInputEl = document.getElementById("chat-input");
  const sendBtnEl = document.getElementById("send-chat-btn");
  chatInputEl.addEventListener("input", () => {
    if (!sendingChat) sendBtnEl.disabled = !chatInputEl.value.trim();
  });

  const chatFileEl = document.getElementById("chat-file");
  document.getElementById("chat-attach-btn").addEventListener("click", () => chatFileEl.click());
  chatFileEl.addEventListener("change", async () => {
    const file = chatFileEl.files && chatFileEl.files[0];
    chatFileEl.value = "";
    if (!file || !activeThreadId) return;
    try {
      showToast("Sending photo…");
      const url = await window.DB.uploadChatImage(file);
      await window.DB.sendThreadMessage(activeThreadId, "", { imageUrl: url });
      await afterChatAction();
      await renderInbox({ reuse: false });
    } catch (err) { showToast(err.message || "Could not send the photo.", "error"); }
  });

  document.getElementById("chat-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      document.getElementById("send-chat-btn").click();
    }
  });

  const liveInbox = debounce(async () => {
    await renderInbox();
    await refreshOpenChat();
  }, 220);
  if (window.DB?.isSupabase()) {
    window.DB.subscribeToInbox(liveInbox, "inbox-page-live");
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) liveInbox();
    });
  }

  threadList.innerHTML = `<p class="page-loading">Loading messages…</p>`;
  await renderInbox();

  // Notification deep link: inbox.html?thread=<id>
  const linkedThread = new URLSearchParams(location.search).get("thread");
  if (linkedThread) {
    const thread = threads.find((t) => t.id === linkedThread);
    if (thread) {
      let opened = false;
      if (thread.meetId && window.MeetHub) {
        opened = (await window.MeetHub.open(thread.meetId)) !== false;
      } else {
        activeThreadId = thread.id;
        opened = await openChat();
      }
      if (opened && window.WeClubUrl) window.WeClubUrl.removeParam("thread");
    } else {
      showToast("That conversation could not be found.", "error");
    }
  }
}

/* ---------------- DISCOVER / MEETS ---------------- */
async function initDiscoverPage() {
  let meets = [];
  const initialParams = new URLSearchParams(location.search);
  const urlDate = initialParams.get("date");
  const urlVenue = initialParams.get("venue");
  const urlView = initialParams.get("view");
  let activeDate = (urlDate && WECLUB_DATA.discoverDates.some((d) => d.id === urlDate))
    ? urlDate
    : (WECLUB_DATA.discoverDates[0] && WECLUB_DATA.discoverDates[0].id) || "d0";
  let searchQuery = "";
  let selectedMeetId = null;
  // 0 = any distance. A saved Home city only applies when "Near Home" is picked.
  let maxDistance = 0;
  let sportFilter = "";
  let availableOnly = false;
  let statusFilter = "all";
  let meetsLoaded = false;
  let searchTimer = null;
  let venueFilterId = urlVenue || null;
  let venueFilterVenue = null;
  let venueFilterInvalid = false;
  const collapsedGroups = new Set();
  let mapMode = false;
  let map = null;
  let markerLayer = null;
  let lastFilteredMeets = [];
  let mapResizeTimer = null;

  const dateStrip = document.getElementById("date-strip");
  const meetsContainer = document.getElementById("meets-container");
  const searchInput = document.getElementById("discover-search-input");
  const meetModal = document.getElementById("meet-detail-modal");
  const filterModal = document.getElementById("discover-filter-modal");
  const distanceSelect = document.querySelector('.discover-topbar select[aria-label="Distance"]');
  if (distanceSelect) distanceSelect.value = "0";
  const sportSelect = document.querySelector('.discover-topbar select[aria-label="Sports"]');
  const availableOnlyToggle = document.getElementById("available-only-toggle");
  const mapView = document.getElementById("discover-map-view");
  const mapEl = document.getElementById("discover-map");
  const mapFallback = document.getElementById("discover-map-fallback");
  const mapBtn = document.getElementById("map-view-btn");
  const mapRecenterBtn = document.getElementById("map-recenter-btn");
  const venueFilterBar = document.getElementById("venue-filter-bar");
  const venueFilterName = document.getElementById("venue-filter-name");
  const venueFilterClear = document.getElementById("venue-filter-clear");

  async function loadMeets(force) {
    if (meetsLoaded && !force) return;
    try {
      meets = await window.DB.listDiscoverMeets();
    } catch (e) {
      console.error(e);
      meets = window.DB?.isSupabase() ? [] : loadState("meets", WECLUB_DATA.meets);
      showToast("Could not load meets right now.", "error");
    }
    meetsLoaded = true;
  }

  async function loadVenueFilter() {
    if (!venueFilterId) return;
    try {
      const venues = await window.DB.listVenues();
      venueFilterVenue = (venues || []).find((v) => v.id === venueFilterId) || null;
      venueFilterInvalid = !venueFilterVenue;
    } catch (e) {
      console.error("Could not load the selected venue", e);
      venueFilterVenue = null;
      venueFilterInvalid = true;
    }
    renderVenueFilter();
  }

  function renderVenueFilter() {
    if (!venueFilterBar) return;
    if (!venueFilterId) {
      venueFilterBar.hidden = true;
      return;
    }
    venueFilterBar.hidden = false;
    const label = venueFilterVenue
      ? venueFilterVenue.name
      : venueFilterInvalid
        ? "Unknown venue"
        : venueFilterId;
    if (venueFilterName) venueFilterName.textContent = label;
    if (venueFilterClear) venueFilterClear.textContent = "Clear venue";
  }

  function matchesVenue(meet) {
    if (!venueFilterId) return true;
    if (!venueFilterVenue) return false;
    if (meet.venueId && meet.venueId === venueFilterVenue.id) return true;
    const norm = (value) => String(value || "").trim().toLowerCase();
    const target = norm(venueFilterVenue.name);
    return (
      (!!target && norm(meet.venueName) === target) ||
      (!!target && norm(meet.venue) === target) ||
      (!!target && norm(meet.location) === target)
    );
  }

  function clearVenueFilter() {
    venueFilterId = null;
    venueFilterVenue = null;
    venueFilterInvalid = false;
    renderVenueFilter();
    if (window.WeClubUrl) window.WeClubUrl.removeParam("venue");
    renderMeets();
  }

  function renderDates() {
    dateStrip.innerHTML =
      `<button type="button" class="date-filter-btn" title="Filter meets" aria-label="Filter meets">${wcIcon("list", { size: 20 })}</button>` +
      WECLUB_DATA.discoverDates.map((d) => `
        <button type="button" class="date-pill ${d.id === activeDate ? "active" : ""}" data-date="${d.id}" aria-pressed="${d.id === activeDate}">
          <span class="date-day">${escapeHtml(d.day)}</span>
          <span class="date-num">${escapeHtml(d.num)}</span>
        </button>`).join("");
  }

  dateStrip.addEventListener("click", (e) => {
    if (e.target.closest(".date-filter-btn")) { filterModal.classList.add("open"); return; }
    const dateBtn = e.target.closest("[data-date]");
    if (dateBtn) { activeDate = dateBtn.dataset.date; renderDates(); renderMeets(); }
  });

  function getCapClass(m) { if (!m.max) return "cap-open"; if (m.joined >= m.max) return "cap-full"; if (m.joined / m.max >= 0.85) return "cap-almost"; return "cap-open"; }
  function distanceKm(m) {
    const here = window.WeClubLocation && window.WeClubLocation.get();
    if (here && Number.isFinite(Number(m.lat)) && Number.isFinite(Number(m.lng)) && m.lat != null && m.lng != null) {
      return window.WeClubLocation.distanceKm(here, { lat: Number(m.lat), lng: Number(m.lng) });
    }
    return parseFloat(m.distance) || 0;
  }
  function distanceLabel(m) {
    const km = distanceKm(m);
    const here = window.WeClubLocation && window.WeClubLocation.get();
    return here && m.lat != null && m.lng != null ? (km < 10 ? km.toFixed(1) : Math.round(km)) + "km" : m.distance;
  }
  function mapCoord(value) {
    if (value === null || value === undefined || value === "") return NaN;
    const num = Number(value);
    return Number.isFinite(num) ? num : NaN;
  }

  function ensureMap() {
    if (map) return true;
    if (!window.L || !mapEl) return false;
    try {
      map = window.L.map(mapEl, { zoomControl: true, scrollWheelZoom: true })
        .setView([10.3157, 123.8854], 12);
      const tiles = window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      });
      tiles.on("tileerror", () => {
        const note = document.getElementById("map-tile-note");
        if (note) note.hidden = false;
      });
      tiles.addTo(map);
      markerLayer = window.L.layerGroup().addTo(map);
      return true;
    } catch (e) {
      console.error("Could not start the map", e);
      map = null;
      markerLayer = null;
      return false;
    }
  }

  function showMapFallback(filtered) {
    if (!mapFallback) return;
    if (mapEl) mapEl.hidden = true;
    mapFallback.hidden = false;
    const items = (filtered || []).filter((m) => m.venueName || m.venue || m.location);
    mapFallback.innerHTML = `
      <p class="map-fallback-title">Map view is unavailable right now.</p>
      <p class="map-fallback-sub">The interactive map could not load. These venues match your filters:</p>
      ${items.length
        ? `<div class="map-venue-list">${items.map((m) => `
            <button type="button" class="map-venue-item" data-map-meet="${escapeHtml(m.id)}">
              <span class="map-venue-pin" aria-hidden="true">${wcIcon("map-pin", { size: 18 })}</span>
              <span class="map-venue-main">
                <span class="map-venue-name">${escapeHtml(m.venueName || m.venue || m.location)}</span>
                <span class="map-venue-sub">${escapeHtml(m.title)} · ${escapeHtml(m.timeGroup || m.time || "")}</span>
              </span>
            </button>`).join("")}</div>`
        : `<p class="map-fallback-sub">No meets with venue details match your filters.</p>`}`;
    mapFallback.querySelectorAll("[data-map-meet]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedMeetId = btn.dataset.mapMeet;
        openMeetModal();
      });
    });
  }

  function renderMap(filtered) {
    if (!mapMode) return;
    if (!ensureMap()) {
      showMapFallback(filtered);
      return;
    }
    if (mapFallback) mapFallback.hidden = true;
    if (mapEl) mapEl.hidden = false;
    markerLayer.clearLayers();

    // Group meets at effectively the same coordinates so one marker can stand
    // for several meets instead of scattering slightly nudged fake pins.
    const groups = window.WeClubMap
      ? window.WeClubMap.groupMeetsByLocation(filtered || [])
      : [{ lat: 0, lng: 0, meets: filtered || [] }];
    const points = [];
    let groupedCount = 0;

    groups.forEach((group) => {
      if (!group.meets || !group.meets.length) return;
      if (group.meets.length > 1) groupedCount += group.meets.length;
      const point = [group.lat, group.lng];
      const marker = window.L.marker(point).addTo(markerLayer);
      const first = group.meets[0];
      marker.bindTooltip(
        group.meets.length > 1 ? `${group.meets.length} meets here` : (first.title || "Meet"),
        { direction: "top", offset: [0, -8] }
      );

      const popup = document.createElement("div");
      popup.className = "map-popup";
      popup.innerHTML = group.meets.length > 1
        ? `<div class="map-popup-club">${wcIcon("map-pin", { size: 14 })} ${group.meets.length} meets at this venue</div>`
        : `<div class="map-popup-club">${escapeHtml(first.club || "")} ${window.WeClubMeetSummary ? WeClubMeetSummary.ribbonHtml(first) : ""}</div>
           <div class="map-popup-title">${escapeHtml(first.title || "Meet")}</div>
           <div class="map-popup-meta">${wcIcon("map-pin", { size: 14 })} ${escapeHtml(first.venueName || first.venue || first.location || "")}</div>
           <div class="map-popup-meta">${wcIcon("clock", { size: 14 })} ${escapeHtml(first.timeGroup || first.time || "")} · ${first.joined}/${first.max || "∞"} players</div>`;

      group.meets.forEach((m, index) => {
        const openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.className = "map-popup-btn";
        openBtn.textContent = group.meets.length > 1
          ? `${m.title || "Meet"} · ${m.timeGroup || m.time || ""}`
          : "View meet";
        openBtn.addEventListener("click", () => {
          if (map) map.closePopup();
          selectedMeetId = m.id;
          openMeetModal();
        });
        popup.appendChild(openBtn);
        if (group.meets.length > 1 && index < group.meets.length - 1) {
          const gap = document.createElement("div");
          gap.className = "map-popup-gap";
          popup.appendChild(gap);
        }
      });

      marker.bindPopup(popup);
      points.push(point);
    });

    const legend = document.getElementById("map-legend-count");
    if (legend) {
      legend.textContent = groupedCount
        ? `${points.length} pins · ${groupedCount} meets grouped`
        : `${points.length} pin${points.length === 1 ? "" : "s"}`;
    }

    if (points.length) {
      map.fitBounds(points, { padding: [26, 26], maxZoom: 14 });
    } else if ((filtered || []).length) {
      // Meets exist but none have venue coordinates yet (for example before
      // 0010_clubs_venues.sql has run). Show the readable list instead.
      showMapFallback(filtered);
    } else {
      recenterMap();
    }
  }

  function recenterMap() {
    const center = window.WeClubMap ? window.WeClubMap.DEFAULT_CENTER : { lat: 10.3157, lng: 123.8854, zoom: 12 };
    if (!map) {
      if (mapMode) renderMap(lastFilteredMeets);
      return;
    }
    const points = (lastFilteredMeets || [])
      .map((m) => [mapCoord(m.lat), mapCoord(m.lng)])
      .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));
    if (points.length) map.fitBounds(points, { padding: [26, 26], maxZoom: 14 });
    else map.setView([center.lat, center.lng], center.zoom);
    map.invalidateSize();
  }

  function setMapMode(next) {
    mapMode = !!next;
    if (meetsContainer) meetsContainer.hidden = mapMode;
    if (mapView) mapView.hidden = !mapMode;
    if (mapBtn) {
      mapBtn.classList.toggle("active", mapMode);
      mapBtn.setAttribute("aria-pressed", String(mapMode));
      mapBtn.title = mapMode ? "List view" : "Map view";
      mapBtn.setAttribute("aria-label", mapMode ? "List view" : "Map view");
      mapBtn.innerHTML = wcIcon(mapMode ? "list" : "map-pin", { size: 20 });
    }
    if (mapMode) {
      renderMap(lastFilteredMeets);
      setTimeout(() => { if (map) map.invalidateSize(); }, 80);
    }
  }

  function wireNoteButtons() {
    meetsContainer.querySelectorAll("[data-clear-filters]").forEach((b) =>
      b.addEventListener("click", () => document.getElementById("reset-filters-btn").click()));
    meetsContainer.querySelectorAll("[data-jump-date]").forEach((b) =>
      b.addEventListener("click", () => { activeDate = b.dataset.jumpDate; renderDates(); renderMeets(); }));
  }

  async function renderMeets() {
    wcSkeleton(meetsContainer, 6, "row");
    await loadMeets();
    const q = searchQuery.trim().toLowerCase();
    const passes = (m, withDate) => {
      const matchDate = !withDate || m.dateId === activeDate;
      const matchQuery = !q || m.title.toLowerCase().includes(q) || m.club.toLowerCase().includes(q) || (m.location || "").toLowerCase().includes(q);
      const matchDistance = !maxDistance || distanceKm(m) <= maxDistance;
      const matchSport = !sportFilter || m.sport === sportFilter;
      const matchAvailability = !availableOnly || !m.max || m.joined < m.max;
      const matchVenue = matchesVenue(m);
      const status = window.WeClubMeetSummary ? WeClubMeetSummary.meetStatus(m) : "open";
      const matchStatus = statusFilter === "all" || status === statusFilter;
      return matchDate && matchQuery && matchDistance && matchSport && matchAvailability && matchVenue && matchStatus;
    };
    const filtered = meets.filter((m) => passes(m, true)).sort((a, b) => {
      // Open meets first within the day; ended and cancelled follow.
      const rank = (m) => ({ open: 0, ended: 1, cancelled: 2 }[window.WeClubMeetSummary ? WeClubMeetSummary.meetStatus(m) : "open"]);
      return rank(a) - rank(b);
    });

    lastFilteredMeets = filtered;

    // Meets on this day that only the filters are hiding, so it is never a mystery.
    const filtersOn = !!(maxDistance || sportFilter || availableOnly || statusFilter !== "all");
    let hiddenNote = "";
    if (filtersOn) {
      const dayAll = meets.filter((m) => m.dateId === activeDate && matchesVenue(m));
      const hidden = dayAll.length - filtered.length;
      if (hidden > 0) {
        hiddenNote = `<div class="filters-note" role="status">${hidden} more meet${hidden === 1 ? "" : "s"} on this day ${hidden === 1 ? "is" : "are"} hidden by your filters. <button type="button" class="filters-note-btn" data-clear-filters>Clear filters</button></div>`;
      }
    }
    const otherDays = (WECLUB_DATA.discoverDates || [])
      .map((d) => ({ d, n: meets.filter((m) => m.dateId === d.id && m.dateId !== activeDate).length }))
      .filter((x) => x.n > 0);

    if (filtered.length === 0) {
      meetsContainer.innerHTML = `${hiddenNote}<p style="text-align:center;padding:40px 20px 12px;color:var(--text-muted);font-size:14px;">${filtersOn ? "No meets match your filters for this day." : "No meets on this day."}</p>` +
        (otherDays.length ? `<div class="other-days"><span>Meets on other days:</span>${otherDays.map((x) => `<button type="button" class="other-day-chip" data-jump-date="${escapeHtml(x.d.id)}">${escapeHtml(x.d.day)} ${escapeHtml(x.d.num)} · ${x.n}</button>`).join("")}</div>` : "");
      wireNoteButtons();
      if (mapMode) renderMap(filtered);
      return;
    }

    const groups = {};
    filtered.forEach((m) => {
      const tg = m.timeGroup || m.time;
      if (!groups[tg]) groups[tg] = { items: [] };
      groups[tg].items.push(m);
    });

    meetsContainer.innerHTML = hiddenNote + Object.entries(groups).map(([time, group]) => {
      const isCollapsed = collapsedGroups.has(time);
      const cards = group.items.map((m) => `
        <div class="meet-card has-ribbon" data-meet="${m.id}">
          ${window.WeClubMeetSummary ? WeClubMeetSummary.ribbonHtml(m) : ""}
          <div class="meet-left">
            <div class="meet-logo" style="background:${safeColor(m.logoBg, "#ffffff")};color:${safeColor(m.logoColor, "#111827")};">${escapeHtml(m.logoText)}</div>
            <div style="min-width:0;flex:1;">
              <div class="meet-club">${escapeHtml(m.club)}</div>
              <div class="meet-title">${escapeHtml(m.title)}</div>
              <div class="meet-meta-row"><span class="meet-tag">${escapeHtml(m.tag)}</span><span class="meet-loc">${wcIcon("map-pin", { size: 14 })} ${escapeHtml(m.location)}</span></div>
            </div>
          </div>
          <div class="meet-right">
            <span>${wcIcon("paddle", { size: 18 })}</span>
            <span class="capacity-pill ${getCapClass(m)}">${m.joined}/${m.max || "∞"}</span>
            <span class="meet-dist">${escapeHtml(distanceLabel(m))}</span>
            ${m.isWaitlisted ? `<span class="waitlist-pill">Waitlisted</span>` : ""}
          </div>
        </div>`).join("");
      return `
      <section class="time-group-section ${isCollapsed ? "collapsed" : ""}">
        <button type="button" class="time-group-header" data-group-toggle="${escapeHtml(time)}" aria-expanded="${!isCollapsed}">
          <span class="time-group-title">${escapeHtml(time)} <span class="time-group-count">| ${group.items.length} meet${group.items.length === 1 ? "" : "s"}</span></span>
          <span class="time-group-chevron" aria-hidden="true">${wcIcon("chevron-down", { size: 16 })}</span>
        </button>
        <div class="time-group-body">${cards}</div>
      </section>`;
    }).join("");

    wireNoteButtons();
    meetsContainer.querySelectorAll("[data-group-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.groupToggle;
        if (collapsedGroups.has(key)) collapsedGroups.delete(key); else collapsedGroups.add(key);
        renderMeets();
      });
    });
    meetsContainer.querySelectorAll("[data-meet]").forEach((card) => {
      card.addEventListener("click", () => { selectedMeetId = card.dataset.meet; openMeetModal(); });
    });
    if (mapMode) renderMap(filtered);
  }

  async function openMeetModal() {
    await loadMeets();
    const m = meets.find((x) => x.id === selectedMeetId);
    if (!m) {
      // The meet may have been cancelled or removed by a live update.
      meetModal.classList.remove("open");
      selectedMeetId = null;
      return;
    }
    document.getElementById("meet-modal-title").textContent = m.title;
    document.getElementById("meet-modal-club").textContent = `${m.club} · ${m.location} (${m.distance})`;
    const status = [`Players: ${m.joined}/${m.max}`, m.timeGroup || m.time];
    if (m.isWaitlisted) status.push("On waitlist");
    document.getElementById("meet-modal-status").textContent = status.join(" · ");
    const joinBtn = document.getElementById("toggle-join-meet-btn");
    joinBtn.disabled = false;
    if (m.isJoined) { joinBtn.textContent = "Leave Meet"; joinBtn.className = "primary-btn secondary"; }
    else if (m.joinMode === "approval" && m.organizerId !== currentUser().id) {
      if (m.myJoinRequest === "pending") { joinBtn.textContent = "Request sent. Waiting for approval"; joinBtn.className = "primary-btn secondary"; joinBtn.disabled = true; }
      else { joinBtn.textContent = m.myJoinRequest === "declined" ? "Request declined. Ask again" : "Request to join"; joinBtn.className = "primary-btn"; }
    }
    else if (m.max && m.joined >= m.max) { joinBtn.textContent = m.isWaitlisted ? "Leave Waitlist" : "Join Waitlist"; joinBtn.className = m.isWaitlisted ? "primary-btn secondary" : "primary-btn"; }
    else { joinBtn.textContent = "Join Meet"; joinBtn.className = "primary-btn"; }
    meetModal.classList.add("open");
  }

  document.getElementById("toggle-join-meet-btn").addEventListener("click", async () => {
    try {
      const result = await window.DB.joinMeet(selectedMeetId);
      if (result && result.requested) showToast("Request sent. The organizer will answer soon.");
      await loadMeets(true);
      await openMeetModal();
      await renderMeets();
    } catch (e) { console.error(e); showToast(e.message || "Something went wrong.", "error"); }
  });

  document.getElementById("close-meet-modal").addEventListener("click", () => { meetModal.classList.remove("open"); });
  const modalCalBtn = document.getElementById("meet-modal-calendar");
  if (modalCalBtn) modalCalBtn.addEventListener("click", () => {
    const m = meets.find((x) => x.id === selectedMeetId);
    if (!m || !window.WeClubCalendar || !window.WeClubCalendar.downloadIcs(m)) { showToast("This meet has no date to add to a calendar.", "error"); return; }
    showToast("Calendar file downloaded.");
  });
  document.getElementById("open-meet-hub-btn").addEventListener("click", () => {
    if (!selectedMeetId || !window.MeetHub) return;
    meetModal.classList.remove("open");
    window.MeetHub.open(selectedMeetId);
  });
  document.getElementById("close-filter-modal").addEventListener("click", () => { filterModal.classList.remove("open"); });
  distanceSelect.addEventListener("change", (e) => { maxDistance = parseInt(e.target.value, 10) || 0; renderMeets(); });
  sportSelect.addEventListener("change", (e) => { sportFilter = e.target.value; renderMeets(); });
  availableOnlyToggle.addEventListener("change", (e) => { availableOnly = e.target.checked; renderMeets(); });
  const statusSelect = document.getElementById("status-filter");
  if (statusSelect) statusSelect.addEventListener("change", (e) => { statusFilter = e.target.value; renderMeets(); });
  document.getElementById("reset-filters-btn").addEventListener("click", () => {
    statusFilter = "all"; if (statusSelect) statusSelect.value = "all";
    availableOnly = false; availableOnlyToggle.checked = false; maxDistance = 0; distanceSelect.value = "0"; sportFilter = ""; sportSelect.value = ""; renderMeets();
  });
  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    // Debounce so typing does not refilter on every keystroke.
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderMeets, 150);
  });

  if (mapBtn) {
    mapBtn.setAttribute("aria-pressed", "false");
    mapBtn.addEventListener("click", () => setMapMode(!mapMode));
  }

  if (mapRecenterBtn) {
    mapRecenterBtn.addEventListener("click", () => recenterMap());
  }

  if (venueFilterClear) {
    venueFilterClear.addEventListener("click", clearVenueFilter);
  }

  if (mapView) {
    window.addEventListener("resize", () => {
      if (!mapMode) return;
      clearTimeout(mapResizeTimer);
      mapResizeTimer = setTimeout(() => { if (map) map.invalidateSize(); }, 150);
    });
  }

  const liveDiscover = debounce(async () => {
    await loadMeets(true);
    await renderMeets();
    if (selectedMeetId && meetModal.classList.contains("open")) await openMeetModal();
  }, 300);
  if (window.DB?.isSupabase()) {
    window.DB.subscribeToDiscover(liveDiscover, "discover-page-live");
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) liveDiscover();
    });
  }

  meetsContainer.innerHTML = `<p class="page-loading">Loading meets…</p>`;
  await loadVenueFilter();
  if (venueFilterId && !urlDate) {
    // A venue deep link should land on the first day that actually has a meet
    // at that venue instead of an empty default day.
    await loadMeets();
    if (venueFilterVenue) {
      const firstDate = (WECLUB_DATA.discoverDates || []).find((d) =>
        meets.some((m) => m.dateId === d.id && matchesVenue(m))
      );
      if (firstDate) activeDate = firstDate.id;
    }
  }
  renderDates();
  await renderMeets();
  if (urlView === "map") setMapMode(true);

  // Notification deep link: discover.html?meet=<id>. Meet Hub can open past
  // meets too, so let it resolve the id rather than requiring a discover row.
  const linkedMeet = initialParams.get("meet");
  if (linkedMeet) {
    if (window.MeetHub) {
      const opened = Promise.resolve(window.MeetHub.open(linkedMeet));
      opened.then((ok) => {
        if (ok !== false && window.WeClubUrl) window.WeClubUrl.removeParam("meet");
      });
    } else if (meets.some((m) => m.id === linkedMeet)) {
      selectedMeetId = linkedMeet;
      await openMeetModal();
      if (window.WeClubUrl) window.WeClubUrl.removeParam("meet");
    }
  }
}
