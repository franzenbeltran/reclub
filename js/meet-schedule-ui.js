/* =========================================================
   WeClub Web App - Match generation setup UI (Meet Hub, Matches tab)
   Pure state logic + HTML builders. The Meet Hub owns the DOM events and
   persistence; everything here is unit-testable and never invents scores.

   gen state: { step: "format"|"config"|"preview", mode: "create"|"replace"|"append",
                format, courts, rounds, selected[], teams[][], seed, result,
                errors[], warnings[], history[] }
   ========================================================= */

(function () {
  "use strict";

  const FORMATS = [
    { key: "rotating", icon: "repeat", label: "Rotating partners", desc: "Doubles. Partners and opponents rotate every round, with fair byes." },
    { key: "singles", icon: "target", label: "Singles", desc: "One-on-one round-robin. Everyone plays everyone once." },
    { key: "preset_teams", icon: "users", label: "Preset teams", desc: "Fixed pairs play a round-robin against each other." },
    { key: "ladder", icon: "trending-up", label: "Ladder run", desc: "One round at a time. Results shape the next pairings." }
  ];

  function ico(name, size) {
    return typeof wcIcon === "function" ? wcIcon(name, { size }) : "";
  }

  function esc(value) {
    return typeof escapeHtml === "function"
      ? escapeHtml(value)
      : String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function gen() {
    return window.WeClubMatchGen;
  }

  function formatMeta(key) {
    return FORMATS.find((f) => f.key === key) || null;
  }

  function clamp(n, lo, hi) {
    return Math.max(lo, Math.min(hi, n));
  }

  /* Consecutive pairs; an odd player is left in a team of one (validation flags it). */
  function autoPair(ids) {
    const teams = [];
    for (let i = 0; i < ids.length; i += 2) teams.push(ids.slice(i, i + 2));
    return teams;
  }

  function defaultCourts(format, count) {
    const perMatch = format === "singles" ? 2 : 4;
    return clamp(Math.floor(count / perMatch) || 1, 1, 4);
  }

  function defaultState(roster, existing) {
    const selected = roster.slice();
    return {
      step: "format",
      mode: "create",
      format: "",
      courts: 2,
      rounds: 4,
      selected,
      teams: autoPair(selected),
      seed: "",
      result: null,
      errors: [],
      warnings: [],
      history: [],
      ...(existing || {})
    };
  }

  function ratingsFrom(byId, ids) {
    const out = {};
    ids.forEach((id) => {
      const n = Number(byId && byId[id] && byId[id].dupr);
      if (Number.isFinite(n) && n > 0) out[id] = n;
    });
    return out;
  }

  /* Config in the shape WeClubMatchGen expects. */
  function toConfig(g, byId) {
    const cfg = {
      players: g.selected.slice(),
      courts: g.courts,
      seed: g.seed === "" || g.seed == null ? undefined : g.seed
    };
    if (g.format === "rotating") cfg.rounds = g.rounds;
    if (g.format === "preset_teams") cfg.teams = g.teams.map((t) => t.filter(Boolean)).filter((t) => t.length);
    if (g.format === "ladder") {
      cfg.history = g.history || [];
      cfg.ratings = ratingsFrom(byId, g.selected);
    }
    return cfg;
  }

  function validate(g, byId) {
    if (!gen() || !g.format) return { ok: false, errors: ["Choose a match format."], warnings: [] };
    return gen().validateConfig(g.format, toConfig(g, byId));
  }

  function withValidation(g, byId) {
    const v = validate(g, byId);
    return { ...g, errors: v.errors, warnings: v.warnings };
  }

  function buildPreview(g, byId) {
    const v = validate(g, byId);
    if (!v.ok) return { ...g, errors: v.errors, warnings: v.warnings, result: null };
    try {
      const result = gen().generate(g.format, toConfig(g, byId));
      return { ...g, step: "preview", errors: [], warnings: result.warnings || [], result };
    } catch (e) {
      return { ...g, errors: [(e && e.message) || "Could not generate matches."], result: null };
    }
  }

  /* Pure reducer for every setup action. `ctx` = { roster, byId }. */
  function apply(g, action, payload, ctx) {
    const roster = (ctx && ctx.roster) || [];
    const byId = (ctx && ctx.byId) || {};
    const p = payload == null ? {} : payload;
    let next = { ...g };

    switch (action) {
      case "format": {
        next.format = p.format;
        next.courts = defaultCourts(p.format, next.selected.length);
        next.step = "config";
        break;
      }
      case "back":
        if (g.step === "preview") next.step = "config";
        else next.step = g.mode === "create" ? "format" : "closed";
        next.result = null;
        break;
      case "courts":
        next.courts = clamp((Number(g.courts) || 1) + (p.dir || 0), 1, gen() ? gen().LIMITS.maxCourts : 12);
        break;
      case "rounds":
        next.rounds = clamp((Number(g.rounds) || 1) + (p.dir || 0), 1, gen() ? gen().LIMITS.maxRounds : 20);
        break;
      case "player": {
        const has = g.selected.indexOf(p.id) >= 0;
        next.selected = has ? g.selected.filter((x) => x !== p.id) : roster.filter((x) => x === p.id || g.selected.indexOf(x) >= 0);
        next.teams = g.teams.map((t) => t.filter((x) => next.selected.indexOf(x) >= 0));
        break;
      }
      case "all":
        next.selected = roster.slice();
        next.teams = autoPair(next.selected);
        break;
      case "none":
        next.selected = [];
        next.teams = [];
        break;
      case "autoPair":
        next.teams = autoPair(g.selected);
        break;
      case "addTeam":
        next.teams = g.teams.concat([[]]);
        break;
      case "removeTeam":
        next.teams = g.teams.filter((_, i) => i !== p.index);
        break;
      case "teamSlot": {
        const teams = g.teams.map((t) => t.slice());
        if (p.id) teams.forEach((t) => { const k = t.indexOf(p.id); if (k >= 0) t.splice(k, 1); });
        const team = (g.teams[p.index] || []).filter((x) => x !== p.id).slice();
        if (p.id) team.splice(Math.min(p.slot, team.length), 0, p.id);
        else team.splice(p.slot, 1);
        teams[p.index] = team.slice(0, 2);
        next.teams = teams;
        break;
      }
      case "seed":
        next.seed = String(p.value == null ? "" : p.value).slice(0, 40);
        break;
      case "preview":
        return buildPreview(next, byId);
      case "shuffle":
        next.seed = Math.random().toString(36).slice(2, 8);
        return buildPreview(next, byId);
      default:
        return g;
    }
    return next.step === "config" ? withValidation(next, byId) : next;
  }

  /* ---------------- schedule helpers ---------------- */

  function isScored(m) {
    return !!m && (m.winner === "A" || m.winner === "B") && (m.status || "completed") === "completed";
  }

  function scheduleMatches(matches, scheduleId) {
    return (matches || []).filter((m) => scheduleId && m.scheduleId === scheduleId);
  }

  /* Regeneration is only safe while no generated match has a recorded score. */
  function canRegenerate(schedule, matches) {
    if (!schedule) return false;
    const own = scheduleMatches(matches, schedule.id);
    return own.length > 0 && !own.some(isScored);
  }

  /* Ladder: the next round is available once every match in the schedule is scored. */
  function canAddLadderRound(schedule, matches) {
    if (!schedule || schedule.format !== "ladder") return false;
    const own = scheduleMatches(matches, schedule.id);
    return own.length > 0 && own.every(isScored);
  }

  function courtNumber(court) {
    const n = parseInt(String(court || "").replace(/\D/g, ""), 10);
    return Number.isFinite(n) ? n : 9999;
  }

  /* [{ round, matches, byes }] sorted by round, then court. */
  function groupRounds(matches, schedule) {
    const rounds = {};
    (matches || []).forEach((m) => {
      const r = Number(m.round) || 1;
      (rounds[r] = rounds[r] || []).push(m);
    });
    const players = (schedule && schedule.config && schedule.config.players) || [];
    return Object.keys(rounds)
      .map(Number)
      .sort((a, b) => a - b)
      .map((round) => {
        const list = rounds[round].slice().sort((a, b) => courtNumber(a.court) - courtNumber(b.court) || String(a.id).localeCompare(String(b.id)));
        const generated = list.filter((m) => schedule && m.scheduleId === schedule.id);
        const playing = new Set();
        generated.forEach((m) => (m.teamA || []).concat(m.teamB || []).forEach((id) => playing.add(id)));
        const byes = generated.length ? players.filter((id) => !playing.has(id)) : [];
        return { round, matches: list, byes };
      });
  }

  function namesOf(ids, byId) {
    return ids.map((id) => (byId[id] ? byId[id].name : "Unknown player")).join(", ");
  }

  function roundHeaderHtml(group, byId) {
    const done = group.matches.filter(isScored).length;
    const byes = group.byes.length
      ? `<span class="hub-gen-byes">Bye: ${esc(namesOf(group.byes, byId))}</span>`
      : "";
    const progress = group.matches.length > 1 || done ? `<span class="hub-section-sub">${done}/${group.matches.length} scored</span>` : "";
    return `<div class="hub-gen-round"><span>Round ${group.round}</span>${progress}${byes}</div>`;
  }

  /* ---------------- HTML ---------------- */

  function formatCardsHtml() {
    return `<div class="hub-gen-formats">${FORMATS.map(
      (f) => `
        <button type="button" class="hub-gen-format" data-gen-format="${f.key}">
          <span class="hub-gen-format-icon" aria-hidden="true">${ico(f.icon, 24)}</span>
          <span class="hub-gen-format-body"><strong>${esc(f.label)}</strong><span>${esc(f.desc)}</span></span>
        </button>`
    ).join("")}</div>`;
  }

  function stepperHtml(label, key, value, hint) {
    return `
      <div class="hub-gen-field">
        <span class="hub-gen-label">${esc(label)}${hint ? ` <em>${esc(hint)}</em>` : ""}</span>
        <div class="hub-gen-stepper">
          <button type="button" data-gen-step="${key}" data-dir="-1" aria-label="Fewer ${esc(label.toLowerCase())}">−</button>
          <output aria-live="polite">${esc(value)}</output>
          <button type="button" data-gen-step="${key}" data-dir="1" aria-label="More ${esc(label.toLowerCase())}">+</button>
        </div>
      </div>`;
  }

  function teamBuilderHtml(g, roster, byId) {
    const options = (selectedId, takenElsewhere) => {
      const list = g.selected.filter((id) => id === selectedId || takenElsewhere.indexOf(id) < 0);
      return `<option value="">Choose player</option>` + list
        .filter((id) => byId[id])
        .map((id) => `<option value="${esc(id)}"${id === selectedId ? " selected" : ""}>${esc(byId[id].name)}</option>`)
        .join("");
    };
    const taken = [].concat.apply([], g.teams);
    const rows = g.teams
      .map(
        (t, i) => `
        <div class="hub-gen-team">
          <span class="hub-gen-team-n">Team ${i + 1}</span>
          ${[0, 1]
            .map(
              (slot) => `<select class="text-input" data-gen-team="${i}:${slot}" aria-label="Team ${i + 1} player ${slot + 1}">${options(t[slot], taken)}</select>`
            )
            .join("")}
          <button type="button" class="hub-mini-btn" data-gen-remove-team="${i}" aria-label="Remove team ${i + 1}">${ico("x", 16)}</button>
        </div>`
      )
      .join("");
    return `
      <div class="hub-gen-field">
        <span class="hub-gen-label">Teams <em>${g.teams.length} team(s)</em></span>
        ${rows || `<p class="hub-empty">No teams yet.</p>`}
        <div class="hub-org-actions">
          <button type="button" class="hub-mini-btn" data-gen-action="addTeam">Add team</button>
          <button type="button" class="hub-mini-btn" data-gen-action="autoPair">Auto-pair</button>
        </div>
      </div>`;
  }

  function messagesHtml(g) {
    const errs = (g.errors || []).map((m) => `<li class="hub-gen-error">${esc(m)}</li>`).join("");
    const warns = (g.warnings || []).map((m) => `<li class="hub-gen-warning">${esc(m)}</li>`).join("");
    return errs || warns ? `<ul class="hub-gen-messages" role="alert">${errs}${warns}</ul>` : "";
  }

  function configHtml(g, roster, byId) {
    const meta = formatMeta(g.format) || { label: "", icon: "" };
    const checks = roster
      .filter((id) => byId[id])
      .map(
        (id) => `
        <label class="hub-gen-check">
          <input type="checkbox" data-gen-player="${esc(id)}"${g.selected.indexOf(id) >= 0 ? " checked" : ""} />
          <span>${esc(byId[id].name)}</span>
        </label>`
      )
      .join("");
    const stepperRounds = g.format === "rotating" ? stepperHtml("Rounds", "rounds", g.rounds) : "";
    const ladderNote =
      g.format === "ladder"
        ? `<p class="hub-kudos-hint">Ladder generates one round at a time. Enter scores, then add the next round.</p>`
        : "";
    return `
      <div class="hub-gen-head">
        <button type="button" class="hub-mini-btn" data-gen-action="back">Back</button>
        <strong>${ico(meta.icon, 18)} ${esc(meta.label)}</strong>
      </div>
      ${stepperHtml("Courts", "courts", g.courts)}
      ${stepperRounds}
      ${ladderNote}
      <div class="hub-gen-field">
        <span class="hub-gen-label">Players <em>${g.selected.length} of ${roster.length} selected</em></span>
        <div class="hub-org-actions">
          <button type="button" class="hub-mini-btn" data-gen-action="all">Select all</button>
          <button type="button" class="hub-mini-btn" data-gen-action="none">Clear</button>
        </div>
        <div class="hub-gen-checks">${checks || `<p class="hub-empty">No joined players yet.</p>`}</div>
      </div>
      ${g.format === "preset_teams" ? teamBuilderHtml(g, roster, byId) : ""}
      <details class="hub-gen-advanced">
        <summary>Advanced</summary>
        <label class="stack-field">Shuffle seed (same seed, same schedule)
          <input class="text-input" type="text" maxlength="40" data-gen-seed value="${esc(g.seed)}" placeholder="Random" />
        </label>
      </details>
      ${messagesHtml(g)}
      <div class="hub-org-actions">
        <button type="button" class="primary-btn" data-gen-action="preview"${(g.errors || []).length ? " disabled" : ""}>Preview schedule</button>
      </div>`;
  }

  function previewRoundsHtml(result, byId) {
    return (result.rounds || [])
      .map((r) => {
        const cards = r.matches
          .map(
            (m) => `
          <div class="hub-gen-preview-match">
            <span class="hub-gen-court">${esc(m.court)}</span>
            <span class="hub-gen-teams"><strong>${esc(namesOf(m.teamA, byId))}</strong><em>vs</em><strong>${esc(namesOf(m.teamB, byId))}</strong></span>
          </div>`
          )
          .join("");
        const byes = r.byes.length ? `<span class="hub-gen-byes">Bye: ${esc(namesOf(r.byes, byId))}</span>` : "";
        return `<div class="hub-gen-round"><span>Round ${r.round}</span>${byes}</div>${cards}`;
      })
      .join("");
  }

  function previewHtml(g, byId, saving) {
    const result = g.result || { rounds: [] };
    const total = result.rounds.reduce((n, r) => n + r.matches.length, 0);
    const confirmLabel = saving
      ? "Saving…"
      : g.mode === "replace"
        ? "Replace unscored matches"
        : g.mode === "append"
          ? "Add this round"
          : "Confirm and save";
    const note =
      g.mode === "replace"
        ? `<p class="hub-kudos-hint">Unscored matches from the current schedule will be replaced. Recorded scores are never touched.</p>`
        : `<p class="hub-kudos-hint">This only sets matchups. Scores and winners are entered after the games are played.</p>`;
    return `
      <div class="hub-gen-head">
        ${g.mode === "append" ? "" : `<button type="button" class="hub-mini-btn" data-gen-action="back">Back</button>`}
        <strong>Preview · ${total} match${total === 1 ? "" : "es"}</strong>
        ${g.format === "ladder" ? "" : `<button type="button" class="hub-mini-btn" data-gen-action="shuffle">Shuffle</button>`}
      </div>
      ${messagesHtml(g)}
      <div class="hub-gen-preview">${previewRoundsHtml(result, byId)}</div>
      ${note}
      <p id="gen-error" class="form-error" role="alert" hidden></p>
      <div class="hub-org-actions">
        <button type="button" class="primary-btn" data-gen-confirm${saving ? " disabled" : ""}>${confirmLabel}</button>
        <button type="button" class="primary-btn secondary" data-gen-action="close">Cancel</button>
      </div>`;
  }

  /* The whole setup panel for the current step. */
  function panelHtml(g, roster, byId, saving) {
    let body = "";
    if (g.step === "format") {
      body = `<div class="hub-gen-head"><strong>Generate matches</strong>
        <button type="button" class="hub-mini-btn" data-gen-action="close">Close</button></div>
        <p class="hub-kudos-hint">Pick a format. You review the schedule before anything is saved.</p>
        ${formatCardsHtml()}`;
    } else if (g.step === "config") {
      body = configHtml(g, roster, byId);
    } else {
      body = previewHtml(g, byId, saving);
    }
    return `<section class="hub-card hub-gen-panel" aria-label="Generate matches">${body}</section>`;
  }

  window.WeClubScheduleUI = {
    FORMATS,
    defaultState,
    apply,
    toConfig,
    validate,
    autoPair,
    isScored,
    canRegenerate,
    canAddLadderRound,
    groupRounds,
    roundHeaderHtml,
    panelHtml,
    previewHtml
  };
})();
