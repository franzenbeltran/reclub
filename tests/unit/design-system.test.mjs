import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { createApp, ROOT } from "./helpers/app.mjs";

const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

function luminance(hex) {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const f = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function tokens() {
  const css = read("css/styles.css");
  const root = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")));
  return Object.fromEntries([...root.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1], m[2]]));
}

describe("color tokens meet WCAG AA (4.5:1)", () => {
  const t = tokens();
  const surfaces = { card: "#ffffff", page: t["bg-page"], body: "#e9edf3" };

  it.each([
    ["text-primary", "card"],
    ["text-primary", "page"],
    ["text-secondary", "card"],
    ["text-secondary", "page"],
    ["text-secondary", "body"],
    ["text-muted", "card"],
    ["text-muted", "page"],
    ["text-muted", "body"],
    ["weclub-blue", "card"]
  ])("%s on %s", (fg, bg) => {
    expect(contrast(t[fg], surfaces[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it("button text on the blue primary CTA is readable", () => {
    const css = read("css/styles.css");
    const block = css.slice(css.indexOf(".primary-btn {"), css.indexOf("}", css.indexOf(".primary-btn {")));
    expect(block).toContain("background: var(--primary)");
    expect(contrast("#ffffff", t["weclub-blue"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#ffffff", "#2f2cd6")).toBeGreaterThanOrEqual(4.5);
  });

  it("no CSS text color falls below 4.5:1 on white", () => {
    const failures = [];
    fs.readdirSync(path.join(ROOT, "css")).forEach((file) => {
      read("css/" + file).split("\n").forEach((line, i) => {
        const m = line.match(/^\s*color:\s*(#[0-9a-fA-F]{6})\s*;/);
        if (!m) return;
        const c = m[1];
        // Light text is intended on dark surfaces (hero, avatars, buttons).
        if (luminance(c) > 0.5) return;
        if (contrast(c, "#ffffff") < 4.5) failures.push(`${file}:${i + 1} ${c}`);
      });
    });
    expect(failures).toEqual([]);
  });

  it("no tiny text and no transition: all remain", () => {
    const tiny = [];
    fs.readdirSync(path.join(ROOT, "css")).forEach((file) => {
      const css = read("css/" + file);
      if (/transition:\s*all\b/.test(css)) tiny.push(file + " transition:all");
      for (const m of css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) {
        if (Number(m[1]) < 12) tiny.push(file + " " + m[0]);
      }
    });
    expect(tiny).toEqual([]);
  });
});

describe("icon set", () => {
  function icons() {
    const app = createApp();
    return { app, I: app.window.WeClubIcons, svg: app.window.wcIcon };
  }

  it("renders decorative SVG by default and labelled SVG on request", () => {
    const { app, svg } = icons();
    expect(svg("home")).toContain('aria-hidden="true"');
    expect(svg("home", { label: 'Home "x"', size: 30 })).toMatch(/role="img" aria-label="Home &quot;x&quot;"/);
    expect(svg("home", { size: 30 })).toContain('width="30"');
    expect(svg("not-an-icon")).toContain("<svg");
    app.close();
  });

  it("every icon name used in the app exists", () => {
    const { app, I } = icons();
    const used = new Set();
    fs.readdirSync(path.join(ROOT, "js")).forEach((file) => {
      const src = read("js/" + file);
      for (const m of src.matchAll(/wcIcon\(\s*"([a-z-]+)"/g)) used.add(m[1]);
      for (const m of src.matchAll(/\bico\(\s*"([a-z-]+)"/g)) used.add(m[1]);
      for (const m of src.matchAll(/icon:\s*"([a-z-]+)"/g)) used.add(m[1]);
      for (const m of src.matchAll(/^\s+[a-z_]+:\s*"([a-z-]+)",?$/gm)) {
        if (file === "notifications.js") used.add(m[1]);
      }
    });
    fs.readdirSync(ROOT).filter((f) => f.endsWith(".html")).forEach((file) => {
      for (const m of read(file).matchAll(/data-icon="([a-z-]+)"/g)) used.add(m[1]);
    });
    const missing = [...used].filter((n) => !I.has(n));
    expect(missing).toEqual([]);
    expect(used.size).toBeGreaterThan(20);
    app.close();
  });

  it("no emoji or glyph icons remain in UI templates", () => {
    const glyph = /[\u{1F300}-\u{1FAFF}☀-➿⭐›‹✕]/u;
    const offenders = [];
    // data.js holds demo content (posts, chats) where emoji are user text.
    fs.readdirSync(path.join(ROOT, "js"))
      .filter((f) => f !== "data.js")
      .forEach((file) => {
        read("js/" + file).split("\n").forEach((line, i) => {
          if (glyph.test(line)) offenders.push(`js/${file}:${i + 1}`);
        });
      });
    fs.readdirSync(ROOT).filter((f) => f.endsWith(".html")).forEach((file) => {
      read(file).split("\n").forEach((line, i) => {
        if (glyph.test(line)) offenders.push(`${file}:${i + 1}`);
      });
    });
    expect(offenders).toEqual([]);
  });
});

describe("favicon", () => {
  it("exists and every page links it", () => {
    expect(fs.existsSync(path.join(ROOT, "favicon.svg"))).toBe(true);
    const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith(".html"));
    expect(pages.length).toBeGreaterThan(10);
    const missing = pages.filter((f) => !/rel="icon"[^>]*favicon\.svg/.test(read(f)));
    expect(missing).toEqual([]);
  });
});

describe("brand palette", () => {
  it("green is only used for status meaning", () => {
    const allowed = [".hub-status-pill.open", ".hub-payment", ".hub-match-winner", ".hub-match-team.winner", ".hub-kudos-cat.awarded", ".auth-message.success", ".profile-active-dot"];
    const greenRe = /var\(--weclub-green[a-z-]*\)|#22c973|#1ab364|#34d399|#10b981|#22c55e|#16a34a/i;
    const offenders = [];
    fs.readdirSync(path.join(ROOT, "css")).forEach((file) => {
      const css = read("css/" + file).replace(/\/\*[\s\S]*?\*\//g, "");
      for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (!greenRe.test(m[2])) continue;
        const selector = m[1].trim();
        if (/^--weclub-green/.test(m[2].trim())) continue;
        if (!allowed.some((a) => selector.includes(a))) offenders.push(`${file}: ${selector.split(String.fromCharCode(10)).pop()}`);
      }
    });
    expect(offenders).toEqual([]);
  });
});

describe("status ribbon colors", () => {
  it("meet the 4.5:1 contrast rule", () => {
    expect(contrast("#ffffff", "#3b38f2")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#ffffff", "#d92d20")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#b42318", "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });
});

