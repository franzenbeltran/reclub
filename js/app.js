/* =========================================================
   Reclub Web App - Page Controllers (Home, Feed, Inbox, Discover)
   Async data layer: DB (demo localStorage or Supabase)
   ========================================================= */

async function bootReclubApp() {
  if (document.body.dataset.reclubBooted) return;
  document.body.dataset.reclubBooted = "1";
  const page = document.body.dataset.page;
  try {
    if (window.DB?.isSupabase() && page !== "login") {
      // auth-guard.js owns the session/profile check and exposes its promise.
      if (window.RECLUB_AUTH_READY) {
        const session = await window.RECLUB_AUTH_READY;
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

  document.addEventListener("reclub:auth-changed", () => {
    location.reload();
  });

  if (page === "home") {
    initReclubNav("home");
    initHomePage();
  } else if (page === "feed") {
    initReclubNav("feed");
    await initFeedPage();
  } else if (page === "inbox") {
    initReclubNav("inbox");
    await initInboxPage();
  } else if (page === "discover") {
    document.querySelector('.app-shell')?.classList.add('has-nav');
    initReclubNav("discover");
    await initDiscoverPage();
  } else if (page === "clubs") {
    initReclubNav("discover");
    await initClubsPage();
  } else if (page === "club") {
    initReclubNav("discover");
    await initClubPage();
  }
}

document.addEventListener("DOMContentLoaded", bootReclubApp);
if (document.readyState !== "loading") bootReclubApp();

function currentUser() {
  return window.DB?.state.currentPlayer || RECLUB_DATA.user;
}

/* ---------------- HOME / DASHBOARD ---------------- */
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
      meets = window.DB?.isSupabase() ? [] : loadState("meets", RECLUB_DATA.meets);
      if (window.DB?.isSupabase()) showToast("Could not load activity right now.", "error");
    }
    const joinedMeets = meets.filter((m) => m.isJoined);

    if (filter === "active" && joinedMeets.length > 0) {
      activityArea.innerHTML = joinedMeets.map((m) => `
          <button type="button" class="home-meet-card" data-home-meet="${escapeHtml(m.id)}">
            <div>
              <div style="font-size:11px;font-weight:700;color:#6b7280;">${escapeHtml(m.club)}</div>
              <div style="font-size:14px;font-weight:800;">${escapeHtml(m.title)}</div>
              <div style="font-size:12px;color:#6b7280;">${escapeHtml(m.timeGroup || m.time)} · ${escapeHtml(m.location)}</div>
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

  async function load() {
    try { posts = await window.DB.listFeed(); }
    catch (e) { console.error(e); posts = []; showToast("Could not load the feed right now.", "error"); }
  }

  async function renderFeed() {
    await load();
    if (!posts.length) {
      feedList.innerHTML = `
        <div class="page-empty">
          <span class="page-empty-icon">📢</span>
          <p>No posts yet. Be the first to share something with the community.</p>
        </div>`;
      return;
    }
    const myId = window.DB?.state.currentPlayer?.id || (window.DB?.isSupabase() ? null : "p-6");
    feedList.innerHTML = posts.map((post) => `
      <article class="feed-card">
        <div class="feed-card-header">
          <div class="feed-author-wrap">
            <div class="club-avatar">
              <span>${escapeHtml(post.clubBadge)}</span>
              <span class="club-avatar-sub">${escapeHtml((post.author||"U").charAt(0).toUpperCase())}</span>
            </div>
            <div>
              <div class="feed-club-name">${escapeHtml(post.club)}</div>
              <div class="feed-meta">${escapeHtml(post.author)} · ${escapeHtml(post.time)}</div>
              ${post.isAnnouncement ? `<div class="announcement-tag">📣 Announcement</div>` : ""}
            </div>
          </div>
          ${post.authorId && myId && post.authorId === myId
            ? `<button type="button" class="feed-delete-btn" data-delete-post="${escapeHtml(post.id)}">Delete</button>`
            : ""}
        </div>
        <h2 class="feed-post-title">${escapeHtml(post.title)}</h2>
        <p class="feed-post-body">${escapeHtml(post.body)}${post.rsvpLink ? `\n\nRSVP: <a href="discover.html" class="feed-link">${escapeHtml(post.rsvpLink)}</a>` : ""}</p>
        ${post.embeddedMeet ? `
          <div class="embedded-meet" onclick="window.location.href='discover.html'">
            <div class="embedded-date-box">
              <span>🏓</span>
              <div class="embedded-date-day">${escapeHtml(post.embeddedMeet.day || '')}</div>
              <div class="embedded-date-day">${escapeHtml(post.embeddedMeet.date || '')}</div>
              <div class="embedded-date-time">${escapeHtml(post.embeddedMeet.time || '')}</div>
            </div>
            <div class="embedded-meet-info">
              <div><span class="ended-pill">${escapeHtml(post.embeddedMeet.status || '')}</span> <span class="embedded-club-label">${escapeHtml(post.embeddedMeet.club || '')}</span></div>
              <div class="embedded-meet-title">${escapeHtml(post.embeddedMeet.title || '')}</div>
              <div class="embedded-meet-loc">📍 ${escapeHtml(post.embeddedMeet.location || '')}</div>
              <div class="avatar-stack"><span>${escapeHtml(post.embeddedMeet.count || '')} ·</span><div class="avatar-dots"><span class="avatar-dot" style="background:#ef4444;">G</span><span class="avatar-dot" style="background:#3b82f6;">J</span><span class="avatar-dot" style="background:#10b981;">C</span><span class="avatar-dot" style="background:#6366f1;">H</span></div><span>${escapeHtml(post.embeddedMeet.extra || '')}</span></div>
            </div>
          </div>` : ""}
        <div class="feed-actions">
          <button type="button" class="feed-action-btn ${post.reacted ? "reacted" : ""}" data-react="${post.id}">
            <span>✌️</span><span>${post.reacted ? `Reacted (${post.reactCount})` : "React"}</span>
          </button>
          <button type="button" class="feed-action-btn" data-comment="${post.id}">
            <span>💬</span><span>Comment${post.comments.length ? ` (${post.comments.length})` : ""}</span>
          </button>
        </div>
      </article>`).join("");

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
    if (!post) return;
    const listEl = document.getElementById("comments-list");
    listEl.innerHTML = post.comments.length
      ? post.comments.map((c) => `
      <div style="background:#f3f4f6;padding:10px 12px;border-radius:12px;">
        <div style="font-size:12px;font-weight:800;">${escapeHtml(c.author)}</div>
        <div style="font-size:14px;margin-top:2px;">${escapeHtml(c.text)}</div>
      </div>`).join("")
      : `<p class="comments-empty">No comments yet. Start the conversation.</p>`;
    commentModal.classList.add("open");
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
    const club = u.club || (isReal ? "Reclub Community" : "Mad Lads Pickleball");
    const badgeSource = isReal ? club : "Mad Lads";
    const clubBadge = badgeSource.split(/\s+/).slice(0, 2).join(" ").toUpperCase().slice(0, 12);
    const post = { id: "post-" + Date.now(), authorId: u.id || (isReal ? null : "p-6"), club, clubBadge, author: (u.name || "User").split(" ")[0], time: "Just now", isAnnouncement: false, title, body, rsvpLink: "", embeddedMeet: null, reacted: false, reactCount: 0, comments: [] };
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
  if (linkedPost && posts.some((p) => p.id === linkedPost)) {
    activeCommentPostId = linkedPost;
    await openComments();
  }
}

/* ---------------- INBOX ---------------- */
async function initInboxPage() {
  let threads = [];
  let activeFilter = "all";
  let activeThreadId = null;

  const threadList = document.getElementById("thread-list");
  const filterCards = document.querySelectorAll(".inbox-filter-card");
  const chatModal = document.getElementById("chat-modal");
  const unreadBadge = document.getElementById("unread-count-badge");

  async function loadThreads() {
    try { threads = await window.DB.listThreads(); }
    catch (e) { console.error(e); threads = []; showToast("Could not load messages right now.", "error"); }
  }

  async function renderInbox() {
    await loadThreads();
    const unreadCount = threads.filter((t) => t.unread).length;
    unreadBadge.textContent = unreadCount;
    unreadBadge.style.display = unreadCount > 0 ? "flex" : "none";

    const filtered = threads.filter((t) => {
      if (activeFilter === "all") return true;
      if (activeFilter === "unread") return t.unread;
      return t.category === activeFilter;
    });

    if (!filtered.length) {
      const filteredOut = threads.length > 0;
      threadList.innerHTML = `
        <div class="page-empty">
          <span class="page-empty-icon">${filteredOut ? "🔍" : "💬"}</span>
          <p>${filteredOut
            ? "No conversations match this filter."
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
            filterCards.forEach((c) => c.classList.remove("active"));
            renderInbox();
          });
        }
      }
      return;
    }

    threadList.innerHTML = filtered.map((t) => {
      const avatarHtml = t.avatarType === "ended"
        ? `<div class="thread-avatar-ended"><span>🏓</span><span>Ended</span></div>`
        : `<div class="thread-avatar-round" style="background:${safeColor(t.avatarColor)};">${escapeHtml(t.avatarText)}</div>`;
      return `
        <div class="thread-item" data-thread="${t.id}">
          ${avatarHtml}
          <div class="thread-body">
            <div class="thread-title">${escapeHtml(t.title)}</div>
            ${t.preview ? `<div class="thread-preview ${t.unread ? "unread" : ""}">${escapeHtml(t.preview)}</div>` : ""}
          </div>
          <div class="thread-right">
            <span class="thread-date">${escapeHtml(t.date)}</span>
            ${t.unread ? `<span class="unread-dot"></span>` : ""}
            ${t.muted ? `<span class="muted-icon">🔕</span>` : ""}
          </div>
        </div>`;
    }).join("");

    threadList.querySelectorAll("[data-thread]").forEach((el) => {
      el.addEventListener("click", async () => {
        await loadThreads();
        const thread = threads.find((t) => t.id === el.dataset.thread);
        if (!thread) return;
        if (thread.meetId && window.MeetHub) { window.MeetHub.open(thread.meetId); return; }
        activeThreadId = thread.id;
        try { await openChat(); }
        catch (e) { console.error(e); showToast("Could not open this conversation.", "error"); }
      });
    });
  }

  document.addEventListener("reclub:inbox-updated", () => { renderInbox(); });

  function paintChat(thread, messages) {
    document.getElementById("chat-modal-title").textContent = thread.title;
    const msgContainer = document.getElementById("chat-messages");
    msgContainer.innerHTML = messages.length
      ? messages.map((m) => `<div class="chat-bubble ${m.sender}">${escapeHtml(m.text)}</div>`).join("")
      : `<p class="comments-empty">No messages yet. Say hello.</p>`;
    msgContainer.scrollTop = msgContainer.scrollHeight;
  }

  async function refreshOpenChat() {
    if (!chatModal.classList.contains("open") || !activeThreadId) return;
    const thread = threads.find((t) => t.id === activeThreadId);
    if (!thread) return;
    if (thread.unread) await window.DB.markThreadRead(thread.id);
    const messages = await window.DB.getThreadMessages(thread.id);
    paintChat(thread, messages);
  }

  async function openChat() {
    await loadThreads();
    const thread = threads.find((t) => t.id === activeThreadId);
    if (!thread) return;
    if (thread.unread) await window.DB.markThreadRead(thread.id);
    const messages = await window.DB.getThreadMessages(thread.id);
    chatModal.classList.add("open");
    paintChat(thread, messages);
    await renderInbox();
  }

  filterCards.forEach((card) => {
    card.addEventListener("click", () => {
      const f = card.dataset.inboxFilter;
      if (activeFilter === f) { activeFilter = "all"; card.classList.remove("active"); }
      else { filterCards.forEach((c) => c.classList.remove("active")); activeFilter = f; card.classList.add("active"); }
      renderInbox();
    });
  });

  document.getElementById("close-chat-modal").addEventListener("click", () => { chatModal.classList.remove("open"); });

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
      <button type="button" class="new-message-item" data-dm-player="${escapeHtml(p.id)}">
        <span class="thread-avatar-round" style="background:${safeColor(p.avatarColor)};">${escapeHtml(p.initials || "?")}</span>
        <span class="new-message-meta">
          <span class="new-message-name">${escapeHtml(p.name)}</span>
          <span class="new-message-sub">${escapeHtml(p.club || "No club yet")}</span>
        </span>
        <span class="new-message-arrow">›</span>
      </button>`).join("");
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
      if (sendBtn) sendBtn.disabled = false;
    }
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
      if (thread.meetId && window.MeetHub) {
        window.MeetHub.open(thread.meetId);
      } else {
        activeThreadId = thread.id;
        await openChat();
      }
    }
  }
}

/* ---------------- DISCOVER / MEETS ---------------- */
async function initDiscoverPage() {
  let meets = [];
  const urlDate = new URLSearchParams(location.search).get("date");
  let activeDate = (urlDate && RECLUB_DATA.discoverDates.some((d) => d.id === urlDate))
    ? urlDate
    : (RECLUB_DATA.discoverDates[0] && RECLUB_DATA.discoverDates[0].id) || "d0";
  let searchQuery = "";
  let selectedMeetId = null;
  let maxDistance = 20;
  let sportFilter = "";
  let availableOnly = false;
  let meetsLoaded = false;
  let searchTimer = null;
  const collapsedGroups = new Set();
  let mapMode = false;
  let map = null;
  let markerLayer = null;
  let lastFilteredMeets = [];

  const dateStrip = document.getElementById("date-strip");
  const meetsContainer = document.getElementById("meets-container");
  const searchInput = document.getElementById("discover-search-input");
  const meetModal = document.getElementById("meet-detail-modal");
  const filterModal = document.getElementById("discover-filter-modal");
  const distanceSelect = document.querySelector('.discover-topbar select[aria-label="Distance"]');
  const sportSelect = document.querySelector('.discover-topbar select[aria-label="Sports"]');
  const availableOnlyToggle = document.getElementById("available-only-toggle");
  const mapView = document.getElementById("discover-map-view");
  const mapEl = document.getElementById("discover-map");
  const mapFallback = document.getElementById("discover-map-fallback");
  const mapBtn = document.getElementById("map-view-btn");

  async function loadMeets(force) {
    if (meetsLoaded && !force) return;
    try {
      meets = await window.DB.listDiscoverMeets();
    } catch (e) {
      console.error(e);
      meets = window.DB?.isSupabase() ? [] : loadState("meets", RECLUB_DATA.meets);
      showToast("Could not load meets right now.", "error");
    }
    meetsLoaded = true;
  }

  function renderDates() {
    dateStrip.innerHTML =
      `<button type="button" class="date-filter-btn" title="Filter meets" aria-label="Filter meets">☰</button>` +
      RECLUB_DATA.discoverDates.map((d) => `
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
  function distanceKm(m) { return parseFloat(m.distance) || 0; }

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
              <span class="map-venue-pin" aria-hidden="true">📍</span>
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

    const points = [];
    const duplicates = {};
    (filtered || []).forEach((m) => {
      const lat = Number(m.lat);
      const lng = Number(m.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      const key = lat.toFixed(3) + "," + lng.toFixed(3);
      duplicates[key] = (duplicates[key] || 0) + 1;
      const index = duplicates[key] - 1;
      const radius = index === 0 ? 0 : 0.0007 * index;
      const angle = index * 2.4;
      const point = [lat + Math.sin(angle) * radius, lng + Math.cos(angle) * radius];

      const marker = window.L.marker(point).addTo(markerLayer);
      marker.bindTooltip(m.title, { direction: "top", offset: [0, -8] });

      const popup = document.createElement("div");
      popup.className = "map-popup";
      popup.innerHTML = `
        <div class="map-popup-club">${escapeHtml(m.club || "")}</div>
        <div class="map-popup-title">${escapeHtml(m.title || "Meet")}</div>
        <div class="map-popup-meta">📍 ${escapeHtml(m.venueName || m.venue || m.location || "")}</div>
        <div class="map-popup-meta">🕒 ${escapeHtml(m.timeGroup || m.time || "")} · ${m.joined}/${m.max || "∞"} players</div>`;
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "map-popup-btn";
      openBtn.textContent = "View meet";
      openBtn.addEventListener("click", () => {
        if (map) map.closePopup();
        selectedMeetId = m.id;
        openMeetModal();
      });
      popup.appendChild(openBtn);
      marker.bindPopup(popup);
      points.push(point);
    });

    if (points.length) {
      map.fitBounds(points, { padding: [26, 26], maxZoom: 14 });
    } else if ((filtered || []).length) {
      // Meets exist but none have venue coordinates yet (for example before
      // 0010_clubs_venues.sql has run). Show the readable list instead.
      showMapFallback(filtered);
    } else {
      map.setView([10.3157, 123.8854], 12);
    }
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
      mapBtn.textContent = mapMode ? "☰" : "📍";
    }
    if (mapMode) {
      renderMap(lastFilteredMeets);
      setTimeout(() => { if (map) map.invalidateSize(); }, 80);
    }
  }

  async function renderMeets() {
    await loadMeets();
    const q = searchQuery.trim().toLowerCase();
    const filtered = meets.filter((m) => {
      const matchDate = m.dateId === activeDate;
      const matchQuery = !q || m.title.toLowerCase().includes(q) || m.club.toLowerCase().includes(q) || (m.location || "").toLowerCase().includes(q);
      const matchDistance = distanceKm(m) <= maxDistance;
      const matchSport = !sportFilter || m.sport === sportFilter;
      const matchAvailability = !availableOnly || !m.max || m.joined < m.max;
      return matchDate && matchQuery && matchDistance && matchSport && matchAvailability;
    });

    lastFilteredMeets = filtered;
    if (filtered.length === 0) {
      meetsContainer.innerHTML = `<p style="text-align:center;padding:40px 20px;color:#6b7280;font-size:14px;">No meets match your filters for this day.</p>`;
      if (mapMode) renderMap(filtered);
      return;
    }

    const groups = {};
    filtered.forEach((m) => {
      const tg = m.timeGroup || m.time;
      if (!groups[tg]) groups[tg] = { items: [] };
      groups[tg].items.push(m);
    });

    meetsContainer.innerHTML = Object.entries(groups).map(([time, group]) => {
      const isCollapsed = collapsedGroups.has(time);
      const cards = group.items.map((m) => `
        <div class="meet-card" data-meet="${m.id}">
          <div class="meet-left">
            <div class="meet-logo" style="background:${safeColor(m.logoBg, "#ffffff")};color:${safeColor(m.logoColor, "#111827")};">${escapeHtml(m.logoText)}</div>
            <div style="min-width:0;flex:1;">
              <div class="meet-club">${escapeHtml(m.club)}</div>
              <div class="meet-title">${escapeHtml(m.title)}</div>
              <div class="meet-meta-row"><span class="meet-tag">${escapeHtml(m.tag)}</span><span class="meet-loc">📍 ${escapeHtml(m.location)}</span></div>
            </div>
          </div>
          <div class="meet-right">
            <span>🏓</span>
            <span class="capacity-pill ${getCapClass(m)}">${m.joined}/${m.max || "∞"}</span>
            <span class="meet-dist">${escapeHtml(m.distance)}</span>
            ${m.isWaitlisted ? `<span class="waitlist-pill">Waitlisted</span>` : ""}
          </div>
        </div>`).join("");
      return `
      <section class="time-group-section ${isCollapsed ? "collapsed" : ""}">
        <button type="button" class="time-group-header" data-group-toggle="${escapeHtml(time)}" aria-expanded="${!isCollapsed}">
          <span class="time-group-title">${escapeHtml(time)} <span class="time-group-count">| ${group.items.length} meet${group.items.length === 1 ? "" : "s"}</span></span>
          <span class="time-group-chevron" aria-hidden="true">⌄</span>
        </button>
        <div class="time-group-body">${cards}</div>
      </section>`;
    }).join("");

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
    if (m.isJoined) { joinBtn.textContent = "Leave Meet"; joinBtn.className = "primary-btn secondary"; }
    else if (m.max && m.joined >= m.max) { joinBtn.textContent = m.isWaitlisted ? "Leave Waitlist" : "Join Waitlist"; joinBtn.className = m.isWaitlisted ? "primary-btn secondary" : "primary-btn"; }
    else { joinBtn.textContent = "Join Meet"; joinBtn.className = "primary-btn"; }
    meetModal.classList.add("open");
  }

  document.getElementById("toggle-join-meet-btn").addEventListener("click", async () => {
    try {
      await window.DB.joinMeet(selectedMeetId);
      await loadMeets(true);
      await openMeetModal();
      await renderMeets();
    } catch (e) { console.error(e); showToast(e.message || "Something went wrong.", "error"); }
  });

  document.getElementById("close-meet-modal").addEventListener("click", () => { meetModal.classList.remove("open"); });
  document.getElementById("open-meet-hub-btn").addEventListener("click", () => {
    if (!selectedMeetId || !window.MeetHub) return;
    meetModal.classList.remove("open");
    window.MeetHub.open(selectedMeetId);
  });
  document.getElementById("close-filter-modal").addEventListener("click", () => { filterModal.classList.remove("open"); });
  distanceSelect.addEventListener("change", (e) => { maxDistance = parseInt(e.target.value, 10) || 0; renderMeets(); });
  sportSelect.addEventListener("change", (e) => { sportFilter = e.target.value; renderMeets(); });
  availableOnlyToggle.addEventListener("change", (e) => { availableOnly = e.target.checked; renderMeets(); });
  document.getElementById("reset-filters-btn").addEventListener("click", () => {
    availableOnly = false; availableOnlyToggle.checked = false; maxDistance = 20; distanceSelect.value = "20"; sportFilter = ""; sportSelect.value = ""; renderMeets();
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
  renderDates();
  await renderMeets();

  // Notification deep link: discover.html?meet=<id>. Meet Hub can open past
  // meets too, so let it resolve the id rather than requiring a discover row.
  const linkedMeet = new URLSearchParams(location.search).get("meet");
  if (linkedMeet) {
    if (window.MeetHub) window.MeetHub.open(linkedMeet);
    else if (meets.some((m) => m.id === linkedMeet)) {
      selectedMeetId = linkedMeet;
      await openMeetModal();
    }
  }
}
