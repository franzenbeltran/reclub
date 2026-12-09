import { describe, it, expect } from "vitest";
import { createApp } from "./helpers/app.mjs";

function chatApp() {
  const app = createApp({ scripts: ["js/chat-ui.js"] });
  return { app, chat: app.window.WeClubChat };
}

describe("chat grouping", () => {
  it("flags first/last within runs of the same sender", () => {
    const { app, chat } = chatApp();
    const items = chat.groupChatMessages([
      { sender: "incoming", text: "a" },
      { sender: "incoming", text: "b" },
      { sender: "outgoing", text: "c" }
    ]);
    expect(items.map((i) => [i.first, i.last])).toEqual([[true, false], [false, true], [true, true]]);
    app.close();
  });

  it("adds a time separator after a 15 minute gap and for the first dated message", () => {
    const { app, chat } = chatApp();
    const now = new Date("2026-12-09T12:00:00");
    const items = chat.groupChatMessages(
      [
        { sender: "incoming", text: "a", at: "2026-12-09T09:00:00" },
        { sender: "incoming", text: "b", at: "2026-12-09T09:05:00" },
        { sender: "incoming", text: "c", at: "2026-12-09T09:30:00" }
      ],
      now
    );
    expect(items.map((i) => i.type)).toEqual(["time", "msg", "msg", "time", "msg"]);
    expect(items[0].label).toMatch(/9:00\s?AM/);
    expect(items[2].last).toBe(true);
    expect(items[4].first).toBe(true);
    app.close();
  });

  it("skips separators for messages without timestamps and handles bad input", () => {
    const { app, chat } = chatApp();
    expect(chat.groupChatMessages([{ sender: "outgoing", text: "x" }]).map((i) => i.type)).toEqual(["msg"]);
    expect(chat.groupChatMessages(null)).toEqual([]);
    app.close();
  });

  it("formats times relative to today", () => {
    const { app, chat } = chatApp();
    const now = new Date("2026-12-09T12:00:00");
    expect(chat.formatChatTime("2026-12-09T15:42:00", now)).toMatch(/3:42\s?PM/);
    expect(chat.formatChatTime("2026-12-07T15:42:00", now)).toMatch(/^Mon .*3:42/);
    expect(chat.formatChatTime("2026-11-01T15:42:00", now)).toMatch(/^Nov 1, /);
    expect(chat.formatChatTime("", now)).toBe("");
    app.close();
  });
});

describe("group chat grouping", () => {
  it("starts a new run when the sender changes within incoming messages", () => {
    const { app, chat } = chatApp();
    const items = chat.groupChatMessages([
      { sender: "incoming", senderId: "a", text: "1" },
      { sender: "incoming", senderId: "a", text: "2" },
      { sender: "incoming", senderId: "b", text: "3" }
    ]);
    expect(items.map((i) => [i.senderId, i.first, i.last])).toEqual([
      ["a", true, false],
      ["a", false, true],
      ["b", true, true]
    ]);
    app.close();
  });
});

