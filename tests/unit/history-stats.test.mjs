import { describe, it, expect } from "vitest";
import { createApp, readStore, writeStore } from "./helpers/app.mjs";

function setup() {
  const app = createApp({
    scripts: ["js/data.js", "js/url.js", "js/map-utils.js", "js/db.js", "js/notifications.js", "js/meet-summary.js"]
  });
  const meets = readStore(app, "meets", app.data.meets).map((m) => ({ ...m }));
  return { app, DB: app.window.DB, S: app.window.WeClubMeetSummary, meets };
}

const base = { organizerId: "p-1", participantIds: ["p-6", "p-1"], status: "open" };
const PAST = new Date(Date.now() - 3600 * 1000).toISOString();

describe("my history and statistics", () => {
  it("includes a meet that just ended and counts it as played", async () => {
    const { app, DB, meets } = setup();
    Object.assign(meets.find((m) => m.id === "m-1"), { ...base, endsAt: PAST });
    writeStore(app, "meets", meets);
    const history = await DB.listMyMeetHistory();
    expect(history.map((m) => m.id)).toContain("m-1");
    const stats = await DB.getMyStats();
    expect(stats.meetsPlayed).toBe(history.length);
    expect(stats.meetsPlayed).toBeGreaterThan(0);
    app.close();
  });

  it("includes meets I organized even if I am not in the roster", async () => {
    const { app, DB, meets } = setup();
    Object.assign(meets.find((m) => m.id === "m-1"), { ...base, organizerId: "p-6", participantIds: ["p-1"], status: "ended" });
    writeStore(app, "meets", meets);
    expect((await DB.listMyMeetHistory()).map((m) => m.id)).toContain("m-1");
    app.close();
  });

  it("skips cancelled, upcoming and other people's ended meets", async () => {
    const { app, DB, meets } = setup();
    const m1 = meets.find((m) => m.id === "m-1");
    Object.assign(m1, { ...base, status: "cancelled", endsAt: PAST });
    writeStore(app, "meets", meets);
    expect((await DB.listMyMeetHistory()).map((m) => m.id)).not.toContain("m-1");

    Object.assign(m1, { ...base, status: "open", endsAt: new Date(Date.now() + 3600 * 1000).toISOString() });
    writeStore(app, "meets", meets);
    expect((await DB.listMyMeetHistory()).map((m) => m.id)).not.toContain("m-1");

    Object.assign(m1, { ...base, participantIds: ["p-1", "p-2"], status: "ended" });
    writeStore(app, "meets", meets);
    expect((await DB.listMyMeetHistory()).map((m) => m.id)).not.toContain("m-1");
    app.close();
  });

  it("counts my scored matches and wins", async () => {
    const { app, DB, meets } = setup();
    Object.assign(meets.find((m) => m.id === "m-1"), { ...base, status: "ended" });
    writeStore(app, "meets", meets);
    writeStore(app, "meetMatches", {
      "m-1": [
        { id: "a", winner: "A", games: [[11, 5]], status: "completed", teamA: ["p-6", "p-1"], teamB: ["p-2", "p-3"] },
        { id: "b", winner: "B", games: [[4, 11]], status: "completed", teamA: ["p-6", "p-2"], teamB: ["p-1", "p-3"] },
        { id: "c", winner: null, games: [], status: "scheduled", teamA: ["p-6", "p-1"], teamB: ["p-2", "p-3"] },
        { id: "d", winner: "A", games: [[11, 1]], status: "completed", teamA: ["p-1", "p-2"], teamB: ["p-3", "p-4"] }
      ]
    });
    const stats = await DB.getMyStats();
    expect(stats.matchesPlayed).toBeGreaterThanOrEqual(2);
    expect(stats.wins).toBeGreaterThanOrEqual(1);
    expect(stats.wins).toBeLessThan(stats.matchesPlayed + 1);
    app.close();
  });
});

describe("meet status ribbon", () => {
  it("is red for ended, blue for open and outlined red for cancelled", () => {
    const { app, S } = setup();
    expect(S.meetStatus({ status: "open", endsAt: PAST })).toBe("ended");
    expect(S.meetStatus({ status: "ended" })).toBe("ended");
    expect(S.meetStatus({ status: "open" })).toBe("open");
    expect(S.meetStatus({ status: "cancelled", endsAt: PAST })).toBe("cancelled");
    expect(S.ribbonHtml({ status: "ended" })).toContain("is-ended");
    expect(S.ribbonHtml({ status: "open" })).toContain("is-open");
    expect(S.ribbonHtml({ status: "canceled" })).toContain("is-cancelled");
    app.close();
  });

  it("discover keeps cancelled meets (they get a ribbon)", async () => {
    const { app, DB, meets } = setup();
    Object.assign(meets.find((m) => m.id === "m-1"), { status: "cancelled" });
    writeStore(app, "meets", meets);
    expect((await DB.listDiscoverMeets()).map((m) => m.id)).toContain("m-1");
    app.close();
  });
});
