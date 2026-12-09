import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");
const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "../../..");

const APP_SCRIPTS = [
  "js/icons.js",
  "js/data.js",
  "js/avatar.js",
  "js/url.js",
  "js/map-utils.js",
  "js/db.js",
  "js/notifications.js"
];

const HTML = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"></head>
<body data-page="discover">
  <div id="weclub-nav-host"></div>
  <div id="feed-list"></div>
</body>
</html>`;

/**
 * Load the browser scripts into an isolated JSDOM window.
 * Classic scripts are appended as <script> tags so top-level `const` bindings
 * behave exactly like they do in the browser (and unlike ES module imports).
 */
export function createApp(options = {}) {
  const {
    url = "http://127.0.0.1/discover.html",
    page = "discover",
    scripts = APP_SCRIPTS,
    html = HTML
  } = options;

  const dom = new JSDOM(html.replace('data-page="discover"', `data-page="${page}"`), {
    url,
    runScripts: "dangerously",
    pretendToBeVisual: true
  });
  const { window } = dom;

  window.matchMedia = window.matchMedia || (() => ({
    matches: false,
    media: "",
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return false; }
  }));
  window.scrollTo = () => {};
  window.alert = () => {};
  window.confirm = () => true;

  scripts.forEach((file) => {
    const code = fs.readFileSync(path.join(ROOT, file), "utf8");
    const el = window.document.createElement("script");
    el.textContent = code;
    window.document.head.appendChild(el);
  });

  let data = null;
  try { data = window.eval("WECLUB_DATA"); } catch (e) { data = null; }

  return {
    dom,
    window,
    document: window.document,
    storage: window.localStorage,
    data,
    state: window.DB ? window.DB.state : null,
    close() { dom.window.close(); }
  };
}

export function storageKey(name) {
  return "weclub_v3_" + name;
}

export function readStore(app, name, fallback = []) {
  const raw = app.storage.getItem(storageKey(name));
  return raw ? JSON.parse(raw) : fallback;
}

export function writeStore(app, name, value) {
  app.storage.setItem(storageKey(name), JSON.stringify(value));
}
