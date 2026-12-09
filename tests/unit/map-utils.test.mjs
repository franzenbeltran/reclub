import { describe, it, expect } from "vitest";
import { createApp } from "./helpers/app.mjs";

function mapApi() {
  return createApp({ scripts: ["js/map-utils.js"] });
}

describe("map grouping", () => {
  it("groups meets at effectively the same venue", () => {
    const app = mapApi();
    const groups = app.window.WeClubMap.groupMeetsByLocation([
      { id: "m-1", lat: 10.3157, lng: 123.8854, title: "A" },
      { id: "m-2", lat: 10.31571, lng: 123.88541, title: "B" },
      { id: "m-3", lat: 10.3320, lng: 123.9030, title: "C" }
    ]);
    expect(groups).toHaveLength(2);
    const grouped = groups.find((g) => g.meets.length === 2);
    expect(grouped.meets.map((m) => m.id)).toEqual(["m-1", "m-2"]);
    expect(grouped.lat).toBeCloseTo(10.315705, 5);
    expect(grouped.lng).toBeCloseTo(123.885405, 5);
    app.close();
  });

  it("ignores meets without usable coordinates", () => {
    const app = mapApi();
    const groups = app.window.WeClubMap.groupMeetsByLocation([
      { id: "m-1", lat: null, lng: 123.8 },
      { id: "m-2", lat: 10.3, lng: undefined },
      { id: "m-3", lat: 10.3, lng: 123.9 }
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].meets.map((m) => m.id)).toEqual(["m-3"]);
    app.close();
  });

  it("collects unique venue names for grouped markers", () => {
    const app = mapApi();
    const groups = app.window.WeClubMap.groupMeetsByLocation([
      { id: "m-1", lat: 10.3, lng: 123.9, venueName: "Court A" },
      { id: "m-2", lat: 10.3001, lng: 123.9001, venueName: "Court A" },
      { id: "m-3", lat: 10.3002, lng: 123.9002, venue: "Court B" }
    ]);
    expect(groups[0].names).toEqual(["Court A", "Court B"]);
    app.close();
  });
});
