/* WeClub service worker.
   - Same-origin files: network first (a new deploy always wins), cached copy when offline.
   - CDN files (supabase-js, fonts): stale-while-revalidate.
   - Supabase API, realtime, auth and storage are never touched or cached. */
const VERSION = "weclub-v1";
const CORE = [
  "./", "index.html", "discover.html", "inbox.html", "clubs.html", "club.html", "feed.html", "players.html",
  "profile.html", "profile-me.html", "venue.html", "login.html", "settings.html", "admin.html", "offline.html",
  "manifest.webmanifest", "favicon.svg",
  "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png",
  "css/styles.css", "css/layout.css", "css/auth.css", "css/inbox.css", "css/kudos.css", "css/meet-hub.css", "css/profile.css", "css/settings.css",
  "js/admin.js",
  "js/app.js",
  "js/auth-guard.js",
  "js/auth.js",
  "js/avatar.js",
  "js/calendar.js",
  "js/chat-actions.js",
  "js/chat-ui.js",
  "js/clubs.js",
  "js/data.js",
  "js/db.js",
  "js/icons.js",
  "js/image-utils.js",
  "js/kudos-filter.js",
  "js/location.js",
  "js/login.js",
  "js/map-utils.js",
  "js/match-generator.js",
  "js/meet-hub.js",
  "js/meet-schedule-ui.js",
  "js/meet-summary.js",
  "js/nav.js",
  "js/notifications.js",
  "js/profile-me.js",
  "js/profile.js",
  "js/pwa.js",
  "js/report-ui.js",
  "js/settings.js",
  "js/sheet.js",
  "js/supabase-config.js",
  "js/url.js"
];
const CDN_HOSTS = ["cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => Promise.all(CORE.map((u) => cache.add(u).catch(() => null))))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

async function networkFirst(request) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(request);
    if (res && res.ok) cache.put(request, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
    if (request.mode === "navigate") {
      const offline = await cache.match("offline.html");
      if (offline) return offline;
    }
    throw err;
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(request);
  const fresh = fetch(request).then((res) => {
    if (res && (res.ok || res.type === "opaque")) cache.put(request, res.clone());
    return res;
  }).catch(() => hit);
  return hit || fresh;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.hostname.endsWith("supabase.co") || url.hostname.endsWith("supabase.in")) return;
  if (url.origin === self.location.origin) {
    if (url.pathname.endsWith("/js/supabase-config.js")) return; // always live, never cached
    event.respondWith(networkFirst(req));
  } else if (CDN_HOSTS.includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(req));
  }
});
