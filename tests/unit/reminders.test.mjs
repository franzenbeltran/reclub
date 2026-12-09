import { describe, it, expect } from "vitest";
import { createApp } from "./helpers/app.mjs";

const HOUR = 3600e3;

describe("reminder windows", () => {
  const app = createApp({ scripts: ["js/calendar.js"] });
  const cal = app.window.WeClubCalendar;
  const start = Date.parse("2026-03-10T18:00:00Z");
  const meet = (over) => ({ id: "m", isJoined: true, status: "open", startsAt: new Date(start).toISOString(), endsAt: new Date(start + 2 * HOUR).toISOString(), ...over });

  it("sends the 24h reminder between 24h and 2h before the start", () => {
    expect(cal.reminderKinds(meet(), start - 23 * HOUR)).toEqual(["start_24h"]);
    expect(cal.reminderKinds(meet(), start - 3 * HOUR)).toEqual(["start_24h"]);
    expect(cal.reminderKinds(meet(), start - 25 * HOUR)).toEqual([]);
  });

  it("sends the 2h reminder inside the last 2 hours and nothing after the start", () => {
    expect(cal.reminderKinds(meet(), start - 90 * 60e3)).toEqual(["start_2h"]);
    expect(cal.reminderKinds(meet(), start + 60e3)).toEqual([]);
  });

  it("sends the kudos reminder in the last 2 hours of the 24h kudos window", () => {
    const ended = meet({ status: "ended" });
    const closes = start + 2 * HOUR + 24 * HOUR;
    expect(cal.reminderKinds(ended, closes - HOUR)).toEqual(["kudos_closing"]);
    expect(cal.reminderKinds(ended, closes - 5 * HOUR)).toEqual([]);
    expect(cal.reminderKinds(ended, closes + 1000)).toEqual([]);
  });

  it("never reminds for cancelled meets or meets I have not joined", () => {
    expect(cal.reminderKinds(meet({ status: "cancelled" }), start - HOUR)).toEqual([]);
    expect(cal.reminderKinds(meet({ isJoined: false }), start - HOUR)).toEqual([]);
  });
});
