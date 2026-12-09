/* =========================================================
   WeClub Web App - Notification list rendering + deep links
   Used by nav.js (popover inbox) on every page.
   ========================================================= */
(function () {
  "use strict";

  const ICONS = {
    message: "message",
    comment: "message",
    reaction: "heart",
    kudos: "thumbs-up",
    meet_update: "calendar",
    meet_cancel: "alert",
    meet_ended: "award",
    meet_reminder: "clock",
    join_request: "user-plus",
    join_approved: "user-check",
    join_declined: "alert",
    kudos_closing: "award",
    match: "paddle",
    waitlist: "ticket",
    participant_join: "user-check",
    participant_leave: "log-out",
    club_announcement: "megaphone",
    invite: "mail",
    meet_invite: "mail",
    friend_request: "user-plus",
    friend_accept: "user-plus",
    system: "bell"
  };

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function timeAgo(iso) {
    const then = new Date(iso || 0).getTime();
    if (!Number.isFinite(then) || then <= 0) return "";
    const seconds = Math.max(0, Math.floor((Date.now() - then) / 1000));
    if (seconds < 60) return "Just now";
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return minutes + "m ago";
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return hours + "h ago";
    const days = Math.floor(hours / 24);
    if (days < 7) return days + "d ago";
    return new Date(then).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  function destination(n) {
    const page = String(n.linkPage || "").trim();
    const id = String(n.linkId || "").trim();
    if (!page) return "";
    if (page === "discover.html" && id) return "discover.html?meet=" + encodeURIComponent(id);
    if (page === "feed.html" && id) return "feed.html?post=" + encodeURIComponent(id);
    if (page === "inbox.html" && id) return "inbox.html?thread=" + encodeURIComponent(id);
    if (page === "club.html" && id) return "club.html?id=" + encodeURIComponent(id);
    if (!id) return page;
    return page + (page.includes("?") ? "&" : "?") + "id=" + encodeURIComponent(id);
  }

  function renderList(list) {
    if (!list || !list.length) {
      return `<div class="notif-empty">
        <span class="notif-empty-icon">${wcIcon("bell", { size: 40 })}</span>
        <p>You're all caught up. Meet invites, kudos, and replies will show up here.</p>
      </div>`;
    }
    return list.map((n) => {
      const icon = ICONS[n.type] || ICONS.system;
      const unread = !n.isRead;
      return `<button type="button" class="notification-item${unread ? " unread" : ""}" data-notification-id="${esc(n.id)}">
        <span class="notification-icon" aria-hidden="true">${wcIcon(icon, { size: 20 })}</span>
        <span class="notification-main">
          <span class="notification-title">${esc(n.title || "Notification")}</span>
          ${n.body ? `<span class="notification-text">${esc(n.body)}</span>` : ""}
          <span class="notification-time">${esc(timeAgo(n.createdAt))}</span>
        </span>
        ${unread ? `<span class="notification-dot" aria-label="Unread"></span>` : ""}
      </button>`;
    }).join("");
  }

  function bind(container, list, handlers) {
    if (!container) return;
    container.querySelectorAll("[data-notification-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const item = (list || []).find((n) => String(n.id) === btn.dataset.notificationId);
        if (!item) return;
        if (!item.isRead) {
          try {
            await window.DB.markNotificationRead(item.id);
            item.isRead = true;
          } catch (e) {
            console.error("Could not mark notification read", e);
          }
        }
        if (handlers && typeof handlers.onOpen === "function") {
          handlers.onOpen(item);
        }
      });
    });
  }

  window.WeClubNotifications = {
    icons: ICONS,
    timeAgo,
    destination,
    renderList,
    bind
  };
})();
