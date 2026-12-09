import { describe, it, expect } from "vitest";
import { createApp, readStore, writeStore } from "./helpers/app.mjs";

function setup(overrides = {}) {
  const app = createApp({
    scripts: ["js/data.js", "js/url.js", "js/map-utils.js", "js/db.js", "js/notifications.js", "js/match-generator.js", "js/meet-summary.js"]
  });
  const meets = readStore(app, "meets", app.data.meets).map((m) => ({ ...m }));
  const meet = meets.find((m) => m.id === "m-1");
  Object.assign(meet, { organizerId: "p-6", status: "upcoming", participantIds: ["p-6", "p-1", "p-2", "p-3", "p-4", "p-5"] }, overrides);
  writeStore(app, "meets", meets);
  return { app, DB: app.window.DB };
}

const ROUND1 = [
  { round: 1, court: "Court 1", teamA: ["p-1", "p-2"], teamB: ["p-3", "p-4"] }
];
const ROUND2 = [
  { round: 2, court: "Court 1", teamA: ["p-1", "p-3"], teamB: ["p-2", "p-4"] }
];

const stored = (app) => readStore(app, "meetMatches", {})["m-1"] || [];

describe("DB.generateSchedule (demo)", () => {
  it("creates scheduled matches with no scores and records the schedule", async () => {
    const { app, DB } = setup();
    const res = await DB.generateSchedule("m-1", "rotating", { rounds: 1 }, ROUND1);
    expect(res).toMatchObject({ created: 1, removed: 0, duplicate: false });
    const [m] = stored(app);
    expect(m).toMatchObject({ status: "scheduled", source: "generated", winner: null, games: [], round: 1 });
    expect(m.scheduleId).toBe(res.scheduleId);
    expect(await DB.getSchedule("m-1")).toMatchObject({ id: res.scheduleId, format: "rotating" });
    app.close();
  });

  it("prevents duplicate schedules and is idempotent for the same id", async () => {
    const { app, DB } = setup();
    const first = await DB.generateSchedule("m-1", "rotating", {}, ROUND1, { scheduleId: "sch-x" });
    const again = await DB.generateSchedule("m-1", "rotating", {}, ROUND1, { scheduleId: "sch-x" });
    expect(again.duplicate).toBe(true);
    expect(stored(app)).toHaveLength(1);
    await expect(DB.generateSchedule("m-1", "rotating", {}, ROUND1, { scheduleId: "sch-y" })).rejects.toThrow(/already has a schedule/);
    expect(first.scheduleId).toBe("sch-x");
    app.close();
  });

  it("replace removes only unscored scheduled matches and keeps completed ones", async () => {
    const { app, DB } = setup();
    await DB.generateSchedule("m-1", "rotating", {}, ROUND1.concat(ROUND2));
    const round1 = stored(app).find((m) => m.round === 1);
    await DB.updateMatch("m-1", round1.id, {
      round: 1, court: "Court 1", teamA: ["p-1", "p-2"], teamB: ["p-3", "p-4"], games: [[11, 5]]
    });
    const res = await DB.generateSchedule("m-1", "rotating", {}, [
      { round: 2, court: "Court 2", teamA: ["p-1", "p-4"], teamB: ["p-2", "p-3"] }
    ], { mode: "replace" });
    expect(res).toMatchObject({ created: 1, removed: 1 });
    const list = stored(app);
    expect(list).toHaveLength(2);
    expect(list.find((m) => m.id === round1.id)).toMatchObject({ status: "completed", winner: "A", source: "generated" });
    expect(list.find((m) => m.round === 2).court).toBe("Court 2");
    app.close();
  });

  it("append needs the previous round scored and later round numbers", async () => {
    const { app, DB } = setup();
    await DB.generateSchedule("m-1", "ladder", {}, ROUND1);
    await expect(DB.generateSchedule("m-1", "ladder", {}, ROUND2, { mode: "append" })).rejects.toThrow(/Record every score/);
    const m = stored(app)[0];
    await DB.updateMatch("m-1", m.id, { round: 1, court: "Court 1", teamA: m.teamA, teamB: m.teamB, games: [[5, 11]] });
    await expect(DB.generateSchedule("m-1", "ladder", {}, ROUND1, { mode: "append" })).rejects.toThrow(/must come after round 1/);
    const res = await DB.generateSchedule("m-1", "ladder", {}, ROUND2, { mode: "append" });
    expect(res.created).toBe(1);
    expect(stored(app)).toHaveLength(2);
    app.close();
  });

  it("rejects non-organizers, cancelled meets, strangers, scores and double-booking", async () => {
    let t = setup({ organizerId: "p-1" });
    await expect(t.DB.generateSchedule("m-1", "singles", {}, ROUND1)).rejects.toThrow(/Only the organizer/);
    t.app.close();

    t = setup({ status: "cancelled" });
    await expect(t.DB.generateSchedule("m-1", "singles", {}, ROUND1)).rejects.toThrow(/cancelled/);
    t.app.close();

    t = setup();
    const { DB } = t;
    await expect(DB.generateSchedule("m-1", "singles", {}, [{ round: 1, court: "Court 1", teamA: ["p-1"], teamB: ["p-99"] }])).rejects.toThrow(/joined participants/);
    await expect(DB.generateSchedule("m-1", "singles", {}, [{ ...ROUND1[0], winner: "A" }])).rejects.toThrow(/scores or winners/);
    await expect(DB.generateSchedule("m-1", "singles", {}, [{ ...ROUND1[0], games: [[11, 3]] }])).rejects.toThrow(/scores or winners/);
    await expect(
      DB.generateSchedule("m-1", "singles", {}, [
        { round: 1, court: "Court 1", teamA: ["p-1"], teamB: ["p-2"] },
        { round: 1, court: "Court 2", teamA: ["p-1"], teamB: ["p-3"] }
      ])
    ).rejects.toThrow(/two matches in the same round/);
    await expect(DB.generateSchedule("m-1", "bogus", {}, ROUND1)).rejects.toThrow(/format/);
    await expect(DB.generateSchedule("m-1", "singles", {}, [])).rejects.toThrow(/between 1 and 400/);
    expect(stored(t.app)).toHaveLength(0);
    t.app.close();
  });

  it("works end to end with the generator output", async () => {
    const { app, DB } = setup();
    const G = app.window.WeClubMatchGen;
    const players = ["p-6", "p-1", "p-2", "p-3", "p-4", "p-5"];
    const result = G.generate("singles", { players, courts: 3 });
    const rows = G.toMatchRows(result);
    const res = await DB.generateSchedule("m-1", "singles", { courts: 3 }, rows);
    expect(res.created).toBe(15);
    expect(stored(app).every((m) => m.status === "scheduled" && m.winner === null)).toBe(true);
    app.close();
  });
});

describe("existing match flow stays compatible", () => {
  it("manual matches are completed/manual and scheduled ones complete on scoring", async () => {
    const { app, DB } = setup();
    const manual = await DB.addMatch("m-1", {
      round: 1, court: "Court 9", teamA: ["p-1", "p-2"], teamB: ["p-3", "p-4"], games: [[11, 7]]
    });
    expect(manual).toMatchObject({ status: "completed", source: "manual", winner: "A" });
    await DB.generateSchedule("m-1", "rotating", {}, ROUND2);
    const scheduled = stored(app).find((m) => m.status === "scheduled");
    expect(DB.isScoredMatch(scheduled)).toBe(false);
    const done = await DB.updateMatch("m-1", scheduled.id, {
      round: 2, court: "Court 1", teamA: scheduled.teamA, teamB: scheduled.teamB, games: [[8, 11], [9, 11]]
    });
    expect(done).toMatchObject({ status: "completed", winner: "B", source: "generated", scheduleId: scheduled.scheduleId });
    expect(DB.isScoredMatch(done)).toBe(true);
    app.close();
  });
});

describe("recap ignores scheduled matches", () => {
  it("only completed matches count in standings, totals and rounds", () => {
    const { app } = setup();
    const S = app.window.WeClubMeetSummary;
    const matches = [
      { id: "a", round: 1, teamA: ["x", "y"], teamB: ["z", "w"], games: [[11, 5]], winner: "A", status: "completed" },
      { id: "b", round: 2, teamA: ["x", "z"], teamB: ["y", "w"], games: [], winner: null, status: "scheduled" }
    ];
    const data = S.build({ participantIds: ["x", "y", "z", "w"], matches }, []);
    expect(data.totals).toMatchObject({ matches: 1, games: 1 });
    expect(data.rounds).toHaveLength(1);
    const x = data.standings.find((r) => r.id === "x");
    expect(x).toMatchObject({ played: 1, wins: 1 });
    expect(S.isScored(matches[1])).toBe(false);
    app.close();
  });
});

describe("match row mapping", () => {
  it("treats rows from before migration 0018 as completed manual matches", () => {
    const { app, DB } = setup();
    const legacy = DB.mapMatchRow(
      { id: "mt-1", round: 2, court: "Court 3", winner: "B", games: [[3, 11]] },
      [{ player_id: "a", team: "A" }, { player_id: "b", team: "B" }]
    );
    expect(legacy).toEqual({
      id: "mt-1", round: 2, court: "Court 3", winner: "B", games: [[3, 11]],
      status: "completed", source: "manual", scheduleId: null, teamA: ["a"], teamB: ["b"]
    });
    const scheduled = DB.mapMatchRow(
      { id: "mt-2", round: 1, court: "Court 1", winner: null, games: [], status: "scheduled", source: "generated", generation_id: "sch-1" },
      []
    );
    expect(scheduled).toMatchObject({ winner: null, status: "scheduled", source: "generated", scheduleId: "sch-1", teamA: [], teamB: [] });
    app.close();
  });
});
