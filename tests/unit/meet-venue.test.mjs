import { describe, it, expect } from "vitest";
import { createApp } from "./helpers/app.mjs";

const BASE_MEET = {
  title: "Regression meet",
  date: "2026-12-20",
  startTime: "18:00",
  endTime: "20:00",
  fee: 100,
  maxPlayers: 12,
  sport: "Pickleball",
  tag: "Social",
  club: "Mad Lads Pickleball",
  description: "Venue regression test"
};

describe("meet venue attachment", () => {
  it("links a meet to an explicit venue and the venue's club", async () => {
    const app = createApp();
    await app.window.DB.createMeet({ ...BASE_MEET, venue: "Not The Venue Name", venueId: "v-mad", location: "Somewhere else" });
    const meets = await app.window.DB.listDiscoverMeets();
    const meet = meets.find((m) => m.title === BASE_MEET.title);
    expect(meet.venueId).toBe("v-mad");
    expect(meet.venueName).toBe("Mad Lads Pickleball");
    expect(meet.clubId).toBe("c-mad");
    expect(Number(meet.lat)).toBeCloseTo(10.3157, 4);
    expect(Number(meet.lng)).toBeCloseTo(123.8854, 4);
    app.close();
  });

  it("does not fall back to the club's default venue for a custom court", async () => {
    const app = createApp();
    await app.window.DB.createMeet({ ...BASE_MEET, venue: "Custom Court X", location: "Custom Court X" });
    const meets = await app.window.DB.listDiscoverMeets();
    const meet = meets.find((m) => m.title === BASE_MEET.title);
    expect(meet.venueId || null).toBeNull();
    expect(meet.venueName).toBeUndefined();
    expect(meet.lat).toBeUndefined();
    expect(meet.lng).toBeUndefined();
    app.close();
  });

  it("derives a club link for older meets through their venue", async () => {
    const app = createApp();
    const meets = await app.window.DB.listDiscoverMeets();
    expect(meets.find((m) => m.id === "m-1").clubId).toBe("c-court");
    app.close();
  });
});

describe("membership is not inferred from meet participation", () => {
  it("joining a meet does not add that meet's club to my clubs", async () => {
    const app = createApp();
    const before = (await app.window.DB.listMyClubs()).map((c) => c.id);
    expect(before).not.toContain("c-xcourt");
    await app.window.DB.joinMeet("m-4");
    const after = (await app.window.DB.listMyClubs()).map((c) => c.id);
    expect(after).not.toContain("c-xcourt");
    app.close();
  });
});

describe("create meet club picker", () => {
  it("uses the selected club id and its branding", async () => {
    const app = createApp();
    await app.window.DB.createMeet({
      ...BASE_MEET,
      clubId: "c-rally",
      club: "Free text should be ignored",
      venueId: "v-rally"
    });
    const meets = await app.window.DB.listDiscoverMeets();
    const meet = meets.find((m) => m.title === BASE_MEET.title);
    expect(meet.clubId).toBe("c-rally");
    expect(meet.club).toBe("The Rally Point Club");
    expect(meet.logoText).toBe("RALLY");
    app.close();
  });

  it("creates a community meet when no club is selected", async () => {
    const app = createApp();
    await app.window.DB.createMeet({ ...BASE_MEET, clubId: null, club: "" });
    const meets = await app.window.DB.listDiscoverMeets();
    const meet = meets.find((m) => m.title === BASE_MEET.title);
    expect(meet.clubId).toBeNull();
    expect(meet.club).toBe("Reclub Community");
    app.close();
  });
});
