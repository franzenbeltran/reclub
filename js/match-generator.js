/* =========================================================
   WeClub Web App - Automated match generation (pure functions)
   No DOM, no storage, no network. Generates matchups and schedules ONLY:
   it never produces scores or winners.

   Result shape (all formats):
     { format, rounds: [{ round, matches: [{ court, teamA: [id], teamB: [id] }],
                          byes: [id] }], warnings: [string] }
   ========================================================= */

(function () {
  "use strict";

  const FORMATS = ["ladder", "rotating", "preset_teams", "singles"];
  const LIMITS = { maxCourts: 12, maxRounds: 20, maxPlayers: 64 };
  const MIN_PLAYERS = { ladder: 4, rotating: 4, preset_teams: 4, singles: 2 };

  /* ---------------- helpers ---------------- */

  function hashSeed(seed) {
    const str = String(seed == null ? 1 : seed);
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  /* Deterministic PRNG (mulberry32) so the same seed gives the same schedule. */
  function makeRng(seed) {
    let a = hashSeed(seed);
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(list, rng) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function pairKey(a, b) {
    return String(a) < String(b) ? a + "|" + b : b + "|" + a;
  }

  function courtName(n) {
    return "Court " + n;
  }

  function isInt(n) {
    return Number.isInteger(n);
  }

  function uniq(list) {
    return Array.from(new Set(list));
  }

  /* ---------------- validation ---------------- */

  /* Returns { ok, errors, warnings }. Errors block generation; warnings do not. */
  function validateConfig(format, cfg) {
    const c = cfg || {};
    const errors = [];
    const warnings = [];

    if (FORMATS.indexOf(format) < 0) {
      errors.push("Choose a match format.");
      return { ok: false, errors, warnings };
    }

    const players = Array.isArray(c.players) ? c.players.filter(Boolean) : [];
    if (uniq(players).length !== players.length) errors.push("A player is selected more than once.");
    if (players.length > LIMITS.maxPlayers) errors.push("A schedule supports at most " + LIMITS.maxPlayers + " players.");

    const min = MIN_PLAYERS[format];
    if (players.length < min) {
      const what = format === "singles" ? "Singles needs" : format === "preset_teams" ? "Preset teams need" : "Doubles needs";
      errors.push(what + " at least " + min + " players (selected " + players.length + ").");
    }

    if (!isInt(c.courts) || c.courts < 1 || c.courts > LIMITS.maxCourts) {
      errors.push("Courts must be a whole number from 1 to " + LIMITS.maxCourts + ".");
    }

    if (c.rounds != null && c.rounds !== "") {
      if (!isInt(c.rounds) || c.rounds < 1 || c.rounds > LIMITS.maxRounds) {
        errors.push("Rounds must be a whole number from 1 to " + LIMITS.maxRounds + ".");
      }
    } else if (format === "rotating") {
      errors.push("Choose how many rounds to play.");
    }

    if (format === "preset_teams") validateTeams(c, players, errors);

    if (format === "ladder") {
      const history = Array.isArray(c.history) ? c.history : [];
      const open = history.find((m) => !m || (m.winner !== "A" && m.winner !== "B"));
      if (open) {
        errors.push("Record every score from the previous round before generating the next one.");
      }
      const last = history.reduce((n, m) => Math.max(n, Number(m && m.round) || 0), 0);
      if (last >= LIMITS.maxRounds) errors.push("The ladder already has the maximum number of rounds.");
    }

    if (!errors.length) {
      const teamMode = format === "preset_teams";
      const perMatch = format === "singles" ? 2 : 4;
      const concurrent = teamMode ? Math.floor(c.teams.length / 2) : Math.floor(players.length / perMatch);
      const odd = teamMode ? c.teams.length % 2 === 1 : players.length % perMatch !== 0;
      if (odd) {
        warnings.push(
          teamMode
            ? "An odd number of teams means one team sits out each round."
            : "Not everyone plays every round: " + (players.length % perMatch) + " player(s) will have a bye each round."
        );
      }
      if (c.courts > concurrent) warnings.push("You have more courts than matches that can run at once; extra courts stay empty.");
    }

    return { ok: errors.length === 0, errors, warnings };
  }

  function validateTeams(c, players, errors) {
    const teams = Array.isArray(c.teams) ? c.teams : [];
    if (teams.length < 2) {
      errors.push("Create at least 2 teams.");
      return;
    }
    const sizes = uniq(teams.map((t) => (Array.isArray(t) ? t.filter(Boolean).length : 0)));
    if (sizes.length !== 1 || (sizes[0] !== 1 && sizes[0] !== 2)) {
      errors.push("Every team needs the same number of players (1 or 2).");
      return;
    }
    const assigned = [];
    teams.forEach((t) => t.filter(Boolean).forEach((id) => assigned.push(id)));
    if (uniq(assigned).length !== assigned.length) {
      errors.push("A player is on more than one team.");
    }
    const pool = new Set(players);
    if (assigned.some((id) => !pool.has(id))) errors.push("A team includes a player who is not selected.");
    if (players.some((id) => assigned.indexOf(id) < 0)) errors.push("Every selected player must be assigned to a team.");
  }

  function assertValid(format, cfg) {
    const v = validateConfig(format, cfg);
    if (!v.ok) {
      const err = new Error(v.errors[0]);
      err.errors = v.errors;
      throw err;
    }
    return v;
  }

  /* ---------------- round robin (singles + preset teams) ---------------- */

  /* Circle method over `items` (arrays of player ids). Every pair meets once.
     Pairs are then packed into rounds of at most `courts` matches. */
  function roundRobinPairs(items) {
    const list = items.slice();
    if (list.length % 2 === 1) list.push(null);
    const m = list.length;
    const rounds = [];
    for (let r = 0; r < m - 1; r++) {
      const pairs = [];
      for (let i = 0; i < m / 2; i++) {
        const a = list[i];
        const b = list[m - 1 - i];
        if (a && b) pairs.push([a, b]);
      }
      rounds.push(pairs);
      list.splice(1, 0, list.pop());
    }
    return rounds;
  }

  function packRounds(pairRounds, courts, maxRounds, everyone) {
    const out = [];
    pairRounds.forEach((pairs) => {
      for (let i = 0; i < pairs.length; i += courts) {
        out.push(pairs.slice(i, i + courts));
      }
    });
    const limited = maxRounds ? out.slice(0, maxRounds) : out;
    const truncated = limited.length < out.length;
    const rounds = limited.map((group, idx) => {
      const matches = group.map((pair, ci) => ({
        court: courtName(ci + 1),
        teamA: pair[0].slice(),
        teamB: pair[1].slice()
      }));
      const playing = new Set();
      matches.forEach((m) => m.teamA.concat(m.teamB).forEach((id) => playing.add(id)));
      return { round: idx + 1, matches, byes: everyone.filter((id) => !playing.has(id)) };
    });
    return { rounds, truncated };
  }

  function generateSingles(cfg) {
    const v = assertValid("singles", cfg);
    const players = cfg.players.slice();
    const rng = makeRng(cfg.seed);
    const order = cfg.seed == null ? players : shuffle(players, rng);
    const { rounds, truncated } = packRounds(roundRobinPairs(order.map((id) => [id])), cfg.courts, cfg.rounds, players);
    const warnings = v.warnings.slice();
    if (truncated) warnings.push("Fewer rounds than a full round-robin: not every pair will meet.");
    return { format: "singles", rounds, warnings };
  }

  function generatePresetTeams(cfg) {
    const v = assertValid("preset_teams", cfg);
    const teams = cfg.teams.map((t) => t.filter(Boolean));
    const rng = makeRng(cfg.seed);
    const order = cfg.seed == null ? teams : shuffle(teams, rng);
    const { rounds, truncated } = packRounds(roundRobinPairs(order), cfg.courts, cfg.rounds, cfg.players.slice());
    const warnings = v.warnings.slice();
    if (truncated) warnings.push("Fewer rounds than a full round-robin: not every team pair will meet.");
    return { format: "preset_teams", rounds, warnings };
  }

  /* ---------------- doubles cost model ---------------- */

  function newHistory() {
    return { partner: {}, opponent: {}, games: {}, byes: {}, last: {} };
  }

  function addMatchToHistory(h, match, round) {
    const a = match.teamA;
    const b = match.teamB;
    h.partner[pairKey(a[0], a[1])] = (h.partner[pairKey(a[0], a[1])] || 0) + 1;
    h.partner[pairKey(b[0], b[1])] = (h.partner[pairKey(b[0], b[1])] || 0) + 1;
    a.forEach((x) =>
      b.forEach((y) => {
        h.opponent[pairKey(x, y)] = (h.opponent[pairKey(x, y)] || 0) + 1;
      })
    );
    a.concat(b).forEach((id) => {
      h.games[id] = (h.games[id] || 0) + 1;
      h.last[id] = round;
    });
  }

  /* Cost of one 2v2 split: repeated partners are worst, repeated opponents next. */
  function groupCost(h, g) {
    const p1 = h.partner[pairKey(g[0], g[1])] || 0;
    const p2 = h.partner[pairKey(g[2], g[3])] || 0;
    let cost = 10 * (p1 * p1 + p2 * p2);
    [g[0], g[1]].forEach((x) =>
      [g[2], g[3]].forEach((y) => {
        cost += 3 * (h.opponent[pairKey(x, y)] || 0);
      })
    );
    return cost;
  }

  function arrangementCost(h, flat) {
    let cost = 0;
    for (let i = 0; i < flat.length; i += 4) cost += groupCost(h, flat.slice(i, i + 4));
    return cost;
  }

  /* Shuffle + hill-climb (swap any two players) to minimise repeats. */
  function bestArrangement(h, active, rng) {
    let best = null;
    let bestCost = Infinity;
    const restarts = 24;
    for (let attempt = 0; attempt < restarts && bestCost > 0; attempt++) {
      let cur = shuffle(active, rng);
      let cost = arrangementCost(h, cur);
      let improved = true;
      while (improved && cost > 0) {
        improved = false;
        for (let i = 0; i < cur.length - 1 && cost > 0; i++) {
          for (let j = i + 1; j < cur.length; j++) {
            if (Math.floor(i / 4) === Math.floor(j / 4) && ((i % 4 < 2) === (j % 4 < 2))) continue; // same team: no change
            const next = cur.slice();
            [next[i], next[j]] = [next[j], next[i]];
            const nextCost = arrangementCost(h, next);
            if (nextCost < cost) {
              cur = next;
              cost = nextCost;
              improved = true;
            }
          }
        }
      }
      if (cost < bestCost) {
        best = cur;
        bestCost = cost;
      }
    }
    return best;
  }

  function matchesFromArrangement(flat) {
    const matches = [];
    for (let i = 0; i < flat.length; i += 4) {
      matches.push({
        court: courtName(i / 4 + 1),
        teamA: [flat[i], flat[i + 1]],
        teamB: [flat[i + 2], flat[i + 3]]
      });
    }
    return matches;
  }

  /* ---------------- rotating partners ---------------- */

  function generateRotating(cfg) {
    const v = assertValid("rotating", cfg);
    const players = cfg.players.slice();
    const rng = makeRng(cfg.seed);
    const k = Math.min(cfg.courts, Math.floor(players.length / 4));
    const h = newHistory();
    players.forEach((id) => {
      h.games[id] = 0;
      h.byes[id] = 0;
      h.last[id] = 0;
    });

    const rounds = [];
    for (let r = 1; r <= cfg.rounds; r++) {
      // Fewest games first, then longest rest, then seeded tie-break: fair bye rotation.
      const tie = {};
      players.forEach((id) => (tie[id] = rng()));
      const order = players.slice().sort((a, b) => h.games[a] - h.games[b] || h.last[a] - h.last[b] || tie[a] - tie[b]);
      const active = order.slice(0, 4 * k);
      const byes = players.filter((id) => active.indexOf(id) < 0);
      byes.forEach((id) => (h.byes[id] += 1));
      const matches = matchesFromArrangement(bestArrangement(h, active, rng));
      matches.forEach((m) => addMatchToHistory(h, m, r));
      rounds.push({ round: r, matches, byes });
    }

    const warnings = v.warnings.slice();
    const stats = scoreSchedule({ rounds });
    if (stats.partnerRepeats > 0) {
      warnings.push("With " + players.length + " players and " + cfg.rounds + " rounds, some partners will repeat.");
    }
    return { format: "rotating", rounds, warnings };
  }

  /* ---------------- ladder run ---------------- */

  function historyFromResults(results) {
    const h = newHistory();
    const wins = {};
    const diff = {};
    (results || []).forEach((m) => {
      if (!m || (m.winner !== "A" && m.winner !== "B")) return;
      addMatchToHistory(h, { teamA: m.teamA || [], teamB: m.teamB || [] }, Number(m.round) || 0);
      const winners = m.winner === "A" ? m.teamA : m.teamB;
      winners.forEach((id) => (wins[id] = (wins[id] || 0) + 1));
      (m.games || []).forEach((g) => {
        const a = Number(g[0]) || 0;
        const b = Number(g[1]) || 0;
        (m.teamA || []).forEach((id) => (diff[id] = (diff[id] || 0) + a - b));
        (m.teamB || []).forEach((id) => (diff[id] = (diff[id] || 0) + b - a));
      });
    });
    return { h, wins, diff };
  }

  /* One ladder round. cfg.history = completed matches so far (each with a
     winner); cfg.ratings = optional { playerId: number } used to seed round 1
     and break ties. Stronger standings play on lower-numbered courts. */
  function generateLadderRound(cfg) {
    const v = assertValid("ladder", cfg);
    const players = cfg.players.slice();
    const rng = makeRng(cfg.seed);
    const ratings = cfg.ratings || {};
    const { h, wins, diff } = historyFromResults(cfg.history);
    const lastRound = (cfg.history || []).reduce((n, m) => Math.max(n, Number(m.round) || 0), 0);
    const round = lastRound + 1;
    const tie = {};
    players.forEach((id) => {
      tie[id] = rng();
      h.games[id] = h.games[id] || 0;
      h.last[id] = h.last[id] || 0;
    });

    const standing = (a, b) =>
      (wins[b] || 0) - (wins[a] || 0) ||
      (diff[b] || 0) - (diff[a] || 0) ||
      (Number(ratings[b]) || 0) - (Number(ratings[a]) || 0) ||
      tie[a] - tie[b];

    const k = Math.min(cfg.courts, Math.floor(players.length / 4));
    // Fairness first: players with the fewest games get a court; then by standing.
    const pool = players.slice().sort((a, b) => h.games[a] - h.games[b] || h.last[a] - h.last[b] || standing(a, b));
    const active = pool.slice(0, 4 * k).sort(standing);
    const byes = players.filter((id) => active.indexOf(id) < 0);

    const matches = [];
    for (let i = 0; i < active.length; i += 4) {
      const g = active.slice(i, i + 4);
      const splits = [
        [g[0], g[3], g[1], g[2]],
        [g[0], g[2], g[1], g[3]],
        [g[0], g[1], g[2], g[3]]
      ];
      let best = splits[0];
      let bestCost = groupCost(h, best);
      for (let s = 1; s < splits.length; s++) {
        const c = groupCost(h, splits[s]);
        if (c < bestCost) {
          best = splits[s];
          bestCost = c;
        }
      }
      matches.push({ court: courtName(i / 4 + 1), teamA: [best[0], best[1]], teamB: [best[2], best[3]] });
    }

    return { format: "ladder", rounds: [{ round, matches, byes }], warnings: v.warnings.slice() };
  }

  /* ---------------- dispatch + analysis ---------------- */

  function generate(format, cfg) {
    if (format === "singles") return generateSingles(cfg);
    if (format === "rotating") return generateRotating(cfg);
    if (format === "preset_teams") return generatePresetTeams(cfg);
    if (format === "ladder") return generateLadderRound(cfg);
    throw new Error("Choose a match format.");
  }

  /* Flat rows ready for persistence: no scores, no winner. */
  function toMatchRows(result) {
    const rows = [];
    ((result && result.rounds) || []).forEach((r) =>
      r.matches.forEach((m) => rows.push({ round: r.round, court: m.court, teamA: m.teamA.slice(), teamB: m.teamB.slice() }))
    );
    return rows;
  }

  /* Metrics used by tests and the preview warnings. */
  function scoreSchedule(result) {
    const h = newHistory();
    const byeCounts = {};
    let duplicateMatchups = 0;
    const seen = {};
    ((result && result.rounds) || []).forEach((r) => {
      r.matches.forEach((m) => {
        if (m.teamA.length === 2 && m.teamB.length === 2) addMatchToHistory(h, m, r.round);
        else m.teamA.concat(m.teamB).forEach((id) => (h.games[id] = (h.games[id] || 0) + 1));
        const key = m.teamA.slice().sort().join("+") + "~" + m.teamB.slice().sort().join("+");
        const rev = m.teamB.slice().sort().join("+") + "~" + m.teamA.slice().sort().join("+");
        if (seen[key] || seen[rev]) duplicateMatchups += 1;
        seen[key] = true;
      });
      r.byes.forEach((id) => (byeCounts[id] = (byeCounts[id] || 0) + 1));
    });
    const partnerRepeats = Object.values(h.partner).reduce((n, c) => n + Math.max(0, c - 1), 0);
    const opponentRepeats = Object.values(h.opponent).reduce((n, c) => n + Math.max(0, c - 1), 0);
    return { partnerRepeats, opponentRepeats, duplicateMatchups, gameCounts: h.games, byeCounts };
  }

  window.WeClubMatchGen = {
    FORMATS,
    LIMITS,
    MIN_PLAYERS,
    validateConfig,
    generate,
    generateSingles,
    generateRotating,
    generatePresetTeams,
    generateLadderRound,
    toMatchRows,
    scoreSchedule
  };
})();
