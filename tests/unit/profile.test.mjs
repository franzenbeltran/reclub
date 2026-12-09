import { describe, it, expect } from "vitest";
import { createApp } from "./helpers/app.mjs";

function profileApp() {
  return createApp({
    page: "profile",
    url: "http://127.0.0.1/profile.html?id=p-1",
    scripts: [
      "js/data.js",
      "js/url.js",
      "js/db.js",
      "js/notifications.js",
      "js/profile.js"
    ]
  });
}

function helpers(app) {
  const api = app.window.WeClubProfile;
  if (!api) throw new Error("WeClubProfile helpers were not exposed");
  return api;
}

describe("profile handle and identity", () => {
  it("prefers the stored username and falls back to the display name", () => {
    const app = profileApp();
    const { handleFor } = helpers(app);
    expect(handleFor({ username: "swenth_ash", name: "Swenth Ash" })).toBe("@swenth_ash");
    expect(handleFor({ username: "", name: "Swenth Ash Peter" })).toBe("@swenth_ash_peter");
    expect(handleFor({ name: "  " })).toBe("");
    app.close();
  });

  it("normalizes gender labels and keeps unknown values readable", () => {
    const app = profileApp();
    const { normalizeGender } = helpers(app);
    expect(normalizeGender("m")).toBe("Male");
    expect(normalizeGender("male")).toBe("Male");
    expect(normalizeGender("F")).toBe("Female");
    expect(normalizeGender("non-binary")).toBe("Non-binary");
    expect(normalizeGender("")).toBe("");
    app.close();
  });

  it("only marks presence inside the active window", () => {
    const app = profileApp();
    const { isActive } = helpers(app);
    const now = Date.parse("2026-12-09T12:00:00Z");
    expect(isActive("2026-12-09T11:55:00Z", now)).toBe(true);
    expect(isActive("2026-12-09T11:40:00Z", now)).toBe(false);
    expect(isActive(null, now)).toBe(false);
    app.close();
  });
});

describe("profile sports and stats", () => {
  it("maps kudos counts to Drive, Serve, and Defence", () => {
    const app = profileApp();
    const { statsFor } = helpers(app);
    const stats = statsFor({ kudos: { driving: 7, serve: 4, dinking: 4 } });
    expect(stats.map((s) => [s.label, s.value])).toEqual([
      ["Drive", 7],
      ["Serve", 4],
      ["Defence", 4]
    ]);
    expect(statsFor({ kudos: {} }).every((s) => s.value === 0)).toBe(true);
    app.close();
  });

  it("uses player_sports rows and falls back to the players.sports text", () => {
    const app = profileApp();
    const { sportsFor, sportKind } = helpers(app);
    const explicit = sportsFor({
      sportsList: [{ sport: "Running", skillLevel: "Advanced" }],
      sports: "Pickleball"
    });
    expect(explicit).toEqual([{ sport: "Running", skillLevel: "Advanced" }]);

    const fallback = sportsFor({ sportsList: [], sports: "Pickleball, Running" });
    expect(fallback.map((s) => s.sport)).toEqual(["Pickleball", "Running"]);
    expect(sportKind("Pickleball")).toBe("pickleball");
    expect(sportKind("Trail Running")).toBe("running");
    expect(sportKind("Tennis")).toBe("other");
    app.close();
  });

  it("shows a real DUPR when available and 'Not connected' otherwise", () => {
    const app = profileApp();
    const { duprText } = helpers(app);
    expect(duprText({ dupr: 3.15 }, { duprStatus: "not_connected" })).toBe("DUPR: 3.15");
    expect(duprText({ dupr: 0 }, { duprStatus: "not_connected" })).toBe("DUPR: Not connected");
    expect(duprText({ dupr: 0 }, { duprStatus: "connected" })).toBe("DUPR: Connected");
    app.close();
  });
});
