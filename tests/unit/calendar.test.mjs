import { describe, it, expect } from "vitest";
import { createApp } from "./helpers/app.mjs";

function cal() {
  const app = createApp({ scripts: ["js/calendar.js"] });
  return { app, c: app.window.WeClubCalendar };
}

const NOW = new Date(2026, 11, 9, 10, 0); // Dec 9 2026, 10:00 local

describe("meet windows", () => {
  it("uses startsAt/endsAt when present", () => {
    const { app, c } = cal();
    const w = c.meetWindow({ startsAt: "2026-12-12T18:00:00", endsAt: "2026-12-12T20:30:00" }, NOW);
    expect(w.start.getHours()).toBe(18);
    expect(w.end.getHours()).toBe(20);
    app.close();
  });

  it("derives demo meets from dateId + time range and defaults to 2 hours", () => {
    const { app, c } = cal();
    const w = c.meetWindow({ dateId: "d2", time: "6:00 PM – 9:00 PM" }, NOW);
    expect(w.start.getDate()).toBe(11);
    expect(w.start.getHours()).toBe(18);
    expect(w.end.getHours()).toBe(21);
    const open = c.meetWindow({ dateId: "d0", timeGroup: "3:55 PM" }, NOW);
    expect(open.end - open.start).toBe(2 * 3600000);
    app.close();
  });

  it("reads 'Nov 13' labels and keeps them in the past", () => {
    const { app, c } = cal();
    const w = c.meetWindow({ dateLabel: "Nov 13", time: "6:00 PM – 9:00 PM" }, NOW);
    expect(w.start.getMonth()).toBe(10);
    expect(w.start.getFullYear()).toBe(2026);
    expect(c.meetWindow({ title: "no date" }, NOW)).toBeNull();
    app.close();
  });
});

describe("ics + share link", () => {
  it("builds a valid, escaped calendar file", () => {
    const { app, c } = cal();
    const ics = c.buildIcs(
      { id: "m-1", title: "Dinks, drills; fun", venue: "Court A", location: "Cebu", dateId: "d1", time: "7:00 PM" },
      "https://x.test/discover.html?meet=m-1",
      NOW
    );
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain(String.raw`SUMMARY:Dinks\, drills\; fun`);
    expect(ics).toContain(String.raw`LOCATION:Court A\, Cebu`);
    expect(ics).toMatch(/DTSTART:\d{8}T\d{6}Z/);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    ics.split("\r\n").forEach((line) => expect(line.length).toBeLessThanOrEqual(75));
    expect(c.buildIcs({ title: "x" }, "", NOW)).toBe("");
    app.close();
  });

  it("builds a discover deep link", () => {
    const { app, c } = cal();
    expect(c.meetShareUrl({ id: "m 1" }, "https://x.test/app/inbox.html?thread=t-1#a")).toBe(
      "https://x.test/app/discover.html?meet=m+1"
    );
    expect(c.meetShareUrl({}, "https://x.test/")).toBe("");
    app.close();
  });
});

describe("meet reminders", () => {
  it("lists joined meets starting within 24 hours, soonest first", () => {
    const { app, c } = cal();
    const meets = [
      { id: "a", isJoined: true, dateId: "d0", time: "3:00 PM" },
      { id: "b", isJoined: true, dateId: "d0", time: "10:30 AM" },
      { id: "c", isJoined: false, dateId: "d0", time: "11:00 AM" },
      { id: "d", isJoined: true, dateId: "d3", time: "11:00 AM" },
      { id: "e", isJoined: true, dateId: "d0", time: "6:00 AM – 7:00 AM" },
      { id: "f", isJoined: true, status: "cancelled", dateId: "d0", time: "12:00 PM" }
    ];
    const out = c.upcomingReminders(meets, NOW);
    expect(out.map((r) => r.meet.id)).toEqual(["b", "a"]);
    expect(out[0].label).toBe("Starts in 30 min");
    expect(out[1].label).toBe("Starts in 5 h");
    app.close();
  });

  it("marks a meet that already started as happening now", () => {
    const { app, c } = cal();
    const out = c.upcomingReminders([{ id: "a", isJoined: true, dateId: "d0", time: "9:30 AM – 11:30 AM" }], NOW);
    expect(out[0].label).toBe("Happening now");
    app.close();
  });
});
