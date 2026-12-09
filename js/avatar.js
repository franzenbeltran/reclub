/* =========================================================
   WeClub Web App - Shared avatar renderer
   One place that decides "photo or initials" so a person looks the same
   everywhere (chat, people, meet hub, feed, nav). Needs escapeHtml/safeColor
   from data.js, so load it after data.js.
   ========================================================= */

(function () {
  "use strict";

  const esc = (v) => (typeof escapeHtml === "function" ? escapeHtml(v) : String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const color = (v, fb) => (typeof safeColor === "function" ? safeColor(v, fb) : fb || "#6b7280");

  /* Only http(s) or small inline images are rendered. Returns an escaped URL or "". */
  function safeImageUrl(value) {
    const v = String(value == null ? "" : value).trim();
    if (/^https?:\/\//i.test(v)) return esc(v);
    if (/^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i.test(v)) return v;
    return "";
  }

  function initialsFrom(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    const first = parts[0] || "";
    const second = parts[1] || "";
    return ((first[0] || "") + (second[0] || first[1] || "")).toUpperCase().slice(0, 2) || "?";
  }

  function initialsOf(player) {
    const p = player || {};
    return p.initials || p.avatarText || initialsFrom(p.name || p.title);
  }

  /* <span class="wc-avatar {cls}">photo or initials</span>. The size, font and
     shape come from `cls`, so existing layouts keep their dimensions. */
  function html(player, cls, extraAttrs) {
    const p = player || {};
    const url = safeImageUrl(p.avatarUrl);
    const initials = esc(initialsOf(p));
    const klass = "wc-avatar" + (cls ? " " + esc(cls) : "");
    const attrs = extraAttrs ? " " + extraAttrs : "";
    if (url) {
      return `<span class="${klass} has-photo" data-initials="${initials}"${attrs}><img src="${url}" alt="" loading="lazy" /></span>`;
    }
    return `<span class="${klass}" style="background:${color(p.avatarColor, "#3b38f2")};"${attrs}>${initials}</span>`;
  }

  /* A photo that fails to load falls back to the initials. */
  if (typeof document !== "undefined") {
    document.addEventListener(
      "error",
      (e) => {
        const img = e.target;
        if (!img || img.tagName !== "IMG") return;
        const holder = img.closest(".wc-avatar.has-photo");
        if (!holder) return;
        holder.classList.remove("has-photo");
        holder.textContent = holder.dataset.initials || "?";
      },
      true
    );
  }

  window.WeClubAvatar = { html, safeImageUrl, initialsFrom, initialsOf };
})();
