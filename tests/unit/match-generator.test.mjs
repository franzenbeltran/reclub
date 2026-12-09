import { describe, it, expect } from "vitest";
import { createApp } from "./helpers/app.mjs";

function gen() {
  const app = createApp({ scripts: ["js/match-generator.js"] });
  return { app, G: app.window.WeClubMatchGen };
}

const ids = (n) => Array.from({ length: n }, (_, i) => "p" + (i + 1));

function assertStructure(result, cfg) {
  result.rounds.forEach((r) => {
    expect(r.matches.length).toBeLessThanOrEqual(cfg.courts);
    const seen = [];
    r.matches.forEach((m) => {
      m.teamA.concat(m.teamB).forEach((id) => seen.push(id));
      expect(m).not.toHaveProperty("winner");
      expect(m).not.toHaveProperty("games");
    });
    expect(new Set(seen).size).toBe(seen.length); // nobody plays twice in a round
    r.byes.forEach((id) => expect(seen).not.toContain(id));
    expect(seen.length + r.byes.length).toBe(cfg.players.length);
    expect(r.matches.map((m) => m.court)).toEqual(r.matches.map((_, i) => "Court " + (i + 1)));
  });
}

describe("validateConfig", () => {
  it("enforces format minimums, courts and rounds", () => {
    const { app, G } = gen();
    expect(G.validateConfig("nope", {}).ok).toBe(false);
    expect(G.validateConfig("singles", { players: ["a"], courts: 1 }).errors[0]).toMatch(/at least 2/);
    expect(G.validateConfig("rotating", { players: ids(3), courts: 1, rounds: 3 }).ok).toBe(false);
    expect(G.validateConfig("rotating", { players: ids(8), courts: 0, rounds: 3 }).errors.join()).toMatch(/Courts/);
    expect(G.validateConfig("rotating", { players: ids(8), courts: 2 }).errors.join()).toMatch(/rounds/);
    expect(G.validateConfig("rotating", { players: ids(8), courts: 2, rounds: 99 }).ok).toBe(false);
    expect(G.validateConfig("singles", { players: ["a", "a", "b"], courts: 1 }).errors.join()).toMatch(/more than once/);
    expect(G.validateConfig("rotating", { players: ids(8), courts: 2, rounds: 4 }).ok).toBe(true);
    app.close();
  });

  it("warns, but does not block, on byes and spare courts", () => {
    const { app, G } = gen();
    const v = G.validateConfig("rotating", { players: ids(6), courts: 3, rounds: 3 });
    expect(v.ok).toBe(true);
    expect(v.warnings.join()).toMatch(/bye/);
    expect(v.warnings.join()).toMatch(/more courts/);
    app.close();
  });

  it("rejects incomplete or invalid preset teams", () => {
    const { app, G } = gen();
    const base = { players: ids(6), courts: 1 };
    expect(G.validateConfig("preset_teams", { ...base, teams: [["p1", "p2"]] }).errors.join()).toMatch(/at least 2 teams/);
    expect(G.validateConfig("preset_teams", { ...base, teams: [["p1", "p2"], ["p3"], ["p4", "p5"]] }).errors.join()).toMatch(/same number/);
    expect(G.validateConfig("preset_teams", { ...base, teams: [["p1", "p2"], ["p2", "p3"], ["p4", "p5"]] }).errors.join()).toMatch(/more than one team/);
    expect(G.validateConfig("preset_teams", { ...base, teams: [["p1", "p2"], ["p3", "p4"]] }).errors.join()).toMatch(/assigned/);
    expect(G.validateConfig("preset_teams", { ...base, teams: [["p1", "p2"], ["p3", "p4"], ["p5", "x"]] }).errors.join()).toMatch(/not selected/);
    expect(G.validateConfig("preset_teams", { ...base, teams: [["p1", "p2"], ["p3", "p4"], ["p5", "p6"]] }).ok).toBe(true);
    app.close();
  });

  it("blocks a ladder round while the previous round has unscored matches", () => {
    const { app, G } = gen();
    const history = [{ round: 1, teamA: ["p1", "p2"], teamB: ["p3", "p4"], winner: null }];
    const v = G.validateConfig("ladder", { players: ids(4), courts: 1, history });
    expect(v.ok).toBe(false);
    expect(v.errors[0]).toMatch(/previous round/);
    app.close();
  });
});

describe("singles round-robin", () => {
  it("meets every pair exactly once for n = 2..16 and respects courts", () => {
    const { app, G } = gen();
    for (let n = 2; n <= 16; n++) {
      [1, 2, 3, 8].forEach((courts) => {
        const cfg = { players: ids(n), courts };
        const res = G.generateSingles(cfg);
        assertStructure(res, cfg);
        const stats = G.scoreSchedule(res);
        expect(stats.duplicateMatchups).toBe(0);
        expect(G.toMatchRows(res).length).toBe((n * (n - 1)) / 2);
      });
    }
    app.close();
  });

  it("truncates rounds with a warning", () => {
    const { app, G } = gen();
    const cut = G.generateSingles({ players: ids(5), courts: 2, rounds: 2 });
    expect(cut.rounds).toHaveLength(2);
    expect(cut.warnings.join()).toMatch(/not every pair/);
    app.close();
  });
});

describe("rotating partners", () => {
  it("never double-books, balances games and byes, and has no scores", () => {
    const { app, G } = gen();
    for (let n = 4; n <= 16; n++) {
      [1, 2, 4].forEach((courts) => {
        const cfg = { players: ids(n), courts, rounds: 6, seed: "t" + n };
        const res = G.generateRotating(cfg);
        expect(res.rounds).toHaveLength(6);
        assertStructure(res, cfg);
        const stats = G.scoreSchedule(res);
        const games = ids(n).map((id) => stats.gameCounts[id] || 0);
        expect(Math.max(...games) - Math.min(...games)).toBeLessThanOrEqual(1);
        const byes = ids(n).map((id) => stats.byeCounts[id] || 0);
        expect(Math.max(...byes) - Math.min(...byes)).toBeLessThanOrEqual(1);
      });
    }
    app.close();
  });

  it("avoids repeated partners when it can and is deterministic per seed", () => {
    const { app, G } = gen();
    const cfg = { players: ids(8), courts: 2, rounds: 4, seed: 7 };
    const a = G.generateRotating(cfg);
    const b = G.generateRotating(cfg);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(G.scoreSchedule(a).partnerRepeats).toBe(0);
    const c = G.generateRotating({ ...cfg, seed: 8 });
    expect(JSON.stringify(c)).not.toBe(JSON.stringify(a));
    app.close();
  });

  it("warns when repeats are unavoidable", () => {
    const { app, G } = gen();
    const res = G.generateRotating({ players: ids(4), courts: 1, rounds: 6, seed: 1 });
    expect(res.warnings.join()).toMatch(/partners will repeat/);
    app.close();
  });
});

describe("preset teams", () => {
  it("plays every team pair once and keeps teams together", () => {
    const { app, G } = gen();
    const teams = [["p1", "p2"], ["p3", "p4"], ["p5", "p6"], ["p7", "p8"]];
    const cfg = { players: ids(8), courts: 2, teams };
    const res = G.generatePresetTeams(cfg);
    assertStructure(res, cfg);
    const rows = G.toMatchRows(res);
    expect(rows).toHaveLength(6);
    const asKey = (t) => t.slice().sort().join("+");
    const valid = new Set(teams.map(asKey));
    rows.forEach((m) => {
      expect(valid.has(asKey(m.teamA))).toBe(true);
      expect(valid.has(asKey(m.teamB))).toBe(true);
    });
    expect(G.scoreSchedule(res).duplicateMatchups).toBe(0);
    app.close();
  });

  it("gives an odd number of teams a rotating bye", () => {
    const { app, G } = gen();
    const cfg = { players: ids(6), courts: 1, teams: [["p1", "p2"], ["p3", "p4"], ["p5", "p6"]] };
    const res = G.generatePresetTeams(cfg);
    expect(res.rounds).toHaveLength(3);
    res.rounds.forEach((r) => expect(r.byes).toHaveLength(2));
    expect(res.warnings.join()).toMatch(/odd number of teams/);
    app.close();
  });
});

describe("ladder run", () => {
  const ratings = { p1: 5, p2: 4, p3: 3, p4: 2, p5: 1, p6: 0.5, p7: 0.2, p8: 0.1 };

  it("seeds round 1 by rating, strongest on Court 1", () => {
    const { app, G } = gen();
    const res = G.generateLadderRound({ players: ids(8), courts: 2, ratings });
    expect(res.rounds).toHaveLength(1);
    expect(res.rounds[0].round).toBe(1);
    const c1 = res.rounds[0].matches[0].teamA.concat(res.rounds[0].matches[0].teamB).sort();
    expect(c1).toEqual(["p1", "p2", "p3", "p4"]);
    app.close();
  });

  it("uses results: winners stay up and partners do not repeat", () => {
    const { app, G } = gen();
    const r1 = G.generateLadderRound({ players: ids(8), courts: 2, ratings }).rounds[0];
    const history = r1.matches.map((m) => ({ round: 1, teamA: m.teamA, teamB: m.teamB, winner: "B", games: [[5, 11]] }));
    const r2 = G.generateLadderRound({ players: ids(8), courts: 2, ratings, history }).rounds[0];
    expect(r2.round).toBe(2);
    expect(G.scoreSchedule({ rounds: [r1, r2] }).partnerRepeats).toBe(0);
    const topCourt = r2.matches[0].teamA.concat(r2.matches[0].teamB);
    history[0].teamB.forEach((w) => expect(topCourt).toContain(w));
    expect(JSON.stringify(r2)).not.toMatch(/"winner"/);
    app.close();
  });

  it("rotates byes and rejects unscored history", () => {
    const { app, G } = gen();
    const res = G.generateLadderRound({ players: ids(6), courts: 2, ratings });
    expect(res.rounds[0].byes).toHaveLength(2);
    const prior = res.rounds[0].matches.map((m) => ({ round: 1, teamA: m.teamA, teamB: m.teamB, winner: "A", games: [[11, 4]] }));
    const next = G.generateLadderRound({ players: ids(6), courts: 2, ratings, history: prior }).rounds[0];
    res.rounds[0].byes.forEach((id) => expect(next.byes).not.toContain(id));
    expect(() =>
      G.generateLadderRound({ players: ids(6), courts: 2, history: [{ round: 1, teamA: ["p1", "p2"], teamB: ["p3", "p4"] }] })
    ).toThrow(/previous round/);
    app.close();
  });
});

describe("generate dispatch", () => {
  it("throws the first validation error for bad input", () => {
    const { app, G } = gen();
    expect(() => G.generate("singles", { players: ["a"], courts: 1 })).toThrow(/at least 2/);
    expect(() => G.generate("bogus", {})).toThrow(/format/);
    expect(G.generate("singles", { players: ids(4), courts: 2 }).format).toBe("singles");
    app.close();
  });
});
