import { describe, it, expect } from "vitest";
import { createApp } from "./helpers/app.mjs";

describe("home city location", () => {
  it("saves a city and radius, rejects unknown cities, and clears", () => {
    const app = createApp({ scripts: ["js/location.js"] });
    const L = app.window.WeClubLocation;
    expect(L.get()).toBeNull();
    const v = L.set("Cebu City", 10);
    expect(v).toMatchObject({ city: "Cebu City", radiusKm: 10 });
    expect(L.get().lat).toBeCloseTo(10.3157, 3);
    expect(() => L.set("Atlantis", 10)).toThrow(/city/);
    expect(L.set("Mandaue City", 7).radiusKm).toBe(20);
    L.clear();
    expect(L.get()).toBeNull();
    app.close();
  });

  it("measures distance in km", () => {
    const app = createApp({ scripts: ["js/location.js"] });
    const km = app.window.WeClubLocation.distanceKm({ lat: 10.3157, lng: 123.8854 }, { lat: 10.3157, lng: 123.9854 });
    expect(km).toBeGreaterThan(10);
    expect(km).toBeLessThan(12);
    app.close();
  });
});
