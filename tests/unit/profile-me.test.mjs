import { describe, it, expect } from "vitest";
import { createApp } from "./helpers/app.mjs";

const PROFILE_ME_HTML = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"></head>
<body data-page="profile-me">
  <section id="profile-me-content"></section>
  <span id="pm-nav-avatar"></span>
</body>
</html>`;

function profileMeApp() {
  return createApp({
    page: "profile-me",
    url: "http://127.0.0.1/profile-me.html",
    html: PROFILE_ME_HTML,
    scripts: [
      "js/data.js",
      "js/avatar.js",
      "js/url.js",
      "js/db.js",
      "js/notifications.js",
      "js/profile-me.js"
    ]
  });
}

function helpers(app) {
  const api = app.window.WeClubProfileMe;
  if (!api) throw new Error("WeClubProfileMe helpers were not exposed");
  return api;
}

describe("my profile formatting", () => {
  it("formats a DUPR rating with its rank and hides missing ratings", () => {
    const app = profileMeApp();
    const { formatDupr } = helpers(app);
    expect(formatDupr(2.531, "")).toBe("2.531 NR");
    expect(formatDupr(2.531, "3rd")).toBe("2.531 3rd");
    expect(formatDupr(3, null)).toBe("3.000 NR");
    expect(formatDupr(0, "")).toBe("Not connected");
    expect(formatDupr(null, "")).toBe("Not connected");
    app.close();
  });

  it("turns a sport row into Drive/Serve/Returning pills", () => {
    const app = profileMeApp();
    const { statPills } = helpers(app);
    expect(statPills({ drive: 10, serve: 1, returning: 1 })).toEqual([
      { key: "drive", label: "Drive", value: 10 },
      { key: "serve", label: "Serve", value: 1 },
      { key: "returning", label: "Returning", value: 1 }
    ]);
    expect(statPills({}).map((p) => p.value)).toEqual([0, 0, 0]);
    app.close();
  });

  it("builds the handle, initials, and gender label", () => {
    const app = profileMeApp();
    const { handleFor, initialsFrom, normalizeGender, sportKind } = helpers(app);
    expect(handleFor({ username: "swenth_ash", name: "Swenth Ash" })).toBe("@swenth_ash");
    expect(handleFor({ username: "", name: "Swenth Ash Peter" })).toBe("@swenth_ash_peter");
    expect(initialsFrom("Swenth Ash Peter Fernandez")).toBe("SA");
    expect(normalizeGender("m")).toBe("Male");
    expect(normalizeGender("non-binary")).toBe("Non-binary");
    expect(sportKind("Pickleball")).toBe("pickleball");
    expect(sportKind("Tennis")).toBe("other");
    app.close();
  });
});

describe("my profile data", () => {
  it("returns the demo player with a synthesized sport card", async () => {
    const app = profileMeApp();
    const profile = await app.window.DB.getMyProfile();
    expect(profile.name).toBe("Swenth Ash Peter Fernandez");
    expect(profile.sportsList).toHaveLength(1);
    const sport = profile.sportsList[0];
    expect(sport.sport).toBe("Pickleball");
    expect(sport.duprRating).toBeCloseTo(3.15, 2);
    expect(sport.returning).toBe(28);
    app.close();
  });

  it("renders the header and a sport card into the page", async () => {
    const app = profileMeApp();
    await app.window.initProfileMePage();
    const content = app.document.getElementById("profile-me-content");
    const html = content.innerHTML;
    expect(html).toContain("Swenth Ash Peter Fernandez");
    expect(html).toContain("Pickleball");
    expect(html).toContain("DUPR");
    expect(html).toContain("Add Sport");
    expect(html).toContain("Returning");
    expect(html).toContain("3.150 NR");
    expect(app.document.getElementById("pm-nav-avatar").textContent).toBe("SF");
    app.close();
  });
});

describe("my profile editing", () => {
  it("updates header fields and validates the name", async () => {
    const app = profileMeApp();
    const DB = app.window.DB;
    await expect(DB.updateMyProfile({ name: "  " })).rejects.toThrow(/Name is required/);
    const profile = await DB.updateMyProfile({ name: "New Name", username: "@New Name!", gender: "Female", ageGroup: "Senior", bio: "hi" });
    expect(profile.name).toBe("New Name");
    expect(profile.username).toBe("new_name");
    expect(profile.gender).toBe("Female");
    expect(profile.bio).toBe("hi");
    app.close();
  });

  it("adds, updates and removes sports with validation", async () => {
    const app = profileMeApp();
    const DB = app.window.DB;
    await expect(DB.saveMySport({ sport: "" })).rejects.toThrow(/Sport name/);
    await expect(DB.saveMySport({ sport: "Tennis", duprRating: "12" })).rejects.toThrow(/between 0 and 8/);
    await DB.saveMySport({ sport: "Tennis", duprRating: "3.5", duprRank: "5th" });
    await DB.saveMySport({ sport: "tennis", duprRating: "", duprRank: "" });
    let list = (await DB.getMyProfile()).sportsList;
    expect(list.filter((s) => s.sport.toLowerCase() === "tennis")).toHaveLength(1);
    expect(list.find((s) => s.sport === "Tennis").duprRating).toBeNull();
    await DB.removeMySport("Tennis");
    list = (await DB.getMyProfile()).sportsList;
    expect(list.map((s) => s.sport)).toEqual(["Pickleball"]);
    app.close();
  });
});

describe("my profile avatar", () => {
  it("computes a centered square crop", () => {
    const app = profileMeApp();
    const { cropSize } = helpers(app);
    expect(cropSize(400, 200)).toEqual({ sx: 100, sy: 0, side: 200 });
    expect(cropSize(100, 300)).toEqual({ sx: 0, sy: 100, side: 100 });
    expect(cropSize(0, 0).side).toBe(0);
    app.close();
  });

  it("validates, sets and clears the avatar", async () => {
    const app = profileMeApp();
    const DB = app.window.DB;
    await expect(DB.updateMyAvatar("javascript:alert(1)")).rejects.toThrow(/PNG, JPEG or WebP/);
    await expect(DB.updateMyAvatar("data:image/png;base64," + "A".repeat(200000))).rejects.toThrow(/too large/);
    const url = "data:image/jpeg;base64,/9j/4AAQ";
    expect((await DB.updateMyAvatar(url)).avatarUrl).toBe(url);
    expect((await DB.updateMyAvatar("")).avatarUrl).toBe("");
    app.close();
  });
});
