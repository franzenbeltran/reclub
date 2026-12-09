/* Auth guard - redirect to login when Supabase configured and no session.
   Exposes window.WECLUB_AUTH_READY so page controllers can await the same
   session/profile check instead of running their own duplicate init. */
(function () {
  "use strict";
  const page = document.body && document.body.dataset ? document.body.dataset.page : "";

  if (page === "login" || !window.DB || !window.DB.isSupabase()) {
    window.WECLUB_AUTH_READY = Promise.resolve(null);
    return;
  }

  // Prevent flash of protected content
  document.documentElement.style.visibility = "hidden";
  const reveal = () => { document.documentElement.style.visibility = ""; };

  const next = encodeURIComponent((location.pathname.split("/").pop() || "index.html") + location.search + location.hash);
  window.WECLUB_AUTH_READY = window.DB.getSession().then(async (session) => {
    if (!session) {
      location.replace("login.html?next=" + next);
      return null;
    }
    try { await window.DB.getCurrentPlayer(); } catch (e) { console.error(e); }
    reveal();
    return session;
  }).catch((e) => {
    console.error("Auth guard error", e);
    location.replace("login.html?next=" + next);
    return null;
  });

  // Safety reveal if the session check stalls; redirect still wins if it resolves.
  setTimeout(reveal, 1500);
})();
