import { describe, it, expect } from "vitest";
import { createApp, readStore, writeStore } from "./helpers/app.mjs";

function setup(overrides = {}) {
  const app = createApp({
    scripts: ["js/data.js", "js/url.js", "js/map-utils.js", "js/db.js", "js/notifications.js", "js/meet-summary.js"]
  });
  const meets = readStore(app, "meets", app.data.meets).map((m) => ({ ...m }));
  const meet = meets.find((m) => m.id === "m-1");
  Object.assign(meet, { organizerId: "p-6", status: "upcoming" }, overrides);
  writeStore(app, "meets", meets);
  return { app, DB: app.window.DB, S: app.window.WeClubMeetSummary };
}

const stored = (app) => readStore(app, "meets", []).find((m) => m.id === "m-1");

describe("DB.endMeet (demo)", () => {
  it("marks the meet ended and pulls a future end time back to now", async () => {
    const future = new Date(Date.now() + 3600 * 1000).toISOString();
    const { app, DB, S } = setup({ endsAt: future });
    await DB.endMeet("m-1");
    const m = stored(app);
    expect(m.status).toBe("ended");
    expect(new Date(m.endsAt).getTime()).toBeLessThanOrEqual(Date.now() + 1000);
    expect(S.isEnded(m)).toBe(true);
    app.close();
  });

  it("keeps an end time that already passed", async () => {
    const past = new Date(Date.now() - 3600 * 1000).toISOString();
    const { app, DB } = setup({ endsAt: past });
    await DB.endMeet("m-1");
    expect(stored(app).endsAt).toBe(past);
    app.close();
  });

  it("only the organizer can end, and not twice or after cancelling", async () => {
    const other = setup({ organizerId: "p-1" });
    await expect(other.DB.endMeet("m-1")).rejects.toThrow(/organizer/);
    other.app.close();

    const done = setup({ status: "ended" });
    await expect(done.DB.endMeet("m-1")).rejects.toThrow(/already ended/);
    done.app.close();

    const cancelled = setup({ status: "cancelled" });
    await expect(cancelled.DB.endMeet("m-1")).rejects.toThrow(/cancelled/);
    cancelled.app.close();
  });

  it("an ended meet cannot be cancelled", async () => {
    const { app, DB } = setup({ status: "ended" });
    await expect(DB.cancelMeet("m-1")).rejects.toThrow(/ended/);
    app.close();
  });

  it("demo mode has nothing to finalize", async () => {
    const { app, DB } = setup();
    await expect(DB.finalizeExpiredMeets()).resolves.toBeUndefined();
    app.close();
  });
});

describe("meet_ended notification", () => {
  it("has an icon", () => {
    const app = createApp();
    expect(app.window.WeClubNotifications.icons.meet_ended).toBe("award");
    app.close();
  });
});
