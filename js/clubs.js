/* =========================================================
   WeClub Web App - Club directory + club detail
   ========================================================= */

async function initClubsPage() {
  const directory = document.getElementById("club-directory");
  const searchInput = document.getElementById("club-search-input");
  const titleEl = document.getElementById("directory-title");
  const subtitleEl = document.getElementById("directory-subtitle");
  if (!directory) return;

  const params = new URLSearchParams(location.search);
  const tab = params.get("tab") === "venues" ? "venues" : "clubs";
  const tabLinks = document.querySelectorAll("[data-directory-tab]");
  tabLinks.forEach((link) => link.classList.toggle("active", link.dataset.directoryTab === tab));

  document.title = "WeClub — " + (tab === "venues" ? "Venues" : "Clubs");
  if (titleEl) titleEl.textContent = tab === "venues" ? "Venues" : "Clubs";
  if (subtitleEl) {
    subtitleEl.textContent = tab === "venues"
      ? "Find a court, then see which clubs and meets use it."
      : "Discover clubs running open play, leagues, and social meets around Cebu.";
  }
  if (searchInput) searchInput.placeholder = tab === "venues" ? "Search venues or cities..." : "Search clubs or cities...";

  let clubs = [];
  let venues = [];
  let query = "";

  async function load() {
    wcSkeleton(directory, 5, "row");
    try {
      clubs = await window.DB.listClubs();
      if (tab === "venues") venues = await window.DB.listVenues();
    } catch (e) {
      console.error(e);
      clubs = [];
      venues = [];
      if (window.showToast) window.showToast("Could not load the directory right now.", "error");
    }
  }

  function clubById(id) {
    return clubs.find((c) => c.id === id);
  }

  function matchesQuery(text) {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return text.some((part) => String(part || "").toLowerCase().includes(q));
  }

  function renderClubs() {
    const list = clubs.filter((c) => matchesQuery([c.name, c.city, c.location, c.description]));
    if (!list.length) {
      directory.innerHTML = `
        <div class="page-empty">
          <span class="page-empty-icon">${wcIcon("shield", { size: 40 })}</span>
          <p>${clubs.length ? "No clubs match your search." : "No clubs have been added yet."}</p>
        </div>`;
      return;
    }
    directory.innerHTML = `<div class="club-grid">${list.map((c) => `
      <a class="club-card" href="club.html?id=${encodeURIComponent(c.id)}">
        <span class="club-card-logo" style="background:${safeColor(c.logoBg, "#ffffff")};color:${safeColor(c.logoColor, "#111827")};">${escapeHtml(c.logoText || c.name.slice(0, 2))}</span>
        <span class="club-card-main">
          <span class="club-card-name">${escapeHtml(c.name)}</span>
          <span class="club-card-meta">${escapeHtml([c.city, c.location].filter(Boolean).join(" · ") || "WeClub club")}</span>
          ${c.description ? `<span class="club-card-desc">${escapeHtml(c.description)}</span>` : ""}
        </span>
        <span class="club-card-arrow" aria-hidden="true">${wcIcon("chevron-right", { size: 22 })}</span>
      </a>`).join("")}</div>`;
  }

  function renderVenues() {
    const list = venues.filter((v) => {
      const club = clubById(v.clubId);
      return matchesQuery([v.name, v.address, v.city, club && club.name]);
    });
    if (!list.length) {
      directory.innerHTML = `
        <div class="page-empty">
          <span class="page-empty-icon">${wcIcon("map-pin", { size: 40 })}</span>
          <p>${venues.length ? "No venues match your search." : "No venues have been added yet."}</p>
        </div>`;
      return;
    }
    directory.innerHTML = `<div class="venue-grid">${list.map((v) => {
      const club = clubById(v.clubId);
      return `
        <div class="venue-card">
          <span class="venue-card-pin" aria-hidden="true">${wcIcon("map-pin", { size: 18 })}</span>
          <div class="venue-card-main">
            <a class="venue-card-name venue-card-name-link" href="venue.html?id=${encodeURIComponent(v.id)}">${escapeHtml(v.name)}</a>
            <div class="venue-card-meta">${escapeHtml([v.address, v.city].filter(Boolean).join(" · ") || "Cebu")}</div>
            ${club ? `<a class="venue-card-club" href="club.html?id=${encodeURIComponent(club.id)}">${escapeHtml(club.name)}</a>` : ""}
          </div>
          <a class="venue-card-map" href="venue.html?id=${encodeURIComponent(v.id)}" title="View venue details">Details</a>
        </div>`;
    }).join("")}</div>`;
  }

  function render() {
    if (tab === "venues") renderVenues();
    else renderClubs();
  }

  if (searchInput) {
    searchInput.addEventListener("input", (e) => {
      query = e.target.value;
      render();
    });
  }

  directory.innerHTML = `<p class="page-loading">Loading ${tab === "venues" ? "venues" : "clubs"}…</p>`;
  await load();
  render();
}

async function initClubPage() {
  const host = document.getElementById("club-detail");
  if (!host) return;

  const params = new URLSearchParams(location.search);
  const clubId = params.get("id");
  if (!clubId) {
    host.innerHTML = `
      <div class="page-empty">
        <span class="page-empty-icon">${wcIcon("shield", { size: 40 })}</span>
        <p>No club selected.</p>
        <a href="clubs.html" class="discover-inline-btn">Browse clubs</a>
      </div>`;
    return;
  }

  host.innerHTML = `<p class="page-loading">Loading club…</p>`;
  let club = null;
  try {
    club = await window.DB.getClub(clubId);
  } catch (e) {
    console.error(e);
    host.innerHTML = `
      <div class="page-empty">
        <span class="page-empty-icon">${wcIcon("shield", { size: 40 })}</span>
        <p>Could not load this club right now.</p>
        <a href="clubs.html" class="discover-inline-btn">Browse clubs</a>
      </div>`;
    return;
  }
  if (!club) {
    host.innerHTML = `
      <div class="page-empty">
        <span class="page-empty-icon">${wcIcon("shield", { size: 40 })}</span>
        <p>That club could not be found.</p>
        <a href="clubs.html" class="discover-inline-btn">Browse clubs</a>
      </div>`;
    return;
  }

  document.title = "WeClub — " + club.name;

  let upcoming = [];
  let membership = { isMember: false, count: 0 };
  try {
    const results = await Promise.all([
      window.DB.listDiscoverMeets(),
      window.DB.getClubMembership(club.id)
    ]);
    const meets = results[0];
    membership = results[1] || membership;
    upcoming = meets.filter((m) => m.clubId === club.id || (m.club || "").toLowerCase() === club.name.toLowerCase());
  } catch (e) {
    console.error(e);
    if (window.showToast) window.showToast(e.message || "Could not load club membership.", "error");
  }

  const venues = club.venues || [];
  function membershipKicker() {
    return membership.isMember ? "Your club" : "WeClub club";
  }
  function membershipButtonLabel() {
    return membership.isMember ? "Leave club" : "Join club";
  }
  host.innerHTML = `
    <section class="club-hero">
      <span class="club-hero-logo" style="background:${safeColor(club.logoBg, "#ffffff")};color:${safeColor(club.logoColor, "#111827")};">${escapeHtml(club.logoText || club.name.slice(0, 2))}</span>
      <div class="club-hero-main">
        <div class="club-hero-kicker" id="club-membership-kicker">${membershipKicker()}</div>
        <h1 class="club-hero-title">${escapeHtml(club.name)}</h1>
        <p class="club-hero-meta">${escapeHtml([club.city, club.location].filter(Boolean).join(" · ") || "Cebu")}</p>
        <button type="button" class="primary-btn club-join-btn ${membership.isMember ? "secondary" : ""}" id="club-join-btn" aria-pressed="${membership.isMember}">${membershipButtonLabel()}</button>
      </div>
    </section>

    ${club.description ? `<p class="club-detail-description">${escapeHtml(club.description)}</p>` : ""}

    <div class="club-stat-row">
      <div class="club-stat"><span class="club-stat-value">${upcoming.length}</span><span class="club-stat-label">Upcoming meets</span></div>
      <div class="club-stat"><span class="club-stat-value" id="club-member-count" aria-live="polite">${membership.count}</span><span class="club-stat-label">Members</span></div>
      <div class="club-stat"><span class="club-stat-value">${venues.length}</span><span class="club-stat-label">Venues</span></div>
    </div>

    <section class="club-section">
      <div class="club-section-head">
        <h2 class="club-section-title">Upcoming meets</h2>
        <a href="discover.html" class="club-section-link">Discover all</a>
      </div>
      ${upcoming.length ? `<div class="club-meet-list">${upcoming.map((m) => `
        <button type="button" class="club-meet-card" data-club-meet="${escapeHtml(m.id)}">
          <span class="club-meet-date">${escapeHtml(m.timeGroup || m.time || "")}</span>
          <span class="club-meet-main">
            <span class="club-meet-title">${escapeHtml(m.title)}</span>
            <span class="club-meet-meta">${escapeHtml(m.venueName || m.venue || m.location || "")} · ${m.joined}/${m.max || "∞"} players</span>
          </span>
          <span class="club-meet-arrow" aria-hidden="true">${wcIcon("chevron-right", { size: 20 })}</span>
        </button>`).join("")}</div>`
        : `<p class="club-empty">No upcoming meets scheduled right now.</p>`}
    </section>

    <section class="club-section">
      <div class="club-section-head">
        <h2 class="club-section-title">Venues</h2>
        <a href="clubs.html?tab=venues" class="club-section-link">All venues</a>
      </div>
      ${venues.length ? `<div class="venue-grid">${venues.map((v) => `
        <div class="venue-card">
          <span class="venue-card-pin" aria-hidden="true">${wcIcon("map-pin", { size: 18 })}</span>
          <div class="venue-card-main">
            <a class="venue-card-name venue-card-name-link" href="venue.html?id=${encodeURIComponent(v.id)}">${escapeHtml(v.name)}</a>
            <div class="venue-card-meta">${escapeHtml([v.address, v.city].filter(Boolean).join(" · ") || "Cebu")}</div>
          </div>
        </div>`).join("")}</div>`
        : `<p class="club-empty">No venues have been linked to this club yet.</p>`}
    </section>

    <a href="clubs.html" class="primary-btn secondary" style="display:block;text-align:center;text-decoration:none;margin-top:18px;">Browse all clubs</a>`;

  host.querySelectorAll("[data-club-meet]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (window.MeetHub) window.MeetHub.open(btn.dataset.clubMeet);
      else if (window.showToast) window.showToast("Open this meet from Discover.");
    });
  });

  const joinBtn = host.querySelector("#club-join-btn");
  if (joinBtn) {
    joinBtn.addEventListener("click", async () => {
      joinBtn.disabled = true;
      const leaving = membership.isMember;
      joinBtn.textContent = leaving ? "Leaving…" : "Joining…";
      try {
        if (leaving) await window.DB.leaveClub(club.id);
        else await window.DB.joinClub(club.id);
        membership = await window.DB.getClubMembership(club.id);
        const kicker = host.querySelector("#club-membership-kicker");
        if (kicker) kicker.textContent = membershipKicker();
        const count = host.querySelector("#club-member-count");
        if (count) count.textContent = membership.count;
        joinBtn.textContent = membershipButtonLabel();
        joinBtn.classList.toggle("secondary", membership.isMember);
        joinBtn.setAttribute("aria-pressed", String(membership.isMember));
        if (window.showToast) {
          window.showToast(membership.isMember ? "You joined " + club.name + "." : "You left " + club.name + ".");
        }
      } catch (e) {
        console.error(e);
        if (window.showToast) window.showToast(e.message || "Could not update club membership.", "error");
        joinBtn.textContent = membershipButtonLabel();
      } finally {
        joinBtn.disabled = false;
      }
    });
  }
}

async function initVenuePage() {
  const host = document.getElementById("venue-detail");
  if (!host) return;

  const params = new URLSearchParams(location.search);
  const venueId = params.get("id");
  if (!venueId) {
    host.innerHTML = `
      <div class="page-empty">
        <span class="page-empty-icon">${wcIcon("map-pin", { size: 40 })}</span>
        <p>No venue selected.</p>
        <a href="clubs.html?tab=venues" class="discover-inline-btn">Browse venues</a>
      </div>`;
    return;
  }

  host.innerHTML = `<p class="page-loading">Loading venue…</p>`;
  let venue = null;
  try {
    venue = await window.DB.getVenue(venueId);
  } catch (e) {
    console.error(e);
    host.innerHTML = `
      <div class="page-empty">
        <span class="page-empty-icon">${wcIcon("map-pin", { size: 40 })}</span>
        <p>Could not load this venue right now.</p>
        <a href="clubs.html?tab=venues" class="discover-inline-btn">Browse venues</a>
      </div>`;
    return;
  }
  if (!venue) {
    host.innerHTML = `
      <div class="page-empty">
        <span class="page-empty-icon">${wcIcon("map-pin", { size: 40 })}</span>
        <p>That venue could not be found.</p>
        <a href="clubs.html?tab=venues" class="discover-inline-btn">Browse venues</a>
      </div>`;
    return;
  }

  document.title = "WeClub — " + venue.name;

  let meets = [];
  try {
    const all = await window.DB.listDiscoverMeets();
    const name = String(venue.name || "").trim().toLowerCase();
    meets = (all || []).filter((m) => {
      if (m.venueId && m.venueId === venue.id) return true;
      const candidates = [m.venueName, m.venue, m.location]
        .map((value) => String(value || "").trim().toLowerCase())
        .filter(Boolean);
      return !!name && candidates.includes(name);
    });
  } catch (e) {
    console.error("Could not load venue meets", e);
  }

  const lat = Number(venue.lat);
  const lng = Number(venue.lng);
  const hasCoords =
    venue.lat !== null && venue.lat !== undefined && venue.lat !== "" &&
    venue.lng !== null && venue.lng !== undefined && venue.lng !== "" &&
    Number.isFinite(lat) && Number.isFinite(lng);
  const club = venue.club || null;
  const address = [venue.address, venue.city].filter(Boolean).join(" · ") || "Cebu";

  host.innerHTML = `
    <section class="venue-hero">
      <span class="venue-hero-pin" aria-hidden="true">${wcIcon("map-pin", { size: 18 })}</span>
      <div class="venue-hero-main">
        <h1 class="venue-hero-title">${escapeHtml(venue.name)}</h1>
        <p class="venue-hero-meta">${escapeHtml(address)}</p>
        ${club ? `<a class="venue-hero-club" href="club.html?id=${encodeURIComponent(club.id)}">${escapeHtml(club.name)}</a>` : ""}
      </div>
    </section>

    <div class="venue-action-row">
      <a class="primary-btn" href="discover.html?venue=${encodeURIComponent(venue.id)}&view=map">See meets here</a>
      ${hasCoords ? `<a class="primary-btn secondary" href="https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}" target="_blank" rel="noopener">Open in maps</a>` : ""}
    </div>

    ${hasCoords ? `
      <section class="venue-map-section">
        <div class="venue-map" id="venue-map"></div>
        <p class="venue-map-note" id="venue-map-note" hidden>Map tiles could not load. The address above is still accurate.</p>
      </section>` : `<p class="venue-empty-note">No map coordinates have been added for this venue yet.</p>`}

    <section class="club-section">
      <div class="club-section-head">
        <h2 class="club-section-title">Upcoming meets</h2>
        <a href="discover.html?venue=${encodeURIComponent(venue.id)}" class="club-section-link">Discover all</a>
      </div>
      ${meets.length ? `<div class="club-meet-list">${meets.map((m) => `
        <button type="button" class="club-meet-card" data-venue-meet="${escapeHtml(m.id)}">
          <span class="club-meet-date">${escapeHtml(m.timeGroup || m.time || "")}</span>
          <span class="club-meet-main">
            <span class="club-meet-title">${escapeHtml(m.title)}</span>
            <span class="club-meet-meta">${escapeHtml(m.club || "")} · ${m.joined}/${m.max || "∞"} players</span>
          </span>
          <span class="club-meet-arrow" aria-hidden="true">${wcIcon("chevron-right", { size: 20 })}</span>
        </button>`).join("")}</div>`
        : `<p class="club-empty">No upcoming meets are scheduled at this venue.</p>`}
    </section>

    <a href="clubs.html?tab=venues" class="primary-btn secondary" style="display:block;text-align:center;text-decoration:none;margin-top:18px;">Browse all venues</a>`;

  host.querySelectorAll("[data-venue-meet]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (window.MeetHub) window.MeetHub.open(btn.dataset.venueMeet);
      else if (window.showToast) window.showToast("Open this meet from Discover.");
    });
  });

  if (hasCoords && window.L) {
    const mapEl = document.getElementById("venue-map");
    try {
      const map = window.L.map(mapEl, { zoomControl: true, scrollWheelZoom: false })
        .setView([lat, lng], 16);
      const tiles = window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      });
      tiles.on("tileerror", () => {
        const note = document.getElementById("venue-map-note");
        if (note) note.hidden = false;
      });
      tiles.addTo(map);
      window.L.marker([lat, lng]).addTo(map).bindPopup(escapeHtml(venue.name));
      setTimeout(() => map.invalidateSize(), 80);
    } catch (e) {
      console.error("Could not start the venue map", e);
      const note = document.getElementById("venue-map-note");
      if (note) note.hidden = false;
    }
  } else if (hasCoords) {
    const note = document.getElementById("venue-map-note");
    const mapEl = document.getElementById("venue-map");
    if (mapEl) mapEl.hidden = true;
    if (note) {
      note.hidden = false;
      note.textContent = "The interactive map could not load. Use Open in maps for directions.";
    }
  }
}
