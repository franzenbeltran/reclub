import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

describe("PWA files", () => {
  const manifest = JSON.parse(read("manifest.webmanifest"));

  it("manifest has what an installable app needs", () => {
    expect(manifest.name).toBe("WeClub");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBeTruthy();
    expect(manifest.theme_color).toBe("#3b38f2");
    const sizes = manifest.icons.map((i) => i.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    expect(manifest.icons.some((i) => i.purpose === "maskable")).toBe(true);
    manifest.icons.forEach((i) => expect(fs.existsSync(path.join(root, i.src))).toBe(true));
  });

  it("service worker precaches only files that exist", () => {
    const sw = read("sw.js");
    const block = sw.match(/const CORE = \[([\s\S]*?)\];/)[1];
    const files = [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]).filter((f) => f !== "./");
    expect(files.length).toBeGreaterThan(30);
    files.forEach((f) => expect(fs.existsSync(path.join(root, f)), f).toBe(true));
  });

  it("every js file is precached and Supabase traffic is never intercepted", () => {
    const sw = read("sw.js");
    fs.readdirSync(path.join(root, "js")).filter((f) => f.endsWith(".js")).forEach((f) => expect(sw).toContain(`"js/${f}"`));
    expect(sw).toContain("supabase.co");
    expect(sw).toMatch(/supabase-config\.js/);
  });

  it("every page links the manifest, theme colour and the pwa script", () => {
    fs.readdirSync(root).filter((f) => f.endsWith(".html") && f !== "offline.html").forEach((f) => {
      const html = read(f);
      expect(html, f).toContain('rel="manifest"');
      expect(html, f).toContain('name="theme-color"');
      expect(html, f).toContain("js/pwa.js");
    });
  });

  it("netlify config never caches the service worker", () => {
    const toml = read("netlify.toml");
    expect(toml).toMatch(/for = "\/sw\.js"[\s\S]*no-cache/);
  });
});
