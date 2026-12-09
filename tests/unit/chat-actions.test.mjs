import { describe, it, expect } from "vitest";
import { createApp } from "./helpers/app.mjs";

function setup() {
  const app = createApp({
    scripts: ["js/icons.js", "js/data.js", "js/url.js", "js/map-utils.js", "js/db.js", "js/notifications.js", "js/chat-ui.js", "js/chat-actions.js"]
  });
  return { app, DB: app.window.DB, A: app.window.WeClubChatActions, W: app.window };
}

async function firstThread(DB) {
  const threads = await DB.listThreads();
  const t = threads.find((x) => (x.messages || []).length) || threads[0];
  return t;
}

describe("message reactions and removing (demo)", () => {
  it("gives seeded messages stable ids", async () => {
    const { app, DB } = setup();
    const t = await firstThread(DB);
    const a = await DB.getThreadMessages(t.id);
    const b = await DB.getThreadMessages(t.id);
    expect(a.length).toBeGreaterThan(0);
    expect(a.every((m) => m.id)).toBe(true);
    expect(a.map((m) => m.id)).toEqual(b.map((m) => m.id));
    app.close();
  });

  it("reacts, switches and removes a reaction", async () => {
    const { app, DB } = setup();
    const t = await firstThread(DB);
    const [m] = await DB.getThreadMessages(t.id);
    await DB.reactToMessage(t.id, m.id, "love");
    let cur = (await DB.getThreadMessages(t.id)).find((x) => x.id === m.id);
    expect(cur.reactions.love).toEqual(["p-6"]);
    await DB.reactToMessage(t.id, m.id, "wow");
    cur = (await DB.getThreadMessages(t.id)).find((x) => x.id === m.id);
    expect(cur.reactions).toEqual({ wow: ["p-6"] });
    await DB.reactToMessage(t.id, m.id, null);
    cur = (await DB.getThreadMessages(t.id)).find((x) => x.id === m.id);
    expect(cur.reactions).toEqual({});
    await expect(DB.reactToMessage(t.id, m.id, "nope")).rejects.toThrow(/Unknown/);
    app.close();
  });

  it("removes a message for me only", async () => {
    const { app, DB } = setup();
    const t = await firstThread(DB);
    const before = await DB.getThreadMessages(t.id);
    await DB.deleteMessageForMe(t.id, before[0].id);
    const after = await DB.getThreadMessages(t.id);
    expect(after.length).toBe(before.length - 1);
    expect(after.find((m) => m.id === before[0].id)).toBeUndefined();
    app.close();
  });

  it("removes my own message for everyone, but not someone else's", async () => {
    const { app, DB } = setup();
    const t = await firstThread(DB);
    await DB.sendThreadMessage(t.id, "oops wrong chat");
    const msgs = await DB.getThreadMessages(t.id);
    const mine = msgs[msgs.length - 1];
    expect(mine.sender).toBe("outgoing");
    await DB.deleteMessageForEveryone(t.id, mine.id);
    const after = (await DB.getThreadMessages(t.id)).find((m) => m.id === mine.id);
    expect(after).toMatchObject({ deleted: true, text: "" });

    const other = msgs.find((m) => m.sender === "incoming");
    if (other) await expect(DB.deleteMessageForEveryone(t.id, other.id)).rejects.toThrow(/your own/);
    await expect(DB.reactToMessage(t.id, mine.id, "like")).rejects.toThrow(/removed/);
    app.close();
  });

  it("meet chats without a thread use the meet: bucket", async () => {
    const { app, DB } = setup();
    expect(await DB.getThreadMessages("meet:m-1")).toEqual([]);
    app.close();
  });
});

describe("chat message rows", () => {
  it("renders reaction chips, an actions button and removed bubbles", () => {
    const { app, A } = setup();
    const html = A.rowHtml(
      { id: "x1", sender: "incoming", senderId: "p-2", text: "hi <b>", reactions: { like: ["p-6", "p-2"], love: ["p-2"] }, first: true, last: true },
      { meId: "p-6" }
    );
    expect(html).toContain('data-msg-id="x1"');
    expect(html).toContain("data-msg-more");
    expect(html).toContain("is-mine");
    expect(html).not.toContain("<b>");
    expect(html).toContain(">2<");

    const removed = A.rowHtml({ id: "x2", sender: "outgoing", text: "", deleted: true, reactions: {}, first: true, last: true }, {});
    expect(removed).toContain("is-removed");
    expect(removed).not.toContain("data-msg-more");
    app.close();
  });
});

describe("mute and archive (demo)", () => {
  it("sets the flags per conversation and archiving returns on my own message", async () => {
    const { app, DB } = setup();
    const t = (await DB.listThreads())[0];
    await DB.setThreadMuted(t.id, true);
    await DB.setThreadArchived(t.id, true);
    let cur = (await DB.listThreads()).find((x) => x.id === t.id);
    expect(cur).toMatchObject({ muted: true, archived: true });

    await DB.setThreadMuted(t.id, false);
    await DB.sendThreadMessage(t.id, "back again");
    cur = (await DB.listThreads()).find((x) => x.id === t.id);
    expect(cur).toMatchObject({ muted: false, archived: false });
    await expect(DB.setThreadMuted("nope", true)).rejects.toThrow(/not found/);
    app.close();
  });
});

describe("createClub (demo)", () => {
  it("creates a club, makes me a member and rejects bad or duplicate names", async () => {
    const { DB, app } = setup();
    const club = await DB.createClub({ name: "Sunday Dinkers", city: "Cebu" });
    expect(club.name).toBe("Sunday Dinkers");
    expect((await DB.listMyClubs()).map((c) => c.id)).toContain(club.id);
    expect((await DB.listClubs()).map((c) => c.id)).toContain(club.id);
    await expect(DB.createClub({ name: "sunday dinkers" })).rejects.toThrow(/already exists/);
    await expect(DB.createClub({ name: "x" })).rejects.toThrow(/2 to 40/);
    app.close();
  });
});
