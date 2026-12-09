/* =========================================================
   WeClub Web App - Chat message actions
   Shared by the Inbox chat and the Meet Hub chat:
   - rowHtml(): one message row with reaction chips and an actions button
   - bind():    long-press / right-click / actions button opens a floating
                bar with 6 reactions plus "Remove for you" and, for your own
                messages, "Remove for everyone".
   Needs data.js (CHAT_REACTIONS, escapeHtml) and icons.js.
   ========================================================= */

(function () {
  "use strict";

  const LONG_PRESS_MS = 450;
  const CONFIRM_MS = 4000;

  const esc = (v) => escapeHtml(v);
  const reactions = () => window.CHAT_REACTIONS || [];
  const glyphOf = (key) => (reactions().find((r) => r.key === key) || {}).glyph || "";
  const labelOf = (key) => (reactions().find((r) => r.key === key) || {}).label || key;
  const ico = (name, size) => (typeof wcIcon === "function" ? wcIcon(name, { size }) : "");

  function chipsHtml(item, meId) {
    const rx = item.reactions || {};
    const chips = reactions()
      .filter((r) => (rx[r.key] || []).length)
      .map((r) => {
        const people = rx[r.key];
        const mine = meId && people.includes(meId);
        return `<button type="button" class="chat-react-chip${mine ? " is-mine" : ""}" data-react-chip="${esc(r.key)}" aria-pressed="${mine ? "true" : "false"}" aria-label="${esc(r.label)}, ${people.length} ${people.length === 1 ? "reaction" : "reactions"}${mine ? ", yours. Tap to remove" : ""}"><span aria-hidden="true">${r.glyph}</span><span class="chat-react-count">${people.length}</span></button>`;
      })
      .join("");
    return chips ? `<div class="chat-reactions">${chips}</div>` : "";
  }

  /* opts: { meId, avatarHtml (incoming only), nameHtml (before the row) } */
  function rowHtml(item, opts) {
    const o = opts || {};
    const own = item.sender === "outgoing";
    const cls = `chat-bubble ${item.sender}${item.first ? " is-first" : ""}${item.last ? " is-last" : ""}`;
    const idAttr = item.id == null ? "" : ` data-msg-id="${esc(item.id)}"`;

    if (item.deleted) {
      const bubble = `<div class="${cls} is-removed">${own ? "You removed a message" : "Message removed"}</div>`;
      return own
        ? `<div class="chat-row outgoing"${idAttr}>${bubble}</div>`
        : `${o.nameHtml || ""}<div class="chat-row incoming"${idAttr}>${o.avatarHtml || `<span class="chat-avatar-spacer"></span>`}${bubble}</div>`;
    }

    const more = item.id == null
      ? ""
      : `<button type="button" class="chat-msg-more" data-msg-more aria-haspopup="menu" aria-label="Message actions">${ico("more", 16)}</button>`;
    const safeImg = item.imageUrl && window.WeClubImage && window.WeClubImage.isSafeUrl(item.imageUrl) ? item.imageUrl : "";
    const imgHtml = safeImg ? `<img class="chat-image" src="${esc(safeImg)}" alt="Photo in chat" loading="lazy" data-chat-image tabindex="0" role="button" />` : "";
    const textHtml = item.text ? `<span class="chat-text">${esc(item.text)}</span>` : "";
    const wrap = `<div class="chat-msg-wrap"><div class="${cls}${safeImg ? " has-image" : ""}">${imgHtml}${textHtml}</div>${chipsHtml(item, o.meId)}</div>`;
    return own
      ? `<div class="chat-row outgoing has-actions"${idAttr}>${more}${wrap}</div>`
      : `${o.nameHtml || ""}<div class="chat-row incoming has-actions"${idAttr}>${o.avatarHtml || `<span class="chat-avatar-spacer"></span>`}${wrap}${more}</div>`;
  }

  /* ---------- floating menu (one at a time) ---------- */
  let menuEl = null;
  let current = null; // { row, handlers, confirmAt }

  function closeMenu(restoreFocus) {
    if (!menuEl) return;
    const anchor = current && current.row ? current.row.querySelector("[data-msg-more]") : null;
    menuEl.remove();
    menuEl = null;
    current = null;
    if (restoreFocus && anchor) anchor.focus();
  }

  function position(row) {
    const bubble = row.querySelector(".chat-bubble") || row;
    const r = bubble.getBoundingClientRect();
    const mw = menuEl.offsetWidth;
    const mh = menuEl.offsetHeight;
    const own = row.classList.contains("outgoing");
    let left = own ? r.right - mw : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - mw - 8));
    let top = r.top - mh - 8;
    if (top < 8) top = Math.min(r.bottom + 8, window.innerHeight - mh - 8);
    menuEl.style.left = left + "px";
    menuEl.style.top = Math.max(8, top) + "px";
  }

  function openMenu(row, handlers) {
    closeMenu(false);
    const id = row.dataset.msgId;
    if (!id) return;
    const own = row.classList.contains("outgoing");
    const meId = handlers.getMeId ? handlers.getMeId() : null;
    const item = handlers.find ? handlers.find(id) : null;
    const mine = item && item.reactions
      ? Object.keys(item.reactions).find((k) => (item.reactions[k] || []).includes(meId))
      : null;

    menuEl = document.createElement("div");
    menuEl.className = "chat-action-menu";
    menuEl.setAttribute("role", "menu");
    menuEl.setAttribute("aria-label", "Message actions");
    menuEl.innerHTML = `
      <div class="chat-react-bar">
        ${reactions()
          .map(
            (r) => `<button type="button" role="menuitem" class="chat-react-pick${mine === r.key ? " is-mine" : ""}" data-pick="${esc(r.key)}" aria-label="${esc(r.label)}">${r.glyph}</button>`
          )
          .join("")}
      </div>
      <button type="button" role="menuitem" class="chat-menu-item" data-act="remove-me">${ico("x", 16)} Remove for you</button>
      ${own ? `<button type="button" role="menuitem" class="chat-menu-item is-danger" data-act="remove-all">${ico("alert", 16)} Remove for everyone</button>` : ""}
      ${!own && handlers.onReport ? `<button type="button" role="menuitem" class="chat-menu-item" data-act="report">${ico("flag", 16)} Report message</button>` : ""}
    `;
    document.body.appendChild(menuEl);
    current = { row, handlers, confirmAt: 0 };
    position(row);

    menuEl.addEventListener("click", async (e) => {
      const pick = e.target.closest("[data-pick]");
      const act = e.target.closest("[data-act]");
      if (!pick && !act) return;
      const { row: r, handlers: h } = current;
      const msgId = r.dataset.msgId;
      try {
        if (pick) {
          const key = pick.dataset.pick;
          closeMenu(false);
          await h.onReact(msgId, key === mine ? null : key);
        } else if (act.dataset.act === "report") {
          closeMenu(false);
          await h.onReport(msgId);
        } else if (act.dataset.act === "remove-me") {
          closeMenu(false);
          await h.onRemoveMe(msgId);
        } else if (act.dataset.act === "remove-all") {
          const now = Date.now();
          if (!current.confirmAt || now - current.confirmAt > CONFIRM_MS) {
            current.confirmAt = now;
            act.textContent = "Tap again to remove for everyone";
            return;
          }
          closeMenu(false);
          await h.onRemoveAll(msgId);
        }
      } catch (err) {
        console.error(err);
        if (typeof showToast === "function") showToast(err.message || "Something went wrong.", "error");
      }
    });

    const first = menuEl.querySelector("button");
    if (first && handlers.focusMenu) first.focus();
  }

  document.addEventListener("pointerdown", (e) => {
    if (menuEl && !menuEl.contains(e.target) && !e.target.closest("[data-msg-more]")) closeMenu(false);
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && menuEl) closeMenu(true);
  });
  window.addEventListener("resize", () => closeMenu(false));
  window.addEventListener("scroll", () => closeMenu(false), true);

  function openLightbox(src) {
    if (!src) return;
    const box = document.createElement("div");
    box.className = "chat-lightbox";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Photo");
    box.innerHTML = `<button type="button" class="chat-lightbox-close" aria-label="Close photo">${ico("x", 22)}</button><img alt="Photo in chat" />`;
    box.querySelector("img").src = src;
    const close = () => { box.remove(); document.removeEventListener("keydown", onKey); };
    const onKey = (ev) => { if (ev.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    box.addEventListener("click", close);
    document.body.appendChild(box);
    box.querySelector("button").focus();
  }

  /* handlers: { getMeId, find(id), onReact(id,key|null), onRemoveMe(id), onRemoveAll(id) } */
  function bind(container, handlers) {
    if (!container || container.dataset.chatActionsBound) return;
    container.dataset.chatActionsBound = "1";

    container.addEventListener("click", async (e) => {
      const photo = e.target.closest("[data-chat-image]");
      if (photo) { openLightbox(photo.getAttribute("src")); return; }
      const more = e.target.closest("[data-msg-more]");
      if (more) {
        const row = more.closest("[data-msg-id]");
        if (row) openMenu(row, { ...handlers, focusMenu: e.detail === 0 });
        return;
      }
      const chip = e.target.closest("[data-react-chip]");
      if (chip) {
        const row = chip.closest("[data-msg-id]");
        if (!row) return;
        try {
          await handlers.onReact(row.dataset.msgId, chip.classList.contains("is-mine") ? null : chip.dataset.reactChip);
        } catch (err) {
          console.error(err);
          if (typeof showToast === "function") showToast(err.message || "Could not react.", "error");
        }
      }
    });

    // Right-click on desktop and the long-press menu on Android fire "contextmenu".
    container.addEventListener("contextmenu", (e) => {
      const bubble = e.target.closest(".chat-bubble");
      const row = bubble && bubble.closest("[data-msg-id]");
      if (!row || bubble.classList.contains("is-removed")) return;
      e.preventDefault();
      openMenu(row, handlers);
    });

    // iOS has no contextmenu event: use a pointer long-press for touch and pen.
    let timer = null;
    let startX = 0;
    let startY = 0;
    const cancel = () => { clearTimeout(timer); timer = null; };
    container.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") return;
      const bubble = e.target.closest(".chat-bubble");
      const row = bubble && bubble.closest("[data-msg-id]");
      if (!row || bubble.classList.contains("is-removed")) return;
      startX = e.clientX;
      startY = e.clientY;
      cancel();
      timer = setTimeout(() => { timer = null; openMenu(row, handlers); }, LONG_PRESS_MS);
    });
    container.addEventListener("pointermove", (e) => {
      if (timer && (Math.abs(e.clientX - startX) > 8 || Math.abs(e.clientY - startY) > 8)) cancel();
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach((t) => container.addEventListener(t, cancel));
  }

  window.WeClubChatActions = { rowHtml, bind, closeMenu, glyphOf, labelOf };
})();
