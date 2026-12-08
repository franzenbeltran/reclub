import { describe, it, expect } from "vitest";
import { createApp } from "./helpers/app.mjs";

function withUrl(url) {
  return createApp({ url, scripts: ["js/url.js"] });
}

describe("URL helpers", () => {
  it("removes only the requested query parameter", () => {
    const app = withUrl("http://127.0.0.1/discover.html?meet=m-1&date=d0#top");
    expect(app.window.ReclubUrl.cleanUrl(app.window.location.href, ["meet"]))
      .toBe("/discover.html?date=d0#top");
    app.close();
  });

  it("keeps unrelated parameters when adding values", () => {
    const app = withUrl("http://127.0.0.1/feed.html?post=p-1");
    expect(app.window.ReclubUrl.withParams({ club: "c-mad" }))
      .toBe("/feed.html?post=p-1&club=c-mad");
    expect(app.window.ReclubUrl.withParams(
      { post: "" },
      "http://127.0.0.1/feed.html?post=p-1&club=c-mad"
    )).toBe("/feed.html?club=c-mad");
    app.close();
  });

  it("uses replaceState so cleanup does not add a history entry", () => {
    const app = withUrl("http://127.0.0.1/inbox.html?thread=t-6&tab=all");
    const before = app.window.history.length;
    expect(app.window.ReclubUrl.removeParam("thread")).toBe(true);
    expect(app.window.location.search).toBe("?tab=all");
    expect(app.window.history.length).toBe(before);
    expect(app.window.ReclubUrl.removeParam("thread")).toBe(false);
    app.close();
  });
});
