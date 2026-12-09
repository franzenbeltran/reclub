import { describe, it, expect } from "vitest";
import { createApp } from "./helpers/app.mjs";

function ui() {
  const app = createApp({ scripts: ["js/data.js", "js/match-generator.js", "js/meet-schedule-ui.js"] });
  return { app, UI: app.window.WeClubScheduleUI, G: app.window.WeClubMatchGen };
}

const roster = ["a", "b", "c", "d", "e", "f", "g", "h"];
const byId = Object.fromEntries(roster.map((id, i) => [id, { id, name: "Player " + id.toUpperCase(), dupr: 3 + i / 10 }]));
const ctx = { roster, byId };

describe("setup state", () => {
  it("starts on the format step with everyone selected and teams auto-paired", () => {
    const { app, UI } = ui();
    const g = UI.defaultState(roster);
    expect(g.step).toBe("format");
    expect(g.selected).toEqual(roster);
    expect(g.teams).toEqual([["a", "b"], ["c", "d"], ["e", "f"], ["g", "h"]]);
    app.close();
  });

  it("picking a format moves to config with sensible courts and validation", () => {
    const { app, UI } = ui();
    let g = UI.apply(UI.defaultState(roster), "format", { format: "rotating" }, ctx);
    expect(g).toMatchObject({ step: "config", format: "rotating", courts: 2 });
    expect(g.errors).toEqual([]);
    g = UI.apply(g, "none", null, ctx);
    expect(g.errors.join()).toMatch(/at least 4/);
    expect(g.selected).toEqual([]);
    g = UI.apply(g, "all", null, ctx);
    expect(g.errors).toEqual([]);
    app.close();
  });

  it("clamps courts and rounds and toggles players", () => {
    const { app, UI } = ui();
    let g = UI.apply(UI.defaultState(roster), "format", { format: "rotating" }, ctx);
    for (let i = 0; i < 30; i++) g = UI.apply(g, "courts", { dir: 1 }, ctx);
    expect(g.courts).toBe(12);
    for (let i = 0; i < 30; i++) g = UI.apply(g, "courts", { dir: -1 }, ctx);
    expect(g.courts).toBe(1);
    for (let i = 0; i < 40; i++) g = UI.apply(g, "rounds", { dir: 1 }, ctx);
    expect(g.rounds).toBe(20);
    g = UI.apply(g, "player", { id: "a" }, ctx);
    expect(g.selected).not.toContain("a");
    g = UI.apply(g, "player", { id: "a" }, ctx);
    expect(g.selected).toContain("a");
    expect(g.selected).toEqual(roster);
    app.close();
  });

  it("builds a preview that has matchups only, and blocks it when invalid", () => {
    const { app, UI } = ui();
    let g = UI.apply(UI.defaultState(roster), "format", { format: "singles" }, ctx);
    g = UI.apply(g, "preview", null, ctx);
    expect(g.step).toBe("preview");
    expect(g.result.rounds.length).toBeGreaterThan(0);
    expect(JSON.stringify(g.result)).not.toMatch(/winner|games/);
    expect(UI.previewHtml(g, byId, false)).toContain("Confirm and save");

    let bad = UI.apply(UI.defaultState(["a", "b", "c"]), "format", { format: "rotating" }, { roster: ["a", "b", "c"], byId });
    bad = UI.apply(bad, "preview", null, { roster: ["a", "b", "c"], byId });
    expect(bad.step).toBe("config");
    expect(bad.errors.length).toBeGreaterThan(0);
    app.close();
  });

  it("shuffle changes the seed and keeps the preview deterministic per seed", () => {
    const { app, UI } = ui();
    let g = UI.apply(UI.defaultState(roster), "format", { format: "rotating" }, ctx);
    g = UI.apply(g, "seed", { value: "abc" }, ctx);
    const one = UI.apply(g, "preview", null, ctx);
    const two = UI.apply(g, "preview", null, ctx);
    expect(JSON.stringify(one.result)).toBe(JSON.stringify(two.result));
    const shuffled = UI.apply(one, "shuffle", null, ctx);
    expect(shuffled.seed).not.toBe("abc");
    expect(shuffled.step).toBe("preview");
    app.close();
  });

  it("preset teams: a player can only be on one team and validation catches gaps", () => {
    const { app, UI } = ui();
    let g = UI.apply(UI.defaultState(roster), "format", { format: "preset_teams" }, ctx);
    g = UI.apply(g, "teamSlot", { index: 1, slot: 0, id: "a" }, ctx);
    const owners = g.teams.filter((t) => t.indexOf("a") >= 0);
    expect(owners).toHaveLength(1);
    g = UI.apply(g, "removeTeam", { index: 0 }, ctx);
    expect(g.errors.join()).toMatch(/Every selected player must be assigned|same number/);
    g = UI.apply(g, "autoPair", null, ctx);
    expect(g.errors).toEqual([]);
    app.close();
  });

  it("back navigates and closes non-create modes", () => {
    const { app, UI } = ui();
    let g = UI.apply(UI.defaultState(roster), "format", { format: "singles" }, ctx);
    expect(UI.apply(g, "back", null, ctx).step).toBe("format");
    expect(UI.apply({ ...g, mode: "replace" }, "back", null, ctx).step).toBe("closed");
    app.close();
  });
});

describe("schedule helpers", () => {
  const schedule = { id: "s1", format: "rotating", config: { players: ["a", "b", "c", "d", "e"] } };
  const sched = (id, round, court, extra = {}) => ({
    id, round, court, scheduleId: "s1", status: "scheduled", winner: null, games: [], teamA: ["a", "b"], teamB: ["c", "d"], ...extra
  });

  it("regeneration is only allowed while nothing is scored", () => {
    const { app, UI } = ui();
    expect(UI.canRegenerate(null, [])).toBe(false);
    expect(UI.canRegenerate(schedule, [sched("m1", 1, "Court 1")])).toBe(true);
    expect(UI.canRegenerate(schedule, [sched("m1", 1, "Court 1"), sched("m2", 1, "Court 2", { status: "completed", winner: "A" })])).toBe(false);
    app.close();
  });

  it("ladder next round needs every match scored", () => {
    const { app, UI } = ui();
    const ladder = { id: "s1", format: "ladder", config: {} };
    expect(UI.canAddLadderRound(ladder, [sched("m1", 1, "Court 1")])).toBe(false);
    expect(UI.canAddLadderRound(ladder, [sched("m1", 1, "Court 1", { status: "completed", winner: "B" })])).toBe(true);
    expect(UI.canAddLadderRound(schedule, [sched("m1", 1, "Court 1", { status: "completed", winner: "B" })])).toBe(false);
    app.close();
  });

  it("groups by round then court number and lists byes", () => {
    const { app, UI } = ui();
    const groups = UI.groupRounds(
      [sched("m3", 2, "Court 1"), sched("m2", 1, "Court 10"), sched("m1", 1, "Court 2")],
      schedule
    );
    expect(groups.map((g) => g.round)).toEqual([1, 2]);
    expect(groups[0].matches.map((m) => m.court)).toEqual(["Court 2", "Court 10"]);
    expect(groups[0].byes).toEqual(["e"]);
    const header = UI.roundHeaderHtml(groups[0], byId);
    expect(header).toContain("Round 1");
    expect(header).toContain("Bye: Player E");
    app.close();
  });
});

describe("html safety", () => {
  it("escapes player names everywhere", () => {
    const { app, UI } = ui();
    const evil = { ...byId, a: { id: "a", name: '<img src=x onerror="alert(1)">' } };
    let g = UI.apply(UI.defaultState(roster), "format", { format: "preset_teams" }, { roster, byId: evil });
    const config = UI.panelHtml(g, roster, evil, false);
    g = UI.apply(UI.apply(g, "autoPair", null, { roster, byId: evil }), "preview", null, { roster, byId: evil });
    const preview = UI.panelHtml(g, roster, evil, false);
    [config, preview].forEach((html) => {
      expect(html).not.toContain("<img");
      expect(html).toContain("&lt;img");
    });
    app.close();
  });
});
