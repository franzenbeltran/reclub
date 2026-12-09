/* =========================================================
   WeClub Web App - My Profile (signed-in player's own page)
   Renders the current player's header + sport cards from
   Supabase through window.DB.getMyProfile().
   ========================================================= */

(function () {
  "use strict";

  const ICONS = {
    paddle: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="9.5" cy="9.5" rx="6.5" ry="7" transform="rotate(-20 9.5 9.5)"/><path d="m13.5 15.5 3 4.5a1.4 1.4 0 0 0 2.4-1.4l-3.2-4.2"/><circle cx="8" cy="8" r=".7" fill="currentColor" stroke="none"/><circle cx="11.2" cy="8.4" r=".7" fill="currentColor" stroke="none"/><circle cx="9.6" cy="11.4" r=".7" fill="currentColor" stroke="none"/></svg>`,
    ball: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4a10 10 0 0 0 0 16M4 12h16"/></svg>`,
    camera: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>`,
    chevron: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>`,
    male: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="14" r="5"/><path d="m14 10 5-5M15 5h4v4"/></svg>`,
    female: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="9" r="5"/><path d="M12 14v7M9 18h6"/></svg>`,
    neutral: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="10" r="5"/><path d="M12 15v6M9 18h6M17 5l3-3"/></svg>`
  };

  /* ---------------- pure helpers (also used by tests) ---------------- */

  function initialsFrom(name) {
    const parts = String(name == null ? "" : name).trim().split(/\s+/).filter(Boolean);
    const first = parts[0] || "";
    const second = parts[1] || "";
    const initials = (first[0] || "") + (second[0] || first[1] || "");
    return initials.toUpperCase().slice(0, 2) || "?";
  }

  function titleCase(value) {
    return String(value == null ? "" : value)
      .trim()
      .replace(/\s+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }

  function slugify(value) {
    return String(value == null ? "" : value)
      .trim()
      .replace(/^@+/, "")
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "_")
      .replace(/^[_\-.]+|[_\-.]+$/g, "");
  }

  function handleFor(profile) {
    const raw = profile && (profile.username || profile.name);
    const slug = slugify(raw);
    return slug ? "@" + slug : "";
  }

  function normalizeGender(value) {
    const v = String(value == null ? "" : value).trim().toLowerCase();
    if (!v) return "";
    if (v === "m" || v === "male" || v === "man" || v === "boy") return "Male";
    if (v === "f" || v === "female" || v === "woman" || v === "girl") return "Female";
    if (v === "nb" || v === "nonbinary" || v === "non-binary" || v === "non binary") return "Non-binary";
    return titleCase(v);
  }

  /* "2.531" + rank -> "2.531 NR". Empty/zero rating -> "Not connected". */
  function formatDupr(rating, rank) {
    const n = Number(rating);
    if (!Number.isFinite(n) || n <= 0) return "Not connected";
    const rankText = String(rank == null ? "" : rank).trim() || "NR";
    return n.toFixed(3) + " " + rankText;
  }

  function sportKind(name) {
    const k = String(name == null ? "" : name).toLowerCase();
    if (k.includes("pickle")) return "pickleball";
    if (k.includes("run")) return "running";
    return "other";
  }

  function statPills(sport) {
    const s = sport || {};
    const count = (v) => Math.max(0, Math.floor(Number(v) || 0));
    return [
      { key: "drive", label: "Drive", value: count(s.drive) },
      { key: "serve", label: "Serve", value: count(s.serve) },
      { key: "returning", label: "Returning", value: count(s.returning) }
    ];
  }

  /* Centered square crop rect for a w x h image. */
  function cropSize(w, h) {
    const width = Math.max(0, Number(w) || 0);
    const height = Math.max(0, Number(h) || 0);
    const side = Math.min(width, height);
    return { sx: Math.floor((width - side) / 2), sy: Math.floor((height - side) / 2), side };
  }

  const AVATAR_PX = 256;
  const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

  function resizeImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\/(png|jpe?g|webp|gif)$/i.test(file.type)) {
        reject(new Error("Choose a PNG, JPEG or WebP image."));
        return;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        reject(new Error("Image must be 5 MB or smaller."));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read that file."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Could not read that image."));
        img.onload = () => {
          const { sx, sy, side } = cropSize(img.naturalWidth, img.naturalHeight);
          if (!side) { reject(new Error("Could not read that image.")); return; }
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = AVATAR_PX;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, AVATAR_PX, AVATAR_PX);
          ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_PX, AVATAR_PX);
          resolve(canvas.toDataURL("image/jpeg", 0.85));
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }

  function safeImageUrl(value) {
    const v = String(value == null ? "" : value).trim();
    if (/^https?:\/\//i.test(v)) return escapeHtml(v);
    if (/^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i.test(v)) return v;
    return "";
  }

  /* ---------------- markup ---------------- */

  function avatarHtml(profile) {
    const p = profile || {};
    const imageUrl = safeImageUrl(p.avatarUrl);
    const inner = imageUrl
      ? `<img class="profile-avatar-img" src="${imageUrl}" alt="${escapeHtml(p.name || "Player")}" loading="lazy" />`
      : `<span class="profile-avatar-initials">${escapeHtml(p.initials || initialsFrom(p.name))}</span>`;
    const style = imageUrl ? "" : ` style="background:${safeColor(p.avatarColor, "#3b38f2")};"`;
    return `<div class="profile-avatar profile-me-avatar"${style}>${inner}</div>`;
  }

  function genderIcon(label) {
    if (label === "Male") return ICONS.male;
    if (label === "Female") return ICONS.female;
    if (label) return ICONS.neutral;
    return "";
  }

  function headerHtml(profile) {
    const p = profile || {};
    const gender = normalizeGender(p.gender);
    const age = p.ageGroup ? titleCase(p.ageGroup) : "";
    const meta = [gender, age].filter(Boolean);
    const handle = handleFor(p);
    return `<header class="profile-hero profile-me-hero">
      <button type="button" class="pm-avatar-btn" id="edit-avatar-btn" aria-label="Change profile photo">
        ${avatarHtml(p)}<span class="pm-avatar-badge" aria-hidden="true">${ICONS.camera}</span>
      </button>
      <h1 class="profile-name">${escapeHtml(p.name || "Player")}</h1>
      ${handle ? `<p class="profile-handle">${escapeHtml(handle)}</p>` : ""}
      ${meta.length ? `<p class="profile-meta">${gender ? `<span class="profile-gender-icon" aria-hidden="true">${genderIcon(gender)}</span>` : ""}<span>${escapeHtml(meta.join(" • "))}</span></p>` : ""}
      ${p.bio ? `<p class="profile-me-bio">${escapeHtml(p.bio)}</p>` : ""}
      <button type="button" class="pm-edit-btn" id="edit-profile-btn">Edit profile</button>
    </header>`;
  }

  function sportCardHtml(sport) {
    const s = sport || {};
    const icon = sportKind(s.sport) === "pickleball" ? ICONS.paddle : ICONS.ball;
    const dupr = formatDupr(s.duprRating, s.duprRank);
    const pills = statPills(s)
      .map(
        (p) =>
          `<span class="pm-stat-pill"><span class="pm-stat-value">${p.value}</span><span class="pm-stat-label">${escapeHtml(p.label)}</span></span>`
      )
      .join("");
    return `<article class="sport-card pm-sport-card">
      <button type="button" class="sport-card-main pm-sport-edit" data-edit-sport="${escapeHtml(s.sport)}" aria-label="Edit ${escapeHtml(s.sport)}">
        <span class="sport-card-icon" aria-hidden="true">${icon}</span>
        <div class="sport-card-text">
          <h2 class="sport-card-title">${escapeHtml(s.sport)}</h2>
        </div>
        <span class="sport-card-chevron" aria-hidden="true">${ICONS.chevron}</span>
      </button>
      <div class="pm-dupr-row">
        <span class="pm-dupr-badge">DUPR</span>
        <span class="pm-dupr-value">${escapeHtml(dupr)}</span>
      </div>
      <div class="pm-stat-row">${pills}</div>
    </article>`;
  }

  function personHtml(player, actions) {
    const p = player || {};
    const avatar = WeClubAvatar.html({ ...p, initials: p.initials || initialsFrom(p.name) }, "pm-person-avatar");
    return `<div class="pm-person">
      <a class="pm-person-link" href="profile.html?id=${encodeURIComponent(p.id)}">
        ${avatar}
        <span><span class="pm-person-name">${escapeHtml(p.name || "Player")}</span>
        ${p.club ? `<span class="pm-person-sub">${escapeHtml(p.club)}</span>` : ""}</span>
      </a>
      <div class="pm-person-actions">${actions || ""}</div>
    </div>`;
  }

  function socialHtml(social) {
    const sc = social || {};
    const requests = sc.requests || [];
    const friends = sc.friends || [];
    const blocked = sc.blocked || [];
    const requestRows = requests.map((r) => personHtml(r.player,
      `<button type="button" class="pm-edit-btn pm-primary" data-friend-accept="${escapeHtml(r.id)}">Accept</button>` +
      `<button type="button" class="pm-edit-btn" data-friend-decline="${escapeHtml(r.id)}">Decline</button>`)).join("");
    const friendRows = friends.map((f) => personHtml(f)).join("");
    const blockedRows = blocked.map((b) => personHtml(b,
      `<button type="button" class="pm-edit-btn" data-unblock="${escapeHtml(b.id)}">Unblock</button>`)).join("");
    return `
      ${requests.length ? `<section class="profile-section" aria-labelledby="pm-requests-title">
        <div class="profile-sports-head"><h2 class="profile-section-title" id="pm-requests-title">FRIEND REQUESTS (${requests.length})</h2></div>
        <div class="pm-people">${requestRows}</div></section>` : ""}
      <section class="profile-section" aria-labelledby="pm-friends-title">
        <div class="profile-sports-head"><h2 class="profile-section-title" id="pm-friends-title">FRIENDS (${friends.length})</h2></div>
        ${friends.length ? `<div class="pm-people">${friendRows}</div>` : `<div class="pm-empty"><p class="pm-empty-title">No friends yet</p><p>Open a player's profile and tap Add friend.</p></div>`}
      </section>
      ${blocked.length ? `<section class="profile-section" aria-labelledby="pm-blocked-title">
        <div class="profile-sports-head"><h2 class="profile-section-title" id="pm-blocked-title">BLOCKED (${blocked.length})</h2></div>
        <div class="pm-people">${blockedRows}</div></section>` : ""}`;
  }

  function profileBodyHtml(profile, social) {
    const sports = (profile && Array.isArray(profile.sportsList) ? profile.sportsList : [])
      .filter((s) => s && String(s.sport || "").trim());
    return `${headerHtml(profile)}
      <section class="profile-section profile-me-sports" aria-labelledby="pm-sports-title">
        <div class="profile-sports-head">
          <h2 class="profile-section-title" id="pm-sports-title">SPORTS</h2>
          <button type="button" class="add-sport-btn" id="add-sport-btn">Add Sport</button>
        </div>
        ${
          sports.length
            ? `<div class="profile-sports">${sports.map(sportCardHtml).join("")}</div>`
            : `<div class="pm-empty">
                <p class="pm-empty-title">No sports yet</p>
                <p>Add your first sport to start tracking your game.</p>
              </div>`
        }
      </section>
      ${socialHtml(social)}`;
  }

  function stateHtml({ title, body, retry }) {
    return `<div class="profile-state">
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(body)}</p>
      ${retry ? `<button type="button" class="primary-btn" id="profile-me-retry">Try again</button>` : ""}
    </div>`;
  }

  /* ---------------- page wiring ---------------- */

  function renderNavAvatar(profile) {
    const el = document.getElementById("pm-nav-avatar");
    if (!el) return;
    const p = profile || {};
    const imageUrl = safeImageUrl(p.avatarUrl);
    if (imageUrl) {
      el.innerHTML = `<img class="profile-nav-avatar-img" src="${imageUrl}" alt="" />`;
      el.style.background = "transparent";
      return;
    }
    el.textContent = p.initials || initialsFrom(p.name);
    el.style.background = safeColor(p.avatarColor, "#3b38f2");
  }

  /* ---------------- edit sheets ---------------- */

  function selectHtml(name, options, current) {
    const cur = String(current == null ? "" : current).trim().toLowerCase();
    return `<select class="text-input" name="${name}">${options
      .map((o) => `<option value="${escapeHtml(o.value)}"${o.value.toLowerCase() === cur ? " selected" : ""}>${escapeHtml(o.label)}</option>`)
      .join("")}</select>`;
  }

  /* Bottom-sheet forms live in js/sheet.js (shared with the player profile). */
  function openSheet(options) {
    return window.WeClubSheet.open(options);
  }

  const GENDER_OPTIONS = [
    { value: "", label: "Prefer not to say" },
    { value: "Male", label: "Male" },
    { value: "Female", label: "Female" },
    { value: "Non-binary", label: "Non-binary" }
  ];
  const AGE_OPTIONS = [
    { value: "", label: "Not set" },
    { value: "Junior", label: "Junior" },
    { value: "Adult", label: "Adult" },
    { value: "Senior", label: "Senior" }
  ];

  function openEditProfile(profile, refresh) {
    const p = profile || {};
    openSheet({
      title: "Edit profile",
      submitLabel: "Save",
      body: `
        <label class="stack-field">Name
          <input class="text-input" name="name" maxlength="60" required value="${escapeHtml(p.name || "")}" /></label>
        <label class="stack-field">Username
          <input class="text-input" name="username" maxlength="30" value="${escapeHtml(p.username || "")}" /></label>
        <div class="stack-row">
          <label class="stack-field">Gender ${selectHtml("gender", GENDER_OPTIONS, normalizeGender(p.gender))}</label>
          <label class="stack-field">Age group ${selectHtml("ageGroup", AGE_OPTIONS, p.ageGroup)}</label>
        </div>
        <label class="stack-field">Bio
          <textarea class="text-area" name="bio" rows="3" maxlength="200">${escapeHtml(p.bio || "")}</textarea></label>`,
      onSubmit: async (data, close) => {
        await window.DB.updateMyProfile(data);
        close();
        if (typeof showToast === "function") showToast("Profile updated.");
        await refresh();
      }
    });
  }

  function openAvatarSheet(profile, refresh) {
    const hasPhoto = !!safeImageUrl(profile && profile.avatarUrl);
    let pending = null;
    const { overlay } = openSheet({
      title: "Profile photo",
      submitLabel: "Save photo",
      body: `
        <div class="pm-avatar-preview" id="pm-avatar-preview">${avatarHtml(profile)}</div>
        <input type="file" id="pm-avatar-file" accept="image/png,image/jpeg,image/webp" hidden />
        <button type="button" class="pm-edit-btn" id="pm-avatar-choose">Choose photo</button>`,
      extra: hasPhoto ? `<button type="button" class="pm-remove-btn" id="pm-avatar-remove">Remove photo</button>` : "",
      onSubmit: async (_data, close) => {
        if (!pending) throw new Error("Choose a photo first.");
        await window.DB.updateMyAvatar(pending);
        close();
        if (typeof showToast === "function") showToast("Photo updated.");
        await refresh();
      }
    });
    const input = overlay.querySelector("#pm-avatar-file");
    const errorEl = overlay.querySelector(".form-error");
    overlay.querySelector("#pm-avatar-choose").addEventListener("click", () => input.click());
    input.addEventListener("change", async () => {
      errorEl.hidden = true;
      const file = input.files && input.files[0];
      if (!file) return;
      try {
        pending = await resizeImageFile(file);
        overlay.querySelector("#pm-avatar-preview").innerHTML =
          `<div class="profile-avatar profile-me-avatar"><img class="profile-avatar-img" src="${pending}" alt="Preview" /></div>`;
      } catch (err) {
        pending = null;
        errorEl.textContent = err.message;
        errorEl.hidden = false;
      }
    });
    const removeBtn = overlay.querySelector("#pm-avatar-remove");
    if (removeBtn) {
      removeBtn.addEventListener("click", async () => {
        try {
          await window.DB.updateMyAvatar("");
          overlay.querySelector("[data-sheet-close]").click();
          if (typeof showToast === "function") showToast("Photo removed.");
          await refresh();
        } catch (err) {
          errorEl.textContent = err.message || "Could not remove photo.";
          errorEl.hidden = false;
        }
      });
    }
  }

  function openSportSheet(existing, refresh) {
    const s = existing || null;
    openSheet({
      title: s ? "Edit " + s.sport : "Add sport",
      submitLabel: s ? "Save" : "Add sport",
      body: `
        <label class="stack-field">Sport
          <input class="text-input" name="sport" maxlength="40" required placeholder="e.g. Pickleball"
            value="${escapeHtml(s ? s.sport : "")}"${s ? " readonly" : ""} /></label>
        <div class="stack-row">
          <label class="stack-field">DUPR rating
            <input class="text-input" name="duprRating" inputmode="decimal" placeholder="e.g. 2.531"
              value="${s && s.duprRating ? escapeHtml(Number(s.duprRating).toFixed(3)) : ""}" /></label>
          <label class="stack-field">Rank
            <input class="text-input" name="duprRank" maxlength="12" placeholder="NR"
              value="${escapeHtml(s ? s.duprRank || "" : "")}" /></label>
        </div>`,
      extra: s ? `<button type="button" class="pm-remove-btn" id="pm-remove-sport">Remove sport</button>` : "",
      onSubmit: async (data, close) => {
        await window.DB.saveMySport(data);
        close();
        if (typeof showToast === "function") showToast(s ? "Sport updated." : "Sport added.");
        await refresh();
      }
    });
    const removeBtn = document.getElementById("pm-remove-sport");
    if (removeBtn) {
      removeBtn.addEventListener("click", async () => {
        if (!window.confirm("Remove " + s.sport + " from your profile?")) return;
        try {
          await window.DB.removeMySport(s.sport);
          document.querySelector(".modal-overlay [data-sheet-close]").click();
          if (typeof showToast === "function") showToast("Sport removed.");
          await refresh();
        } catch (err) {
          if (typeof showToast === "function") showToast((err && err.message) || "Could not remove sport.", "error");
        }
      });
    }
  }

  function bindActions(root, profile) {
    const refresh = () => initProfileMePage({ quiet: true });
    const editBtn = root.querySelector("#edit-profile-btn");
    if (editBtn) editBtn.addEventListener("click", () => openEditProfile(profile, refresh));
    const run = async (fn, okMessage) => {
      try {
        await fn();
        if (okMessage && typeof showToast === "function") showToast(okMessage);
        await refresh();
      } catch (err) {
        console.error(err);
        if (typeof showToast === "function") showToast((err && err.message) || "Something went wrong.", "error");
      }
    };
    root.querySelectorAll("[data-friend-accept]").forEach((b) => b.addEventListener("click", () => {
      b.disabled = true;
      run(() => window.DB.respondFriendRequest(Number(b.dataset.friendAccept) || b.dataset.friendAccept, true), "Friend added.");
    }));
    root.querySelectorAll("[data-friend-decline]").forEach((b) => b.addEventListener("click", () => {
      b.disabled = true;
      run(() => window.DB.respondFriendRequest(Number(b.dataset.friendDecline) || b.dataset.friendDecline, false), "Request declined.");
    }));
    root.querySelectorAll("[data-unblock]").forEach((b) => b.addEventListener("click", () => {
      b.disabled = true;
      run(() => window.DB.unblockPlayer(b.dataset.unblock), "Player unblocked.");
    }));
    const avatarBtn = root.querySelector("#edit-avatar-btn");
    if (avatarBtn) avatarBtn.addEventListener("click", () => openAvatarSheet(profile, refresh));
    const addBtn = root.querySelector("#add-sport-btn");
    if (addBtn) addBtn.addEventListener("click", () => openSportSheet(null, refresh));
    root.querySelectorAll("[data-edit-sport]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const name = btn.getAttribute("data-edit-sport");
        const sport = (profile.sportsList || []).find((x) => x.sport === name);
        if (sport) openSportSheet(sport, refresh);
      });
    });
  }

  async function initProfileMePage(opts) {
    const root = document.getElementById("profile-me-content");
    if (!root) return;

    if (!(opts && opts.quiet)) root.innerHTML = `<p class="page-loading">Loading your profile…</p>`;

    if (!window.DB) {
      root.innerHTML = stateHtml({
        title: "Profiles are unavailable",
        body: "The data layer did not load. Refresh the page and try again."
      });
      return;
    }

    try {
      const profile = await window.DB.getMyProfile();
      if (!profile) {
        root.innerHTML = stateHtml({
          title: "No profile found",
          body: "Sign in to see your WeClub profile.",
          retry: true
        });
        bindRetry(root);
        return;
      }
      const social = {};
      await Promise.all([
        window.DB.listFriendRequests().then((v) => { social.requests = v; }),
        window.DB.listFriends().then((v) => { social.friends = v; }),
        window.DB.listBlocked().then((v) => { social.blocked = v; })
      ].map((p) => p.catch((err) => console.error(err))));
      root.innerHTML = profileBodyHtml(profile, social);
      document.title = (profile.name || "My Profile") + " — WeClub";
      renderNavAvatar(profile);
      bindActions(root, profile);
    } catch (error) {
      console.error(error);
      root.innerHTML = stateHtml({
        title: "Could not load your profile",
        body: (error && error.message) || "Something went wrong while loading your profile.",
        retry: true
      });
      bindRetry(root);
    }
  }

  function bindRetry(root) {
    const retry = root.querySelector("#profile-me-retry");
    if (retry) retry.addEventListener("click", () => initProfileMePage());
  }

  window.initProfileMePage = initProfileMePage;
  window.WeClubProfileMe = {
    initialsFrom,
    handleFor,
    normalizeGender,
    formatDupr,
    sportKind,
    statPills,
    cropSize
  };
})();
