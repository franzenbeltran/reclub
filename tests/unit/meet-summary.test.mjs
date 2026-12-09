import { describe, it, expect } from "vitest";
import { createApp } from "./helpers/app.mjs";

function summaryApp() {
  const app = createApp({ scripts: ["js/meet-summary.js"] });
  return { app, S: app.window.WeClubMeetSummary };
}

const MATCHES = [
  { id: "r1", round: 1, court: "Court 1", teamA: ["a", "b"], teamB: ["c", "d"], games: [[11, 8], [9, 11], [11, 7]], winner: "A" },
  { id: "r2", round: 1, court: "Court 2", teamA: ["a", "c"], teamB: ["b", "d"], games: [[11, 5], [11, 9]] },
  { id: "r3", round: 2, court: "Court 1", teamA: ["a", "d"], teamB: ["b", "c"], games: [[7, 11], [8, 11]], winner: "B" }
];

describe("isEnded", () => {
  it("uses the status or a past end time", () => {
    const { app, S } = summaryApp();
    expect(S.isEnded({ status: "Ended" })).toBe(true);
    expect(S.isEnded({ status: "ended" })).toBe(true);
    expect(S.isEnded({ status: "open" })).toBe(false);
    expect(S.isEnded({ status: "open", endsAt: "2020-01-01T00:00:00Z" })).toBe(true);
    expect(S.isEnded({ status: "open", endsAt: "2999-01-01T00:00:00Z" })).toBe(false);
    expect(S.isEnded(null)).toBe(false);
    app.close();
  });
});

describe("standings", () => {
  it("counts wins, losses and point difference, deriving a missing winner from games", () => {
    const { app, S } = summaryApp();
    const rows = Object.fromEntries(S.standings(MATCHES).map((r) => [r.id, r]));
    expect(S.matchWinner(MATCHES[1])).toBe("A");
    expect(rows.a).toMatchObject({ played: 3, wins: 2, losses: 1 });
    expect(rows.b).toMatchObject({ played: 3, wins: 2, losses: 1 });
    expect(rows.c).toMatchObject({ played: 3, wins: 2, losses: 1 });
    expect(rows.d).toMatchObject({ played: 3, wins: 0, losses: 3 });
    expect(rows.a.pointsFor).toBe(11 + 9 + 11 + 11 + 11 + 7 + 8);
    app.close();
  });

  it("ranks by wins then differential and shares ranks on ties", () => {
    const { app, S } = summaryApp();
    const rows = S.standings([
      { teamA: ["x"], teamB: ["y"], games: [[11, 5]], winner: "A" },
      { teamA: ["z"], teamB: ["w"], games: [[11, 5]], winner: "A" }
    ]);
    expect(rows.slice(0, 2).map((r) => r.rank)).toEqual([1, 1]);
    expect(rows.slice(2).map((r) => r.rank)).toEqual([3, 3]);
    app.close();
  });
});

describe("kudos tally and build", () => {
  it("tallies kudos per player with their top stat", () => {
    const { app, S } = summaryApp();
    const tally = S.kudosTally([
      { playerId: "a", stat: "serve" },
      { playerId: "a", stat: "serve" },
      { playerId: "a", stat: "driving" },
      { playerId: "b", stat: "volley" }
    ]);
    expect(tally[0]).toMatchObject({ playerId: "a", total: 3, top: { stat: "serve", count: 2 } });
    expect(tally[1]).toMatchObject({ playerId: "b", total: 1 });
    app.close();
  });

  it("builds totals, rounds and an MVP, and copes with an empty meet", () => {
    const { app, S } = summaryApp();
    const data = S.build({ participantIds: ["a", "b", "c", "d", "e"], matches: MATCHES }, [{ playerId: "a", stat: "serve" }]);
    expect(data.totals).toEqual({ players: 5, matches: 3, games: 7, kudos: 1 });
    expect(data.rounds.map((r) => [r.round, r.matches.length])).toEqual([[1, 2], [2, 1]]);
    expect(data.mvpId).toBe(data.standings[0].id);
    expect(["a", "b", "c"]).toContain(data.mvpId);
    const empty = S.build({}, null);
    expect(empty.totals).toEqual({ players: 0, matches: 0, games: 0, kudos: 0 });
    expect(empty.mvpId).toBeNull();
    app.close();
  });
});
