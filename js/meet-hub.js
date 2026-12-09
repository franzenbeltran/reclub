/* =========================================================
   Reclub Web App - Meet Hub (Details, Participants, Payment,
   Matches, Kudos, Chat)
   ========================================================= */

(function () {
  "use strict";

  const TABS = [
    { key: "details", label: "Details", icon: "📋" },
    { key: "participants", label: "Participants", icon: "👥" },
    { key: "payment", label: "Payment", icon: "💳" },
    { key: "matches", label: "Matches", icon: "🏓" },
    { key: "kudos", label: "Kudos", icon: "👏" },
    { key: "chat", label: "Chat", icon: "💬" }
  ];

  const PAYMENT_OPTIONS = ["paid", "unpaid", "waived"];
  const PAYMENT_LABELS = { paid: "Paid", unpaid: "Unpaid", waived: "Waived" };
  function USER_ID(){
    if (window.DB?.isSupabase()) return window.DB?.state.currentPlayer?.id || null;
    return window.DB?.state.currentPlayer?.id || "p-6";
  }

  function reportError(e) {
    console.error(e);
    if (window.showToast) window.showToast((e && e.message) || "Something went wrong.", "error");
  }

  let ctx = null;
  let overlay = null;

  /* ---------------- data helpers ---------------- */

  async function findMeet(meetId) {
    if (window.DB?.isSupabase()) return await window.DB.getMeet(meetId);
    const past = (RECLUB_DATA.pastMeets || []).find((m) => m.id === meetId);
    const meet = past || loadState("meets", RECLUB_DATA.meets).find((m) => m.id === meetId) || null;
    if (!meet) return null;
    const saved = loadState("meetMatches", {});
    return { ...meet, matches: saved[meetId] || meet.matches || [] };
  }

  async function loadPlayers() {
    if (window.DB?.isSupabase()) return await window.DB.listPlayers();
    return loadState("players", RECLUB_DATA.players);
  }

  let playersCache = [];
  function getPlayers() { return playersCache; }

  function buildRoster(meet) {
    if (window.DB?.isSupabase()) {
      return Array.isArray(meet.participantIds) ? meet.participantIds.slice() : [];
    }
    if (Array.isArray(meet.participantIds) && meet.participantIds.length) {
      return meet.participantIds.slice();
    }
    // For Discover meets without persisted roster, derive from participants count or empty.
    const ids = getPlayers().map((p) => p.id);
    const count = Math.max(0, Math.min(meet.joined || 0, ids.length));
    if (!count) return [];
    const seed = parseInt(String(meet.id).replace(/\D/g, ""), 10) || 1;
    const start = seed % ids.length;
    const roster = [];
    for (let i = 0; i < count; i++) roster.push(ids[(start + i) % ids.length]);
    const uid = USER_ID();
    if (uid) {
      if (meet.isJoined) {
        if (!roster.includes(uid)) {
          if (roster.length) roster[roster.length - 1] = uid;
          else roster.push(uid);
        }
      } else {
        // A derived demo roster must not include someone who is only on the
        // waitlist (or not joined at all).
        const index = roster.indexOf(uid);
        if (index >= 0) roster.splice(index, 1);
      }
    }
    return roster;
  }

  function formatDiscoverDate(meet) {
    const dates = RECLUB_DATA.discoverDates || [];
    const d = dates.find((x) => x.id === meet.dateId);
    if (!d) return "";
    const day = d.day.charAt(0) + d.day.slice(1).toLowerCase();
    return `${day} ${d.num}`;
  }

  function meetMeta(meet) {
    return {
      status: meet.status || (meet.joined >= meet.max ? "Full" : "Open"),
      dateLabel: meet.dateLabel || formatDiscoverDate(meet),
      time: meet.time || meet.timeGroup || "",
      venue: meet.venue || meet.location || "",
      fee: meet.fee != null ? meet.fee : 150,
      description:
        meet.description ||
        "Open play session at this club. Fee covers court time — bring your own paddle and water."
    };
  }

  function money(amount) {
    return "₱" + Number(amount).toLocaleString("en-PH");
  }

  function canManageMeet(meet) {
    return !!(meet && meet.organizerId && meet.organizerId === USER_ID());
  }

  function isCancelled(meet) {
    const raw = String((meet && meet.status) || "").trim().toLowerCase();
    return raw === "cancelled" || raw === "canceled";
  }

  function statusInfo(meet) {
    const raw = String(meet.status || "").toLowerCase();
    if (raw === "cancelled" || raw === "canceled") {
      return { label: "Cancelled", cls: "cancelled" };
    }
    if (raw === "ended") return { label: "Ended", cls: "ended" };
    const full = Number(meet.max) > 0 && Number(meet.joined) >= Number(meet.max);
    return { label: full ? "Full" : "Open", cls: "open" };
  }

  function buildWaitlist(meet) {
    const ids = Array.isArray(meet.waitlistedIds) ? meet.waitlistedIds.slice() : [];
    const uid = USER_ID();
    // Demo mode has no multi-player waitlist table; reflect the local user.
    if (!window.DB?.isSupabase() && meet.isWaitlisted && uid && !ids.includes(uid)) {
      ids.push(uid);
    }
    return ids;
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

  function todayIso() {
    const d = new Date();
    return (
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0")
    );
  }

  function maxDateIso() {
    const span = Math.max(1, ((RECLUB_DATA.discoverDates || []).length || 14) - 1);
    const d = new Date(Date.now() + span * 86400000);
    return (
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0")
    );
  }

  function editMeetFormHtml(meet) {
    const dateValue = isoToDateInput(meet.startsAt || meet.starts_at) || todayIso();
    const startValue = isoToTimeInput(meet.startsAt || meet.starts_at) || "18:00";
    const endValue = isoToTimeInput(meet.endsAt || meet.ends_at);
    return `
      <form id="edit-meet-form" class="stack-form hub-edit-form" novalidate>
        <label class="stack-field">Meet title
          <input id="em-title" class="text-input" type="text" maxlength="120" value="${escapeHtml(meet.title || "")}" />
        </label>
        <label class="stack-field">Saved venue
          <select id="em-venue-picker" class="text-input" disabled aria-busy="true">${venueOptionsHtml(meet.venueId || "", RECLUB_DATA.venues || [])}</select>
        </label>
        <label class="stack-field">Venue name
          <input id="em-venue" class="text-input" type="text" maxlength="80" value="${escapeHtml(meet.venue || "")}" />
        </label>
        <label class="stack-field">Location
          <input id="em-location" class="text-input" type="text" maxlength="80" value="${escapeHtml(meet.location || "")}" />
        </label>
        <div class="stack-row">
          <label class="stack-field">Date
            <input id="em-date" class="text-input" type="date" min="${todayIso()}" max="${maxDateIso()}" value="${dateValue}" />
          </label>
          <label class="stack-field">Fee (₱)
            <input id="em-fee" class="text-input" type="number" min="0" step="1" value="${Number(meet.fee) || 0}" />
          </label>
        </div>
        <div class="stack-row">
          <label class="stack-field">Start
            <input id="em-start" class="text-input" type="time" value="${startValue}" />
          </label>
          <label class="stack-field">End
            <input id="em-end" class="text-input" type="time" value="${endValue}" />
          </label>
        </div>
        <label class="stack-field">Max players
          <input id="em-max" class="text-input" type="number" min="0" step="1" value="${Number(meet.max) || 0}" />
        </label>
        <label class="stack-field">Description
          <textarea id="em-desc" class="text-input" rows="3" maxlength="1000">${escapeHtml(meet.description || "")}</textarea>
        </label>
        <p id="em-error" class="form-error" role="alert" hidden></p>
        <button type="submit" class="primary-btn" id="em-submit">Save changes</button>
      </form>`;
  }

  // Replace the local demo venue list with the real directory once it loads.
  // Keeps the current selection, and leaves the form usable if the request
  // fails (the free-text venue field is still available).
  async function hydrateEditVenuePicker(meet) {
    const picker = document.getElementById("em-venue-picker");
    if (!picker || !window.DB?.listVenues) return;
    const selected = (meet && meet.venueId) || picker.value || "";
    try {
      const venues = await window.DB.listVenues();
      if (venues && venues.length) {
        picker.innerHTML = venueOptionsHtml(selected, venues);
        picker.value = venues.some((v) => v.id === selected) ? selected : "";
      }
    } catch (e) {
      console.error("Could not load venues for the editor", e);
    } finally {
      picker.disabled = false;
      picker.removeAttribute("aria-busy");
    }
  }

  function playerOptions(roster, byId, selected) {
    const ids = roster.slice();
    if (selected && !ids.includes(selected) && byId[selected]) {
      ids.unshift(selected);
    }
    const options = ids
      .filter((id) => byId[id])
      .map(
        (id) =>
          `<option value="${escapeHtml(id)}"${id === selected ? " selected" : ""}>${escapeHtml(
            byId[id].name
          )}</option>`
      )
      .join("");
    return `<option value="">Select player…</option>${options}`;
  }

  function matchFormHtml(meet, roster, byId, match) {
    const isEdit = !!(match && match.id);
    const a = (match && match.teamA) || [];
    const b = (match && match.teamB) || [];
    const g = (match && match.games) || [];
    const roundVal = Math.max(1, parseInt(match && match.round, 10) || 1);
    const courtVal = (match && match.court) || "Court 1";
    return `
      <form id="match-form" class="stack-form hub-match-form" data-editing-id="${isEdit ? escapeHtml(match.id) : ""}" novalidate>
        <div class="hub-card-label">${isEdit ? "Edit match result" : "New match result"}</div>
        <div class="stack-row">
          <label class="stack-field">Round
            <input id="mt-round" class="text-input" type="number" min="1" step="1" value="${roundVal}" />
          </label>
          <label class="stack-field">Court
            <input id="mt-court" class="text-input" type="text" maxlength="40" value="${escapeHtml(courtVal)}" />
          </label>
        </div>
        <div class="stack-row">
          <label class="stack-field">Team A player 1
            <select id="mt-a1" class="text-input">${playerOptions(roster, byId, a[0])}</select>
          </label>
          <label class="stack-field">Team A player 2
            <select id="mt-a2" class="text-input">${playerOptions(roster, byId, a[1])}</select>
          </label>
        </div>
        <div class="stack-row">
          <label class="stack-field">Team B player 1
            <select id="mt-b1" class="text-input">${playerOptions(roster, byId, b[0])}</select>
          </label>
          <label class="stack-field">Team B player 2
            <select id="mt-b2" class="text-input">${playerOptions(roster, byId, b[1])}</select>
          </label>
        </div>
        ${[1, 2, 3]
          .map(
            (n) => {
              const pair = g[n - 1] || [];
              const va = pair[0] != null ? String(pair[0]) : "";
              const vb = pair[1] != null ? String(pair[1]) : "";
              return `
          <div class="stack-row hub-game-row">
            <label class="stack-field">Game ${n} · Team A
              <input id="mt-g${n}a" class="text-input" type="number" min="0" step="1" placeholder="—" value="${escapeHtml(va)}" />
            </label>
            <label class="stack-field">Game ${n} · Team B
              <input id="mt-g${n}b" class="text-input" type="number" min="0" step="1" placeholder="—" value="${escapeHtml(vb)}" />
            </label>
          </div>`;
            }
          )
          .join("")}
        <p id="mt-error" class="form-error" role="alert" hidden></p>
        <div class="hub-org-actions">
          <button type="submit" class="primary-btn" id="mt-submit">${isEdit ? "Update result" : "Save result"}</button>
          ${isEdit ? `<button type="button" class="primary-btn secondary" data-match-cancel-edit>Cancel edit</button>` : ""}
        </div>
      </form>`;
  }

  /* ---------------- payment state ---------------- */

  function paymentFor(meet, playerId, index) {
    if (window.DB?.isSupabase()) {
      // Never let demo-only localStorage overrides leak into real data.
      return (meet.payments && meet.payments[playerId]) || "unpaid";
    }
    const stored = loadState("meetPayments", {});
    const meetState = stored[meet.id] || {};
    if (meetState[playerId]) return meetState[playerId];
    if (meet.payments && meet.payments[playerId]) return meet.payments[playerId];
    if (meet.participantIds) return "unpaid";
    return index % 3 === 0 ? "paid" : "unpaid";
  }

  async function setPayment(meetId, playerId, status) {
    if (window.DB?.isSupabase()) {
      await window.DB.setMeetPayment(meetId, playerId, status);
      if (ctx?.meet) ctx.meet.payments = { ...(ctx.meet.payments || {}), [playerId]: status };
      return;
    }
    const stored = loadState("meetPayments", {});
    stored[meetId] = stored[meetId] || {};
    stored[meetId][playerId] = status;
    saveState("meetPayments", stored);
  }

  /* ---------------- kudos state ---------------- */

  let kudosLogCache = [];
  function getKudosLog() { return kudosLogCache; }
  async function loadKudosLog(meetId) {
    if (window.DB?.isSupabase()) return await window.DB.getKudosForMeet(meetId);
    return loadState("kudosLog", []).filter(e => e.meetId === meetId);
  }

  function findKudos(meetId, playerId, stat) {
    return (
      getKudosLog().find(
        (e) => e.meetId === meetId && e.playerId === playerId && e.stat === stat
      ) || null
    );
  }

  function isOwnKudos(entry, uid) {
    return !!(entry && (!entry.by || entry.by === uid));
  }

  function canGiveKudos(meet, roster) {
    const uid = USER_ID();
    if (!meet || !uid || isCancelled(meet)) return false;
    if (canManageMeet(meet)) return true;
    if (window.DB?.isSupabase()) {
      return !!meet.isJoined && !meet.isWaitlisted;
    }
    return (Array.isArray(roster) && roster.includes(uid)) || (!!meet.isJoined && !meet.isWaitlisted);
  }

  function kudosBlockedReason(meet) {
    if (!meet) return "Kudos unavailable.";
    if (isCancelled(meet)) return "Kudos cannot be given for a cancelled meet.";
    if (!USER_ID()) return "Sign in to give kudos.";
    if (meet.isWaitlisted && !meet.isJoined) {
      return "Waitlisted players cannot give kudos until a spot opens.";
    }
    return "Join this meet to give kudos to other participants.";
  }

  async function toggleKudos(meetId, playerId, stat) {
    if (window.DB?.isSupabase()) {
      await window.DB.toggleKudos(meetId, playerId, stat);
      kudosLogCache = await loadKudosLog(meetId);
      playersCache = await loadPlayers();
      return;
    }
    const uid = USER_ID();
    if (!uid) throw new Error("Sign in to give kudos.");
    if (playerId === uid) throw new Error("You cannot give kudos to yourself.");
    const log = loadState("kudosLog", []);
    const players = loadState("players", RECLUB_DATA.players);
    const player = players.find((p) => p.id === playerId);
    if (!player) return;
    const index = log.findIndex(
      (e) => e.meetId === meetId && e.playerId === playerId && e.stat === stat
    );
    if (index >= 0) {
      if (log[index].by && log[index].by !== uid) {
        throw new Error("Only the player who gave this kudos can undo it.");
      }
      log.splice(index, 1);
      player.kudos[stat] = Math.max(0, (player.kudos[stat] || 0) - 1);
    } else {
      log.push({ meetId, playerId, stat, by: uid, at: new Date().toISOString() });
      player.kudos[stat] = (player.kudos[stat] || 0) + 1;
    }
    saveState("players", players);
    saveState("kudosLog", log);
    kudosLogCache = log.filter(e => e.meetId === meetId);
    playersCache = players;
  }

  /* ---------------- chat state ---------------- */

  let chatCache = [];
  function getMessages() { return chatCache; }

  async function loadMessages(meet) {
    if (window.DB?.isSupabase()) {
      // Real mode never reads demo localStorage chats.
      if (ctx?.thread?.id) return await window.DB.getThreadMessages(ctx.thread.id);
      return [];
    }
    if (ctx && ctx.thread) return ctx.thread.messages || [];
    const chats = loadState("meetChats", {});
    return chats[meet.id] || [];
  }

  async function sendMessage(meet, text) {
    if (window.DB?.isSupabase()) {
      if (!ctx?.thread?.id) return;
      await window.DB.sendThreadMessage(ctx.thread.id, text);
      chatCache = await loadMessages(meet);
      return;
    }
    if (ctx.thread) {
      ctx.thread.messages.push({ sender: "outgoing", text });
      ctx.thread.preview = "You: " + text;
      ctx.thread.date = "Now";
      saveState("inboxThreads", ctx.threads);
      document.dispatchEvent(new CustomEvent("reclub:inbox-updated"));
      chatCache = ctx.thread.messages;
    } else {
      const chats = loadState("meetChats", {});
      chats[meet.id] = chats[meet.id] || [];
      chats[meet.id].push({ sender: "outgoing", text });
      saveState("meetChats", chats);
      chatCache = chats[meet.id];
    }
  }

  /* ---------------- markup ---------------- */

  function ensureMarkup() {
    if (overlay) return;
    overlay = document.createElement("div");
    overlay.className = "modal-overlay meet-hub-overlay";
    overlay.id = "meet-hub-overlay";
    overlay.innerHTML = `
      <div class="meet-hub" role="dialog" aria-modal="true" aria-label="Meet hub">
        <header class="meet-hub-header">
          <button type="button" class="icon-btn dark meet-hub-close" id="meet-hub-close" aria-label="Close meet hub">✕</button>
          <div class="meet-hub-heading">
            <div class="meet-hub-club" id="meet-hub-club"></div>
            <h2 class="meet-hub-title" id="meet-hub-title"></h2>
            <div class="meet-hub-sub" id="meet-hub-sub"></div>
          </div>
        </header>
        <nav class="meet-hub-tabs" id="meet-hub-tabs" role="tablist" aria-label="Meet sections"></nav>
        <div class="meet-hub-body" id="meet-hub-body" role="tabpanel"></div>
      </div>
    `;
    document.body.appendChild(overlay);

    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });

    overlay.querySelector("#meet-hub-close").addEventListener("click", close);

    overlay.querySelector("#meet-hub-tabs").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-tab]");
      if (!btn || !ctx) return;
      ctx.activeTab = btn.dataset.tab;
      ctx.expanded = null;
      render();
      const body = document.getElementById("meet-hub-body");
      if (body) body.scrollTop = 0;
    });

    const body = overlay.querySelector("#meet-hub-body");

    body.addEventListener("click", (e) => {
      if (!ctx) return;

      const editToggle = e.target.closest("[data-edit-meet]");
      if (editToggle) {
        ctx.editing = !ctx.editing;
        renderPreserveScroll();
        return;
      }

      const cancelBtn = e.target.closest("[data-cancel-meet]");
      if (cancelBtn) {
        handleCancelMeet();
        return;
      }

      const matchToggle = e.target.closest("[data-match-toggle]");
      if (matchToggle) {
        if (ctx.editingMatchId) {
          ctx.editingMatchId = null;
          ctx.matchOpen = false;
        } else {
          ctx.matchOpen = !ctx.matchOpen;
        }
        renderPreserveScroll();
        return;
      }

      const editMatchBtn = e.target.closest("[data-edit-match]");
      if (editMatchBtn) {
        ctx.editingMatchId = editMatchBtn.dataset.editMatch;
        ctx.matchOpen = true;
        ctx.matchDeleteId = null;
        ctx.matchDeleteAt = 0;
        renderPreserveScroll();
        const bodyEl = document.getElementById("meet-hub-body");
        if (bodyEl) bodyEl.scrollTop = 0;
        return;
      }

      const cancelEditMatchBtn = e.target.closest("[data-match-cancel-edit]");
      if (cancelEditMatchBtn) {
        ctx.editingMatchId = null;
        ctx.matchOpen = false;
        renderPreserveScroll();
        return;
      }

      const deleteMatchBtn = e.target.closest("[data-delete-match]");
      if (deleteMatchBtn) {
        handleDeleteMatch(deleteMatchBtn.dataset.deleteMatch);
        return;
      }

      const goto = e.target.closest("[data-goto-tab]");
      if (goto) {
        ctx.activeTab = goto.dataset.gotoTab;
        render();
        const body = document.getElementById("meet-hub-body");
        if (body) body.scrollTop = 0;
        return;
      }

      const payAll = e.target.closest("[data-pay-all]");
      if (payAll) {
        (async () => {
          const roster = buildRoster(ctx.meet);
          for (const id of roster) await setPayment(ctx.meet.id, id, payAll.dataset.payAll);
          await refreshContext();
          renderPreserveScroll();
        })().catch(reportError);
        return;
      }

      const kudosToggle = e.target.closest("[data-kudos-toggle]");
      if (kudosToggle) {
        if (!canGiveKudos(ctx.meet, buildRoster(ctx.meet))) {
          reportError(new Error(kudosBlockedReason(ctx.meet)));
          return;
        }
        const id = kudosToggle.dataset.kudosToggle;
        ctx.expanded = ctx.expanded === id ? null : id;
        renderPreserveScroll();
        return;
      }

      const kudosCat = e.target.closest("[data-kudos-player][data-kudos-stat]");
      if (kudosCat) {
        if (kudosCat.disabled || kudosCat.dataset.kudosLocked === "true") {
          reportError(new Error("Only the player who gave this kudos can undo it."));
          return;
        }
        if (!canGiveKudos(ctx.meet, buildRoster(ctx.meet))) {
          reportError(new Error(kudosBlockedReason(ctx.meet)));
          return;
        }
        (async () => {
          await toggleKudos(ctx.meet.id, kudosCat.dataset.kudosPlayer, kudosCat.dataset.kudosStat);
          renderPreserveScroll();
        })().catch(reportError);
        return;
      }

      const send = e.target.closest("[data-chat-send]");
      if (send) {
        sendChat();
      }
    });

    body.addEventListener("submit", (e) => {
      if (!ctx) return;
      if (e.target.id === "edit-meet-form") {
        e.preventDefault();
        submitEditMeet(e.target);
      } else if (e.target.id === "match-form") {
        e.preventDefault();
        submitMatch(e.target);
      }
    });

    body.addEventListener("change", (e) => {
      if (e.target.id === "em-venue-picker") {
        const opt = e.target.selectedOptions && e.target.selectedOptions[0];
        if (!opt || !opt.value) return;
        const venueInput = document.getElementById("em-venue");
        const locationInput = document.getElementById("em-location");
        if (venueInput) venueInput.value = opt.dataset.name || opt.textContent.split(" · ")[0];
        if (locationInput) locationInput.value = opt.dataset.city || "";
        return;
      }
      const select = e.target.closest("[data-pay-player]");
      if (!select || !ctx) return;
      (async () => {
        await setPayment(ctx.meet.id, select.dataset.payPlayer, select.value);
        await refreshContext();
        renderPreserveScroll();
      })().catch(reportError);
    });

    body.addEventListener("keydown", (e) => {
      if (e.target && e.target.id === "hub-chat-input" && e.key === "Enter") {
        e.preventDefault();
        sendChat();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && ctx && overlay && overlay.classList.contains("open")) {
        close();
      }
    });
  }

  function renderPreserveScroll() {
    const body = document.getElementById("meet-hub-body");
    const top = body ? body.scrollTop : 0;
    const chatDraftEl = document.getElementById("hub-chat-input");
    const chatWasFocused = !!chatDraftEl && document.activeElement === chatDraftEl;
    const chatDraft = chatDraftEl ? chatDraftEl.value : "";
    render();
    if (body) body.scrollTop = top;
    if (chatDraft) {
      const input = document.getElementById("hub-chat-input");
      if (input) {
        input.value = chatDraft;
        if (chatWasFocused) input.focus();
      }
    }
  }

  /* Re-read the meet and its related rows after a realtime event or an
     organizer action, without losing scroll position or a typed chat draft. */
  async function refreshLive() {
    if (!ctx) return;
    try {
      const fresh = await findMeet(ctx.meet.id);
      if (fresh) ctx.meet = fresh;
      await refreshContext();
      renderPreserveScroll();
    } catch (e) {
      reportError(e);
    }
  }

  function handleCancelMeet() {
    if (!ctx || !canManageMeet(ctx.meet) || isCancelled(ctx.meet)) return;
    const now = Date.now();
    if (!ctx.cancelConfirmAt || now - ctx.cancelConfirmAt > 4000) {
      ctx.cancelConfirmAt = now;
      renderPreserveScroll();
      return;
    }
    ctx.cancelConfirmAt = 0;
    (async () => {
      await window.DB.cancelMeet(ctx.meet.id);
      if (window.showToast) window.showToast("Meet cancelled.");
      await refreshLive();
    })().catch(reportError);
  }

  function handleDeleteMatch(matchId) {
    if (!ctx || !canManageMeet(ctx.meet) || !matchId) return;
    const now = Date.now();
    if (ctx.matchDeleteId !== matchId || !ctx.matchDeleteAt || now - ctx.matchDeleteAt > 4000) {
      ctx.matchDeleteId = matchId;
      ctx.matchDeleteAt = now;
      renderPreserveScroll();
      return;
    }
    ctx.matchDeleteId = null;
    ctx.matchDeleteAt = 0;
    (async () => {
      await window.DB.deleteMatch(ctx.meet.id, matchId);
      if (window.showToast) window.showToast("Result deleted.");
      await refreshLive();
    })().catch(reportError);
  }

  function formError(form, id, message) {
    const el = form.querySelector("#" + id);
    if (!el) return;
    el.textContent = message || "";
    el.hidden = !message;
  }

  function submitEditMeet(form) {
    if (!ctx) return;
    const btn = form.querySelector("#em-submit");
    formError(form, "em-error", "");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Saving…";
    }
    (async () => {
      await window.DB.updateMeet(ctx.meet.id, {
        title: form.querySelector("#em-title").value,
        venue: form.querySelector("#em-venue").value,
        venueId: form.querySelector("#em-venue-picker")?.value || null,
        location: form.querySelector("#em-location").value,
        date: form.querySelector("#em-date").value,
        startTime: form.querySelector("#em-start").value,
        endTime: form.querySelector("#em-end").value,
        fee: form.querySelector("#em-fee").value,
        maxPlayers: form.querySelector("#em-max").value,
        description: form.querySelector("#em-desc").value
      });
      ctx.editing = false;
      if (window.showToast) window.showToast("Meet updated.");
      await refreshLive();
    })().catch((e) => {
      reportError(e);
      formError(form, "em-error", (e && e.message) || "Could not save the meet.");
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Save changes";
      }
    });
  }

  function submitMatch(form) {
    if (!ctx) return;
    const editingId = form.dataset.editingId || ctx.editingMatchId || "";
    const btn = form.querySelector("#mt-submit");
    const idleLabel = editingId ? "Update result" : "Save result";
    formError(form, "mt-error", "");

    const rawGames = [1, 2, 3].map((n) => [
      form.querySelector("#mt-g" + n + "a").value.trim(),
      form.querySelector("#mt-g" + n + "b").value.trim()
    ]);
    for (let i = 0; i < rawGames.length; i++) {
      const a = rawGames[i][0];
      const b = rawGames[i][1];
      if ((a !== "" && b === "") || (a === "" && b !== "")) {
        formError(form, "mt-error", `Enter both Team A and Team B scores for Game ${i + 1}.`);
        return;
      }
    }
    const games = rawGames.filter((g) => g[0] !== "" && g[1] !== "");

    if (btn) {
      btn.disabled = true;
      btn.textContent = "Saving…";
    }
    const payload = {
      round: form.querySelector("#mt-round").value,
      court: form.querySelector("#mt-court").value,
      teamA: [
        form.querySelector("#mt-a1").value,
        form.querySelector("#mt-a2").value
      ].filter(Boolean),
      teamB: [
        form.querySelector("#mt-b1").value,
        form.querySelector("#mt-b2").value
      ].filter(Boolean),
      games
    };
    (async () => {
      if (editingId) {
        await window.DB.updateMatch(ctx.meet.id, editingId, payload);
      } else {
        await window.DB.addMatch(ctx.meet.id, payload);
      }
      ctx.matchOpen = false;
      ctx.editingMatchId = null;
      if (window.showToast) window.showToast(editingId ? "Match result updated." : "Match result saved.");
      await refreshLive();
    })().catch((e) => {
      reportError(e);
      formError(form, "mt-error", (e && e.message) || "Could not save the result.");
      if (btn) {
        btn.disabled = false;
        btn.textContent = idleLabel;
      }
    });
  }

  async function sendChat() {
    if (!ctx) return;
    const input = document.getElementById("hub-chat-input");
    if (!input) return;
    const text = input.value.trim();
    if (!text) return;
    try {
      await sendMessage(ctx.meet, text);
    } catch (e) {
      reportError(e);
      return;
    }
    render();
    const messages = document.getElementById("hub-chat-messages");
    if (messages) messages.scrollTop = messages.scrollHeight;
  }

  /* ---------------- rendering ---------------- */

  async function refreshContext() {
    if (!ctx) return;
    playersCache = await loadPlayers();
    kudosLogCache = await loadKudosLog(ctx.meet.id);
    chatCache = await loadMessages(ctx.meet);
  }

  function render() {
    if (!ctx) return;
    const meet = ctx.meet;
    const meta = meetMeta(meet);
    const players = getPlayers();
    const byId = {};
    players.forEach((p) => (byId[p.id] = p));
    const roster = buildRoster(meet);

    const clubId = resolveClubId(meet);
    const clubEl = document.getElementById("meet-hub-club");
    if (clubEl) {
      if (clubId && meet.club) {
        clubEl.innerHTML = `<a class="meet-hub-club-link" href="club.html?id=${encodeURIComponent(clubId)}">${escapeHtml(meet.club)}</a>`;
      } else {
        clubEl.textContent = meet.club || "";
      }
    }
    document.getElementById("meet-hub-title").textContent = meet.title || "Meet";

    const status = statusInfo(meet);
    const sub = document.getElementById("meet-hub-sub");
    sub.innerHTML = `
      <span class="hub-status-pill ${status.cls}">${escapeHtml(status.label)}</span>
      <span>${escapeHtml([meta.dateLabel, meta.time].filter(Boolean).join(" · "))}</span>
    `;

    const tabs = document.getElementById("meet-hub-tabs");
    tabs.innerHTML = TABS.map(
      (tab) => `
        <button type="button" class="meet-hub-tab ${ctx.activeTab === tab.key ? "active" : ""}"
          data-tab="${tab.key}" role="tab" aria-selected="${ctx.activeTab === tab.key}" aria-controls="meet-hub-body">
          <span aria-hidden="true">${tab.icon}</span>
          <span>${tab.label}</span>
        </button>
      `
    ).join("");

    const body = document.getElementById("meet-hub-body");
    body.className =
      "meet-hub-body" + (ctx.activeTab === "chat" ? " hub-body-chat" : "");

    if (ctx.activeTab === "details") renderDetails(body, meet, meta, roster, byId);
    else if (ctx.activeTab === "participants") renderParticipants(body, meet, roster, byId);
    else if (ctx.activeTab === "payment") renderPayment(body, meet, meta, roster, byId);
    else if (ctx.activeTab === "matches") renderMatches(body, meet, roster, byId);
    else if (ctx.activeTab === "kudos") renderKudos(body, meet, roster, byId);
    else renderChat(body, meet);
  }

  function playerName(byId, id) {
    return byId[id] ? byId[id].name : "Unknown player";
  }

  function duprText(player) {
    const n = Number(player && player.dupr);
    return Number.isFinite(n) && n > 0 ? n.toFixed(2) : "—";
  }

  function clubText(player) {
    return (player && player.club) || "No club yet";
  }

  function resolveClubId(meet) {
    if (!meet) return null;
    if (meet.clubId) return meet.clubId;
    const name = String(meet.club || "").trim().toLowerCase();
    if (name) {
      const byName = (RECLUB_DATA.clubs || []).find(
        (c) => String(c.name || "").trim().toLowerCase() === name
      );
      if (byName) return byName.id;
    }
    const venue = (RECLUB_DATA.venues || []).find((v) => v.id === meet.venueId);
    return venue ? venue.clubId || null : null;
  }

  function avatarHtml(player, sizeClass) {
    const initials = `<span class="hub-avatar ${sizeClass || ""}" style="background:${safeColor(
      player && player.avatarColor
    )};">${escapeHtml(player && player.initials ? player.initials : "?")}</span>`;
    if (!player || !player.id) return initials;
    return `<a class="hub-avatar-link" href="profile.html?id=${encodeURIComponent(player.id)}" aria-label="View ${escapeHtml(
      player.name || "player"
    )}'s profile">${initials}</a>`;
  }

  function renderDetails(body, meet, meta, roster, byId) {
    const organizer = byId[meet.organizerId] || byId[roster[0]] || null;
    const waitlist = buildWaitlist(meet);
    const manage = canManageMeet(meet);
    const cancelled = isCancelled(meet);
    const confirmingCancel =
      ctx.cancelConfirmAt && Date.now() - ctx.cancelConfirmAt < 4000;
    const joinedLabel = meet.participantIds
      ? `${roster.length} / ${meet.max}`
      : `${meet.joined} / ${meet.max}`;
    const playersLabel = waitlist.length
      ? `${joinedLabel} · ${waitlist.length} waitlisted`
      : joinedLabel;

    body.innerHTML = `
      ${
        cancelled
          ? `<div class="hub-cancelled-banner">This meet was cancelled by the organizer.</div>`
          : ""
      }
      <section class="hub-card">
        <div class="hub-detail-grid">
          <div class="hub-detail-item"><span>Date</span><strong>${escapeHtml(meta.dateLabel || "—")}</strong></div>
          <div class="hub-detail-item"><span>Time</span><strong>${escapeHtml(meta.time || "—")}</strong></div>
          <div class="hub-detail-item"><span>Venue</span><strong>${meet.venueId ? `<a class="hub-venue-link" href="venue.html?id=${encodeURIComponent(meet.venueId)}">${escapeHtml(meta.venue || "Venue")}</a>` : escapeHtml(meta.venue || "—")}</strong></div>
          <div class="hub-detail-item"><span>Sport</span><strong>${escapeHtml(meet.sport || "Pickleball")}</strong></div>
          <div class="hub-detail-item"><span>Fee</span><strong>${money(meta.fee)} / player</strong></div>
          <div class="hub-detail-item"><span>Players</span><strong>${escapeHtml(playersLabel)}</strong></div>
        </div>
      </section>

      <section class="hub-card">
        <div class="hub-card-label">About this meet</div>
        <p class="hub-description">${escapeHtml(meta.description)}</p>
      </section>

      ${
        organizer
          ? `
      <section class="hub-card hub-organizer">
        ${avatarHtml(organizer)}
        <div>
          <div class="hub-card-label">Organizer</div>
          <div class="hub-organizer-name">${escapeHtml(organizer.name)}</div>
          <div class="hub-organizer-sub">${escapeHtml(clubText(organizer))} · DUPR ${duprText(organizer)}</div>
        </div>
      </section>`
          : ""
      }

      ${
        manage && !cancelled
          ? `<section class="hub-card hub-organizer-tools">
               <div class="hub-card-label">Organizer tools</div>
               <div class="hub-org-actions">
                 <button type="button" class="hub-mini-btn ${ctx.editing ? "open" : ""}" data-edit-meet>
                   ${ctx.editing ? "Close editor" : "Edit meet"}
                 </button>
                 <button type="button" class="hub-mini-btn hub-danger-btn" data-cancel-meet>
                   ${confirmingCancel ? "Tap again to cancel" : "Cancel meet"}
                 </button>
               </div>
               ${ctx.editing ? editMeetFormHtml(meet) : ""}
             </section>`
          : ""
      }

      <button type="button" class="primary-btn" data-goto-tab="chat">Open Meet Chat</button>
    `;

    if (ctx.editing) hydrateEditVenuePicker(meet);
  }

  function personRowHtml(id, meet, byId) {
    const p = byId[id];
    if (!p) return "";
    const isOrganizer = id === meet.organizerId;
    return `
      <div class="hub-person-row">
        ${avatarHtml(p)}
        <div class="hub-person-body">
          <div class="hub-person-name">${escapeHtml(p.name)}${
            id === USER_ID() ? ` <span class="hub-you-pill">You</span>` : ""
          }</div>
          <div class="hub-person-sub">${escapeHtml(clubText(p))} · DUPR ${duprText(p)}</div>
        </div>
        ${isOrganizer ? `<span class="hub-role-pill">Organizer</span>` : ""}
      </div>
    `;
  }

  function renderParticipants(body, meet, roster, byId) {
    const rows = roster.map((id) => personRowHtml(id, meet, byId)).join("");
    const waitlist = buildWaitlist(meet).filter((id) => !roster.includes(id));
    const waitlistRows = waitlist.map((id) => personRowHtml(id, meet, byId)).join("");

    body.innerHTML = `
      <div class="hub-section-head">
        <span>${roster.length} participant${roster.length === 1 ? "" : "s"}</span>
        <span class="hub-section-sub">Roster</span>
      </div>
      <section class="hub-card hub-list">${rows || `<p class="hub-empty">No participants yet.</p>`}</section>
      ${
        waitlist.length
          ? `<div class="hub-section-head">
               <span>${waitlist.length} waitlisted</span>
               <span class="hub-section-sub">Next in line</span>
             </div>
             <section class="hub-card hub-list hub-waitlist-list">${waitlistRows}</section>`
          : ""
      }
    `;
  }

  function renderPayment(body, meet, meta, roster, byId) {
    // Demo mode keeps organizer controls for local testing. Real data is
    // organizer-only, matching the database trigger in 0006_security.sql.
    const isOrganizer = !window.DB?.isSupabase() || meet.organizerId === USER_ID();
    let paid = 0;
    let waived = 0;
    const rows = roster
      .map((id, index) => {
        const p = byId[id];
        if (!p) return "";
        const status = paymentFor(meet, id, index);
        if (status === "paid") paid++;
        if (status === "waived") waived++;
        const control = isOrganizer
          ? `<select class="hub-payment-select status-${status}" data-pay-player="${id}" aria-label="Payment status for ${escapeHtml(p.name)}">
              ${PAYMENT_OPTIONS.map(
                (opt) =>
                  `<option value="${opt}" ${opt === status ? "selected" : ""}>${PAYMENT_LABELS[opt]}</option>`
              ).join("")}
            </select>`
          : `<span class="hub-payment-status status-${status}">${PAYMENT_LABELS[status] || "Unpaid"}</span>`;
        return `
          <div class="hub-payment-row">
            ${avatarHtml(p, "hub-avatar-sm")}
            <div class="hub-payment-body">
              <div class="hub-person-name">${escapeHtml(p.name)}${
                id === USER_ID() ? ` <span class="hub-you-pill">You</span>` : ""
              }</div>
              <div class="hub-person-sub">${money(meta.fee)}</div>
            </div>
            ${control}
          </div>
        `;
      })
      .join("");

    const total = roster.length * meta.fee;
    const collected = paid * meta.fee;
    const outstanding = total - collected - waived * meta.fee;

    body.innerHTML = `
      <section class="hub-card hub-payment-summary">
        <div class="hub-card-label">${isOrganizer ? "Organizer view · full controls" : "Payment status · view only"}</div>
        <div class="hub-payment-stats">
          <div><span>Collected</span><strong>${money(collected)}</strong></div>
          <div><span>Outstanding</span><strong>${money(outstanding)}</strong></div>
          <div><span>Waived</span><strong>${waived}</strong></div>
        </div>
        ${
          isOrganizer
            ? `<div class="hub-payment-actions">
                 <button type="button" class="hub-mini-btn" data-pay-all="paid">Mark all paid</button>
                 <button type="button" class="hub-mini-btn" data-pay-all="unpaid">Mark all unpaid</button>
               </div>`
            : ""
        }
      </section>
      <section class="hub-card hub-list">${rows || `<p class="hub-empty">No participants to charge.</p>`}</section>
      ${
        isOrganizer
          ? ""
          : `<p class="hub-payment-hint">Only the meet organizer can update payment status.</p>`
      }
    `;
  }

  function renderMatches(body, meet, roster, byId) {
    const matches = (meet.matches || [])
      .slice()
      .sort((a, b) => (Number(a.round) || 1) - (Number(b.round) || 1));
    const manage = canManageMeet(meet) && !isCancelled(meet);
    const confirmingId =
      ctx.matchDeleteId && Date.now() - ctx.matchDeleteAt < 4000 ? ctx.matchDeleteId : null;
    const editingMatch = ctx.editingMatchId
      ? matches.find((m) => m.id === ctx.editingMatchId) || null
      : null;

    const cards = matches
      .map((match) => {
        const teamA = (match.teamA || []).map((id) => playerName(byId, id)).join(" & ");
        const teamB = (match.teamB || []).map((id) => playerName(byId, id)).join(" & ");
        const games = match.games || [];
        const gamesA = games.filter((g) => g[0] > g[1]).length;
        const gamesB = games.filter((g) => g[1] > g[0]).length;
        const scoreLine = games.map((g) => `${g[0]}-${g[1]}`).join(" · ");
        return `
          <section class="hub-match-card ${ctx.editingMatchId === match.id ? "is-editing" : ""}">
            <div class="hub-match-top">
              <span>Round ${match.round} · ${escapeHtml(match.court)}</span>
              <span class="hub-match-top-right">
                <span class="hub-match-winner">${match.winner === "A" ? "Team A" : "Team B"} won</span>
                ${
                  manage
                    ? `<button type="button" class="hub-match-edit" data-edit-match="${escapeHtml(
                        match.id
                      )}">Edit</button>
                       <button type="button" class="hub-match-delete" data-delete-match="${escapeHtml(
                        match.id
                      )}">${confirmingId === match.id ? "Tap again" : "Delete"}</button>`
                    : ""
                }
              </span>
            </div>
            <div class="hub-match-teams">
              <div class="hub-match-team ${match.winner === "A" ? "winner" : ""}">
                <span class="hub-match-team-label">Team A${match.winner === "A" ? " · Winner" : ""}</span>
                <strong>${escapeHtml(teamA)}</strong>
                <span class="hub-match-score">${gamesA}</span>
              </div>
              <div class="hub-match-vs">vs</div>
              <div class="hub-match-team ${match.winner === "B" ? "winner" : ""}">
                <span class="hub-match-team-label">Team B${match.winner === "B" ? " · Winner" : ""}</span>
                <strong>${escapeHtml(teamB)}</strong>
                <span class="hub-match-score">${gamesB}</span>
              </div>
            </div>
            <div class="hub-games">Games: ${escapeHtml(scoreLine)}</div>
          </section>
        `;
      })
      .join("");

    const countLabel = matches.length ? `Match results (${matches.length})` : "Match results";
    const tools = manage
      ? `<div class="hub-section-head">
           <span>${countLabel}</span>
           <button type="button" class="hub-mini-btn ${ctx.matchOpen ? "open" : ""}" data-match-toggle>
             ${ctx.matchOpen ? "Close form" : "Add result"}
           </button>
         </div>`
      : matches.length
        ? `<div class="hub-section-head"><span>${countLabel}</span><span class="hub-section-sub">Final</span></div>`
        : "";

    let form = "";
    if (manage && ctx.matchOpen) {
      form = roster.length || editingMatch
        ? matchFormHtml(meet, roster, byId, editingMatch)
        : `<p class="hub-empty">Add players to the roster before recording results.</p>`;
    }

    const empty =
      !matches.length && !form
        ? `<div class="hub-empty-state">
             <span>🏓</span>
             <p>No match results yet.</p>
             <span>${
               manage
                 ? "Tap Add result to record the first match."
                 : "Results will appear here once this meet has been played."
             }</span>
           </div>`
        : "";

    body.innerHTML = tools + form + cards + empty;
  }

  function renderKudos(body, meet, roster, byId) {
    const uid = USER_ID();
    const givable = roster.filter((id) => id !== uid && byId[id]);
    const meetLogs = getKudosLog().filter((e) => e.meetId === meet.id);
    const givenCount = meetLogs.length;
    const canGive = canGiveKudos(meet, roster);

    if (!canGive) {
      const readOnlyRows = givable.map((id) => personRowHtml(id, meet, byId)).join("");
      body.innerHTML = `
        <div class="hub-section-head">
          <span>Give kudos</span>
          <span class="hub-section-sub">${givenCount} given this meet</span>
        </div>
        <p class="hub-kudos-hint">${escapeHtml(kudosBlockedReason(meet))}</p>
        <section class="hub-card hub-list">${readOnlyRows || `<p class="hub-empty">No players to show.</p>`}</section>
      `;
      return;
    }

    if (ctx.expanded && !givable.includes(ctx.expanded)) {
      ctx.expanded = null;
    }

    const rows = givable
      .map((id) => {
        const p = byId[id];
        const isOpen = ctx.expanded === id;
        const playerMeetCount = meetLogs.filter((e) => e.playerId === id).length;
        const categories = KUDOS_STATS.filter((s) => s.key !== "all")
          .map((stat) => {
            const entry = findKudos(meet.id, id, stat.key);
            const awarded = !!entry;
            const mine = isOwnKudos(entry, uid);
            const locked = awarded && !mine;
            const giverName = locked && entry.by && byId[entry.by] ? byId[entry.by].name : "another player";
            const titleAttr = locked
              ? `Already awarded by ${escapeHtml(giverName)} (only they can undo it)`
              : mine
                ? "Tap to undo your kudos"
                : "Give +1 kudos";
            return `
              <button type="button" class="hub-kudos-cat ${awarded ? "awarded" : ""}"
                data-kudos-player="${id}" data-kudos-stat="${stat.key}"
                ${locked ? 'disabled aria-disabled="true" data-kudos-locked="true" style="opacity:0.72;cursor:default;"' : ""}
                title="${titleAttr}"
                aria-pressed="${awarded}">
                <span class="hub-kudos-cat-icon" aria-hidden="true">${stat.icon}</span>
                <span class="hub-kudos-cat-label">${stat.label}</span>
                <span class="hub-kudos-cat-count">${p.kudos[stat.key] || 0}</span>
                <span class="hub-kudos-cat-state">${awarded ? "&#10003;" : "+1"}</span>
              </button>
            `;
          })
          .join("");

        return `
          <div class="hub-kudos-player">
            <div class="hub-kudos-player-top">
              ${avatarHtml(p, "hub-avatar-sm")}
              <div class="hub-person-body">
                <div class="hub-person-name">${escapeHtml(p.name)}</div>
                <div class="hub-person-sub">${escapeHtml(clubText(p))} · DUPR ${duprText(p)}${playerMeetCount ? ` · ${playerMeetCount} this meet` : ""}</div>
              </div>
              <button type="button" class="hub-mini-btn ${isOpen ? "open" : ""}"
                data-kudos-toggle="${id}" aria-expanded="${isOpen}">
                ${isOpen ? "Hide" : "+1 Kudos"}
              </button>
            </div>
            ${isOpen ? `<div class="hub-kudos-cats">${categories}</div>` : ""}
          </div>
        `;
      })
      .join("");

    body.innerHTML = `
      <div class="hub-section-head">
        <span>Give kudos</span>
        <span class="hub-section-sub">${givenCount} given this meet</span>
      </div>
      <p class="hub-kudos-hint">One +1 per player per category, per meet. Tap a kudos you awarded to undo; dimmed awards were given by another player.</p>
      <section class="hub-card hub-list">${rows || `<p class="hub-empty">No players to give kudos to.</p>`}</section>
    `;
  }

  function renderChat(body, meet) {
    const messages = getMessages();
    const unavailable = window.DB?.isSupabase() && !ctx?.thread;
    const bubbles = messages.length
      ? messages
          .map(
            (m) =>
              `<div class="chat-bubble ${m.sender === "outgoing" ? "outgoing" : "incoming"}">${escapeHtml(
                m.text
              )}</div>`
          )
          .join("")
      : `<p class="hub-empty">No messages yet. Say hello to the group.</p>`;

    body.innerHTML = `
      <div class="hub-chat">
        ${
          meet.status === "Ended"
            ? `<div class="hub-chat-note">This meet has ended, but the group chat stays open.</div>`
            : ""
        }
        <div class="chat-messages hub-chat-messages" id="hub-chat-messages">${bubbles}</div>
        ${
          unavailable
            ? `<div class="hub-chat-note">Chat isn't ready for this meet yet. Close and reopen the meet to try again.</div>`
            : `<div class="chat-input-row hub-chat-input-row">
                 <input type="text" id="hub-chat-input" class="text-input" maxlength="1000" placeholder="Message the meet..." />
                 <button type="button" class="primary-btn" data-chat-send style="width:auto;padding:10px 16px;">Send</button>
               </div>`
        }
      </div>
    `;

    const container = document.getElementById("hub-chat-messages");
    if (container) container.scrollTop = container.scrollHeight;
  }

  /* ---------------- open / close ---------------- */

  function open(meetId) {
    // Opening another meet without closing first must not leak the old channel.
    if (ctx && ctx.meet && window.DB?.isSupabase()) {
      window.DB.unsubscribeChannel("meet:" + ctx.meet.id);
    }
    // Demo mode: keep synchronous for existing UI/tests.
    if (!window.DB?.isSupabase()) {
      const past = (RECLUB_DATA.pastMeets || []).find((m) => m.id === meetId);
      const stored = loadState("meets", RECLUB_DATA.meets).find((m) => m.id === meetId);
      const meet = past ? { ...past } : stored ? { ...stored } : null;
      if (!meet) return false;
      const savedMatches = loadState("meetMatches", {});
      meet.matches = savedMatches[meet.id] || meet.matches || [];
      ensureMarkup();
      const threads = loadState("inboxThreads", RECLUB_DATA.inboxThreads);
      const thread = threads.find((t) => t.meetId === meet.id) || threads.find((t) => t.id === meet.threadId) || null;
      if (thread && thread.unread) {
        thread.unread = false;
        saveState("inboxThreads", threads);
        document.dispatchEvent(new CustomEvent("reclub:inbox-updated"));
      }
      ctx = {
        meet, threads, thread, activeTab: "details", expanded: null,
        editing: false, matchOpen: false, editingMatchId: null, cancelConfirmAt: 0,
        matchDeleteId: null, matchDeleteAt: 0
      };
      playersCache = loadState("players", RECLUB_DATA.players);
      kudosLogCache = loadState("kudosLog", []).filter(e => e.meetId === meet.id);
      chatCache = thread ? (thread.messages || []) : ((loadState("meetChats", {})[meet.id]) || []);
      render();
      overlay.classList.add("open");
      const body = document.getElementById("meet-hub-body");
      if (body) body.scrollTop = 0;
      return true;
    }

    // Supabase mode
    return (async () => {
      const meet = await findMeet(meetId);
      if (!meet) return false;
      ensureMarkup();
      let threads = await window.DB.listThreads();
      let thread = threads.find((t) => t.meetId === meet.id) || null;
      if (!thread) {
        // Discover meets do not ship with a thread. Create/join one on demand so
        // chat is shared with the group instead of only this device.
        try {
          const threadId = await window.DB.ensureMeetThread(meet.id);
          if (threadId) {
            threads = await window.DB.listThreads();
            thread = threads.find((t) => t.id === threadId) || threads.find((t) => t.meetId === meet.id) || null;
          }
        } catch (e) {
          console.error("Could not create meet chat thread", e);
        }
      }
      if (thread) {
        thread.messages = await window.DB.getThreadMessages(thread.id);
        if (thread.unread) await window.DB.markThreadRead(thread.id);
      }
      ctx = {
        meet, threads, thread, activeTab: "details", expanded: null,
        editing: false, matchOpen: false, editingMatchId: null, cancelConfirmAt: 0,
        matchDeleteId: null, matchDeleteAt: 0
      };
      await refreshContext();
      render();
      overlay.classList.add("open");
      const body = document.getElementById("meet-hub-body");
      if (body) body.scrollTop = 0;

      const live = debounce(() => refreshLive(), 220);
      window.DB.subscribeToMeet(meet.id, thread ? thread.id : null, live);
      return true;
    })().catch((e) => {
      reportError(e);
      return false;
    });
  }

  function close() {
    if (overlay) overlay.classList.remove("open");
    if (ctx && ctx.meet && window.DB?.isSupabase()) {
      window.DB.unsubscribeChannel("meet:" + ctx.meet.id);
    }
    ctx = null;
  }

  window.MeetHub = { open, close };
})();
