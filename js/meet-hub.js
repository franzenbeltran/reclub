/* =========================================================
   WeClub Web App - Meet Hub (Details, Participants, Payment,
   Matches, Kudos, Chat)
   ========================================================= */

(function () {
  "use strict";

  const TABS = [
    { key: "details", label: "Details", icon: "clipboard" },
    { key: "participants", label: "Participants", icon: "users" },
    { key: "payment", label: "Payment", icon: "credit-card" },
    { key: "matches", label: "Matches", icon: "paddle" },
    { key: "kudos", label: "Kudos", icon: "thumbs-up" },
    { key: "chat", label: "Chat", icon: "message" }
  ];

  const SUMMARY_TAB = { key: "summary", label: "Summary", icon: "flag" };

  function isEndedMeet(meet) {
    return !!(window.WeClubMeetSummary && window.WeClubMeetSummary.isEnded(meet));
  }

  /* Ended meets open on a recap: Summary first, then what happened (matches,
     people, kudos, chat), with the logistics tabs last. */
  function tabsFor(meet) {
    if (!isEndedMeet(meet)) return TABS;
    const by = (key) => TABS.find((t) => t.key === key);
    return [SUMMARY_TAB, by("matches"), by("participants"), by("kudos"), by("chat"), by("details"), by("payment")];
  }

  function defaultTab(meet) {
    return isEndedMeet(meet) ? "summary" : "details";
  }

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
    const past = (WECLUB_DATA.pastMeets || []).find((m) => m.id === meetId);
    const meet = past || loadState("meets", WECLUB_DATA.meets).find((m) => m.id === meetId) || null;
    if (!meet) return null;
    const saved = loadState("meetMatches", {});
    return { ...meet, matches: saved[meetId] || meet.matches || [] };
  }

  async function loadPlayers() {
    if (window.DB?.isSupabase()) return await window.DB.listPlayers();
    return loadState("players", WECLUB_DATA.players);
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
    const dates = WECLUB_DATA.discoverDates || [];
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
    if (isEndedMeet(meet)) return { label: "Ended", cls: "ended" };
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
    const span = Math.max(1, ((WECLUB_DATA.discoverDates || []).length || 14) - 1);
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
          <select id="em-venue-picker" class="text-input" disabled aria-busy="true">${venueOptionsHtml(meet.venueId || "", WECLUB_DATA.venues || [])}</select>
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
    const isScheduled = isEdit && (match.status === "scheduled" || !(match.winner === "A" || match.winner === "B"));
    const a = (match && match.teamA) || [];
    const b = (match && match.teamB) || [];
    const g = (match && match.games) || [];
    const roundVal = Math.max(1, parseInt(match && match.round, 10) || 1);
    const courtVal = (match && match.court) || "Court 1";
    return `
      <form id="match-form" class="stack-form hub-match-form" data-editing-id="${isEdit ? escapeHtml(match.id) : ""}" novalidate>
        <div class="hub-card-label">${isScheduled ? "Enter match score" : isEdit ? "Edit match result" : "New match result"}</div>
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
          <button type="submit" class="primary-btn" id="mt-submit">${isScheduled ? "Save score" : isEdit ? "Update result" : "Save result"}</button>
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

  /* My own kudos for this player/category in this meet (null if I haven't given it). */
  function findKudos(meetId, playerId, stat, uid) {
    return (
      getKudosLog().find(
        (e) => e.meetId === meetId && e.playerId === playerId && e.stat === stat && (e.by || uid) === uid
      ) || null
    );
  }

  /* How many OTHER players gave this category to this player in this meet. */
  function othersKudosCount(meetId, playerId, stat, uid) {
    return getKudosLog().filter(
      (e) => e.meetId === meetId && e.playerId === playerId && e.stat === stat && e.by && e.by !== uid
    ).length;
  }

  function isOwnKudos(entry, uid) {
    return !!(entry && (!entry.by || entry.by === uid));
  }

  function canGiveKudos(meet, roster) {
    const uid = USER_ID();
    if (!meet || !uid || isCancelled(meet)) return false;
    if (isEndedMeet(meet) && !(window.WeClubMeetSummary && window.WeClubMeetSummary.kudosOpen(meet))) return false;
    if (canManageMeet(meet)) return true;
    if (window.DB?.isSupabase()) {
      return !!meet.isJoined && !meet.isWaitlisted;
    }
    return (Array.isArray(roster) && roster.includes(uid)) || (!!meet.isJoined && !meet.isWaitlisted);
  }

  function kudosBlockedReason(meet) {
    if (!meet) return "Kudos unavailable.";
    if (isCancelled(meet)) return "Kudos cannot be given for a cancelled meet.";
    if (isEndedMeet(meet)) return "The 24-hour kudos window for this meet has closed. What was given stays on the record.";
    if (!USER_ID()) return "Sign in to give kudos.";
    if (meet.isWaitlisted && !meet.isJoined) {
      return "Waitlisted players cannot give kudos until a spot opens.";
    }
    return "Join this meet to give kudos to other participants.";
  }

  async function toggleKudos(meetId, playerId, stat) {
    await window.DB.toggleKudos(meetId, playerId, stat);
    kudosLogCache = await loadKudosLog(meetId);
    playersCache = await loadPlayers();
  }

  /* ---------------- chat state ---------------- */

  let chatCache = [];
  function getMessages() { return chatCache; }

  /* Demo chats without a thread use the pseudo thread "meet:<id>". */
  function chatKey(meet) {
    if (ctx && ctx.thread && ctx.thread.id) return ctx.thread.id;
    return window.DB?.isSupabase() ? "" : "meet:" + meet.id;
  }

  async function loadMessages(meet) {
    // Real mode never reads demo localStorage chats.
    const key = chatKey(meet);
    return key ? await window.DB.getThreadMessages(key) : [];
  }

  async function sendMessage(meet, text, opts) {
    if (window.DB?.isSupabase()) {
      if (!ctx?.thread?.id) return;
      await window.DB.sendThreadMessage(ctx.thread.id, text, opts);
      chatCache = await loadMessages(meet);
      return;
    }
    if (ctx.thread) {
      await window.DB.sendThreadMessage(ctx.thread.id, text, opts);
    } else {
      const chats = loadState("meetChats", {});
      chats[meet.id] = chats[meet.id] || [];
      chats[meet.id].push({ id: "dm-" + Date.now().toString(36), sender: "outgoing", senderId: "p-6", text, imageUrl: (opts && opts.imageUrl) || "", at: new Date().toISOString() });
      saveState("meetChats", chats);
    }
    chatCache = await loadMessages(meet);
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
          <button type="button" class="icon-btn dark meet-hub-close" id="meet-hub-close" aria-label="Close meet hub">${wcIcon("x", { size: 20 })}</button>
          <div class="meet-hub-heading">
            <div class="meet-hub-club" id="meet-hub-club"></div>
            <h2 class="meet-hub-title" id="meet-hub-title"></h2>
            <div class="meet-hub-sub" id="meet-hub-sub"></div>
          </div>
          <div class="meet-hub-header-actions">
            <button type="button" class="icon-btn dark" id="meet-hub-share" aria-label="Share this meet" title="Share">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7"/><path d="m16 6-4-4-4 4"/><path d="M12 2v14"/></svg>
            </button>
            <button type="button" class="icon-btn dark" id="meet-hub-calendar" aria-label="Add to calendar" title="Add to calendar">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>
            </button>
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

    overlay.querySelector("#meet-hub-share").addEventListener("click", async () => {
      if (!ctx || !window.WeClubCalendar) return;
      const url = window.WeClubCalendar.meetShareUrl(ctx.meet);
      if (!url) return;
      try {
        if (navigator.share) {
          await navigator.share({ title: ctx.meet.title || "WeClub meet", url });
          return;
        }
        await navigator.clipboard.writeText(url);
        if (window.showToast) window.showToast("Meet link copied.");
      } catch (err) {
        if (err && err.name === "AbortError") return;
        if (window.showToast) window.showToast("Copy this link: " + url);
      }
    });

    overlay.querySelector("#meet-hub-calendar").addEventListener("click", () => {
      if (!ctx || !window.WeClubCalendar) return;
      if (!window.WeClubCalendar.downloadIcs(ctx.meet)) {
        if (window.showToast) window.showToast("This meet has no date to add to a calendar.", "error");
        return;
      }
      if (window.showToast) window.showToast("Calendar file downloaded.");
    });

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

    body.addEventListener("click", async (e) => {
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

      if (e.target.closest("[data-report-meet]") && ctx) {
        if (window.WeClubReport) window.WeClubReport.open({ type: "meet", id: ctx.meet.id, label: ctx.meet.title || "This meet", preview: ctx.meet.title || "" });
        return;
      }
      const approveBtn = e.target.closest("[data-request-approve]");
      const declineBtn = e.target.closest("[data-request-decline]");
      if ((approveBtn || declineBtn) && ctx) {
        const playerId = (approveBtn || declineBtn).dataset.requestApprove || (approveBtn || declineBtn).dataset.requestDecline;
        try {
          const result = await window.DB.respondJoinRequest(ctx.meet.id, playerId, !!approveBtn);
          if (window.showToast) window.showToast(result === "declined" ? "Request declined." : result === "waitlisted" ? "Meet is full: added to the waitlist." : "Approved. They are in.");
          ctx.requests = null;
          ctx.meet = (await findMeet(ctx.meet.id)) || ctx.meet;
          await refreshContext();
          renderPreserveScroll();
        } catch (err) { reportError(err); }
        return;
      }
      const announceBtn = e.target.closest("[data-announce]");
      if (announceBtn && ctx) {
        const input = document.getElementById("hub-announce-input");
        try {
          await window.DB.announceToMeet(ctx.meet.id, input ? input.value : "");
          if (input) input.value = "";
          chatCache = await loadMessages(ctx.meet);
          if (window.showToast) window.showToast("Announcement sent to the meet chat.");
        } catch (err) { reportError(err); }
        return;
      }
      const endBtn = e.target.closest("[data-end-meet]");
      if (endBtn) {
        handleEndMeet();
        return;
      }

      const genAction = e.target.closest("[data-gen-open],[data-gen-format],[data-gen-step],[data-gen-action],[data-gen-remove-team],[data-gen-confirm]");
      if (genAction) {
        handleGenClick(genAction);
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
      if (ctx && ctx.gen && e.target.closest && e.target.closest(".hub-gen-panel")) {
        const t = e.target;
        if (t.dataset.genPlayer) genApply("player", { id: t.dataset.genPlayer });
        else if (t.dataset.genTeam) {
          const [index, slot] = t.dataset.genTeam.split(":").map(Number);
          genApply("teamSlot", { index, slot, id: t.value });
        } else if (t.hasAttribute("data-gen-seed")) genApply("seed", { value: t.value });
        return;
      }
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

    body.addEventListener("click", (e) => {
      if (e.target.closest("[data-chat-attach]")) {
        const f = document.getElementById("hub-chat-file");
        if (f) f.click();
      }
    });
    body.addEventListener("change", async (e) => {
      if (!e.target || e.target.id !== "hub-chat-file" || !ctx) return;
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        if (window.showToast) window.showToast("Sending photo…");
        const url = await window.DB.uploadChatImage(file);
        await sendMessage(ctx.meet, "", { imageUrl: url });
        render();
        const messages = document.getElementById("hub-chat-messages");
        if (messages) messages.scrollTop = messages.scrollHeight;
      } catch (err) { reportError(err); }
    });

    body.addEventListener("input", (e) => {
      if (e.target && e.target.id === "hub-chat-input") {
        const btn = body.querySelector("[data-chat-send]");
        if (btn) btn.disabled = !e.target.value.trim();
      }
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
        const sendBtn = document.querySelector("[data-chat-send]");
        if (sendBtn) sendBtn.disabled = !chatDraft.trim();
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

  function handleEndMeet() {
    if (!ctx || !canManageMeet(ctx.meet) || isCancelled(ctx.meet) || isEndedMeet(ctx.meet)) return;
    const now = Date.now();
    if (!ctx.endConfirmAt || now - ctx.endConfirmAt > 4000) {
      ctx.endConfirmAt = now;
      renderPreserveScroll();
      return;
    }
    ctx.endConfirmAt = 0;
    (async () => {
      await window.DB.endMeet(ctx.meet.id);
      if (window.showToast) window.showToast("Meet ended. Players have 24 hours to give kudos.");
      ctx.activeTab = "summary";
      await refreshLive();
    })().catch(reportError);
  }

  /* ---------------- match generation ---------------- */

  function genContext() {
    const byId = {};
    getPlayers().forEach((p) => (byId[p.id] = p));
    return { roster: buildRoster(ctx.meet), byId };
  }

  function currentSchedule() {
    if (!ctx) return null;
    if (window.DB?.isSupabase()) return ctx.schedule || null;
    const s = loadState("meetSchedules", {})[ctx.meet.id];
    return s && s.status === "active" ? { id: s.id, format: s.format, config: s.config || {} } : null;
  }

  function genApply(action, payload) {
    if (!ctx || !ctx.gen || !window.WeClubScheduleUI) return;
    const next = window.WeClubScheduleUI.apply(ctx.gen, action, payload, genContext());
    ctx.gen = next && next.step === "closed" ? null : next;
    ctx.genSaving = false;
    renderPreserveScroll();
  }

  function startGen(mode) {
    const UI = window.WeClubScheduleUI;
    if (!ctx || !UI || !canManageMeet(ctx.meet) || isCancelled(ctx.meet)) return;
    const gc = genContext();
    const schedule = currentSchedule();
    const matches = ctx.meet.matches || [];
    let g = UI.defaultState(gc.roster);
    if (mode === "replace" && schedule && UI.canRegenerate(schedule, matches)) {
      const c = schedule.config || {};
      g = UI.apply({ ...g, mode: "replace", format: schedule.format, step: "config",
        selected: (c.players && c.players.length ? c.players : g.selected).filter((id) => gc.roster.indexOf(id) >= 0),
        courts: c.courts || g.courts, rounds: c.rounds || g.rounds,
        teams: c.teams || g.teams }, "seed", { value: c.seed || "" }, gc);
    } else if (mode === "append" && schedule && UI.canAddLadderRound(schedule, matches)) {
      const history = matches.filter((m) => m.scheduleId === schedule.id && UI.isScored(m));
      const c = schedule.config || {};
      g = UI.apply({ ...g, mode: "append", format: "ladder", step: "config", history,
        selected: (c.players && c.players.length ? c.players : g.selected).filter((id) => gc.roster.indexOf(id) >= 0),
        courts: c.courts || g.courts, seed: c.seed || "" }, "preview", null, gc);
    }
    ctx.gen = g;
    ctx.matchOpen = false;
    ctx.editingMatchId = null;
    renderPreserveScroll();
  }

  function handleGenClick(el) {
    if (!ctx) return;
    const d = el.dataset;
    if (d.genOpen !== undefined) return startGen(d.genOpen || "create");
    if (!ctx.gen) return;
    if (d.genFormat) return genApply("format", { format: d.genFormat });
    if (d.genStep) return genApply(d.genStep, { dir: Number(d.dir) || 0 });
    if (d.genRemoveTeam !== undefined) return genApply("removeTeam", { index: Number(d.genRemoveTeam) });
    if (d.genAction) {
      if (d.genAction === "close") {
        ctx.gen = null;
        return renderPreserveScroll();
      }
      return genApply(d.genAction, null);
    }
    if (el.hasAttribute("data-gen-confirm")) submitGen();
  }

  function submitGen() {
    const UI = window.WeClubScheduleUI;
    const g = ctx && ctx.gen;
    if (!g || !g.result || ctx.genSaving) return;
    const rows = window.WeClubMatchGen.toMatchRows(g.result);
    const config = UI.toConfig(g, genContext().byId);
    ctx.genSaving = true;
    renderPreserveScroll();
    (async () => {
      const res = await window.DB.generateSchedule(ctx.meet.id, g.format, {
        courts: config.courts, rounds: config.rounds, players: config.players,
        teams: config.teams, seed: config.seed
      }, rows, { mode: g.mode });
      ctx.gen = null;
      ctx.genSaving = false;
      if (window.showToast) {
        window.showToast(res.duplicate ? "Schedule already saved." : "Schedule saved: " + res.created + " matches.");
      }
      await refreshLive();
    })().catch((e) => {
      reportError(e);
      ctx.genSaving = false;
      renderPreserveScroll();
      const box = document.getElementById("gen-error");
      if (box) {
        box.textContent = (e && e.message) || "Could not save the schedule.";
        box.hidden = false;
      }
    });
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
    const idleLabel = form.querySelector("#mt-submit")?.textContent || (editingId ? "Update result" : "Save result");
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
    if (window.DB?.isSupabase()) {
      try {
        ctx.schedule = await window.DB.getSchedule(ctx.meet.id);
      } catch (e) {
        ctx.schedule = null;
      }
    }
  }

  function render() {
    if (!ctx) return;
    const meet = ctx.meet;
    const meta = meetMeta(meet);
    const players = getPlayers();
    const byId = {};
    players.forEach((p) => (byId[p.id] = p));
    const roster = buildRoster(meet);
    ctx.byIdCache = byId;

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
      <span class="meet-ribbon is-${status.cls === "cancelled" ? "cancelled" : status.cls === "ended" ? "ended" : "open"}">${escapeHtml(status.label)}</span>
      <span>${escapeHtml([meta.dateLabel, meta.time].filter(Boolean).join(" · "))}</span>
    `;

    const tabs = document.getElementById("meet-hub-tabs");
    tabs.innerHTML = tabsFor(meet).map(
      (tab) => `
        <button type="button" class="meet-hub-tab ${ctx.activeTab === tab.key ? "active" : ""}"
          data-tab="${tab.key}" role="tab" aria-selected="${ctx.activeTab === tab.key}" aria-controls="meet-hub-body">
          <span aria-hidden="true">${wcIcon(tab.icon, { size: 16 })}</span>
          <span>${tab.label}</span>
        </button>
      `
    ).join("");

    const body = document.getElementById("meet-hub-body");
    body.className =
      "meet-hub-body" + (ctx.activeTab === "chat" ? " hub-body-chat" : "");

    if (ctx.activeTab === "summary") renderSummary(body, meet, roster, byId);
    else if (ctx.activeTab === "details") renderDetails(body, meet, meta, roster, byId);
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
      const byName = (WECLUB_DATA.clubs || []).find(
        (c) => String(c.name || "").trim().toLowerCase() === name
      );
      if (byName) return byName.id;
    }
    const venue = (WECLUB_DATA.venues || []).find((v) => v.id === meet.venueId);
    return venue ? venue.clubId || null : null;
  }

  function avatarHtml(player, sizeClass) {
    const avatar = WeClubAvatar.html(player, "hub-avatar " + (sizeClass || ""));
    if (!player || !player.id) return avatar;
    return `<a class="hub-avatar-link" href="profile.html?id=${encodeURIComponent(player.id)}" aria-label="View ${escapeHtml(
      player.name || "player"
    )}'s profile">${avatar}</a>`;
  }

  /* Pending join requests (approval meets). Loaded when the Details tab opens. */
  function requestsCardHtml(meet, byId) {
    if (meet.joinMode !== "approval") return "";
    const list = ctx.requests;
    const rows = !list
      ? `<p class="hub-empty">Loading requests…</p>`
      : list.length
        ? list.map((r) => {
            const p = r.player || byId[r.playerId] || { name: "Player" };
            return `<div class="hub-request-row" data-request-row="${escapeHtml(r.playerId)}">
              <span class="hub-request-name">${escapeHtml(p.name || "Player")}</span>
              <span class="hub-request-actions">
                <button type="button" class="hub-mini-btn" data-request-approve="${escapeHtml(r.playerId)}">Approve</button>
                <button type="button" class="hub-mini-btn hub-danger-btn" data-request-decline="${escapeHtml(r.playerId)}">Decline</button>
              </span>
            </div>`;
          }).join("")
        : `<p class="hub-empty">No pending requests.</p>`;
    return `<section class="hub-card hub-requests"><div class="hub-card-label">Join requests</div>${rows}</section>`;
  }

  async function loadRequests() {
    if (!ctx || ctx.meet.joinMode !== "approval") return;
    const meetId = ctx.meet.id;
    try { ctx.requests = await window.DB.listJoinRequests(meetId); }
    catch (e) { ctx.requests = []; }
    if (ctx && ctx.meet.id === meetId && ctx.activeTab === "details") renderPreserveScroll();
  }

  function renderDetails(body, meet, meta, roster, byId) {
    if (canManageMeet(meet) && meet.joinMode === "approval" && !ctx.requests && !ctx.requestsLoading) {
      ctx.requestsLoading = true;
      loadRequests().finally(() => { if (ctx) ctx.requestsLoading = false; });
    }
    const organizer = byId[meet.organizerId] || byId[roster[0]] || null;
    const waitlist = buildWaitlist(meet);
    const manage = canManageMeet(meet);
    const cancelled = isCancelled(meet);
    const confirmingCancel =
      ctx.cancelConfirmAt && Date.now() - ctx.cancelConfirmAt < 4000;
    const confirmingEnd = ctx.endConfirmAt && Date.now() - ctx.endConfirmAt < 4000;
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
                 ${
                   isEndedMeet(meet)
                     ? ""
                     : `<button type="button" class="hub-mini-btn" data-end-meet>${confirmingEnd ? "Tap again to end" : "End meet"}</button>`
                 }
                 ${
                   isEndedMeet(meet)
                     ? ""
                     : `<button type="button" class="hub-mini-btn hub-danger-btn" data-cancel-meet>${confirmingCancel ? "Tap again to cancel" : "Cancel meet"}</button>`
                 }
               </div>
               ${ctx.editing ? editMeetFormHtml(meet) : ""}
             </section>
             ${requestsCardHtml(meet, byId)}
             <section class="hub-card hub-announce">
               <div class="hub-card-label">Announce to everyone</div>
               <textarea id="hub-announce-input" class="text-input" rows="2" maxlength="1000" placeholder="Send a message to everyone in this meet's chat"></textarea>
               <button type="button" class="hub-mini-btn" data-announce>Send announcement</button>
             </section>`
          : ""
      }

      <button type="button" class="primary-btn" data-goto-tab="chat">Open Meet Chat</button>
      ${!manage && USER_ID() ? `<button type="button" class="hub-report-link" data-report-meet>${wcIcon("flag", { size: 14 })} Report this meet</button>` : ""}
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

  function matchCardHtml(match, byId, manage, confirmingId) {
    const scored = match.winner === "A" || match.winner === "B";
    const teamA = (match.teamA || []).map((id) => playerName(byId, id)).join(" & ");
    const teamB = (match.teamB || []).map((id) => playerName(byId, id)).join(" & ");
    const games = match.games || [];
    const gamesA = games.filter((g) => g[0] > g[1]).length;
    const gamesB = games.filter((g) => g[1] > g[0]).length;
    const scoreLine = games.map((g) => `${g[0]}-${g[1]}`).join(" · ");
    const editLabel = scored ? "Edit" : "Enter score";
    return `
          <section class="hub-match-card ${scored ? "" : "is-scheduled"} ${ctx.editingMatchId === match.id ? "is-editing" : ""}">
            <div class="hub-match-top">
              <span>Round ${match.round} · ${escapeHtml(match.court)}</span>
              <span class="hub-match-top-right">
                <span class="hub-match-winner ${scored ? "" : "is-pending"}">${
                  scored ? (match.winner === "A" ? "Team A" : "Team B") + " won" : "Scheduled"
                }</span>
                ${
                  manage
                    ? `<button type="button" class="hub-match-edit" data-edit-match="${escapeHtml(
                        match.id
                      )}">${editLabel}</button>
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
                ${scored ? `<span class="hub-match-score">${gamesA}</span>` : ""}
              </div>
              <div class="hub-match-vs">vs</div>
              <div class="hub-match-team ${match.winner === "B" ? "winner" : ""}">
                <span class="hub-match-team-label">Team B${match.winner === "B" ? " · Winner" : ""}</span>
                <strong>${escapeHtml(teamB)}</strong>
                ${scored ? `<span class="hub-match-score">${gamesB}</span>` : ""}
              </div>
            </div>
            ${scored ? `<div class="hub-games">Games: ${escapeHtml(scoreLine)}</div>` : ""}
          </section>
        `;
  }

  function renderMatches(body, meet, roster, byId) {
    const UI = window.WeClubScheduleUI;
    const matches = (meet.matches || []).slice();
    const manage = canManageMeet(meet) && !isCancelled(meet);
    const confirmingId =
      ctx.matchDeleteId && Date.now() - ctx.matchDeleteAt < 4000 ? ctx.matchDeleteId : null;
    const editingMatch = ctx.editingMatchId
      ? matches.find((m) => m.id === ctx.editingMatchId) || null
      : null;
    const schedule = currentSchedule();

    const groups = UI ? UI.groupRounds(matches, schedule) : [{ round: 1, matches, byes: [] }];
    const cards = groups
      .map((g) => (UI ? UI.roundHeaderHtml(g, byId) : "") + g.matches.map((m) => matchCardHtml(m, byId, manage, confirmingId)).join(""))
      .join("");

    const countLabel = matches.length ? `Match results (${matches.length})` : "Match results";
    const canRegen = manage && UI && schedule && UI.canRegenerate(schedule, matches);
    const canNext = manage && UI && schedule && UI.canAddLadderRound(schedule, matches);
    const lockedNote = manage && schedule && !canRegen && schedule.format !== "ladder"
      ? `<p class="hub-kudos-hint">Scores are recorded, so this schedule is locked. Completed matches are never removed.</p>`
      : "";
    const scheduleActions = manage && schedule
      ? `<div class="hub-org-actions hub-gen-actions">
           ${canRegen ? `<button type="button" class="hub-mini-btn" data-gen-open="replace">Regenerate</button>` : ""}
           ${canNext ? `<button type="button" class="hub-mini-btn" data-gen-open="append">Next round</button>` : ""}
         </div>${lockedNote}`
      : "";
    const tools = manage
      ? `<div class="hub-section-head">
           <span>${countLabel}</span>
           <span class="hub-section-actions">
             ${UI && !schedule && matches.length && !ctx.gen ? `<button type="button" class="hub-mini-btn" data-gen-open="create">Generate</button>` : ""}
             <button type="button" class="hub-mini-btn ${ctx.matchOpen ? "open" : ""}" data-match-toggle>
               ${ctx.matchOpen ? "Close form" : "Add result"}
             </button>
           </span>
         </div>${scheduleActions}`
      : matches.length
        ? `<div class="hub-section-head"><span>${countLabel}</span><span class="hub-section-sub">${
            matches.some((m) => !(m.winner === "A" || m.winner === "B")) ? "Schedule" : "Final"
          }</span></div>`
        : "";

    let form = "";
    if (manage && ctx.matchOpen) {
      form = roster.length || editingMatch
        ? matchFormHtml(meet, roster, byId, editingMatch)
        : `<p class="hub-empty">Add players to the roster before recording results.</p>`;
    }

    const panel = manage && ctx.gen && UI ? UI.panelHtml(ctx.gen, roster, byId, !!ctx.genSaving) : "";

    const empty =
      !matches.length && !form && !panel
        ? `<div class="hub-empty-state">
             <span>${wcIcon("paddle", { size: 36 })}</span>
             <p>No match results yet.</p>
             <span>${
               manage
                 ? UI
                   ? "Generate a schedule automatically, or add a custom match."
                   : "Tap Add result to record the first match."
                 : "Results will appear here once this meet has been played."
             }</span>
             ${
               manage && UI
                 ? `<div class="hub-org-actions hub-gen-empty-actions">
                      <button type="button" class="primary-btn" data-gen-open="create">Generate matches</button>
                      <button type="button" class="primary-btn secondary" data-match-toggle>Create custom match</button>
                    </div>`
                 : ""
             }
           </div>`
        : "";

    body.innerHTML = tools + panel + form + cards + empty;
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
    const closesInH = isEndedMeet(meet)
      ? Math.max(1, Math.ceil((window.WeClubMeetSummary.kudosCloseAt(meet) - Date.now()) / 3600000))
      : 0;

    const rows = givable
      .map((id) => {
        const p = byId[id];
        const isOpen = ctx.expanded === id;
        const playerMeetCount = meetLogs.filter((e) => e.playerId === id).length;
        const categories = KUDOS_STATS.filter((s) => s.key !== "all")
          .map((stat) => {
            const entry = findKudos(meet.id, id, stat.key, uid);
            const awarded = !!entry;
            const others = othersKudosCount(meet.id, id, stat.key, uid);
            const titleAttr = awarded
              ? "Tap to undo your kudos"
              : "Give +1 kudos";
            return `
              <button type="button" class="hub-kudos-cat ${awarded ? "awarded" : ""}"
                data-kudos-player="${id}" data-kudos-stat="${stat.key}"
                title="${titleAttr}${others ? ` (${others} other${others === 1 ? "" : "s"} gave this too)` : ""}"
                aria-pressed="${awarded}">
                <span class="hub-kudos-cat-icon" aria-hidden="true">${wcIcon(stat.icon, { size: 16 })}</span>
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
      <p class="hub-kudos-hint">One +1 per player per category, per meet. Tap a kudos you awarded to undo.${closesInH ? ` Kudos for this meet close in about ${closesInH}h.` : ""}</p>
      <section class="hub-card hub-list">${rows || `<p class="hub-empty">No players to give kudos to.</p>`}</section>
    `;
  }

  /* ---------------- ended meet recap ---------------- */

  function summaryMatchHtml(match, byId) {
    const teamA = (match.teamA || []).map((id) => playerName(byId, id)).join(" & ");
    const teamB = (match.teamB || []).map((id) => playerName(byId, id)).join(" & ");
    const games = match.games || [];
    const winner = window.WeClubMeetSummary.matchWinner(match);
    const gamesA = games.filter((g) => g[0] > g[1]).length;
    const gamesB = games.filter((g) => g[1] > g[0]).length;
    const scoreLine = games.map((g) => `${g[0]}-${g[1]}`).join(" · ");
    return `
      <section class="hub-match-card">
        <div class="hub-match-top">
          <span>${escapeHtml(match.court || "Court")}</span>
          <span class="hub-match-winner">${winner ? `Team ${winner} won` : "No result"}</span>
        </div>
        <div class="hub-match-teams">
          <div class="hub-match-team ${winner === "A" ? "winner" : ""}">
            <span class="hub-match-team-label">Team A${winner === "A" ? " · Winner" : ""}</span>
            <strong>${escapeHtml(teamA)}</strong>
            <span class="hub-match-score">${gamesA}</span>
          </div>
          <div class="hub-match-vs">vs</div>
          <div class="hub-match-team ${winner === "B" ? "winner" : ""}">
            <span class="hub-match-team-label">Team B${winner === "B" ? " · Winner" : ""}</span>
            <strong>${escapeHtml(teamB)}</strong>
            <span class="hub-match-score">${gamesB}</span>
          </div>
        </div>
        <div class="hub-games">Games: ${escapeHtml(scoreLine)}</div>
      </section>`;
  }

  function renderSummary(body, meet, roster, byId) {
    const data = window.WeClubMeetSummary.build(
      { ...meet, participantIds: roster },
      kudosLogCache
    );
    const tiles = [
      ["Players", data.totals.players],
      ["Matches", data.totals.matches],
      ["Games", data.totals.games],
      ["Kudos", data.totals.kudos]
    ]
      .map(([label, value]) => `<div class="hub-summary-tile"><strong>${value}</strong><span>${label}</span></div>`)
      .join("");

    const standingRows = data.standings
      .map((r) => {
        const p = byId[r.id] || { id: r.id, name: "Unknown player" };
        const diff = r.diff > 0 ? "+" + r.diff : String(r.diff);
        return `
          <div class="hub-standing ${r.rank <= 3 ? "top-" + r.rank : ""}">
            <span class="hub-standing-rank">${r.rank}</span>
            ${avatarHtml(p, "hub-avatar-sm")}
            <div class="hub-person-body">
              <div class="hub-person-name">${escapeHtml(p.name)}${r.id === data.mvpId ? ` <span class="hub-mvp">MVP</span>` : ""}</div>
              <div class="hub-person-sub">${r.wins}W - ${r.losses}L · ${r.gamesWon} games won</div>
            </div>
            <span class="hub-standing-diff">${diff}</span>
          </div>`;
      })
      .join("");

    const roundsHtml = data.rounds
      .map(
        (g) => `
          <div class="hub-summary-round">Round ${g.round}</div>
          ${g.matches.map((m) => summaryMatchHtml(m, byId)).join("")}`
      )
      .join("");

    const statMeta = (key) => (KUDOS_STATS || []).find((x) => x.key === key) || { icon: "award", label: "Kudos" };
    const kudosRows = data.kudos
      .slice(0, 5)
      .map((t) => {
        const p = byId[t.playerId] || { id: t.playerId, name: "Unknown player" };
        const top = t.top ? statMeta(t.top.stat) : null;
        return `
          <div class="hub-standing">
            ${avatarHtml(p, "hub-avatar-sm")}
            <div class="hub-person-body">
              <div class="hub-person-name">${escapeHtml(p.name)}</div>
              <div class="hub-person-sub">${top ? `${wcIcon(top.icon, { size: 14 })} Most: ${escapeHtml(top.label)} (${t.top.count})` : ""}</div>
            </div>
            <span class="hub-standing-diff">${t.total} ${wcIcon("thumbs-up", { size: 14 })}</span>
          </div>`;
      })
      .join("");

    const messages = getMessages().slice(-5);
    const chatRows = messages
      .map((m) => {
        const who = m.sender === "outgoing" ? "You" : (m.senderId && byId[m.senderId] ? byId[m.senderId].name : "Player");
        return `<div class="hub-summary-msg"><strong>${escapeHtml(who)}</strong><span>${escapeHtml(m.text)}</span></div>`;
      })
      .join("");

    body.innerHTML = `
      <section class="hub-summary-tiles" aria-label="Meet totals">${tiles}</section>

      <div class="hub-section-head"><span>Standings</span><span class="hub-section-sub">Wins, then point difference</span></div>
      <section class="hub-card hub-list">${standingRows || `<p class="hub-empty">No matches were recorded for this meet.</p>`}</section>

      <div class="hub-section-head"><span>Match history</span><span class="hub-section-sub">${data.totals.matches} played</span></div>
      ${roundsHtml || `<p class="hub-empty">No match results yet.</p>`}

      <div class="hub-section-head"><span>Kudos highlights</span><button type="button" class="hub-mini-btn" data-goto-tab="kudos">All kudos</button></div>
      <section class="hub-card hub-list">${kudosRows || `<p class="hub-empty">No kudos were given at this meet.</p>`}</section>

      <div class="hub-section-head"><span>Chat</span><button type="button" class="hub-mini-btn" data-goto-tab="chat">Open chat</button></div>
      <section class="hub-card">${chatRows || `<p class="hub-empty">No messages in this meet's chat.</p>`}</section>
    `;
  }

  function chatBubblesHtml(messages) {
    const byId = (ctx && ctx.byIdCache) || {};
    const items = window.WeClubChat
      ? window.WeClubChat.groupChatMessages(messages)
      : messages.map((m) => ({ type: "msg", sender: m.sender, senderId: m.senderId, text: m.text, first: true, last: true }));
    if (!items.length) {
      return `<div class="chat-empty"><span class="chat-empty-avatar" style="background:var(--weclub-blue);">${wcIcon("users", { size: 36 })}</span><strong>Meet chat</strong><span>No messages yet. Say hello to the group.</span></div>`;
    }
    return items
      .map((it) => {
        if (it.type === "time") return `<div class="chat-time">${escapeHtml(it.label)}</div>`;
        const p = it.senderId ? byId[it.senderId] : null;
        return WeClubChatActions.rowHtml(it, {
          meId: USER_ID(),
          nameHtml: it.sender !== "outgoing" && it.first && p && p.name ? `<span class="hub-chat-sender">${escapeHtml(p.name)}</span>` : "",
          avatarHtml: it.last ? WeClubAvatar.html(p, "chat-mini-avatar") : `<span class="chat-avatar-spacer"></span>`
        });
      })
      .join("");
  }

  function renderChat(body, meet) {
    const messages = getMessages();
    const unavailable = window.DB?.isSupabase() && !ctx?.thread;

    body.innerHTML = `
      <div class="hub-chat">
        ${
          isEndedMeet(meet)
            ? `<div class="hub-chat-note">This meet has ended, but the group chat stays open.</div>`
            : ""
        }
        <div class="chat-messages hub-chat-messages" id="hub-chat-messages">${chatBubblesHtml(messages)}</div>
        ${
          unavailable
            ? `<div class="hub-chat-note">Chat isn't ready for this meet yet. Close and reopen the meet to try again.</div>`
            : `<div class="chat-input-row hub-chat-input-row">
                 <button type="button" class="chat-attach-btn" data-chat-attach aria-label="Send a photo">${wcIcon("image", { size: 22 })}</button>
                 <input type="file" id="hub-chat-file" accept="image/jpeg,image/png,image/webp" hidden />
                 <input type="text" id="hub-chat-input" class="chat-input" maxlength="1000" placeholder="Aa" autocomplete="off" aria-label="Message the meet" />
                 <button type="button" class="chat-send-btn" data-chat-send aria-label="Send message" disabled>
                   <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6l-.1 6.5L15 12 3.3 13.9z"/></svg>
                 </button>
               </div>`
        }
      </div>
    `;

    const container = document.getElementById("hub-chat-messages");
    if (container) {
      container.scrollTop = container.scrollHeight;
      WeClubChatActions.bind(container, {
        getMeId: () => USER_ID(),
        find: (id) => getMessages().find((m) => String(m.id) === String(id)),
        onReact: async (id, key) => { await window.DB.reactToMessage(chatKey(meet), id, key); await reloadChat(); },
        onReport: async (id) => {
          const m = getMessages().find((x) => String(x.id) === String(id));
          if (window.WeClubReport) window.WeClubReport.open({ type: "message", id, label: "Report this message", preview: m ? m.text : "" });
        },
        onRemoveMe: async (id) => { await window.DB.deleteMessageForMe(chatKey(meet), id); await reloadChat(); },
        onRemoveAll: async (id) => { await window.DB.deleteMessageForEveryone(chatKey(meet), id); await reloadChat(); }
      });
    }
  }

  async function reloadChat() {
    if (!ctx) return;
    chatCache = await loadMessages(ctx.meet);
    const before = document.getElementById("hub-chat-messages");
    const top = before ? before.scrollTop : null;
    renderPreserveScroll();
    const after = document.getElementById("hub-chat-messages");
    if (after && top != null) after.scrollTop = top;
  }

  /* ---------------- open / close ---------------- */

  function open(meetId) {
    // Opening another meet without closing first must not leak the old channel.
    if (ctx && ctx.meet && window.DB?.isSupabase()) {
      window.DB.unsubscribeChannel("meet:" + ctx.meet.id);
    }
    // Demo mode: keep synchronous for existing UI/tests.
    if (!window.DB?.isSupabase()) {
      const past = (WECLUB_DATA.pastMeets || []).find((m) => m.id === meetId);
      const stored = loadState("meets", WECLUB_DATA.meets).find((m) => m.id === meetId);
      const meet = past ? { ...past } : stored ? { ...stored } : null;
      if (!meet) return false;
      const savedMatches = loadState("meetMatches", {});
      meet.matches = savedMatches[meet.id] || meet.matches || [];
      ensureMarkup();
      const threads = loadState("inboxThreads", WECLUB_DATA.inboxThreads);
      const thread = threads.find((t) => t.meetId === meet.id) || threads.find((t) => t.id === meet.threadId) || null;
      if (thread && thread.unread) {
        thread.unread = false;
        saveState("inboxThreads", threads);
        document.dispatchEvent(new CustomEvent("weclub:inbox-updated"));
      }
      ctx = {
        meet, threads, thread, activeTab: defaultTab(meet), expanded: null,
        editing: false, matchOpen: false, editingMatchId: null, cancelConfirmAt: 0, endConfirmAt: 0,
        matchDeleteId: null, matchDeleteAt: 0
      };
      playersCache = loadState("players", WECLUB_DATA.players);
      kudosLogCache = loadState("kudosLog", []).filter(e => e.meetId === meet.id);
      chatCache = thread ? (thread.messages || []) : ((loadState("meetChats", {})[meet.id]) || []);
      render();
      overlay.classList.add("open");
      const body = document.getElementById("meet-hub-body");
      if (body) body.scrollTop = 0;
      return true;
    }

    // Supabase mode: open the overlay at once with a skeleton, then fill it in.
    ctx = null;
    ensureMarkup();
    const body0 = document.getElementById("meet-hub-body");
    if (body0) { body0.innerHTML = ""; wcSkeleton(body0, 5, "row"); body0.scrollTop = 0; }
    const title0 = document.getElementById("meet-hub-title");
    if (title0) title0.textContent = "Loading…";
    overlay.classList.add("open");
    const requested = meetId;
    return (async () => {
      const [meet, threads0, players] = await Promise.all([
        findMeet(meetId),
        window.DB.listThreads(),
        loadPlayers()
      ]);
      if (!meet) { overlay.classList.remove("open"); return false; }
      let threads = threads0;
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
      const [messages, kudosLog, schedule] = await Promise.all([
        thread ? window.DB.getThreadMessages(thread.id) : Promise.resolve([]),
        loadKudosLog(meet.id),
        window.DB.getSchedule(meet.id).catch(() => null)
      ]);
      if (requested !== meetId || !overlay.classList.contains("open")) return false; // closed meanwhile
      if (thread) {
        thread.messages = messages;
        if (thread.unread) window.DB.markThreadRead(thread.id).catch(() => {});
      }
      ctx = {
        meet, threads, thread, activeTab: defaultTab(meet), expanded: null,
        editing: false, matchOpen: false, editingMatchId: null, cancelConfirmAt: 0, endConfirmAt: 0,
        matchDeleteId: null, matchDeleteAt: 0, schedule
      };
      playersCache = players;
      kudosLogCache = kudosLog;
      chatCache = messages;
      render();
      const body = document.getElementById("meet-hub-body");
      if (body) body.scrollTop = 0;

      const live = debounce(() => refreshLive(), 220);
      window.DB.subscribeToMeet(meet.id, thread ? thread.id : null, live);
      return true;
    })().catch((e) => {
      overlay.classList.remove("open");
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
