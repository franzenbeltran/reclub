import { describe, it, expect } from "vitest";
import { createApp, readStore, writeStore } from "./helpers/app.mjs";

describe("reports and the admin queue (demo)", () => {
  it("reports a message, meet and player, and collapses duplicates", async () => {
    const app = createApp();
    const DB = app.window.DB;
    await DB.reportTarget({ type: "message", id: "dm-1", reason: "Spam", preview: "buy now" });
    await DB.reportTarget({ type: "message", id: "dm-1", reason: "Spam" });
    await DB.reportTarget({ type: "meet", id: "m-1", reason: "Fake profile" });
    await DB.reportTarget({ type: "player", id: "p-2", reason: "Harassment" });
    const open = await DB.listReportsAdmin("open");
    expect(open).toHaveLength(3);
    expect(open.find((r) => r.type === "message").preview).toBe("buy now");
    await expect(DB.reportTarget({ type: "message", id: "x", reason: "Nope" })).rejects.toThrow(/reason/);
    await expect(DB.reportTarget({ type: "thing", id: "x", reason: "Spam" })).rejects.toThrow(/Nothing/);
    app.close();
  });

  it("dismissing or actioning a report closes it, and it cannot be handled twice", async () => {
    const app = createApp();
    const DB = app.window.DB;
    await DB.reportTarget({ type: "meet", id: "m-1", reason: "Spam" });
    await DB.reportTarget({ type: "message", id: "dm-9", reason: "Spam" });
    const [a, b] = await DB.listReportsAdmin("open");
    expect(await DB.adminActionReport(a.id, "dismiss")).toBe("dismissed");
    expect(await DB.adminActionReport(b.id, "remove_content")).toBe("actioned");
    await expect(DB.adminActionReport(a.id, "dismiss")).rejects.toThrow(/already/);
    await expect(DB.adminActionReport("zzz", "dismiss")).rejects.toThrow(/not found/);
    await expect(DB.adminActionReport(b.id, "ban")).rejects.toThrow(/Unknown/);
    expect(await DB.listReportsAdmin("open")).toHaveLength(0);
    expect(await DB.listReportsAdmin("all")).toHaveLength(2);
    app.close();
  });

  it("cancel_meet cancels the reported meet", async () => {
    const app = createApp();
    const DB = app.window.DB;
    const meets = await DB.listDiscoverMeets();
    const target = meets.find((m) => m.status !== "cancelled" && m.status !== "ended");
    await DB.reportTarget({ type: "meet", id: target.id, reason: "Spam" });
    const [r] = await DB.listReportsAdmin("open");
    await DB.adminActionReport(r.id, "cancel_meet");
    expect((await DB.listDiscoverMeets()).find((m) => m.id === target.id).status).toBe("cancelled");
    app.close();
  });
});
