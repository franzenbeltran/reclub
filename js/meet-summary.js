/* =========================================================
   WeClub Web App - Ended meet recap helpers
   Pure functions (no DOM) used by the Meet Hub "Summary" tab and tests.
   ========================================================= */

(function () {
  "use strict";

  /* A meet is ended when its status says so, or its end time has passed. */
  function isEnded(meet, now) {
    if (!meet) return false;
    if (String(meet.status || "").trim().toLowerCase() === "ended") return true;
    const end = meet.endsAt ? new Date(meet.endsAt).getTime() : NaN;
    const ref = (now ? new Date(now) : new Date()).getTime();
    return Number.isFinite(end) && end < ref;
  }

  /* Kudos stay open for 24 hours after a meet ends (ends_at, or 3 hours after
     the start when no end time was set). Cancelled meets never allow kudos. */
  const KUDOS_WINDOW_MS = 24 * 60 * 60 * 1000;
  function kudosCloseAt(meet) {
    if (!meet) return NaN;
    let end = meet.endsAt ? new Date(meet.endsAt).getTime() : NaN;
    if (!Number.isFinite(end)) {
      const start = meet.startsAt ? new Date(meet.startsAt).getTime() : NaN;
      end = Number.isFinite(start) ? start + 3 * 60 * 60 * 1000 : NaN;
    }
    return Number.isFinite(end) ? end + KUDOS_WINDOW_MS : Infinity;
  }
  function kudosOpen(meet, now) {
    if (!meet) return false;
    const raw = String(meet.status || "").trim().toLowerCase();
    if (raw === "cancelled" || raw === "canceled") return false;
    const ref = (now ? new Date(now) : new Date()).getTime();
    return ref < kudosCloseAt(meet);
  }

  /* "cancelled" wins, then "ended" (status or end time), otherwise "open". */
  function meetStatus(meet, now) {
    if (!meet) return "open";
    const raw = String(meet.status || "").trim().toLowerCase();
    if (raw === "cancelled" || raw === "canceled") return "cancelled";
    return isEnded(meet, now) ? "ended" : "open";
  }

  const RIBBON_LABEL = { open: "Open", ended: "Ended", cancelled: "Cancelled" };

  /* The side ribbon: BLUE = open, RED = ended, RED OUTLINE = cancelled. */
  function ribbonHtml(meet, label) {
    const s = meetStatus(meet);
    return `<span class="meet-ribbon is-${s}">${label || RIBBON_LABEL[s]}</span>`;
  }

  /* Scheduled (unscored) matches are not results and never count in stats. */
  function isScored(match) {
    if (!match) return false;
    if (match.status && match.status !== "completed") return false;
    return match.winner === "A" || match.winner === "B" || (Array.isArray(match.games) && match.games.length > 0);
  }

  function gameWinner(game) {
    const a = Number(game && game[0]) || 0;
    const b = Number(game && game[1]) || 0;
    return a > b ? "A" : b > a ? "B" : "";
  }

  function matchWinner(match) {
    if (match && (match.winner === "A" || match.winner === "B")) return match.winner;
    const games = (match && match.games) || [];
    const a = games.filter((g) => gameWinner(g) === "A").length;
    const b = games.filter((g) => gameWinner(g) === "B").length;
    return a > b ? "A" : b > a ? "B" : "";
  }

  function emptyRow(id) {
    return { id, played: 0, wins: 0, losses: 0, gamesWon: 0, gamesLost: 0, pointsFor: 0, pointsAgainst: 0, diff: 0, rank: 0 };
  }

  /* Wins/losses and point differential per player, ranked. Players with equal
     wins and differential share a rank. */
  function standings(matches) {
    matches = (matches || []).filter(isScored);
    const rows = {};
    const row = (id) => (rows[id] = rows[id] || emptyRow(id));
    (matches || []).forEach((match) => {
      const winner = matchWinner(match);
      const games = match.games || [];
      [["A", match.teamA || []], ["B", match.teamB || []]].forEach(([side, ids]) => {
        ids.forEach((id) => {
          const r = row(id);
          r.played += 1;
          if (winner === side) r.wins += 1;
          else if (winner) r.losses += 1;
          games.forEach((g) => {
            const mine = Number(g[side === "A" ? 0 : 1]) || 0;
            const theirs = Number(g[side === "A" ? 1 : 0]) || 0;
            r.pointsFor += mine;
            r.pointsAgainst += theirs;
            if (mine > theirs) r.gamesWon += 1;
            else if (theirs > mine) r.gamesLost += 1;
          });
        });
      });
    });
    const list = Object.values(rows);
    list.forEach((r) => { r.diff = r.pointsFor - r.pointsAgainst; });
    list.sort((a, b) => b.wins - a.wins || b.diff - a.diff || a.losses - b.losses || String(a.id).localeCompare(String(b.id)));
    list.forEach((r, i) => {
      const prev = list[i - 1];
      r.rank = prev && prev.wins === r.wins && prev.diff === r.diff ? prev.rank : i + 1;
    });
    return list;
  }

  /* Kudos received per player: [{ playerId, total, byStat, top }]. */
  function kudosTally(kudosLog) {
    const by = {};
    (kudosLog || []).forEach((entry) => {
      if (!entry || !entry.playerId) return;
      const t = (by[entry.playerId] = by[entry.playerId] || { playerId: entry.playerId, total: 0, byStat: {} });
      t.total += 1;
      const stat = entry.stat || "all";
      t.byStat[stat] = (t.byStat[stat] || 0) + 1;
    });
    const list = Object.values(by);
    list.forEach((t) => {
      const top = Object.entries(t.byStat).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
      t.top = top ? { stat: top[0], count: top[1] } : null;
    });
    list.sort((a, b) => b.total - a.total || String(a.playerId).localeCompare(String(b.playerId)));
    return list;
  }

  function groupByRound(matches) {
    const rounds = {};
    (matches || []).filter(isScored).forEach((m) => {
      const key = Number(m.round) || 1;
      (rounds[key] = rounds[key] || []).push(m);
    });
    return Object.keys(rounds)
      .map(Number)
      .sort((a, b) => a - b)
      .map((round) => ({ round, matches: rounds[round] }));
  }

  /* Everything the Summary tab renders. */
  function build(meet, kudosLog) {
    const m = meet || {};
    const matches = (Array.isArray(m.matches) ? m.matches : []).filter(isScored);
    const table = standings(matches);
    const kudos = kudosTally(kudosLog);
    const roster = Array.isArray(m.participantIds) ? m.participantIds : [];
    const players = roster.length || table.length;
    const games = matches.reduce((n, x) => n + ((x.games || []).length), 0);
    return {
      totals: { players, matches: matches.length, games, kudos: (kudosLog || []).length },
      standings: table,
      mvpId: table.length && table[0].wins > 0 ? table[0].id : null,
      rounds: groupByRound(matches),
      kudos
    };
  }

  window.WeClubMeetSummary = { kudosCloseAt, kudosOpen, isEnded, meetStatus, ribbonHtml, isScored, matchWinner, standings, kudosTally, groupByRound, build };
})();
