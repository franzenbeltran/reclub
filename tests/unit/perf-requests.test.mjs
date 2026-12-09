import { describe, it, expect } from "vitest";
import { createApp } from "./helpers/app.mjs";

/* A fake Supabase client that counts requests and "rounds" (groups of requests
   that were started together). Fewer rounds = faster screens on a real network. */
function fakeClient() {
  const stats = { requests: 0, rounds: 0, inflight: 0, tables: [] };
  const rows = {
    thread_members: [
      { thread_id: "t1", player_id: "me", unread: true, muted: false, archived: false, threads: { id: "t1", type: "club", title: "Club chat", meet_id: null, avatar_type: "person", avatar_text: "C", avatar_color: "#333", created_at: "2026-01-01T00:00:00Z" } },
      { thread_id: "t2", player_id: "me", unread: false, muted: false, archived: false, threads: { id: "t2", type: "activity", title: "Meet chat", meet_id: "m1", avatar_type: "person", avatar_text: "M", avatar_color: "#333", created_at: "2026-01-01T00:00:00Z" } }
    ],
    messages: [
      { id: 1, thread_id: "t1", sender_id: "x", body: "hi", created_at: "2026-01-02T00:00:00Z", deleted_at: null },
      { id: 2, thread_id: "t2", sender_id: "me", body: "yo", created_at: "2026-01-03T00:00:00Z", deleted_at: null }
    ],
    message_reactions: [],
    message_hidden: []
  };
  function track(label) {
    stats.requests++;
    if (stats.inflight === 0) stats.rounds++;
    stats.inflight++;
    stats.tables.push(label);
    return new Promise((resolve) => setTimeout(() => { stats.inflight--; resolve(); }, 0));
  }
  function builder(table) {
    const b = {};
    ["select", "eq", "in", "order", "limit", "update", "insert", "delete"].forEach((m) => { b[m] = () => b; });
    b.maybeSingle = () => b;
    b.then = (ok, bad) => track(table).then(() => ({ data: rows[table] || [], error: null })).then(ok, bad);
    return b;
  }
  const client = {
    from: (t) => builder(t),
    rpc: (name) => track("rpc:" + name).then(() => ({ data: null, error: { message: "missing" } })),
    channel: () => ({ on() { return this; }, subscribe() { return this; } }),
    removeChannel() {}
  };
  return { client, stats };
}

function setup() {
  const app = createApp();
  const DB = app.window.DB;
  const { client, stats } = fakeClient();
  DB.state.mode = "supabase";
  DB.state.client = client;
  DB.state.currentPlayer = { id: "me", name: "Me" };
  return { app, DB, stats };
}

describe("chat requests (Supabase mode, counted)", () => {
  it("loads the chat list in at most 3 rounds and reuses it within a moment", async () => {
    const { app, DB, stats } = setup();
    const a = await DB.listThreads();
    expect(a).toHaveLength(2);
    expect(stats.rounds).toBeLessThanOrEqual(3);
    const before = stats.requests;
    await DB.listThreads();
    await Promise.all([DB.listThreads(), DB.listThreads()]);
    expect(stats.requests).toBe(before);
    app.close();
  });

  it("returns copies so one screen cannot change another's list", async () => {
    const { app, DB } = setup();
    const a = await DB.listThreads();
    a[0].title = "changed";
    const b = await DB.listThreads();
    expect(b[0].title).not.toBe("changed");
    app.close();
  });

  it("loads a chat's messages in 2 rounds (messages, then reactions + hidden together)", async () => {
    const { app, DB, stats } = setup();
    await DB.getThreadMessages("t1");
    expect(stats.rounds).toBeLessThanOrEqual(2);
    app.close();
  });

  it("marking a chat read does not trigger a chat-list reload event", async () => {
    const { app, DB } = setup();
    let fired = 0;
    app.window.document.addEventListener("weclub:inbox-updated", () => fired++);
    await DB.markThreadRead("t1");
    expect(fired).toBe(0);
    app.close();
  });
});

describe("live updates (Supabase mode)", () => {
  function recordingChannels() {
    const subs = [];
    return {
      subs,
      client: {
        channel: (name) => {
          const rec = { name, specs: [], handlers: [] };
          subs.push(rec);
          const ch = { on(_t, cfg, fn) { rec.specs.push(cfg); rec.handlers.push(fn); return ch; }, subscribe() { return ch; } };
          return ch;
        },
        removeChannel() {}
      }
    };
  }

  it("the inbox and meet subscriptions listen for reactions and removed messages", () => {
    const app = createApp();
    const DB = app.window.DB;
    const { subs, client } = recordingChannels();
    DB.state.mode = "supabase";
    DB.state.client = client;
    DB.subscribeToInbox(() => {}, "t-inbox");
    DB.subscribeToMeet("m1", "t1", () => {}, "t-meet");
    const has = (name, table, event) => subs.find((s) => s.name === "weclub-" + name).specs.some((c) => c.table === table && (!event || c.event === event));
    expect(has("t-inbox", "message_reactions")).toBe(true);
    expect(has("t-inbox", "messages", "UPDATE")).toBe(true);
    expect(has("t-meet", "message_reactions")).toBe(true);
    expect(has("t-meet", "messages", "UPDATE")).toBe(true);
    expect(has("t-meet", "kudos")).toBe(true);
    app.close();
  });

  it("a realtime inbox event clears the chat-list cache so the next load is fresh", async () => {
    const { app, DB, stats } = setup();
    const rec = [];
    const origChannel = DB.state.client.channel;
    DB.state.client.channel = (name) => {
      const ch = { on(_t, _c, fn) { rec.push(fn); return ch; }, subscribe() { return ch; } };
      return ch;
    };
    await DB.listThreads();
    const afterFirst = stats.requests;
    DB.subscribeToInbox(() => {}, "t-live");
    rec[0]({});
    await DB.listThreads();
    expect(stats.requests).toBeGreaterThan(afterFirst);
    DB.state.client.channel = origChannel;
    app.close();
  });
});
