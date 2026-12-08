import { describe, it, expect } from "vitest";
import { createApp } from "./helpers/app.mjs";

async function ids(app) {
  return (await app.window.DB.listMyClubs()).map((c) => c.id).sort();
}

describe("demo club membership", () => {
  it("starts from the documented demo memberships", async () => {
    const app = createApp();
    expect(await ids(app)).toEqual(["c-court", "c-mad", "c-norte", "c-rally"]);
    app.close();
  });

  it("joins and leaves a club without duplicates", async () => {
    const app = createApp();
    await app.window.DB.joinClub("c-xcourt");
    await app.window.DB.joinClub("c-xcourt");
    expect(await ids(app)).toContain("c-xcourt");

    const membership = await app.window.DB.getClubMembership("c-xcourt");
    expect(membership.isMember).toBe(true);
    expect(membership.count).toBeGreaterThan(0);

    await app.window.DB.leaveClub("c-xcourt");
    expect(await ids(app)).not.toContain("c-xcourt");
    expect((await app.window.DB.getClubMembership("c-xcourt")).isMember).toBe(false);
    app.close();
  });

  it("leaving a primary club actually removes membership", async () => {
    const app = createApp();
    expect((await app.window.DB.getClubMembership("c-mad")).isMember).toBe(true);
    await app.window.DB.leaveClub("c-mad");
    expect((await app.window.DB.getClubMembership("c-mad")).isMember).toBe(false);
    expect(await ids(app)).not.toContain("c-mad");
    app.close();
  });
});
