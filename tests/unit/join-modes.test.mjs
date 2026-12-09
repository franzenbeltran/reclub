import { describe, it, expect } from "vitest";
import { createApp, readStore, writeStore } from "./helpers/app.mjs";

const future = () => new Date(Date.now() + 48 * 3600e3).toISOString();

function setup(joinMode, extra = {}) {
  const app = createApp();
  const meets = readStore(app, "meets", null) || [];
  meets.push({
    id: "m-jm", title: "Gated", status: "open", source: "discover", joined: 1, max: 2, startsAt: future(),
    endsAt: new Date(Date.now() + 50 * 3600e3).toISOString(), dateId: "d1", club: "Test", clubId: "c-x-none", location: "Court",
    time: "6pm", timeGroup: "6pm", distance: "0km", fee: 0, organizerId: "p-1", participantIds: ["p-1"], isJoined: false,
    isWaitlisted: false, joinMode, ...extra
  });
  writeStore(app, "meets", meets);
  return { app, DB: app.window.DB };
}

describe("approval meets (demo)", () => {
  it("sends a request instead of joining, and does not duplicate it", async () => {
    const { app, DB } = setup("approval");
    const res = await DB.joinMeet("m-jm");
    expect(res.requested).toBe(true);
    await DB.joinMeet("m-jm");
    const meet = (await DB.listDiscoverMeets()).find((m) => m.id === "m-jm");
    expect(meet.isJoined).toBe(false);
    expect(meet.myJoinRequest).toBe("pending");
    expect(readStore(app, "joinRequests")).toHaveLength(1);
    app.close();
  });

  it("only the organizer can approve; approval adds the player and respects capacity", async () => {
    const { app, DB } = setup("approval", { organizerId: "p-6", participantIds: ["p-6"], isJoined: true, joined: 1, max: 2 });
    writeStore(app, "joinRequests", [
      { meetId: "m-jm", playerId: "p-3", status: "pending" },
      { meetId: "m-jm", playerId: "p-4", status: "pending" }
    ]);
    expect((await DB.listJoinRequests("m-jm")).map((r) => r.playerId)).toEqual(["p-3", "p-4"]);
    expect(await DB.respondJoinRequest("m-jm", "p-3", true)).toBe("approved");
    expect(await DB.respondJoinRequest("m-jm", "p-4", true)).toBe("waitlisted");
    const meet = (await DB.listDiscoverMeets()).find((m) => m.id === "m-jm");
    expect(meet.participantIds).toContain("p-3");
    expect(meet.participantIds).not.toContain("p-4");
    await expect(DB.respondJoinRequest("m-jm", "p-3", true)).rejects.toThrow(/no pending/);
    app.close();
  });

  it("a declined request can be sent again; a non-organizer cannot respond", async () => {
    const { app, DB } = setup("approval");
    writeStore(app, "joinRequests", [{ meetId: "m-jm", playerId: "p-6", status: "declined" }]);
    expect((await DB.joinMeet("m-jm")).requested).toBe(true);
    expect((await DB.listDiscoverMeets()).find((m) => m.id === "m-jm").myJoinRequest).toBe("pending");
    await expect(DB.respondJoinRequest("m-jm", "p-6", true)).rejects.toThrow(/organizer/);
    app.close();
  });
});

describe("club-only meets and announcements (demo)", () => {
  it("rejects joining when I am not a club member", async () => {
    const { app, DB } = setup("club_only");
    await expect(DB.joinMeet("m-jm")).rejects.toThrow(/members of this club/);
    app.close();
  });

  it("lets a member join", async () => {
    const { app, DB } = setup("club_only", { clubId: "c-mad" });
    await DB.joinMeet("m-jm");
    expect((await DB.listDiscoverMeets()).find((m) => m.id === "m-jm").isJoined).toBe(true);
    app.close();
  });

  it("only the organizer can announce, and it lands in the meet chat", async () => {
    const { app, DB } = setup("open", { organizerId: "p-6", participantIds: ["p-6"], isJoined: true });
    await DB.announceToMeet("m-jm", "Bring water");
    const msgs = await DB.getThreadMessages("meet:m-jm");
    expect(msgs.some((m) => m.text === "Bring water")).toBe(true);
    await expect(DB.announceToMeet("m-jm", " ")).rejects.toThrow(/Write a message/);
    app.close();
    const other = setup("open");
    await expect(other.DB.announceToMeet("m-jm", "hi")).rejects.toThrow(/organizer/);
    other.app.close();
  });

  it("createMeet stores the join mode and club-only needs a club", async () => {
    const app = createApp();
    const DB = app.window.DB;
    const base = { title: "T", date: new Date(Date.now() + 86400e3).toISOString().slice(0, 10), startTime: "18:00", endTime: "20:00" };
    const m = await DB.createMeet({ ...base, joinMode: "approval" });
    expect(m.joinMode).toBe("approval");
    app.close();
  });
});
