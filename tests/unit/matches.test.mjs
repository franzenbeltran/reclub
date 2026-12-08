import { describe, it, expect } from "vitest";
import { createApp, readStore, writeStore } from "./helpers/app.mjs";

describe("match results", () => {
  it("does not award Kudos automatically after a match is saved", async () => {
    const app = createApp();
    const meets = readStore(app, "meets", app.data.meets).map((m) => ({ ...m }));
    const meet = meets.find((m) => m.id === "m-1");
    meet.organizerId = "p-6";
    meet.status = "upcoming";
    meet.participantIds = ["p-6", "p-1", "p-2", "p-3", "p-4"];
    writeStore(app, "meets", meets);

    const before = readStore(app, "kudosLog", []);
    const match = await app.window.DB.addMatch("m-1", {
      round: 1,
      court: "Court 1",
      teamA: ["p-1", "p-2"],
      teamB: ["p-3", "p-4"],
      games: [[11, 7], [9, 11], [11, 8]]
    });

    expect(match.winner).toBe("A");
    expect(readStore(app, "meetMatches", {})["m-1"]).toHaveLength(1);
    expect(readStore(app, "kudosLog", [])).toEqual(before);
    app.close();
  });
});
