import { describe, it, expect } from "vitest";
import { createApp } from "./helpers/app.mjs";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function setup() {
  const app = createApp({
    scripts: ["js/icons.js", "js/data.js", "js/image-utils.js", "js/url.js", "js/map-utils.js", "js/db.js", "js/notifications.js", "js/chat-ui.js", "js/chat-actions.js"]
  });
  return { app, DB: app.window.DB, W: app.window };
}

describe("image helpers", () => {
  it("accepts only small JPEG, PNG or WebP files", () => {
    const { app, W } = setup();
    const I = W.WeClubImage;
    expect(I.validate({ type: "image/png", size: 1000 })).toBe(true);
    expect(() => I.validate({ type: "image/gif", size: 1000 })).toThrow(/JPEG, PNG or WebP/);
    expect(() => I.validate({ type: "image/png", size: 9 * 1024 * 1024 })).toThrow(/too large/);
    expect(() => I.validate(null)).toThrow(/Choose a photo/);
    app.close();
  });

  it("only allows https or inline image URLs", () => {
    const { app, W } = setup();
    const I = W.WeClubImage;
    expect(I.isSafeUrl("https://x.supabase.co/storage/v1/object/public/chat-media/a.jpg")).toBe(true);
    expect(I.isSafeUrl(PNG)).toBe(true);
    expect(I.isSafeUrl("javascript:alert(1)")).toBe(false);
    expect(I.isSafeUrl("http://insecure.example/a.jpg")).toBe(false);
    expect(I.isSafeUrl('https://x/a.jpg" onerror="x')).toBe(false);
    app.close();
  });
});

describe("photo messages (demo)", () => {
  it("sends a photo with no text and shows it in the chat and the preview", async () => {
    const { app, DB } = setup();
    const t = (await DB.listThreads())[0];
    await DB.sendThreadMessage(t.id, "", { imageUrl: PNG });
    const msgs = await DB.getThreadMessages(t.id);
    const last = msgs[msgs.length - 1];
    expect(last.imageUrl).toBe(PNG);
    expect(last.text).toBe("");
    expect((await DB.listThreads()).find((x) => x.id === t.id).preview).toBe("You: Photo");
    app.close();
  });

  it("rejects empty messages and unsafe photo links", async () => {
    const { app, DB } = setup();
    const t = (await DB.listThreads())[0];
    await expect(DB.sendThreadMessage(t.id, "  ")).rejects.toThrow(/empty/);
    await expect(DB.sendThreadMessage(t.id, "", { imageUrl: "javascript:alert(1)" })).rejects.toThrow(/not allowed/);
    app.close();
  });

  it("renders the image bubble, escapes unsafe URLs and drops removed photos", () => {
    const { app, W } = setup();
    const html = W.WeClubChatActions.rowHtml({ id: "1", sender: "outgoing", text: "look", imageUrl: PNG, reactions: {}, first: true, last: true }, {});
    expect(html).toContain("chat-image");
    expect(html).toContain("has-image");
    const bad = W.WeClubChatActions.rowHtml({ id: "2", sender: "outgoing", text: "x", imageUrl: "javascript:alert(1)", reactions: {}, first: true, last: true }, {});
    expect(bad).not.toContain("<img");
    const grouped = W.WeClubChat.groupChatMessages([{ id: "3", sender: "incoming", text: "", imageUrl: PNG, at: new Date().toISOString() }]);
    expect(grouped.find((i) => i.type === "msg").imageUrl).toBe(PNG);
    app.close();
  });
});
