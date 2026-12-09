/* =========================================================
   WeClub Web App - Messenger-style chat helpers
   Pure functions (no DOM access) used by the inbox page and unit tests.
   ========================================================= */

(function () {
  "use strict";

  const GAP_MS = 15 * 60 * 1000;

  function toTime(value) {
    if (!value) return NaN;
    const t = new Date(value).getTime();
    return Number.isFinite(t) ? t : NaN;
  }

  /* "3:42 PM" today, "Mon 3:42 PM" this week, "Dec 5, 3:42 PM" otherwise. */
  function formatChatTime(value, now) {
    const t = toTime(value);
    if (!Number.isFinite(t)) return "";
    const d = new Date(t);
    const ref = now ? new Date(now) : new Date();
    const clock = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    const startOfDay = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const days = Math.round((startOfDay(ref) - startOfDay(d)) / 86400000);
    if (days <= 0) return clock;
    if (days < 7) return d.toLocaleDateString("en-US", { weekday: "short" }) + " " + clock;
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) + ", " + clock;
  }

  /* Turns a flat message list into render items: centered time separators
     plus messages flagged first/last within a run of the same sender. */
  function groupChatMessages(messages, now) {
    const list = Array.isArray(messages) ? messages : [];
    const items = [];
    let prev = null;
    let prevTime = NaN;
    list.forEach((m) => {
      if (!m) return;
      const sender = m.sender === "outgoing" ? "outgoing" : "incoming";
      const time = toTime(m.at);
      const gap = Number.isFinite(time) && (!Number.isFinite(prevTime) || time - prevTime > GAP_MS);
      if (gap) {
        items.push({ type: "time", label: formatChatTime(m.at, now) });
        prev = null;
      }
      const senderId = m.senderId || null;
      const item = {
        type: "msg",
        id: m.id == null ? null : m.id,
        sender,
        senderId,
        text: String(m.text == null ? "" : m.text),
        imageUrl: m.imageUrl || "",
        reactions: m.reactions || {},
        deleted: !!m.deleted,
        first: true,
        last: true
      };
      if (prev && prev.sender === sender && (sender === "outgoing" || prev.senderId === senderId)) {
        prev.last = false;
        item.first = false;
      }
      items.push(item);
      prev = item;
      if (Number.isFinite(time)) prevTime = time;
    });
    return items;
  }

  window.WeClubChat = { groupChatMessages, formatChatTime };
})();
