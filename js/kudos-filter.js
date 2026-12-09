/* =========================================================
   WeClub Web App - Dedicated Player Kudos Search & Filter
   File: js/kudos-filter.js
   ========================================================= */

document.addEventListener("DOMContentLoaded", async () => {
  if (document.body.dataset.page !== "players") return;
  if (window.DB?.isSupabase()) {
    if (window.WECLUB_AUTH_READY) await window.WECLUB_AUTH_READY;
    else { await window.DB.getSession(); await window.DB.getCurrentPlayer(); }
  }
  document.querySelector('.app-shell')?.classList.add('has-nav');
  if (typeof initWeClubNav === "function") initWeClubNav("players");
  const listEl = document.getElementById("players-list");
  if (listEl) listEl.innerHTML = `<p class="page-loading">Loading players…</p>`;
  await initKudosFilterPage();
});

async function initKudosFilterPage() {
  let players = [];
  try { players = await window.DB.listPlayers(); }
  catch (e) { console.error(e); showToast("Could not load players right now.", "error"); }
  let activeStat = "all";
  let searchQuery = "";
  let minKudos = 0;
  let sortBy = "kudos_desc";
  let selectedPlayerId = null;
  let sportFilter = "all";
  const currentId = window.DB?.state.currentPlayer?.id || (window.DB?.isSupabase() ? null : "p-6");

  const chipStrip = document.getElementById("kudos-chip-strip");
  const searchInput = document.getElementById("kudos-search-input");
  const clearBtn = document.getElementById("kudos-clear-btn");
  const minKudosSelect = document.getElementById("min-kudos-select");
  const sortSelect = document.getElementById("kudos-sort-select");
  const resultsCount = document.getElementById("kudos-results-count");
  const activeStatLabel = document.getElementById("kudos-active-stat-label");
  const playersList = document.getElementById("players-list");
  const playerModal = document.getElementById("player-kudos-modal");
  const closeModalBtn = document.getElementById("close-player-modal");

  function getTotalKudos(player) {
    return Object.values(player.kudos).reduce((sum, val) => sum + val, 0);
  }

  function getStatScore(player, statKey) {
    if (statKey === "all") return getTotalKudos(player);
    return player.kudos[statKey] || 0;
  }

  function getStatMeta(statKey) {
    return KUDOS_STATS.find((s) => s.key === statKey) || KUDOS_STATS[0];
  }

  function clubText(player) {
    return player.club || "No club yet";
  }

  function duprText(player) {
    const n = Number(player.dupr);
    return Number.isFinite(n) && n > 0 ? n.toFixed(2) : "—";
  }

  // Smart search: if user types a stat name like "driving" or "serve", auto-highlight it
  function detectStatKeyword(query) {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const aliases = {
      drive: "driving",
      driving: "driving",
      serve: "serve",
      serving: "serve",
      dink: "dinking",
      dinking: "dinking",
      volley: "volley",
      drop: "dropShot",
      dropshot: "dropShot",
      "3rd shot": "dropShot",
      sportsmanship: "sportsmanship",
      friendly: "sportsmanship"
    };
    return aliases[q] || null;
  }

  function renderChips() {
    chipStrip.innerHTML = KUDOS_STATS.map(
      (stat) => `
      <button type="button" class="kudos-chip ${stat.key === activeStat ? "active" : ""}" data-stat="${stat.key}">
        <span>${wcIcon(stat.icon, { size: 16 })}</span>
        <span>${stat.label}</span>
      </button>
    `
    ).join("");

    chipStrip.querySelectorAll("[data-stat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeStat = btn.dataset.stat;
        // An explicit chip choice clears any auto-detected search keyword.
        searchQuery = "";
        searchInput.value = "";
        clearBtn.classList.remove("visible");
        renderChips();
        renderPlayers();
      });
    });
  }

  function updateChipHighlight(statKey, isAuto) {
    chipStrip.querySelectorAll("[data-stat]").forEach((btn) => {
      const isSelected = btn.dataset.stat === (isAuto ? statKey : activeStat);
      btn.classList.toggle("active", isSelected && !isAuto);
      btn.classList.toggle("auto", isSelected && isAuto);
      btn.setAttribute("aria-pressed", isSelected ? "true" : "false");
    });
  }

  function renderPlayers() {
    const q = searchQuery.trim().toLowerCase();
    const matchesText = (p) =>
      p.name.toLowerCase().includes(q) ||
      (p.club || "").toLowerCase().includes(q) ||
      (p.location || "").toLowerCase().includes(q);

    // A stat keyword only takes over when it doesn't match a name, club, or location.
    const textMatches = q ? players.some(matchesText) : false;
    const detectedStat = textMatches ? null : detectStatKeyword(q);
    const effectiveStat = detectedStat || activeStat;
    const statMeta = getStatMeta(effectiveStat);
    updateChipHighlight(effectiveStat, Boolean(detectedStat));

    let filtered = players.filter((p) => {
      const score = getStatScore(p, effectiveStat);
      if (score < minKudos) return false;
      if (sportFilter !== "all" && (p.sports || "Pickleball") !== sportFilter) return false;

      // If the user typed a skill keyword (e.g. "driving" or "serve"), show all players ranked by that skill
      if (detectedStat) return true;

      if (!q) return true;
      return matchesText(p);
    });

    filtered.sort((a, b) => {
      if (sortBy === "kudos_desc") {
        return getStatScore(b, effectiveStat) - getStatScore(a, effectiveStat);
      }
      if (sortBy === "dupr_desc") {
        return b.dupr - a.dupr;
      }
      if (sortBy === "name_asc") {
        return a.name.localeCompare(b.name);
      }
      return 0;
    });

    resultsCount.textContent = `${filtered.length} player${filtered.length === 1 ? "" : "s"} found`;
    activeStatLabel.innerHTML = `Ranked by: ${wcIcon(statMeta.icon, { size: 14 })} ${statMeta.label}${detectedStat ? " (auto)" : ""}`;

    if (filtered.length === 0) {
      playersList.innerHTML = `
        <div style="text-align:center;padding:42px 20px;color:#6b7280;font-size:14px;">
          No players matched your kudos filter. Try lowering the minimum kudos or clearing the search bar.
        </div>
      `;
      return;
    }

    playersList.innerHTML = filtered
      .map((p, index) => {
        const rank = index + 1;
        const rankClass = rank <= 3 ? `top-${rank}` : "";
        const highlightScore = getStatScore(p, effectiveStat);

        const statBadges = KUDOS_STATS.filter((s) => s.key !== "all")
          .sort((a, b) => (p.kudos[b.key] || 0) - (p.kudos[a.key] || 0))
          .slice(0, 4)
          .map(
            (s) => `
            <span class="kudos-stat-tag ${s.key === effectiveStat ? "focused" : ""}">
              ${wcIcon(s.icon, { size: 14 })} ${s.label}: ${p.kudos[s.key] || 0}
            </span>
          `
          )
          .join("");

        return `
          <article class="player-card" data-player="${p.id}">
            <div class="player-card-top">
              <div class="player-identity">
                <span class="player-rank-badge ${rankClass}">#${rank}</span>
                <a class="player-avatar" data-profile-link href="profile.html?id=${encodeURIComponent(p.id)}" aria-label="View ${escapeHtml(p.name)}'s profile" style="text-decoration:none;">${WeClubAvatar.html(p, "player-avatar-fill")}</a>
                <div style="min-width:0;">
                  <div class="player-name">${escapeHtml(p.name)}${p.id === currentId ? ` <span class="you-badge">You</span>` : ""}</div>
                  <div class="player-sub">${escapeHtml(clubText(p))} · DUPR ${duprText(p)}</div>
                </div>
              </div>
              <div class="player-stat-highlight">
                <span class="kudos-score-pill">${wcIcon(statMeta.icon, { size: 14 })} ${highlightScore}</span>
                <span class="kudos-score-label">${statMeta.label}</span>
              </div>
            </div>
            <div class="player-kudos-tags">${statBadges}</div>
          </article>
        `;
      })
      .join("");

    playersList.querySelectorAll("[data-player]").forEach((card) => {
      card.addEventListener("click", (e) => {
        if (e.target.closest("[data-profile-link]")) return;
        selectedPlayerId = card.dataset.player;
        openPlayerModal();
      });
    });
  }

  function openPlayerModal() {
    const p = players.find((x) => x.id === selectedPlayerId);
    if (!p) return;

    document.getElementById("player-modal-name").textContent = p.name;
    const subBits = [clubText(p), p.location, `DUPR ${duprText(p)}`].filter(Boolean);
    document.getElementById("player-modal-sub").textContent = subBits.join(" · ");

    const isSelf = p.id === currentId;
    const canGive = !window.DB?.isSupabase() && !isSelf;
    const maxVal = Math.max(...Object.values(p.kudos), 1);
    const breakdownEl = document.getElementById("player-modal-breakdown");

    const rows = KUDOS_STATS.filter((s) => s.key !== "all")
      .map((s) => {
        const val = p.kudos[s.key] || 0;
        const pct = Math.min(100, Math.round((val / maxVal) * 100));
        return `
          <div class="stat-bar-row">
            <div class="stat-bar-header">
              <span>${wcIcon(s.icon, { size: 14 })} ${s.label}</span>
              <div style="display:flex;align-items:center;gap:8px;">
                <span>${val} kudos</span>
                ${canGive ? `<button type="button" class="give-kudos-btn" data-give-stat="${s.key}">+1 Kudos</button>` : ""}
              </div>
            </div>
            <div class="stat-bar-track">
              <div class="stat-bar-fill" style="width:${pct}%;"></div>
            </div>
          </div>
        `;
      })
      .join("");

    let note = "";
    if (window.DB?.isSupabase()) {
      note = `<p class="kudos-give-note">Kudos are given per meet from the Meet Hub → Kudos tab.</p>`;
    } else if (isSelf) {
      note = `<p class="kudos-give-note">You can't give kudos to yourself.</p>`;
    }
    breakdownEl.innerHTML = rows + note;

    breakdownEl.querySelectorAll("[data-give-stat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!canGive) return;
        const statKey = btn.dataset.giveStat;
        p.kudos[statKey] = (p.kudos[statKey] || 0) + 1;
        saveState("players", players);
        openPlayerModal();
        renderPlayers();
      });
    });

    playerModal.classList.add("open");
  }

  // Event Listeners
  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    clearBtn.classList.toggle("visible", searchQuery.length > 0);
    renderPlayers();
  });

  clearBtn.addEventListener("click", () => {
    searchQuery = "";
    searchInput.value = "";
    clearBtn.classList.remove("visible");
    searchInput.focus();
    renderPlayers();
  });

  minKudosSelect.addEventListener("change", (e) => {
    minKudos = parseInt(e.target.value, 10) || 0;
    renderPlayers();
  });

  sortSelect.addEventListener("change", (e) => {
    sortBy = e.target.value;
    renderPlayers();
  });

  const sportSelect = document.getElementById("kudos-sport-select");
  if (sportSelect) {
    sportSelect.addEventListener("change", (e) => {
      sportFilter = e.target.value;
      renderPlayers();
    });
  }

  closeModalBtn.addEventListener("click", () => {
    playerModal.classList.remove("open");
  });

  playerModal.addEventListener("click", (e) => {
    if (e.target === playerModal) playerModal.classList.remove("open");
  });

  renderChips();
  renderPlayers();
}
