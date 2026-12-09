import { describe, it, expect } from "vitest";
import { createApp, readStore, writeStore } from "./helpers/app.mjs";

function setup() {
  const app = createApp();
  seedMeets(app);
  return { app, DB: app.window.DB };
}

const future = () => new Date(Date.now() + 48 * 3600 * 1000).toISOString();

function seedMeets(app) {
  const base = { status: "open", source: "discover", joined: 3, max: 8, startsAt: future(), endsAt: new Date(Date.now() + 50 * 3600 * 1000).toISOString(), dateId: "d1", club: "Test", location: "Court", time: "6pm", timeGroup: "6pm", distance: "0km", fee: 0, organizerId: "p-1", isWaitlisted: false };
  const meets = readStore(app, "meets", null) || [];
  const mine = (id, extra) => ({ ...base, id, title: id, isJoined: true, participantIds: ["p-6", "p-1", "p-2"], payments: {}, ...extra });
  meets.push(mine("m-t1"), mine("m-t2"), { ...base, id: "m-t3", title: "m-t3", isJoined: false, participantIds: ["p-1", "p-2", "p-3"] });
  writeStore(app, "meets", meets);
}

describe("kudos per giver, per meet (demo)", () => {
  it("lets me give and undo my own kudos, and totals stack on the profile", async () => {
    const { app, DB } = setup();
    const meets = await DB.listDiscoverMeets();
    const meet = meets.find((m) => m.id === "m-t1");
    expect(meet, "a joined open meet").toBeTruthy();
    const target = meet.participantIds.find((id) => id !== "p-6");
    const before = (await DB.getPlayerProfile(target)).kudos.serve || 0;
    await DB.toggleKudos(meet.id, target, "serve");
    expect((await DB.getPlayerProfile(target)).kudos.serve).toBe(before + 1);
    expect((await DB.getKudosForMeet(meet.id)).filter((k) => k.playerId === target && k.by === "p-6")).toHaveLength(1);
    await DB.toggleKudos(meet.id, target, "serve");
    expect((await DB.getPlayerProfile(target)).kudos.serve).toBe(before);
    app.close();
  });

  it("another giver's kudos does not block mine or get undone by me", async () => {
    const { app, DB } = setup();
    const meets = await DB.listDiscoverMeets();
    const meet = meets.find((m) => m.id === "m-t1");
    const target = meet.participantIds.find((id) => id !== "p-6");
    const other = meet.participantIds.find((id) => id !== "p-6" && id !== target);
    const log = readStore(app, "kudosLog");
    log.push({ meetId: meet.id, playerId: target, stat: "dinking", by: other, at: new Date().toISOString() });
    writeStore(app, "kudosLog", log);

    await DB.toggleKudos(meet.id, target, "dinking");
    let rows = (await DB.getKudosForMeet(meet.id)).filter((k) => k.playerId === target && k.stat === "dinking");
    expect(rows.map((r) => r.by).sort()).toEqual([other, "p-6"].sort());
    await DB.toggleKudos(meet.id, target, "dinking");
    rows = (await DB.getKudosForMeet(meet.id)).filter((k) => k.playerId === target && k.stat === "dinking");
    expect(rows.map((r) => r.by)).toEqual([other]);
    app.close();
  });

  it("kudos stay inside their meet: the same pair can give again in another meet", async () => {
    const { app, DB } = setup();
    const target = "p-1";
    const ids = ["m-t1", "m-t2"];
    const before = (await DB.getPlayerProfile(target)).kudos.volley || 0;
    await DB.toggleKudos(ids[0], target, "volley");
    expect((await DB.getKudosForMeet(ids[1])).filter((k) => k.by === "p-6" && k.playerId === target)).toHaveLength(0);
    await DB.toggleKudos(ids[1], target, "volley");
    expect((await DB.getPlayerProfile(target)).kudos.volley).toBe(before + 2);
    app.close();
  });

  it("rejects givers who are not in the meet, ended meets and self kudos", async () => {
    const { app, DB } = setup();
    const meets = await DB.listDiscoverMeets();
    const notIn = meets.find((m) => m.id === "m-t3");
    if (notIn) await expect(DB.toggleKudos(notIn.id, notIn.participantIds[0], "serve")).rejects.toThrow(/Join this meet/);
    await expect(DB.toggleKudos("m-x", "p-6", "serve")).rejects.toThrow();

    const mine = meets.find((m) => m.id === "m-t2");
    await expect(DB.toggleKudos(mine.id, "p-6", "serve")).rejects.toThrow(/yourself/);

    await DB.listDiscoverMeets();
    const all = readStore(app, "meets", null);
    expect(all).toBeTruthy();
    all.find((m) => m.id === mine.id).status = "ended";
    writeStore(app, "meets", all);
    const other = (mine.participantIds || []).find((id) => id !== "p-6");
    // Ended 1 hour ago: still inside the 24h window.
    const stored = readStore(app, "meets", null);
    stored.find((m) => m.id === mine.id).endsAt = new Date(Date.now() - 3600 * 1000).toISOString();
    writeStore(app, "meets", stored);
    await DB.toggleKudos(mine.id, other, "serve");
    expect((await DB.getKudosForMeet(mine.id)).some((k) => k.playerId === other && k.by === "p-6")).toBe(true);

    // Ended 25 hours ago: closed.
    const old = readStore(app, "meets", null);
    old.find((m) => m.id === mine.id).endsAt = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
    writeStore(app, "meets", old);
    await expect(DB.toggleKudos(mine.id, other, "serve")).rejects.toThrow(/24-hour/);
    app.close();
  });
});

describe("kudosOpen window", () => {
  it("is open until 24h after the end and never for cancelled meets", () => {
    const app = createApp({ scripts: ["js/meet-summary.js"] });
    const S = app.window.WeClubMeetSummary;
    const end = Date.parse("2026-01-01T12:00:00Z");
    const meet = { status: "ended", endsAt: new Date(end).toISOString() };
    expect(S.kudosOpen(meet, end + 23 * 3600e3 + 59 * 60e3)).toBe(true);
    expect(S.kudosOpen(meet, end + 24 * 3600e3 + 60e3)).toBe(false);
    expect(S.kudosOpen({ status: "cancelled", endsAt: meet.endsAt }, end + 1000)).toBe(false);
    const noEnd = { status: "ended", startsAt: new Date(end).toISOString() };
    expect(S.kudosOpen(noEnd, end + 26 * 3600e3)).toBe(true);
    expect(S.kudosOpen(noEnd, end + 28 * 3600e3)).toBe(false);
    app.close();
  });
});

describe("Home order", () => {
  it("puts the meet I joined or created last first", async () => {
    const { app, DB } = setup();
    const meets = await DB.listDiscoverMeets();
    const open = meets.find((m) => m.id === "m-t3");
    await DB.joinMeet(open.id);
    const joined = (await DB.listDiscoverMeets()).filter((m) => m.isJoined);
    const sorted = [...joined].sort((a, b) => (Date.parse(b.activityAt || "") || 0) - (Date.parse(a.activityAt || "") || 0));
    expect(sorted[0].id).toBe(open.id);
    app.close();
  });
});
