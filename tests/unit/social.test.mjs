import { describe, it, expect } from "vitest";
import { createApp } from "./helpers/app.mjs";

describe("demo friends", () => {
  it("starts with one friend and one incoming request", async () => {
    const app = createApp();
    const DB = app.window.DB;
    expect((await DB.listFriends()).map((p) => p.id)).toEqual(["p-2"]);
    const requests = await DB.listFriendRequests();
    expect(requests.map((r) => r.player.id)).toEqual(["p-1"]);
    app.close();
  });

  it("sends, cancels, accepts and removes friendships", async () => {
    const app = createApp();
    const DB = app.window.DB;
    expect(await DB.sendFriendRequest("p-3")).toBe("outgoing");
    expect((await DB.getRelationship("p-3")).friend).toBe("outgoing");
    await DB.removeFriend("p-3");
    expect((await DB.getRelationship("p-3")).friend).toBe("none");

    // Sending to someone who already asked you accepts it.
    expect((await DB.getRelationship("p-1")).friend).toBe("incoming");
    expect(await DB.sendFriendRequest("p-1")).toBe("friends");
    expect((await DB.listFriends()).map((p) => p.id).sort()).toEqual(["p-1", "p-2"]);

    await DB.removeFriend("p-1");
    expect((await DB.getRelationship("p-1")).friend).toBe("none");
    await expect(DB.sendFriendRequest("p-6")).rejects.toThrow(/another player/);
    app.close();
  });

  it("declining a request removes it", async () => {
    const app = createApp();
    const DB = app.window.DB;
    const [req] = await DB.listFriendRequests();
    await DB.respondFriendRequest(req.id, false);
    expect(await DB.listFriendRequests()).toEqual([]);
    app.close();
  });
});

describe("demo blocking and reports", () => {
  it("blocking hides the player, drops the friendship and can be undone", async () => {
    const app = createApp();
    const DB = app.window.DB;
    await DB.blockPlayer("p-2");
    expect((await DB.getRelationship("p-2")).blocked).toBe(true);
    expect((await DB.getRelationship("p-2")).friend).toBe("none");
    expect((await DB.listPlayers()).some((p) => p.id === "p-2")).toBe(false);
    expect((await DB.listBlocked()).map((p) => p.id)).toEqual(["p-2"]);
    await expect(DB.sendFriendRequest("p-2")).rejects.toThrow(/Unblock/);
    await DB.unblockPlayer("p-2");
    expect((await DB.listPlayers()).some((p) => p.id === "p-2")).toBe(true);
    expect(await DB.listBlocked()).toEqual([]);
    app.close();
  });

  it("validates report input", async () => {
    const app = createApp();
    const DB = app.window.DB;
    await expect(DB.reportTarget({ type: "nope", id: "p-1", reason: "Spam" })).rejects.toThrow(/Nothing to report/);
    await expect(DB.reportTarget({ type: "player", id: "p-1", reason: "bad" })).rejects.toThrow(/Choose a reason/);
    expect(await DB.reportTarget({ type: "player", id: "p-1", reason: "Spam", details: "x" })).toBe(true);
    app.close();
  });
});

describe("demo meet invites", () => {
  it("only allows inviting friends, once", async () => {
    const app = createApp();
    const DB = app.window.DB;
    await expect(DB.inviteToMeet("m-1", "p-3")).rejects.toThrow(/only invite friends/);
    expect(await DB.inviteToMeet("m-1", "p-2")).toBe(true);
    await expect(DB.inviteToMeet("m-1", "p-2")).rejects.toThrow(/already invited/);
    app.close();
  });
});

describe("demo player profiles", () => {
  it("builds another player's profile without Supabase", async () => {
    const app = createApp();
    const profile = await app.window.DB.getPlayerProfile("p-1");
    expect(profile.name).toBe("CK");
    expect(profile.sportsList.length).toBeGreaterThan(0);
    expect(await app.window.DB.getPlayerProfile("nope")).toBeNull();
    app.close();
  });
});

describe("direct thread identity", () => {
  it("shows the other participant, never the viewer", () => {
    const app = createApp();
    const { directThreadIdentity } = app.window.DB;
    const stored = { title: "Me Myself", avatarText: "MM", avatarColor: "#111111" };
    const id = directThreadIdentity(stored, { name: "Jhapet Tayo", initials: "JT", avatarColor: "#0f766e", avatarUrl: "https://x.test/a.png" });
    expect(id).toEqual({ title: "Jhapet Tayo", avatarText: "JT", avatarColor: "#0f766e", avatarUrl: "https://x.test/a.png" });
    // Supabase row shape.
    expect(directThreadIdentity(stored, { display_name: "Ann Lee", avatar_color: "#222222" })).toMatchObject({
      title: "Ann Lee", avatarText: "AL", avatarColor: "#222222"
    });
    // Unknown other player keeps the stored values.
    expect(directThreadIdentity(stored, null)).toMatchObject({ title: "Me Myself", avatarText: "MM" });
    app.close();
  });

  it("demo direct threads are titled with the other player", async () => {
    const app = createApp();
    const DB = app.window.DB;
    const threadId = await DB.ensureDirectThread("p-3");
    const thread = (await DB.listThreads()).find((t) => t.id === threadId);
    expect(thread.title).toBe("Jhapet Tayo");
    expect(thread.title).not.toMatch(/Swenth/);
    app.close();
  });
});
