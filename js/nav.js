/* =========================================================
   WeClub Web App - Shared Floating Bottom Nav & Popover Menu
   ========================================================= */

/* Close the shared info modal and tear down any realtime subscription that
   the currently-open view created. */
function closeWeClubSharedModal(modal) {
  if (!modal) return;
  modal.classList.remove("open");
  if (typeof modal._weclubNotifUnsub === "function") {
    try { modal._weclubNotifUnsub(); } catch (e) { console.warn("Could not stop notification updates", e); }
  }
  modal._weclubNotifUnsub = null;
  modal._weclubNotifRefresh = null;
}

/* Desktop/tablet sidebar (shown >= 768px by css/layout.css; the floating
   bottom nav is shown below that). Shared by every page via initWeClubNav. */
const SIDE_NAV_ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9.5Z"/><path d="M9 21v-6h6v6"/>',
  feed: '<path d="m3 11 18-5v12L3 13v-2Z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
  inbox: '<path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.4L3 21l1.9-5.7A8.4 8.4 0 1 1 21 11.5Z"/>',
  discover: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  clubs: '<path d="M12 3 4 6v6c0 4.4 3.2 8 8 9 4.8-1 8-4.6 8-9V6l-8-3Z"/>',
  players: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>'
};

function sideNavHtml(active, user) {
  const icon = (name) =>
    `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SIDE_NAV_ICONS[name]}</svg>`;
  const link = (key, href, label, extra) =>
    `<a href="${href}" class="side-nav-item ${active === key ? "active" : ""}"${active === key ? ' aria-current="page"' : ""}>${icon(key)}<span>${label}</span>${extra || ""}</a>`;
  return `
    <aside class="side-nav" aria-label="Primary navigation">
      <a href="index.html" class="side-nav-brand" aria-label="WeClub home"><span class="side-nav-logo">W</span><span>WeClub</span></a>
      <nav class="side-nav-links">
        ${link("home", "index.html", "Home")}
        ${link("feed", "feed.html", "Feed")}
        ${link("inbox", "inbox.html", "Chats", '<span class="nav-unread-badge" hidden></span>')}
        ${link("discover", "discover.html", "Discover")}
        ${link("clubs", "clubs.html", "Clubs")}
        ${link("players", "players.html", "Leaderboard")}
        ${link("profile", "profile-me.html", "My profile")}
      </nav>
      <button type="button" class="side-nav-item side-nav-more" data-open-more aria-label="More menu">${icon("more")}<span>More</span></button>
    </aside>`;
}

function initWeClubNav(activePage) {
  const navHost = document.getElementById("weclub-nav-host");
  if (!navHost) return;

  const isReal = !!window.DB?.isSupabase();
  const user = (window.DB && window.DB.state.currentPlayer) || WECLUB_DATA.user;
  const signedIn = !!(window.DB && window.DB.state.session);
  const authLabel = !isReal ? "Demo mode · local data" : signedIn ? "Sign out" : "Sign in";
  const initials = user.initials || (user.name || 'U').split(/\s+/).map(s=>s[0]).slice(0,2).join('').toUpperCase();
  const myId = user.id || (isReal ? "" : "p-6");
  // Demo mode keeps the photo on the stored demo player, not on WECLUB_DATA.user.
  const demoAvatarUrl = !isReal
    ? ((loadState("players", WECLUB_DATA.players) || []).find((p) => p.id === "p-6") || {}).avatarUrl || ""
    : "";
  // Demo notifications are sample data; real accounts load their inbox live.
  const notifCount = isReal
    ? 0
    : (WECLUB_DATA.notifications || []).filter((n) => !n.isRead).length;
  const pageFile = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  // Another player's profile (profile.html) is not one of the sidebar entries.
  const sideActive = /^(clubs|club|venue)\.html$/.test(pageFile)
    ? "clubs"
    : pageFile === "profile.html" ? "" : activePage === "profile-me" ? "profile" : activePage;
  navHost.innerHTML = sideNavHtml(sideActive, user) + `
    <div class="floating-nav-container">
      <nav class="floating-nav-pill" aria-label="Primary Navigation">
        <a href="index.html" class="nav-item ${activePage === "home" ? "active" : ""}" title="Home">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9.5Z"/>
            <line x1="9" y1="16" x2="15" y2="16"/>
          </svg>
        </a>
        <a href="feed.html" class="nav-item ${activePage === "feed" ? "active" : ""}" title="Feed">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
            <path d="m3 11 18-5v12L3 13v-2Z"/>
            <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>
          </svg>
        </a>
        <a href="inbox.html" class="nav-item ${activePage === "inbox" ? "active" : ""}" title="Inbox">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"/>
            <line x1="9" y1="10" x2="15" y2="10"/>
            <line x1="9" y1="14" x2="13" y2="14"/>
          </svg>
          <span class="nav-unread-badge" id="nav-inbox-badge" hidden></span>
        </a>
        <button type="button" class="nav-item" id="open-popover-btn" title="More Menu" aria-label="More menu" aria-expanded="false" aria-controls="popover-menu">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
            <path d="m7 15 5 5 5-5"/>
            <path d="m7 9 5-5 5 5"/>
          </svg>
        </button>
      </nav>

      <a href="discover.html" class="floating-search-btn" title="Discover Meets & Players">
        <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="11" cy="11" r="7"/>
          <path d="m21 21-4.3-4.3"/>
        </svg>
      </a>
    </div>

    <!-- Popover Menu Overlay -->
    <div class="popover-backdrop" id="popover-backdrop"></div>
    <div class="popover-menu" id="popover-menu">
      <div class="popover-profile-row">
        <a class="popover-profile-left" href="profile-me.html" title="My profile">
          ${WeClubAvatar.html({ ...user, initials, avatarUrl: user.avatarUrl || demoAvatarUrl, avatarColor: user.avatarColor || "#374151" }, "popover-avatar")}
          <div style="display:flex;flex-direction:column;line-height:1.2;">
            <span style="font-size:15px;font-weight:800;">${escapeHtml(user.name || 'Profile')}</span>
            <span style="font-size:11px;color:var(--text-muted);font-weight:600;">${escapeHtml(user.club || (isReal ? 'No club yet' : 'Local demo'))}</span>
          </div>
        </a>
        <div class="popover-profile-actions">
          <button type="button" class="popover-plus-btn" data-modal="create-menu" title="Create" aria-label="Create">+</button>
        </div>
      </div>

      <a href="profile-me.html" class="popover-link ${activePage === "profile-me" ? "active" : ""}">
        <span class="popover-link-left">${wcIcon("user", { size: 18 })} My profile</span>
      </a>
      <a href="index.html" class="popover-link ${activePage === "home" ? "active" : ""}">
        <span class="popover-link-left">${wcIcon("home", { size: 18 })} Home</span>
      </a>
      <a href="feed.html" class="popover-link ${activePage === "feed" ? "active" : ""}">
        <span class="popover-link-left">${wcIcon("megaphone", { size: 18 })} Feed</span>
      </a>
      <a href="inbox.html" class="popover-link ${activePage === "inbox" ? "active" : ""}">
        <span class="popover-link-left">${wcIcon("message", { size: 18 })} Inbox</span>
      </a>
      <button type="button" class="popover-link" data-modal="notifications">
        <span class="popover-link-left">${wcIcon("bell", { size: 18 })} Notifications</span>
        <span class="notif-badge" id="notif-count-badge" ${notifCount ? "" : "hidden"}>${notifCount}</span>
      </button>
      <button type="button" class="popover-link" data-modal="clubs">
        <span class="popover-link-left">${wcIcon("shield", { size: 18 })} My clubs</span>
      </button>
      <a href="players.html" class="popover-link ${activePage === "players" ? "active" : ""}">
        <span class="popover-link-left">${wcIcon("trophy", { size: 18 })} Player Kudos Search</span>
      </a>
      <button type="button" class="popover-link" data-modal="schedule">
        <span class="popover-link-left">${wcIcon("calendar", { size: 18 })} My schedule</span>
      </button>
      <button type="button" class="popover-link" data-modal="history">
        <span class="popover-link-left">${wcIcon("clock", { size: 18 })} My history</span>
      </button>
      <button type="button" class="popover-link" data-modal="stats">
        <span class="popover-link-left">${wcIcon("bar-chart", { size: 18 })} Statistics</span>
      </button>
      ${window.DB && window.DB.isAdmin && window.DB.isAdmin() ? `<a href="admin.html" class="popover-link ${activePage === "admin" ? "active" : ""}">
        <span class="popover-link-left">${wcIcon("flag", { size: 18 })} Reports (admin)</span>
      </a>` : ""}
      <a href="settings.html" class="popover-link ${activePage === "settings" ? "active" : ""}">
        <span class="popover-link-left">${wcIcon("settings", { size: 18 })} Settings</span>
      </a>
      <button type="button" class="popover-link" data-modal="help">
        <span class="popover-link-left">${wcIcon("help", { size: 18 })} Help</span>
      </button>
      <button type="button" class="popover-link" id="auth-action-btn">
        <span class="popover-link-left">${authLabel}</span>
      </button>
    </div>

    <!-- Shared Secondary Info Modal -->
    <div class="modal-overlay" id="shared-info-modal">
      <div class="modal-sheet" role="dialog" aria-modal="true" aria-label="Info">
        <div class="modal-header">
          <h3 class="modal-title" id="shared-modal-title">Info</h3>
          <button type="button" class="icon-btn dark" id="close-shared-modal" aria-label="Close info">${wcIcon("x", { size: 20 })}</button>
        </div>
        <div id="shared-modal-body"></div>
      </div>
    </div>
  `;

  const openBtn = document.getElementById("open-popover-btn");
  const backdrop = document.getElementById("popover-backdrop");
  const menu = document.getElementById("popover-menu");

  function closePopover() {
    backdrop.classList.remove("open");
    menu.classList.remove("open");
    openBtn.setAttribute("aria-expanded", "false");
  }

  openBtn.addEventListener("click", () => {
    const isOpen = menu.classList.contains("open");
    if (isOpen) {
      closePopover();
    } else {
      backdrop.classList.add("open");
      menu.classList.add("open");
      openBtn.setAttribute("aria-expanded", "true");
    }
  });

  backdrop.addEventListener("click", closePopover);
  document.querySelectorAll("[data-open-more]").forEach((btn) => {
    btn.addEventListener("click", () => openBtn.click());
  });

  const modal = document.getElementById("shared-info-modal");
  const modalTitle = document.getElementById("shared-modal-title");
  const modalBody = document.getElementById("shared-modal-body");

  document.getElementById("close-shared-modal").addEventListener("click", () => {
    closeWeClubSharedModal(modal);
  });

  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeWeClubSharedModal(modal);
  });

  menu.querySelectorAll("[data-modal]").forEach((el) => {
    el.addEventListener("click", () => {
      closePopover();
      const type = el.getAttribute("data-modal");
      openSharedModal(type, modal, modalTitle, modalBody);
    });
  });

  const authBtn = document.getElementById('auth-action-btn');
  if (authBtn) {
    authBtn.addEventListener('click', async () => {
      closePopover();
      if (!isReal) {
        if (window.showToast) window.showToast("Local demo mode — your data stays on this device.");
        return;
      }
      if (window.DB?.state.session) {
        await window.DB.signOut();
        location.replace('login.html');
      } else {
        location.href = 'login.html?next=' + encodeURIComponent(location.pathname.split('/').pop() || 'index.html');
      }
    });
  }

  /* Live unread badge on the Inbox nav item. */
  const navBadges = document.querySelectorAll(".nav-unread-badge");
  async function refreshNavUnread() {
    if (!navBadges.length || !isReal) return;
    try {
      const threads = await window.DB.listThreads();
      const count = threads.filter((t) => t.unread && !t.muted && !t.archived).length;
      navBadges.forEach((b) => {
        b.textContent = count > 99 ? "99+" : String(count);
        b.hidden = count === 0;
      });
    } catch (e) {
      console.error("Could not load unread count", e);
    }
  }
  if (isReal) {
    refreshNavUnread();
    window.DB.subscribeToInbox(refreshNavUnread, "nav-inbox-live");
  }

  /* Live notification badge. Uses the exact unread count instead of counting
     only the latest 50 rows. */
  const notifBadge = document.getElementById("notif-count-badge");
  async function refreshNotificationBadge() {
    try {
      const count = window.DB?.countUnreadNotifications
        ? await window.DB.countUnreadNotifications()
        : (await window.DB.listNotifications(50)).filter((n) => !n.isRead).length;
      if (notifBadge) {
        notifBadge.textContent = count > 99 ? "99+" : String(count);
        notifBadge.hidden = count === 0;
      }
    } catch (e) {
      console.error("Could not load notifications", e);
    }
  }
  if (window.DB) {
    refreshNotificationBadge();
    if (isReal) {
      window.DB.subscribeToNotifications(refreshNotificationBadge, "nav-notifications-live");
    }
    document.addEventListener("weclub:notifications-updated", refreshNotificationBadge);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) refreshNotificationBadge();
    });
  }
}

function openSharedModal(type, modal, titleEl, bodyEl, opts) {
  closeWeClubSharedModal(modal);
  const isReal = !!window.DB?.isSupabase();
  const user = (window.DB && window.DB.state.currentPlayer) || WECLUB_DATA.user;
  const myId = user.id || (isReal ? null : "p-6");
  const duprNum = Number(user.dupr);
  const duprLabel = Number.isFinite(duprNum) && duprNum > 0 ? duprNum.toFixed(2) : "—";
  const sports = user.sports || "Pickleball";
  const empty = (text) =>
    `<p style="font-size:14px;color:var(--text-muted);line-height:1.5;">${escapeHtml(text)}</p>`;

  async function loadNotifications() {
    const listEl = bodyEl.querySelector("#notif-list");
    if (!listEl) return;
    if (!listEl.dataset.loaded) {
      listEl.innerHTML = `<p class="page-loading">Loading notifications…</p>`;
    }
    try {
      const unreadPromise = window.DB.countUnreadNotifications
        ? window.DB.countUnreadNotifications()
        : window.DB.listNotifications(50).then((rows) => rows.filter((n) => !n.isRead).length);
      const [list, unread] = await Promise.all([window.DB.listNotifications(50), unreadPromise]);
      listEl.dataset.loaded = "1";
      titleEl.textContent = unread ? `Notifications (${unread})` : "Notifications";
      listEl.innerHTML = window.WeClubNotifications
        ? window.WeClubNotifications.renderList(list)
        : empty("Notifications are unavailable right now.");
      if (window.WeClubNotifications) {
        window.WeClubNotifications.bind(listEl, list, {
          onOpen: (item) => {
            const dest = window.WeClubNotifications.destination(item);
            closeWeClubSharedModal(modal);
            if (dest) location.href = dest;
          }
        });
      }
      const markAll = bodyEl.querySelector("#mark-all-notifs");
      if (markAll) markAll.hidden = unread === 0;
      const clearRead = bodyEl.querySelector("#clear-read-notifs");
      if (clearRead) clearRead.hidden = !list.some((n) => n.isRead);
    } catch (e) {
      console.error("Could not load notifications", e);
      listEl.dataset.loaded = "";
      listEl.innerHTML = `<div class="notif-error">
        <p>Could not load notifications right now.</p>
        <button type="button" class="primary-btn secondary" id="retry-notifs">Retry</button>
      </div>`;
      const retry = bodyEl.querySelector("#retry-notifs");
      if (retry) retry.addEventListener("click", loadNotifications);
      const markAll = bodyEl.querySelector("#mark-all-notifs");
      if (markAll) markAll.hidden = true;
      const clearRead = bodyEl.querySelector("#clear-read-notifs");
      if (clearRead) clearRead.hidden = true;
    }
  }

  function bindNotifications() {
    modal._weclubNotifRefresh = loadNotifications;

    const markAll = bodyEl.querySelector("#mark-all-notifs");
    if (markAll && !markAll.dataset.bound) {
      markAll.dataset.bound = "1";
      markAll.addEventListener("click", async () => {
        markAll.disabled = true;
        try {
          await window.DB.markAllNotificationsRead();
          await loadNotifications();
          if (window.showToast) window.showToast("All notifications marked as read.");
        } catch (e) {
          console.error(e);
          if (window.showToast) window.showToast("Could not mark notifications read.", "error");
        } finally {
          markAll.disabled = false;
        }
      });
    }

    const clearRead = bodyEl.querySelector("#clear-read-notifs");
    if (clearRead && !clearRead.dataset.bound) {
      clearRead.dataset.bound = "1";
      clearRead.addEventListener("click", async () => {
        if (clearRead.dataset.confirm !== "1") {
          clearRead.dataset.confirm = "1";
          clearRead.textContent = "Tap again to clear read";
          setTimeout(() => {
            if (clearRead.isConnected) {
              clearRead.dataset.confirm = "0";
              clearRead.textContent = "Clear read";
            }
          }, 3000);
          return;
        }
        clearRead.disabled = true;
        clearRead.textContent = "Clearing…";
        try {
          const removed = await window.DB.clearReadNotifications();
          await loadNotifications();
          if (window.showToast) {
            window.showToast(removed ? `Cleared ${removed} read notification${removed === 1 ? "" : "s"}.` : "No read notifications to clear.");
          }
        } catch (e) {
          console.error(e);
          if (window.showToast) window.showToast("Could not clear read notifications.", "error");
        } finally {
          clearRead.disabled = false;
          clearRead.dataset.confirm = "0";
          clearRead.textContent = "Clear read";
        }
      });
    }

    loadNotifications();
  }

  async function loadMyClubs() {
    const listEl = bodyEl.querySelector("#my-clubs-list");
    if (!listEl) return;
    try {
      const clubs = await window.DB.listMyClubs();
      if (!clubs.length) {
        listEl.innerHTML = `${empty("You haven't joined a club yet. Browse the club directory to find one.")}
          <a href="clubs.html" class="primary-btn" style="display:block;text-align:center;text-decoration:none;margin-top:12px;">Browse clubs</a>`;
        return;
      }
      listEl.innerHTML = clubs.map((c) => `
        <a class="club-modal-item" href="club.html?id=${encodeURIComponent(c.id)}">
          <span class="club-modal-logo" style="background:${safeColor(c.logoBg, "#ffffff")};color:${safeColor(c.logoColor, "#111827")};">${escapeHtml(c.logoText || c.name.slice(0, 2))}</span>
          <span class="club-modal-main">
            <span class="club-modal-name">${escapeHtml(c.name)}</span>
            <span class="club-modal-sub">${escapeHtml([c.city, c.location].filter(Boolean).join(" · ") || "WeClub club")}</span>
          </span>
          <span class="club-modal-arrow" aria-hidden="true">${wcIcon("chevron-right", { size: 20 })}</span>
        </a>`).join("") +
        `<a href="clubs.html" class="primary-btn secondary" style="display:block;text-align:center;text-decoration:none;margin-top:12px;">Browse all clubs</a>`;
    } catch (e) {
      console.error(e);
      listEl.innerHTML = empty("Could not load your clubs right now.");
    }
  }

  const SPORTS = ["Pickleball", "Badminton", "Tennis", "Padel", "Multi-sport"];
  const TAGS = ["Social", "Doubles", "Competitive", "Training", "Open Play"];

  function sportsOptions(selected) {
    return SPORTS.map((s) => `<option value="${s}"${s === selected ? " selected" : ""}>${s}</option>`).join("");
  }

  function localIsoDate(d) {
    return (
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0")
    );
  }

  function createFormHtml() {
    const today = new Date();
    const todayIso = localIsoDate(today);
    const span = Math.max(1, ((WECLUB_DATA.discoverDates || []).length || 14) - 1);
    const maxIso = localIsoDate(new Date(today.getTime() + span * 86400000));
    return `
      <form id="create-meet-form" class="stack-form" novalidate>
        <label class="stack-field">Meet title
          <input id="cm-title" class="text-input" type="text" maxlength="120" placeholder="e.g. Friday Night Open Play" />
        </label>
        <div class="stack-row">
          <label class="stack-field">Sport
            <select id="cm-sport" class="text-input">${sportsOptions("Pickleball")}</select>
          </label>
          <label class="stack-field">Tag
            <select id="cm-tag" class="text-input">${TAGS.map((t) => `<option>${t}</option>`).join("")}</select>
          </label>
        </div>
        <label class="stack-field">Club / host
          <select id="cm-club-picker" class="text-input" disabled aria-busy="true">
            <option value="">Loading clubs…</option>
          </select>
        </label>
        <label class="stack-field">Saved venue
          <select id="cm-venue-picker" class="text-input">${venueOptionsHtml("")}</select>
        </label>
        <label class="stack-field">Venue name
          <input id="cm-venue" class="text-input" type="text" maxlength="80" placeholder="Court name" />
        </label>
        <label class="stack-field">Location
          <input id="cm-location" class="text-input" type="text" maxlength="80" placeholder="Area / city" />
        </label>
        <div class="stack-row">
          <label class="stack-field">Date
            <input id="cm-date" class="text-input" type="date" min="${todayIso}" max="${maxIso}" value="${todayIso}" />
          </label>
          <label class="stack-field">Fee (₱)
            <input id="cm-fee" class="text-input" type="number" min="0" step="1" value="150" />
          </label>
        </div>
        <div class="stack-row">
          <label class="stack-field">Start
            <input id="cm-start" class="text-input" type="time" value="18:00" />
          </label>
          <label class="stack-field">End
            <input id="cm-end" class="text-input" type="time" value="21:00" />
          </label>
        </div>
        <label class="stack-field">Max players
          <input id="cm-max" class="text-input" type="number" min="0" step="1" value="16" />
        </label>
        <label class="stack-field">Who can join
          <select id="cm-join-mode" class="text-input">
            <option value="open" selected>Anyone</option>
            <option value="approval">Needs my approval</option>
            <option value="club_only">Club members only</option>
          </select>
        </label>
        <label class="stack-field">Description
          <textarea id="cm-desc" class="text-input" rows="3" maxlength="1000" placeholder="What should players know?"></textarea>
        </label>
        <p id="cm-error" class="form-error" role="alert" hidden></p>
        <button type="submit" class="primary-btn" id="cm-submit">Create Meet</button>
      </form>`;
  }

  /* ---------- "+" chooser: meet, competition, club ---------- */
  function createMenuHtml() {
    const card = (key, icon, title, text, soon) => `
      <button type="button" class="create-card" data-create-card="${key}">
        <span class="create-card-icon">${wcIcon(icon, { size: 26 })}</span>
        <span class="create-card-body">
          <span class="create-card-title">${title}${soon ? ` <span class="soon-pill">Soon</span>` : ""}</span>
          <span class="create-card-text">${text}</span>
        </span>
        <span class="create-card-arrow" aria-hidden="true">${wcIcon("chevron-right", { size: 20 })}</span>
      </button>`;
    return `<div class="create-menu">
      ${card("create", "calendar", "Create meet", "Quickly put together a game or class with a basic match generator for casual round robins.")}
      ${card("create-competition", "trophy", "Create competition", "Organize a formal tournament or league with registration, match, and stats tracking. Most common formats supported.", true)}
      ${card("create-club", "shield", "Create club", "Get your members or friends together all in one place. Share photos, chat, and organize regular activities.")}
    </div>`;
  }

  function bindCreateMenu() {
    bodyEl.querySelectorAll("[data-create-card]").forEach((btn) => {
      btn.addEventListener("click", () => openSharedModal(btn.dataset.createCard, modal, titleEl, bodyEl, { fromMenu: true }));
    });
  }

  function bindCreateGo() {
    bodyEl.querySelectorAll("[data-create-go]").forEach((btn) => {
      if (btn.classList.contains("create-back")) return;
      btn.addEventListener("click", () => openSharedModal(btn.dataset.createGo, modal, titleEl, bodyEl, { fromMenu: true }));
    });
  }

  function createClubFormHtml() {
    return `
      <form id="create-club-form" class="stack-form" novalidate>
        <label class="stack-field">Club name
          <input id="cc-name" class="text-input" type="text" maxlength="40" placeholder="e.g. Sunday Dinkers" autocomplete="off" />
        </label>
        <label class="stack-field">City
          <input id="cc-city" class="text-input" type="text" maxlength="80" placeholder="e.g. Cebu City" autocomplete="off" />
        </label>
        <label class="stack-field">About the club
          <textarea id="cc-desc" class="text-input" rows="3" maxlength="400" placeholder="What does your club play, and who is it for?"></textarea>
        </label>
        <p id="cc-error" class="form-error" role="alert" hidden></p>
        <button type="submit" class="primary-btn" id="cc-submit">Create club</button>
      </form>`;
  }

  function bindCreateClubForm() {
    const form = bodyEl.querySelector("#create-club-form");
    if (!form) return;
    const errEl = form.querySelector("#cc-error");
    const btn = form.querySelector("#cc-submit");
    const showErr = (msg) => { errEl.textContent = msg || ""; errEl.hidden = !msg; };
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      showErr("");
      btn.disabled = true;
      btn.setAttribute("aria-busy", "true");
      btn.textContent = "Creating…";
      try {
        const club = await window.DB.createClub({
          name: form.querySelector("#cc-name").value,
          city: form.querySelector("#cc-city").value,
          description: form.querySelector("#cc-desc").value
        });
        closeWeClubSharedModal(modal);
        if (window.showToast) window.showToast("Club created. Opening it…");
        setTimeout(() => { location.href = "club.html?id=" + encodeURIComponent(club.id); }, 400);
      } catch (err) {
        showErr(err.message || "Could not create the club.");
        btn.disabled = false;
        btn.removeAttribute("aria-busy");
        btn.textContent = "Create club";
      }
    });
  }

  function bindCreateForm() {
    const form = bodyEl.querySelector("#create-meet-form");
    if (!form) return;
    const venuePicker = form.querySelector("#cm-venue-picker");
    const venueInput = form.querySelector("#cm-venue");
    const locationInput = form.querySelector("#cm-location");
    const clubPicker = form.querySelector("#cm-club-picker");
    let pendingVenueClubId = null;

    function applyVenueClub() {
      if (!clubPicker || !pendingVenueClubId) return;
      const hasOption = Array.from(clubPicker.options).some((opt) => opt.value === pendingVenueClubId);
      if (hasOption) clubPicker.value = pendingVenueClubId;
    }

    if (clubPicker && window.DB?.listClubs) {
      const preferred =
        user.clubId ||
        (Array.isArray(user.clubIds) ? user.clubIds[0] : "") ||
        "";
      window.DB.listClubs().then((clubs) => {
        const list = Array.isArray(clubs) ? clubs : [];
        clubPicker.innerHTML =
          `<option value="">Community meet (no club)</option>` +
          list.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join("");
        let selectedId = preferred;
        if (selectedId && !list.some((c) => c.id === selectedId)) selectedId = "";
        if (!selectedId && user.club) {
          const byName = list.find(
            (c) => String(c.name || "").toLowerCase() === String(user.club).toLowerCase()
          );
          if (byName) selectedId = byName.id;
        }
        if (selectedId) clubPicker.value = selectedId;
        applyVenueClub();
        clubPicker.disabled = false;
        clubPicker.removeAttribute("aria-busy");
      }).catch((e) => {
        console.error(e);
        clubPicker.innerHTML = `<option value="">Community meet (no club)</option>`;
        clubPicker.disabled = false;
        clubPicker.removeAttribute("aria-busy");
      });
    }

    if (venuePicker) {
      venuePicker.addEventListener("change", () => {
        const opt = venuePicker.selectedOptions && venuePicker.selectedOptions[0];
        if (!opt || !opt.value) return;
        if (venueInput) venueInput.value = opt.dataset.name || opt.textContent.split(" · ")[0];
        if (locationInput && !locationInput.value) locationInput.value = opt.dataset.city || "";
        pendingVenueClubId = opt.dataset.clubId || null;
        applyVenueClub();
      });
      if (venueInput) {
        venueInput.addEventListener("input", () => {
          const opt = venuePicker.selectedOptions && venuePicker.selectedOptions[0];
          if (opt && opt.dataset.name && venueInput.value !== opt.dataset.name) venuePicker.value = "";
        });
      }
      if (window.DB?.listVenues) {
        window.DB.listVenues().then((list) => {
          if (list && list.length) venuePicker.innerHTML = venueOptionsHtml(venuePicker.value, list);
        }).catch(() => {});
      }
    }
    const errEl = bodyEl.querySelector("#cm-error");
    const showErr = (msg) => { if (errEl) { errEl.textContent = msg || ""; errEl.hidden = !msg; } };
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      showErr("");
      const btn = form.querySelector("#cm-submit");
      if (btn) { btn.disabled = true; btn.textContent = "Creating…"; }
      try {
        const selectedClub = clubPicker && clubPicker.selectedOptions ? clubPicker.selectedOptions[0] : null;
        const clubId = (clubPicker && clubPicker.value) || null;
        const clubName = clubId && selectedClub ? selectedClub.textContent.trim() : "";
        const meet = await window.DB.createMeet({
          title: form.querySelector("#cm-title").value,
          sport: form.querySelector("#cm-sport").value,
          tag: form.querySelector("#cm-tag").value,
          clubId,
          club: clubName,
          venue: form.querySelector("#cm-venue").value,
          venueId: form.querySelector("#cm-venue-picker")?.value || null,
          location: form.querySelector("#cm-location").value,
          date: form.querySelector("#cm-date").value,
          startTime: form.querySelector("#cm-start").value,
          endTime: form.querySelector("#cm-end").value,
          fee: form.querySelector("#cm-fee").value,
          maxPlayers: form.querySelector("#cm-max").value,
          joinMode: form.querySelector("#cm-join-mode").value,
          description: form.querySelector("#cm-desc").value
        });
        closeWeClubSharedModal(modal);
        if (window.showToast) window.showToast("Meet created. Opening Discover…");
        setTimeout(() => {
          location.href = "discover.html?date=" + encodeURIComponent(meet.dateId || "d0");
        }, 500);
      } catch (err) {
        showErr(err.message || "Could not create the meet.");
        if (btn) { btn.disabled = false; btn.textContent = "Create Meet"; }
      }
    });
  }

  /* Upcoming joined meets, soonest first, each with Add to calendar. */
  async function renderSchedule() {
    let meets = [];
    try { meets = await window.DB.listDiscoverMeets(); }
    catch (e) { console.error(e); bodyEl.innerHTML = empty("Could not load your schedule right now."); return; }
    const cal = window.WeClubCalendar;
    const rows = cal ? cal.upcomingReminders(meets, null, 24 * 90) : [];
    if (!rows.length) {
      bodyEl.innerHTML = empty("Nothing coming up. Join a meet in Discover and it will show here.");
      return;
    }
    bodyEl.innerHTML = rows.map((r) => `
      <div class="schedule-row">
        <button type="button" class="schedule-open" data-schedule-meet="${escapeHtml(r.meet.id)}">
          <span class="schedule-title">${escapeHtml(r.meet.title)}</span>
          <span class="schedule-sub">${escapeHtml([r.meet.dateLabel, r.meet.time].filter(Boolean).join(" · "))} · ${escapeHtml(r.label)}</span>
        </button>
        <button type="button" class="schedule-cal" data-schedule-ics="${escapeHtml(r.meet.id)}" aria-label="Add ${escapeHtml(r.meet.title)} to calendar">${wcIcon("calendar", { size: 18 })}<span>Add</span></button>
      </div>`).join("");
    bodyEl.querySelectorAll("[data-schedule-meet]").forEach((b) => b.addEventListener("click", () => {
      closeWeClubSharedModal(modal);
      if (window.MeetHub) window.MeetHub.open(b.dataset.scheduleMeet);
    }));
    bodyEl.querySelectorAll("[data-schedule-ics]").forEach((b) => b.addEventListener("click", () => {
      const meet = rows.map((r) => r.meet).find((m) => String(m.id) === b.dataset.scheduleIcs);
      if (!meet || !cal.downloadIcs(meet)) { if (window.showToast) window.showToast("This meet has no date to add to a calendar.", "error"); return; }
      if (window.showToast) window.showToast("Calendar file downloaded.");
    }));
  }

  function renderHistory() {
    bodyEl.innerHTML = `<p class="page-loading">Loading your meets…</p>`;
    (async () => {
      const meets = await window.DB.listMyMeetHistory();
      if (!meets.length) {
        bodyEl.innerHTML = empty("No past meets yet. Join a meet and it will show up here with your matches and kudos.");
        return;
      }
      bodyEl.innerHTML = meets.map((m) => `
        <button type="button" class="history-item" data-history-meet="${escapeHtml(m.id)}">
          <span class="history-date">${escapeHtml(m.dateLabel || "")}</span>
          <span class="history-main">
            <span class="history-title">${escapeHtml(m.title)} <span class="meet-ribbon is-ended">Ended</span></span>
            <span class="history-sub">${escapeHtml(m.club || "")} · ${escapeHtml(m.time || "")}</span>
          </span>
          <span class="history-arrow" aria-hidden="true">${wcIcon("chevron-right", { size: 20 })}</span>
        </button>`).join("");
      bodyEl.querySelectorAll("[data-history-meet]").forEach((btn) => {
        btn.addEventListener("click", () => {
          closeWeClubSharedModal(modal);
          if (window.MeetHub) window.MeetHub.open(btn.dataset.historyMeet);
          else if (window.showToast) window.showToast("Open this meet from Discover.");
        });
      });
    })().catch((e) => {
      console.error(e);
      bodyEl.innerHTML = empty("Could not load your history right now.");
    });
  }

  function renderStats() {
    bodyEl.innerHTML = `<p class="page-loading">Loading stats…</p>`;
    (async () => {
      const stats = await window.DB.getMyStats();
      bodyEl.innerHTML = `
        <div class="stats-grid">
          <div class="stats-cell"><div class="stats-value">${escapeHtml(duprLabel)}</div><div class="stats-label">DUPR</div></div>
          <div class="stats-cell"><div class="stats-value">${escapeHtml(String(stats.meetsPlayed))}</div><div class="stats-label">Meets played</div></div>
          <div class="stats-cell"><div class="stats-value">${escapeHtml(String(stats.matchesPlayed || 0))}</div><div class="stats-label">Matches played</div></div>
          <div class="stats-cell"><div class="stats-value">${escapeHtml(String(stats.wins || 0))}</div><div class="stats-label">Wins</div></div>
          <div class="stats-cell"><div class="stats-value">${escapeHtml(String(stats.kudos))}</div><div class="stats-label">Kudos received</div></div>
        </div>
        <p style="font-size:13px;color:var(--text-muted);margin:12px 0;">Primary sport: <strong>${escapeHtml(sports)}</strong></p>
        <a href="players.html" class="primary-btn" style="display:block;text-align:center;text-decoration:none;">View Player Kudos Leaderboard</a>`;
    })().catch((e) => {
      console.error(e);
      bodyEl.innerHTML = empty("Could not load your stats right now.");
    });
  }

  const views = {
    notifications: {
      title: "Notifications",
      html: `
        <div id="notif-list" class="notification-list">
          <p class="page-loading">Loading notifications…</p>
        </div>
        <button type="button" class="primary-btn secondary notif-mark-all" id="mark-all-notifs" hidden>Mark all as read</button>
        <button type="button" class="primary-btn secondary notif-clear-read" id="clear-read-notifs" hidden>Clear read</button>`,
      after: bindNotifications
    },
    clubs: {
      title: "My Clubs",
      html: `<div id="my-clubs-list" class="club-modal-list"><p class="page-loading">Loading your clubs…</p></div>`,
      after: loadMyClubs
    },
    schedule: {
      title: "My schedule",
      html: `<p class="page-loading">Loading your meets…</p>`,
      after: renderSchedule
    },
    history: {
      title: "My History",
      html: `<p class="page-loading">Loading your meets…</p>`,
      after: renderHistory
    },
    stats: {
      title: "Statistics",
      html: `<p class="page-loading">Loading stats…</p>`,
      after: renderStats
    },
    help: {
      title: "Help & Support",
      html: `<p style="font-size:14px;color:var(--text-secondary);">Need help with WeClub? Reach out via WeClub Feedback in your Inbox.</p>`
    },
    "create-menu": {
      title: "Create",
      html: createMenuHtml(),
      after: bindCreateMenu
    },
    create: {
      title: "Create Meet",
      html: createFormHtml(),
      after: bindCreateForm
    },
    "create-competition": {
      title: "Create competition",
      html: `<div class="create-soon">
        <span class="create-soon-icon">${wcIcon("trophy", { size: 40 })}</span>
        <h4>Competitions are coming soon</h4>
        <p>Formal tournaments and leagues with registration, brackets and stats tracking are on the way. For now you can run casual round robins with a meet and the match generator.</p>
        <button type="button" class="primary-btn" data-create-go="create">Create a meet instead</button>
      </div>`,
      after: bindCreateGo
    },
    "create-club": {
      title: "Create club",
      html: createClubFormHtml(),
      after: bindCreateClubForm
    }
  };

  const view = views[type] || { title: "WeClub", html: "" };
  titleEl.textContent = view.title;
  bodyEl.innerHTML = view.html;
  if (opts && opts.fromMenu) {
    bodyEl.insertAdjacentHTML(
      "afterbegin",
      `<button type="button" class="create-back" data-create-go="create-menu">${wcIcon("chevron-left", { size: 18 })} Back</button>`
    );
    bodyEl.querySelector(".create-back").addEventListener("click", () => openSharedModal("create-menu", modal, titleEl, bodyEl));
  }
  modal.classList.add("open");
  if (typeof view.after === "function") {
    try { view.after(); } catch (e) { console.error(e); }
  }

  /* Keep the open notification list fresh while it is visible, and stop the
     channel when the modal closes. subscribeChannel also replaces any channel
     with the same key, so duplicate subscriptions cannot pile up. */
  if (type === "notifications" && isReal && typeof window.DB?.subscribeToNotifications === "function") {
    const refresh = debounce(() => {
      if (modal.classList.contains("open") && typeof modal._weclubNotifRefresh === "function") {
        modal._weclubNotifRefresh();
      }
    }, 250);
    modal._weclubNotifUnsub = window.DB.subscribeToNotifications(refresh, "nav-notif-popover");
  }
}
