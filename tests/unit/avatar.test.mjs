import { describe, it, expect } from "vitest";
import { createApp } from "./helpers/app.mjs";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

function avatars() {
  const app = createApp();
  return { app, A: app.window.WeClubAvatar };
}

describe("shared avatar", () => {
  it("renders the photo when a safe url exists", () => {
    const { app, A } = avatars();
    const out = A.html({ name: "Ana Cruz", initials: "AC", avatarUrl: PNG }, "hub-avatar");
    expect(out).toContain("<img");
    expect(out).toContain("has-photo");
    expect(out).toContain("hub-avatar");
    app.close();
  });

  it("falls back to initials on a colored circle", () => {
    const { app, A } = avatars();
    const out = A.html({ name: "Ana Cruz", initials: "AC", avatarColor: "#ef4444" });
    expect(out).not.toContain("<img");
    expect(out).toContain(">AC<");
    expect(out).toContain("#ef4444");
    expect(A.html({ name: "Ben Lee" })).toContain(">BL<");
    expect(A.html(null)).toContain(">?<");
    app.close();
  });

  it("rejects unsafe image urls and escapes text", () => {
    const { app, A } = avatars();
    expect(A.safeImageUrl("javascript:alert(1)")).toBe("");
    expect(A.safeImageUrl("data:image/svg+xml;base64,AAAA")).toBe("");
    expect(A.safeImageUrl("https://x.test/a.png")).toBe("https://x.test/a.png");
    const out = A.html({ name: "x", initials: "<b>", avatarUrl: "javascript:alert(1)" });
    expect(out).not.toContain("<b>");
    expect(out).not.toContain("javascript:");
    app.close();
  });
});
