import { describe, it, expect } from "vitest";
import { createApp, readStore, writeStore } from "./helpers/app.mjs";

describe("notification helper module", () => {
  it("builds the documented deep links", () => {
    const app = createApp();
    const n = app.window.ReclubNotifications;
    expect(n.destination({ linkPage: "discover.html", linkId: "m-1" })).toBe("discover.html?meet=m-1");
    expect(n.destination({ linkPage: "feed.html", linkId: "post-2" })).toBe("feed.html?post=post-2");
    expect(n.destination({ linkPage: "inbox.html", linkId: "t-6" })).toBe("inbox.html?thread=t-6");
    expect(n.destination({ linkPage: "club.html", linkId: "c-mad" })).toBe("club.html?id=c-mad");
    expect(n.destination({ linkPage: "players.html", linkId: "" })).toBe("players.html");
    app.close();
  });

  it("escapes notification content before rendering", () => {
    const app = createApp();
    const html = app.window.ReclubNotifications.renderList([
      { id: "n-x", type: "system", title: "<img src=x onerror=alert(1)>", body: "<b>hi</b>", isRead: false, createdAt: new Date().toISOString() }
    ]);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
    expect(html).toContain("&lt;b&gt;hi&lt;/b&gt;");
    app.close();
  });
});

describe("demo notification state", () => {
  it("counts, marks, and clears read notifications", async () => {
    const app = createApp();
    expect(await app.window.DB.countUnreadNotifications()).toBe(5);

    await app.window.DB.markNotificationRead("n-1");
    expect(await app.window.DB.countUnreadNotifications()).toBe(4);

    await app.window.DB.markAllNotificationsRead();
    expect(await app.window.DB.countUnreadNotifications()).toBe(0);
    expect((await app.window.DB.listNotifications(50)).every((n) => n.isRead)).toBe(true);

    const removed = await app.window.DB.clearReadNotifications();
    expect(removed).toBe(5);
    expect(await app.window.DB.listNotifications(50)).toHaveLength(0);
    app.close();
  });

  it("notifies the organizer, not the joining player", async () => {
    const app = createApp();
    const meets = readStore(app, "meets", app.data.meets).map((m) => ({ ...m }));
    const target = meets.find((m) => m.id === "m-1");
    target.organizerId = "p-3";
    writeStore(app, "meets", meets);

    await app.window.DB.joinMeet("m-1");
    const afterJoin = readStore(app, "notifications", []).filter((n) => n.type === "participant_join");
    expect(afterJoin).toHaveLength(1);
    expect(afterJoin[0].playerId).toBe("p-3");
    expect(afterJoin[0].linkId).toBe("m-1");
    expect(afterJoin[0].playerId).not.toBe("p-6");

    await app.window.DB.joinMeet("m-1");
    const afterLeave = readStore(app, "notifications", []).filter((n) => n.type === "participant_leave");
    expect(afterLeave).toHaveLength(1);
    expect(afterLeave[0].playerId).toBe("p-3");
    app.close();
  });

  it("notifies club members about an announcement but never the author", async () => {
    const app = createApp();
    await app.window.DB.createFeedPost({
      id: "post-announce-test",
      authorId: "p-6",
      clubId: "c-mad",
      club: "Mad Lads Pickleball",
      clubBadge: "MAD",
      author: "Swenth",
      time: "Just now",
      isAnnouncement: true,
      title: "Court change",
      body: "Tonight moves to Court 2.",
      rsvpLink: "",
      embeddedMeet: null,
      reacted: false,
      reactCount: 0,
      comments: []
    });

    const announcements = readStore(app, "notifications", []).filter((n) => n.type === "club_announcement");
    expect(announcements.length).toBeGreaterThan(0);
    expect(announcements.every((n) => n.playerId !== "p-6")).toBe(true);
    expect(announcements.every((n) => n.linkPage === "feed.html")).toBe(true);
    expect(announcements.every((n) => n.linkId === "post-announce-test")).toBe(true);
    app.close();
  });
});
